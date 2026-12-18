// GSAP core for the dashboard's micro-interactions (no ScrollTrigger, no smooth scroll in the app).
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';

gsap.registerPlugin(useGSAP);

/** Things that should animate once per visit (stats counting up, bars growing), not on every revisit. */
const played = new Set<string>();
export function firstTime(key: string): boolean {
  if (played.has(key)) return false;
  played.add(key);
  return true;
}

export { gsap, useGSAP };
