import { useRef } from 'react';
import { prefersReducedMotion } from '../../lib/motion';
import { firstTime, gsap, useGSAP } from '../../motion/gsap-core';

/**
 * A number that counts up once on the first dashboard load. Screen readers get the final value
 * straight away; the animated digits are hidden from them.
 */
export function CountUp({ id, value, format }: { id: string; value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !firstTime(`count:${id}`)) return;
    const counter = { n: 0 };
    el.textContent = format(0); // before first paint, so the final value never flashes
    gsap.to(counter, {
      n: value,
      duration: 0.9,
      ease: 'power3.out',
      onUpdate: () => {
        el.textContent = format(counter.n);
      },
      onComplete: () => {
        el.textContent = format(value);
      },
    });
  }, []);
  return (
    <>
      <span ref={ref} aria-hidden="true">
        {format(value)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
