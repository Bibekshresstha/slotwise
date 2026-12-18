/// <reference lib="dom" />
// Mid-transition screenshots of the booking flow and dashboard micro-interactions.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const BASE = process.argv[2] ?? 'http://localhost:3103';
const OUT = 'artifacts/flow';
const problems: string[] = [];

const browser = await chromium.launch();
await mkdir(OUT, { recursive: true });
for (const vp of [{ name: 'mobile', width: 390, height: 844 }, { name: 'desktop', width: 1366, height: 900 }]) {
  const page = await browser.newPage({ viewport: vp });
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${vp.name}] ${m.text()}`));
  await page.goto(`${BASE}/b/juniper-demo`);
  await page.getByRole('button', { name: /Women's cut/ }).click();
  await page.waitForTimeout(110);
  await page.screenshot({ path: `${OUT}/${vp.name}-1-step-forward-mid.png` });
  await page.getByRole('button', { name: /Any available/ }).click();
  await page.locator('section[aria-label*="times on"] button').first().waitFor();
  await page.locator('[data-date]:not([aria-disabled="true"])').nth(3).click();
  await page.waitForTimeout(140);
  await page.screenshot({ path: `${OUT}/${vp.name}-2-slots-stagger-mid.png` });
  await page.waitForTimeout(700);
  const slot = page.locator('section[aria-label*="times on"] button').nth(2);
  await slot.click();
  await page.waitForTimeout(90);
  await slot.screenshot({ path: `${OUT}/${vp.name}-3-slot-fill-mid.png` }).catch(() => undefined);
  await page.getByRole('heading', { name: 'Your details' }).waitFor();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForTimeout(110);
  await page.screenshot({ path: `${OUT}/${vp.name}-4-step-back-mid.png` });
  await page.locator('section[aria-label*="times on"] button').first().click();
  await page.getByLabel('Full name').fill('Avery Example');
  await page.getByLabel('Email').fill('avery@example.com');
  await page.getByLabel('Phone').fill('(503) 555-0142');
  await page.getByRole('button', { name: 'Review booking' }).click();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await page.getByRole('heading', { name: /You're booked/ }).waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${vp.name}-5-ticket-mid.png` });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${vp.name}-6-ticket-settled.png` });

  await page.goto(`${BASE}/`);
  await page.getByRole('button', { name: 'Try the live demo' }).click();
  await page.waitForURL('**/app');
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${vp.name}-7-dashboard-countup-mid.png` });
  await page.waitForTimeout(1200);
  await page.goto(`${BASE}/app/calendar`);
  await page.locator('section[aria-label*="bookings"] li button:visible').first().click();
  await page.waitForTimeout(140);
  await page.screenshot({ path: `${OUT}/${vp.name}-8-drawer-mid.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.waitForTimeout(180);
  await page.screenshot({ path: `${OUT}/${vp.name}-9-week-slide-mid.png` });
  await page.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'Console errors: 0');