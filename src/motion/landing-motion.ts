/**
 * Landing page motion, loaded lazily after first paint (never on the LCP path) and only when
 * motion is welcome. Everything is created inside one gsap.matchMedia() so a single revert()
 * removes every tween, ScrollTrigger, split and listener, and reduced motion gets nothing.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger, SplitText);

const JUNIPER = '#1f5f4a';
const DANGER = '#b42318';

export function initLandingMotion(root: HTMLElement): () => void {
  const mm = gsap.matchMedia();
  mm.add(
    {
      motion: '(prefers-reduced-motion: no-preference)',
      desktop: '(min-width: 1024px)',
      finePointer: '(hover: hover) and (pointer: fine)',
    },
    (context) => {
      const conditions = context.conditions ?? {};
      const motion = Boolean(conditions.motion);
      const desktop = Boolean(conditions.desktop);
      const finePointer = Boolean(conditions.finePointer);
      if (!motion) return;

      // Smooth scroll on the marketing page only, driven by GSAP's ticker so scrubs stay in sync.
      const lenis = new Lenis({ autoRaf: false, anchors: true });
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      heroScroll(root, desktop);
      const removeTilt = desktop && finePointer ? heroTilt(root) : undefined;
      revealHeadings(root);
      raceSequence(root, desktop);
      engineSequence(root, desktop);

      const settle = () => {
        ScrollTrigger.sort();
        ScrollTrigger.refresh();
      };
      settle();
      void document.fonts?.ready.then(settle);

      return () => {
        removeTilt?.();
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        lenis.destroy();
      };
    },
    root,
  );
  return () => mm.revert();
}

/** The product shot flattens and turns to face the viewer as the hero scrolls away. */
function heroScroll(root: HTMLElement, desktop: boolean) {
  const rig = root.querySelector<HTMLElement>('[data-hero-rig]');
  const hero = root.querySelector<HTMLElement>('[data-hero]');
  const stage = root.querySelector<HTMLElement>('[data-hero-stage]');
  if (!rig || !hero || !stage) return;
  const from = desktop ? { '--rx': '17deg', '--ry': '-19deg' } : { '--rx': '15deg', '--ry': '-7deg' };
  gsap.fromTo(
    rig,
    { ...from, '--flat': 0 },
    {
      '--rx': '0deg',
      '--ry': '0deg',
      '--flat': 1,
      ease: 'none',
      scrollTrigger: desktop
        ? { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.6 }
        : { trigger: stage, start: 'top 70%', end: 'bottom 20%', scrub: 0.6 },
    },
  );
}

/** A few degrees of pointer-driven tilt on desktop, eased so it never feels twitchy. */
function heroTilt(root: HTMLElement): () => void {
  const hero = root.querySelector<HTMLElement>('[data-hero]');
  const tilt = root.querySelector<HTMLElement>('[data-hero-tilt]');
  if (!hero || !tilt) return () => undefined;
  const toX = gsap.quickTo(tilt, '--tilt-x', { duration: 0.9, ease: 'power3' });
  const toY = gsap.quickTo(tilt, '--tilt-y', { duration: 0.9, ease: 'power3' });
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const r = hero.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    toY(nx * 7);
    toX(ny * -5);
  };
  const onLeave = () => {
    toX(0);
    toY(0);
  };
  hero.addEventListener('pointermove', onMove);
  hero.addEventListener('pointerleave', onLeave);
  return () => {
    hero.removeEventListener('pointermove', onMove);
    hero.removeEventListener('pointerleave', onLeave);
  };
}

/** Display headings below the fold reveal line by line from behind a mask, once. */
function revealHeadings(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
    // Never re-hide a heading the visitor can already see.
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    SplitText.create(el, {
      type: 'lines',
      mask: 'lines',
      autoSplit: true,
      onSplit(self) {
        return gsap.from(self.lines, {
          yPercent: 105,
          duration: 0.85,
          ease: 'expo.out',
          stagger: 0.09,
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        });
      },
    });
  });
}

