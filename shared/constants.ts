/**
 * Categorical colours for staff and services. Fixed order, validated for colour-vision
 * deficiency separation (adjacent pairs) on white. Three of them sit below 3:1 contrast on
 * white, so the UI never uses colour alone: every coloured block also carries a name.
 */
export const PALETTE = [
  { hex: '#2a78d6', name: 'Blue' },
  { hex: '#eb6834', name: 'Orange' },
  { hex: '#1baf7a', name: 'Aqua' },
  { hex: '#eda100', name: 'Yellow' },
  { hex: '#e87ba4', name: 'Pink' },
  { hex: '#008300', name: 'Green' },
  { hex: '#6250d6', name: 'Violet' },
  { hex: '#e34948', name: 'Red' },
] as const;

export const PALETTE_HEX = PALETTE.map((c) => c.hex) as [string, ...string[]];

export const SHARED_DEMO_SLUG = 'juniper-demo';

/** Slugs that would collide with app routes or the shared demo. */
export const RESERVED_SLUGS = new Set([
  SHARED_DEMO_SLUG,
  'admin',
  'api',
  'app',
  'assets',
  'b',
  'book',
  'dashboard',
  'demo',
  'help',
  'login',
  'logout',
  'manage',
  'onboarding',
  'settings',
  'signup',
  'slotwise',
  'static',
  'support',
]);

export const BOOKING_STATUSES = ['confirmed', 'completed', 'no_show', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Occupied time is locked in 5-minute units; durations and buffers are multiples of this. */
export const LOCK_UNIT_MINUTES = 5;

export const SANDBOX_TTL_HOURS = 24;

export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};
