// Walk the main pages of a running Slotwise (default http://localhost:3103) at phone and desktop
// sizes, save full-page screenshots to artifacts/screenshots/, and fail on any console error.
// Usage: node --import tsx scripts/screenshots.ts [baseUrl]
import { type Browser, type Page, chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const BASE = process.argv[2] ?? 'http://localhost:3103';
const OUT = 'artifacts/screenshots';
const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1366, height: 900 },
] as const;

const problems: string[] = [];

async function newPage(browser: Browser, vp: (typeof VIEWPORTS)[number]) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    timezoneId: 'America/New_York',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`[${vp.name}] console error on ${page.url()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`[${vp.name}] page error on ${page.url()}: ${err.message}`));
  return page;
}

async function shot(page: Page, vp: string, name: string) {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${OUT}/${vp}-${name}.png`, fullPage: true });
  console.log(`saved ${OUT}/${vp}-${name}.png`);
}

async function run() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const vp of VIEWPORTS) {
    // Customer journey on the shared demo.
    const page = await newPage(browser, vp);
    await page.goto(`${BASE}/`);
    await shot(page, vp.name, '01-landing');

    await page.goto(`${BASE}/b/juniper-demo`);
    await page.getByRole('heading', { name: 'Choose a service' }).waitFor();
    await shot(page, vp.name, '02-book-service');
    await page.getByRole('button', { name: /Women's cut/ }).click();
    await page.getByRole('heading', { name: 'Who would you like?' }).waitFor();
    await shot(page, vp.name, '03-book-staff');
    await page.getByRole('button', { name: /Any available/ }).click();
    await page.getByRole('heading', { name: 'Pick a date and time' }).waitFor();
    const firstSlot = page.locator('section[aria-label*="times on"] button').first();
    await firstSlot.waitFor();
    await shot(page, vp.name, '04-book-time');
    // Pick a day a few days out, beyond the 24-hour cancellation cut-off, so rescheduling is allowed.
    await page.locator('[data-date]:not([aria-disabled="true"])').nth(3).click();
    await firstSlot.waitFor();
    await firstSlot.click();
    await page.getByRole('heading', { name: 'Your details' }).waitFor();
    await page.getByRole('button', { name: 'Review booking' }).click();
    await shot(page, vp.name, '05-book-details-errors');
    await page.getByLabel('Full name').fill('Avery Example');
    await page.getByLabel('Email').fill('avery@example.com');
    await page.getByLabel('Phone').fill('(503) 555-0142');
    await page.getByRole('button', { name: 'Review booking' }).click();
    await page.getByRole('heading', { name: 'Check and confirm' }).waitFor();
    await shot(page, vp.name, '06-book-review');
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await page.getByRole('heading', { name: /You're booked/ }).waitFor();
    await shot(page, vp.name, '07-booked');
    await page.getByRole('link', { name: 'Manage booking' }).click();
    await page.getByRole('heading', { name: 'Your booking', exact: true }).waitFor();
    await shot(page, vp.name, '08-manage');
    await page.getByRole('button', { name: 'Reschedule' }).click();
    await page.getByRole('heading', { name: 'Choose a new time' }).waitFor();
    await page.locator('#reschedule-panel [data-date]:not([aria-disabled="true"])').first().waitFor();
    await shot(page, vp.name, '09-manage-reschedule');
    await page.context().close();

    // Owner journey in a fresh sandbox.
    const owner = await newPage(browser, vp);
    await owner.goto(`${BASE}/`);
    await owner.getByRole('button', { name: 'Try the live demo' }).click();
    await owner.waitForURL(`${BASE}/app`);
    await owner.getByRole('heading', { name: 'Today', exact: true }).waitFor();
    await shot(owner, vp.name, '10-dashboard-home');
    await owner.goto(`${BASE}/app/calendar`);
    await owner.getByRole('heading', { name: 'Calendar' }).waitFor();
    await shot(owner, vp.name, '11-calendar');
    const block = owner.locator('section[aria-label*="bookings"] li button:visible').first();
    if (await block.count()) {
      await block.click();
      await owner.getByRole('dialog').waitFor();
      await shot(owner, vp.name, '12-booking-drawer');
      await owner.keyboard.press('Escape');
    }
    await owner.goto(`${BASE}/app/bookings`);
    await owner.getByRole('heading', { name: 'Bookings' }).waitFor();
    await shot(owner, vp.name, '13-bookings');
    await owner.goto(`${BASE}/app/services`);
    await owner.getByRole('heading', { name: 'Services' }).waitFor();
    await shot(owner, vp.name, '14-services');
    await owner.getByRole('button', { name: /Edit Women's cut/ }).click();
    await owner.getByRole('dialog').waitFor();
    await shot(owner, vp.name, '15-service-dialog');
    await owner.keyboard.press('Escape');
    await owner.goto(`${BASE}/app/staff`);
    await owner.getByRole('heading', { name: 'Staff', exact: true }).waitFor();
    await shot(owner, vp.name, '16-staff');
    await owner.goto(`${BASE}/app/settings`);
    await owner.getByRole('heading', { name: 'Settings' }).waitFor();
    await shot(owner, vp.name, '17-settings');
    if (vp.name === 'mobile') {
      await owner.getByRole('button', { name: 'Menu' }).click();
      await owner.getByRole('dialog').waitFor();
      await shot(owner, vp.name, '18-mobile-menu');
    }
    await owner.context().close();

    const auth = await newPage(browser, vp);
    await auth.goto(`${BASE}/signup`);
    await shot(auth, vp.name, '19-signup');
    await auth.goto(`${BASE}/nope`);
    await shot(auth, vp.name, '20-not-found');
    await auth.context().close();
  }
  await browser.close();
  if (problems.length) {
    console.error(`\n${problems.length} console problem(s):\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log('\nConsole errors: 0');
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