/** "No double booking": pinned and scrubbed, with captions advancing at each label. */
function raceSequence(root: HTMLElement, desktop: boolean) {
  const section = root.querySelector<HTMLElement>('[data-race]');
  if (!section) return;
  const q = gsap.utils.selector(section);
  const fills = q('[data-lock-fill]');
  const [packetA, packetB] = [q('[data-packet="a"]')[0], q('[data-packet="b"]')[0]];
  const [cursorA, cursorB] = [q('[data-cursor="a"]')[0], q('[data-cursor="b"]')[0]];
  const [pickA, pickB] = [q('[data-pick="a"]')[0], q('[data-pick="b"]')[0]];
  const [resultA, resultB, suggest] = [q('[data-result="a"]')[0], q('[data-result="b"]')[0], q('[data-suggest]')[0]];
  if (!packetA || !packetB || !cursorA || !cursorB || !pickA || !pickB || !resultA || !resultB || !suggest) return;

  section.classList.add('is-animated');
  section.dataset.step = '1';
  gsap.set(fills, { scaleX: 0 });
  gsap.set([resultA, resultB, suggest], { autoAlpha: 0, y: 10 });
  gsap.set([pickA, pickB], { backgroundColor: '#ffffff', color: '#111827' });
  gsap.set(cursorA, { x: -70, y: 46 });
  gsap.set(cursorB, { x: 64, y: 52 });
  gsap.set([packetA, packetB], { autoAlpha: 0, y: -120, scale: 0.9 });

  const tl = gsap.timeline({
    defaults: { ease: 'power3.out', duration: 1 },
    scrollTrigger: {
      trigger: section,
      pin: true,
      start: 'top top',
      end: desktop ? '+=2600' : '+=2000',
      scrub: 0.6,
      onUpdate: (self) => {
        const t = self.progress * tl.duration();
        const step = t >= tl.labels.reject! ? 4 : t >= tl.labels.lock! ? 3 : t >= tl.labels.race! ? 2 : 1;
        if (section.dataset.step !== String(step)) section.dataset.step = String(step);
      },
      onLeaveBack: () => {
        section.dataset.step = '1';
      },
    },
  });

  tl.addLabel('pick', 0)
    .to(cursorA, { x: 0, y: 0, duration: 1.1 }, 'pick')
    .to(cursorB, { x: 0, y: 0, duration: 1.2 }, 'pick+=0.1')
    .to(cursorA, { scale: 0.82, duration: 0.12, yoyo: true, repeat: 1, ease: 'power2.inOut' }, 'pick+=1.1')
    .to(pickA, { backgroundColor: JUNIPER, color: '#ffffff', duration: 0.25 }, 'pick+=1.15')
    .to(cursorB, { scale: 0.82, duration: 0.12, yoyo: true, repeat: 1, ease: 'power2.inOut' }, 'pick+=1.3')
    .to(pickB, { backgroundColor: JUNIPER, color: '#ffffff', duration: 0.25 }, 'pick+=1.35')
    .addLabel('race', '+=0.35')
    .to(packetA, { autoAlpha: 1, scale: 1, duration: 0.3 }, 'race')
    .to(packetB, { autoAlpha: 1, scale: 1, duration: 0.3 }, 'race+=0.12')
    .to(packetA, { y: 0, duration: 1.3, ease: 'power2.in' }, 'race')
    .to(packetB, { y: -14, duration: 1.45, ease: 'power2.in' }, 'race+=0.12')
    .addLabel('lock', '>-0.1')
    .to(packetA, { scale: 0.5, autoAlpha: 0, duration: 0.25, ease: 'power2.in' }, 'lock')
    .to(fills, { scaleX: 1, duration: 0.22, stagger: 0.045, ease: 'power3.out' }, 'lock')
    .to(resultA, { autoAlpha: 1, y: 0, duration: 0.5 }, 'lock+=0.5')
    .addLabel('reject', '+=0.2')
    .to(packetB, { y: -90, rotation: -7, backgroundColor: DANGER, duration: 0.8, ease: 'expo.out' }, 'reject')
    .to(packetB, { autoAlpha: 0, duration: 0.4 }, 'reject+=0.6')
    .to(resultB, { autoAlpha: 1, y: 0, duration: 0.5 }, 'reject+=0.25')
    .to(suggest, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'expo.out' }, 'reject+=0.6')
    .to({}, { duration: 0.6 });
}

/** "How the slot engine thinks": a short scrub, no pin. */
function engineSequence(root: HTMLElement, desktop: boolean) {
  const visual = root.querySelector<HTMLElement>('[data-engine-visual]');
  if (!visual) return;
  const q = gsap.utils.selector(visual);
  const bar = q('[data-engine-bar]');
  const cut = (k: string) => q(`[data-engine-cut="${k}"]`);
  const block = (k: string) => q(`[data-engine-block="${k}"]`);
  const open = q('[data-engine-open]');
  const slots = q('[data-engine-slot]');

  gsap.set(bar, { scaleX: 0, transformOrigin: 'left center' });
  gsap.set(q('[data-engine-cut]'), { autoAlpha: 0 });
  gsap.set(q('[data-engine-block]'), { autoAlpha: 0, y: -12 });
  gsap.set(open, { scaleX: 0, transformOrigin: 'left center' });
  gsap.set(slots, { autoAlpha: 0, y: -16 });

  const tl = gsap.timeline({
    defaults: { ease: 'power3.out', duration: 0.6 },
    scrollTrigger: {
      trigger: visual,
      start: desktop ? 'top 78%' : 'top 85%',
      end: desktop ? 'bottom 45%' : 'bottom 65%',
      scrub: 0.5,
    },
  });
  tl.to(bar, { scaleX: 1, duration: 1, ease: 'power2.inOut' });
  for (const k of ['off', 'booked', 'notice']) {
    tl.to(block(k), { autoAlpha: 1, y: 0, stagger: 0.12 }).to(cut(k), { autoAlpha: 1, duration: 0.3, stagger: 0.12 }, '<0.25');
  }
  tl.to(open, { scaleX: 1, stagger: 0.12, duration: 0.5 }).to(
    slots,
    { autoAlpha: 1, y: 0, duration: 0.45, ease: 'expo.out', stagger: 0.05 },
    '<0.2',
  );
}
