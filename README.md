# Slotwise

Online booking for small service businesses: a public booking page for customers and a dashboard for the owner. MongoDB, Express, React, Node.

**Live demo:** https://slotwise-sthbibek.vercel.app · **Try it as the owner:** press "Try the live demo" (a private sandbox, deleted after 24 hours) · **Try it as a customer:** [/b/juniper-demo](https://slotwise-sthbibek.vercel.app/b/juniper-demo)

![Slotwise owner dashboard: today's appointments, weekly stats and a bookings-per-week chart](docs/dashboard.png)

Slotwise is a portfolio project. The demo business (Juniper Hair Studio, Portland) and all its customers are fake; emails end in `example.com`.

## What it does

**Customers** pick a service, a staff member or "Any available", a date and a time that is really free, enter their details and confirm. The confirmation page offers an `.ics` file, a Google Calendar link and a private manage link to cancel or reschedule up to the business's cut-off.

**Owners** sign up, set up the business (name, booking page address, time zone, first service, weekly hours), then run the day:

- **Today:** a timeline with a "now" marker, plus this week's bookings, expected revenue, the 30-day no-show rate and an 8-week bookings chart.
- **Calendar:** a week view coloured by staff member. Clicking a booking opens a drawer to mark it completed or no-show, or to cancel it.
- **Bookings:** search, status, staff and date filters, and pagination, all kept in the URL.
- **Services, Staff, Settings:** services with duration, price, buffer and colour; staff with services, weekly hours and time off; and the booking window, minimum notice and cancellation cut-off.

<img src="docs/booking-mobile.png" alt="The public booking page on a phone: a month calendar and time slots grouped by morning, afternoon and evening" width="300">

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>React 19 SPA"] -- "HTML, JS, CSS, fonts" --> CDN["Vercel CDN<br/>(dist/)"]
  B -- "/api/* JSON, same origin,<br/>httpOnly session cookie" --> F["Vercel Function<br/>Express 5 app (api/index.ts)"]
  F -- "Mongoose 9,<br/>cached connection pool" --> DB[("MongoDB Atlas")]
```

- **One Vercel project, one origin.** Vite builds the React app to static files. `api/index.ts` exports the Express app as a single Vercel Function, and `vercel.json` rewrites `/api/(.*)` to it and every other path to `index.html`. With one origin there is no CORS, and the session cookie stays first-party.
- **Shared code.** `shared/` holds the Zod schemas and DTO types. The server validates with them, and the client uses the same schemas for instant form errors.
- **Serverless-friendly database access.** The Mongoose connection is a promise cached on `globalThis`, so warm invocations reuse the pool and concurrent cold requests share one `connect()`. Index builds (unique and TTL) are awaited on connect because correctness depends on them.

| Layer | Choice |
| --- | --- |
| Frontend | React 19, Vite 8, React Router 8 (data mode, lazy routes), TanStack Query 5, Tailwind CSS 4 |
| Backend | Express 5, Zod 4, Mongoose 9, jose (JWT), bcryptjs, helmet |
| Dates | Luxon on the server (IANA zones, DST-aware maths); `Intl.DateTimeFormat` on the client |
| Tests | Vitest + Supertest + mongodb-memory-server (replica set), Playwright |
| Language | TypeScript strict everywhere, ESLint with typescript-eslint, react-hooks and jsx-a11y |

## Data model

| Collection | Holds | Key indexes |
| --- | --- | --- |
| `users` | Owners and sandbox visitors | `email` unique; `expiresAt` TTL |
| `businesses` | Profile, slug, time zone, booking rules, kind (`standard`, `demo`, `sandbox`) | `slug` unique; `ownerId` unique (partial); `expiresAt` TTL |
| `services` | Name, duration, price (cents), buffer, colour, archived flag | `{businessId, archived, position}`; `expiresAt` TTL |
| `staffs` | Name, colour, services, weekly hours, time off (embedded) | `{businessId, archived, position}`; `expiresAt` TTL |
| `bookings` | Start, end, `blockedUntil` (end + buffer), status, customer, price and service snapshot, hashed manage token | `{businessId, start}`, `{businessId, status, start}`, `{staffId, start}`, `manageTokenHash` unique (partial); `expiresAt` TTL |
| `slotlocks` | One document per 5-minute unit a booking occupies | **`{staffId, unit}` unique**, `{bookingId}`; `expiresAt` TTL |
| `ratelimits` | Fixed-window counters | `key` unique; `expiresAt` TTL |

Bookings snapshot the service name, duration and price, so editing or archiving a service never rewrites history. Services and staff are archived rather than deleted. A staff member with upcoming bookings cannot be removed until those bookings are moved.

## The slot engine

`server/engine/slots.ts` is a pure function with no database access. It takes the rules, each staff member's weekly hours, time off and busy intervals, the service duration and buffer, and `now`. It returns bookable start times per local day, with the staff free at each one.

- Weekly hours are wall-clock times in the business time zone. Each local day's hours are converted to real instants with Luxon. Candidates then step forward in real minutes, so a 23-hour spring-forward day never offers 2:30 AM, and a 25-hour fall-back day counts the repeated hour.
- An ambiguous opening time (the repeated 1:00 AM) resolves to its first occurrence, and an ambiguous closing time to its last, so the posted hours are honoured in full. A unit test caught this: Luxon's default would have quietly dropped an hour.
- The service must finish by closing time; its buffer may run past it. The occupied interval `[start, end + buffer)` must not touch another booking (including that booking's buffer) or time off.
- Minimum notice, the booking window (counted from "today" in the business time zone, not UTC) and past days are applied in the same pass.
- **Any available** returns, for each slot, the staff who are free. The booking service ranks them by fewest bookings that day (spreading work), then by staff order, and falls through to the next person if a concurrent booking takes the first.

The same function checks the requested time again when a booking is created. A booking API that trusted the client's time would let anyone book outside the rules.

## The double-booking guarantee

Checking availability and then inserting is a race: two requests can both see a free slot. Slotwise makes the database enforce the rule instead.

Each booking occupies `[start, end + buffer)`, split into 5-minute units of real time (`floor(epochMs / 300000)`). Durations and buffers are validated as multiples of 5, and every time-zone offset in use is a multiple of 15 minutes, so the units are exact. The booking and one `slotlocks` document per unit are inserted **in one MongoDB transaction**, and `slotlocks` has a **unique index on `{staffId, unit}`**. If any unit is already taken, the insert fails, the transaction aborts and the API returns `409 SLOT_TAKEN`. Cancelling or rescheduling deletes or moves the locks inside the same kind of transaction. Locks carry a TTL a day after their slot, so the collection cleans itself.

`tests/integration/concurrency.test.ts` fires 12 parallel requests for the same staff member and time and asserts exactly one `201` and eleven `409`s. It also covers overlapping (not identical) times, and "Any available" with two people, where exactly two bookings win, one each. With the lock insert removed, the same test lets six of the twelve requests double-book. That mutation check was run during development.

## The sandbox demo

"Try the live demo" calls `POST /api/demo/sandbox`. It creates a visitor user and a fresh copy of Juniper Hair Studio (3 stylists, 4 services, about 45 bookings spread over the past eight weeks, today and the next ten days, plus some time off), then logs the visitor in.

Every sandbox document (user, business, services, staff, bookings, slot locks) carries the same `expiresAt`, 24 hours ahead, and every collection has a TTL index on `expiresAt`. MongoDB deletes the whole sandbox on its own, with no cron job. A sandbox has its own public page, so a visitor can book as a customer and watch the booking appear in the dashboard. A session whose sandbox has expired gets `401 SANDBOX_EXPIRED` and is sent back to log in.

The shared public demo (`/b/juniper-demo`) heals itself. If it is missing at request time it is created; every three days its seeded bookings and time off are regenerated around the current date, behind an atomic claim so concurrent requests do not both do it. Bookings that visitors make there expire a week after the appointment. Demo data is generated through the slot engine, so it never contains overlaps.

## Motion

One idea, "time snapping into place": crisp expo and power3 ease-outs, short durations, movement along a grid.

- **Hero:** a CSS 3D product shot with four planes (week grid, the owner's day, the booking card, the confirmation). It assembles with CSS keyframes from first paint, so the headline (the LCP) is never hidden and no JS is on the critical path. The headline lines snap up behind masks. A lazily loaded GSAP layer flattens the shot as you scroll and adds a slight pointer tilt on desktop.
- **"No double booking":** a pinned, scrubbed sequence. Two customers race for 2:30 PM with Rosa, one claims the fifteen 5-minute lock units, and the other gets a 409 and the next free time.
- **"How the slot engine thinks":** the subtraction drawn from the same numbers a unit test runs through the real engine (`tests/unit/engine-demo.test.ts`).
- **Booking flow and dashboard:** CSS and Web Animations only on the public page (directional steps, row-staggered slots, a fill on the chosen time, a ticket that drops in). GSAP `useGSAP` in the dashboard (count-up stats, chart bars that grow once).
- **Smooth scroll:** Lenis on the landing page only.
- **Reduced motion and Save-Data:** with `prefers-reduced-motion` or Save-Data on, the GSAP layer and Lenis never load and every scene shows its final state.
- **Bundles:** GSAP, ScrollTrigger, SplitText and Lenis load after first paint in their own chunks (about 55 KB gzipped together). The main chunk grew by about 3.5 KB.

## Security notes

- Passwords are hashed with bcrypt (cost 12). Login answers "Email or password is incorrect" for both unknown emails and wrong passwords, and compares against a dummy hash when the email is unknown, so timing does not reveal accounts.
- Sessions are an HS256 JWT in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production), lasting 7 days, or until the sandbox expires.
- CSRF has three defences: SameSite=Lax, JSON-only bodies, and a same-origin `Origin` check on every state-changing request.
- Every input is validated with Zod (body, query and route ids). Errors share one shape, `{ error: { code, message, details? } }`, with field-level `details`.
- Every owner route is scoped by the logged-in user's business. A record from another business is a `404`, never a `403`, so the API does not confirm it exists. The tests prove business A cannot read or change business B's bookings, services or staff.
- Manage links carry a 256-bit random token; only its SHA-256 hash is stored.
- Rate limits are stored in MongoDB (fixed windows with TTL cleanup), so they hold across serverless instances:

  | Limit | Rule |
  | --- | --- |
  | Failed logins | 8 per email and 30 per IP per 15 minutes |
  | Sign-ups | 5 per IP per hour |
  | Sandboxes | 10 per IP per hour |
  | Public bookings | 20 per IP per hour |

- helmet sets the API headers. The site sends a strict Content-Security-Policy (`script-src 'self'`, no eval), so assets are never inlined and Zod runs in jitless mode in the browser.
- Secrets live only in environment variables. Production refuses to start without `MONGODB_URI` and a 32-character `JWT_SECRET`.

## Tests

| Suite | Tests | What it covers |
| --- | --- | --- |
| Unit: slot engine | 22 | Opening hours, split shifts, DST spring-forward and fall-back days in America/Los_Angeles, a booking across the DST gap, buffers both ways, minimum notice, booking window, the business-time "today", full and partial time off, "Any available", off-grid times, Asia/Kathmandu (UTC+05:45) |
| Unit: `.ics` and calendar links | 7 | UTC formatting, escaping, CRLF, 75-octet folding without splitting characters, cancelled events, Google Calendar URL |
| Unit: lock units | 4 | Unit counts, back-to-back versus overlapping bookings, outward rounding |
| Unit: validation | 10 | Email normalising, passwords, phone, ids, slugs and reserved slugs, 5-minute steps, weekly hours overlaps, time zones, query coercion |
| Integration: auth and conventions | 12 | Cookie flags, duplicate email, error shape, login and logout, enumeration-safe errors, login and sign-up rate limits, forged cookie, 404 and bad JSON, cross-origin block, security headers |
| Integration: booking | 12 | Public page, booking and slot removal, "Any available", notice and grid checks, field errors, time off, manage view, `.ics`, cancel frees the slot, reschedule moves the locks, cut-off, owner list (filter, search, pagination), status rules |
| Integration: tenant isolation | 6 | Business A cannot list, read, change or delete B's data, nor attach B's services or take B's slug |
| Integration: concurrency | 3 | 12 parallel identical requests, overlapping requests, "Any available" with two people |
| Integration: sandbox and demo | 6 | Sandbox contents, `expiresAt` on every document and a TTL index on every collection, isolation between sandboxes, sandbox rate limit, expired sandbox session, shared demo self-heal and idempotent seeding |
| End to end (Playwright) | 3 × 2 devices | A customer books on `/b/juniper-demo`, sees the confirmation and cancels through the manage link; "Try the live demo" opens the dashboard, and a booking on the sandbox's own page shows up in it; keyboard-only date and time picking. Runs against the production build on a Pixel 7 and desktop Chrome. |

Vitest runs 82 tests against one in-memory MongoDB replica set (transactions need one), with a separate database per test file. CI (`.github/workflows/ci.yml`, Node 24) runs install, lint, typecheck, tests, build and the Playwright suite.

## Lighthouse

Mobile, on the production build served locally (`npm run build && npm start`). **Local numbers, to be re-measured on the live URL.**

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS |
| --- | --- | --- | --- | --- | --- | --- |
| Landing `/` | 100 | 100 | 100 | 100 | 1.1 s | 0 |
| Booking page `/b/juniper-demo` | 100 (median of 3; one run 85) | 100 | 100 | 100 | 1.1 s | 0 |

Two fixes made these hold. A fallback font face (Arial with `size-adjust` and ascent overrides measured against Plus Jakarta Sans) means the web font swap no longer reflows the hero. Route loaders start the booking page's API request while its code chunk downloads, rather than after.

## Run it locally

Requires Node 24 or later.

```bash
npm install
npm run dev        # API on :3103 and Vite on :5173
```

With no `MONGODB_URI`, `npm run dev` starts an in-memory MongoDB replica set and seeds the demo business, so there is nothing to set up. Open http://localhost:5173 and either press "Try the live demo" or visit `/b/juniper-demo`. Data resets when the dev server restarts.

| Script | Does |
| --- | --- |
| `npm run dev` | API (tsx watch) and Vite with an `/api` proxy |
| `npm run build` | Frontend to `dist/`, plus a bundled local production server in `dist-server/` |
| `npm start` | The production build, frontend and API on one origin (needs `MONGODB_URI` and `JWT_SECRET`) |
| `npm run lint` / `npm run typecheck` | ESLint; `tsc` for the app and the server |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Build, then Playwright against the production server on an in-memory database |
| `npm run seed` | Create or refresh the shared demo (`juniper-demo`) in `MONGODB_URI`; safe to run repeatedly |
| `npm run screenshots` | Walk every page at 390 and 1366 px, save screenshots, fail on console errors |

### Point it at a real database

Copy `.env.example` to `.env.local` and set:

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | In production | MongoDB connection string (Atlas via the Vercel Marketplace sets it) |
| `JWT_SECRET` | In production | At least 32 random characters, for signing sessions |
| `BCRYPT_ROUNDS` | No | Password hash cost, default 12 |

Then run `npm run seed` once. The app also creates the demo on first request if it is missing.

## Decisions and trade-offs

- **Luxon over Temporal.** Node 24 on Vercel has no native `Temporal`, and the polyfills are heavy and still settling. Luxon is mature, immutable and uses the platform's IANA data. The browser never does zone maths beyond formatting, so it needs no date library at all.
- **Lock units over a single overlap query.** A transaction that checks for overlapping bookings and then inserts is only safe at a stricter isolation level than MongoDB offers by default. A unique index is a guarantee the database enforces under any concurrency, and it keeps working if a second API instance is added.
- **5-minute units.** Finer units mean more lock documents (a 2-hour service with a 15-minute buffer is 27). Coarser units would block time that is really free.
- **One function, not one per route.** On Vercel's Fluid compute, one Express function shares a warm instance and connection pool across all routes.
- **Hand-rolled SVG chart.** One small bar chart did not justify Recharts. The chart has a text summary, a table view, hover tooltips and validated colours.
- **Regex search on bookings.** Search is scoped by business, so it is fine at small-business scale. Atlas Search would be the next step.
- **No email.** Confirmations are shown on screen, with a calendar file and a manage link, and the UI says so. Sending them through Resend or Postmark, with SPF, DKIM and DMARC, is the obvious next feature.

## What I would do next

- Confirmation and reminder emails, plus a customer-facing "add to calendar" email attachment.
- Payments or deposits with Stripe Checkout, released on cancellation within the cut-off.
- Owner-created bookings and drag-to-reschedule in the calendar.
- Split shifts in the hours editor (the API and engine already support several intervals per day).
- Staff logins with roles.

## License

MIT © 2026 Bibek Shrestha. See [LICENSE](LICENSE).
