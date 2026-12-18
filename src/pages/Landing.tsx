import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import type { MeResponse } from '../../shared/types';
import { Button, ButtonLink } from '../components/ui/Button';
import { FormError } from '../components/ui/Field';
import { EngineSequence } from '../components/landing/EngineSequence';
import { HeroScene } from '../components/landing/HeroScene';
import { RaceSequence } from '../components/landing/RaceSequence';
import '../components/landing/landing.css';
import { Logo } from '../components/ui/misc';
import { api } from '../lib/api';
import { canEnhanceMotion, whenIdle } from '../lib/motion';
import { keys } from '../lib/queries';

const REPO = 'https://github.com/Bibekshresstha/slotwise';

export function useStartSandbox() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<MeResponse>('/demo/sandbox', { method: 'POST' }),
    onSuccess: (me) => {
      client.clear();
      client.setQueryData(keys.me, me);
      navigate('/app');
    },
  });
}

export default function Landing() {
  const sandbox = useStartSandbox();
  const root = useRef<HTMLDivElement>(null);

  // The page is complete without JS. Scroll scenes, pointer tilt and smooth scroll load after
  // first paint, off the LCP path, and only when motion is welcome.
  useEffect(() => {
    if (!canEnhanceMotion()) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    const cancelIdle = whenIdle(() => {
      void import('../motion/landing-motion').then(({ initLandingMotion }) => {
        if (!cancelled && root.current) cleanup = initLandingMotion(root.current);
      });
    });
    return () => {
      cancelled = true;
      cancelIdle();
      cleanup?.();
    };
  }, []);

  return (
    <div className="min-h-dvh" ref={root}>
      <title>Slotwise: online booking for small service businesses</title>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/" aria-label="Slotwise home">
          <Logo className="text-lg" />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1">
          <Link to="/login" className="rounded-[var(--radius-control)] px-3 py-2 text-sm font-semibold text-ink-muted hover:text-ink">
            Log in
          </Link>
          <Link to="/signup" className="rounded-[var(--radius-control)] px-3 py-2 text-sm font-semibold text-juniper hover:bg-juniper-tint">
            Sign up
          </Link>
        </nav>
      </header>

      <main id="main">
        <section
          className="mx-auto grid max-w-6xl items-center gap-8 overflow-x-clip px-4 pb-16 pt-6 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10 lg:pb-24 lg:pt-12"
          data-hero
        >
          <div>
            <h1 className="text-[2.5rem] font-extrabold leading-[1.06] tracking-[-0.025em] text-ink sm:text-display">
              <span className="hero-line">
                <span style={{ '--i': 0 } as CSSProperties}>Online booking</span>
              </span>
              <span className="hero-line">
                <span style={{ '--i': 1 } as CSSProperties}>that never</span>
              </span>
              <span className="hero-line">
                <span className="whitespace-nowrap" style={{ '--i': 2 } as CSSProperties}>
                  double-books.
                </span>
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted">
              Slotwise gives a small service business a public booking page for customers and a calm dashboard for the owner. Try either
              side: the demo is a working app on a real database.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" onClick={() => sandbox.mutate()} loading={sandbox.isPending}>
                {sandbox.isPending ? 'Setting up your demo' : 'Try the live demo'}
              </Button>
              <ButtonLink to="/b/juniper-demo" size="lg" variant="secondary">
                Book as a customer
              </ButtonLink>
            </div>
            <div className="mt-3 max-w-xl">
              <FormError message={sandbox.error?.message} />
            </div>
            <p className="mt-4 max-w-md text-sm text-ink-subtle">
              A portfolio project. The demo opens a private copy of a hair studio with real bookings, and it deletes itself after 24 hours.
            </p>
          </div>
          <HeroScene />
        </section>

        <section aria-labelledby="sides" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <h2 id="sides" className="max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl" data-split>
              One schedule, two sides.
            </h2>
            <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-16">
              <Side
                title="For customers"
                items={[
                  'Pick a service, a person or anyone free, then a time that is really open.',
                  'Times shown in the business’s time zone, with your own time alongside.',
                  'A confirmation with a calendar file, a Google Calendar link and a private link to cancel or reschedule.',
                ]}
              />
              <Side
                title="For the owner"
                items={[
                  'Today’s appointments, this week’s bookings and revenue, and the no-show rate.',
                  'A week calendar coloured by staff member, with complete, no-show and cancel in one click.',
                  'Services, staff hours, time off, booking window, notice and cancellation rules.',
                ]}
              />
            </div>
          </div>
        </section>

        <RaceSequence />
        <EngineSequence />

        <section aria-labelledby="more" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16 lg:py-20">
            <div>
              <h2 id="more" className="text-2xl font-extrabold tracking-tight">
                Also under the hood
              </h2>
              <a href={REPO} className="mt-4 inline-flex items-center gap-2 font-semibold text-juniper underline-offset-4 hover:underline">
                Read the case study on GitHub
              </a>
            </div>
            <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
              <Point term="A sandbox per visitor">
                Every demo document carries an expiry date with a TTL index, so MongoDB deletes each sandbox after 24 hours.
              </Point>
              <Point term="One origin on Vercel">
                The React app is static on the CDN and the Express 5 API runs as a single Vercel Function on MongoDB Atlas.
              </Point>
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Slotwise is a portfolio project by{' '}
            <a href="https://sthbibek.com.np" className="font-semibold text-ink underline-offset-2 hover:underline">
              Bibek Shrestha
            </a>
            .
          </p>
          <a href={REPO} className="font-semibold text-ink underline-offset-2 hover:underline">
            Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}

function Side({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-lg font-bold">{title}</h3>
      <ul className="mt-4 flex flex-col gap-3">
        {items.map((item) => (
          <li key={item} className="flex gap-3 text-ink-muted">
            <svg viewBox="0 0 16 16" className="mt-1 size-4 shrink-0 text-juniper" aria-hidden="true">
              <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Point({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="border-t-2 border-juniper pt-4">
      <dt className="font-bold">{term}</dt>
      <dd className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-muted">{children}</dd>
    </div>
  );
}
