/** Motion preferences shared by the CSS-first layer and the lazy GSAP layer. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Heavy, optional motion (scroll scenes, smooth scroll) is skipped for reduced motion and Save-Data. */
export function canEnhanceMotion(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !prefersReducedMotion() && !connection?.saveData;
}

/** Run once the browser is idle after first paint (Safari has no requestIdleCallback). */
export function whenIdle(callback: () => void, timeout = 1200): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(callback, 250);
  return () => clearTimeout(id);
}
