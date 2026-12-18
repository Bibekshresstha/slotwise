/// <reference lib="dom" />
// Screenshots of the landing motion at key moments, plus a reduced-motion full page.
// Usage: node --import tsx scripts/motion-shots.ts [baseUrl] [browser: chromium|webkit]
import { type Page, chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const BASE = process.argv[2] ?? 'http://localhost:3103';
const engine = process.argv[3] === 'webkit' ? webkit : chromium;
const OUT = `artifacts/motion${process.argv[3] === 'webkit' ? '-webkit' : ''}`;
const problems: string[] = [];

async function scrollToY(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' as ScrollBehavior }), y);
  await page.waitForTimeout(1400); // Lenis easing + scrub catch-up
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await engine.launch();
  for (const vp of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'desktop', width: 1366, height: 900 },
  ]) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, timezoneId: 'America/New_York' });
    const page = await context.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(`[${vp.name}] ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`[${vp.name}] page error: ${e.message}`));
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e: SecurityPolicyViolationEvent) => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`));
    });

    await page.goto(`${BASE}/`, { waitUntil: 'commit' });
    await page.waitForSelector('[data-hero-stage]');
    await page.waitForTimeout(260);
    await page.screenshot({ path: `${OUT}/${vp.name}-hero-mid.png` });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `${OUT}/${vp.name}-hero-settled.png` });

    // Wait for the lazy motion layer to mark the race section.
    await page.waitForSelector('[data-race].is-animated', { timeout: 8000 });
    const heroBottom = await page.evaluate(() => document.querySelector('[data-hero]')!.getBoundingClientRect().bottom + window.scrollY);
    await scrollToY(page, heroBottom * 0.5);
    await page.screenshot({ path: `${OUT}/${vp.name}-hero-scrolled.png` });

    const raceTop = await page.evaluate(() => {
      const el = document.querySelector('[data-race]')!;
      const spacer = el.parentElement?.classList.contains('pin-spacer') ? el.parentElement : el;
      return spacer.getBoundingClientRect().top + window.scrollY;
    });
    const distance = vp.name === 'desktop' ? 2600 : 2000;
    for (const [i, f] of [0.08, 0.38, 0.62, 0.97].entries()) {
      await scrollToY(page, raceTop + distance * f);
      const step = await page.evaluate(() => document.querySelector<HTMLElement>('[data-race]')!.dataset.step);
      await page.screenshot({ path: `${OUT}/${vp.name}-race-${i + 1}-step${step}.png` });
    }

    const engineTop = await page.evaluate(() => document.querySelector('[data-engine-visual]')!.getBoundingClientRect().top + window.scrollY);
    await scrollToY(page, engineTop - vp.height * 0.55);
    await page.screenshot({ path: `${OUT}/${vp.name}-engine-mid.png` });
    await scrollToY(page, engineTop - vp.height * 0.15);
    await page.screenshot({ path: `${OUT}/${vp.name}-engine-done.png` });
    await context.close();

    const reduced = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' });
    const rp = await reduced.newPage();
    rp.on('console', (m) => m.type() === 'error' && problems.push(`[${vp.name} reduced] ${m.text()}`));
    await rp.goto(`${BASE}/`);
    await rp.waitForLoadState('networkidle');
    await rp.waitForTimeout(600);
    const loadedMotion = await rp.evaluate(() => Boolean(document.querySelector('[data-race].is-animated')));
    if (loadedMotion) problems.push(`[${vp.name} reduced] the motion layer ran under reduced motion`);
    await rp.screenshot({ path: `${OUT}/${vp.name}-reduced-full.png`, fullPage: true });
    await reduced.close();
    console.log(`${vp.name}: done`);
  }
  await browser.close();
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('Console errors and CSP violations: 0');
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});