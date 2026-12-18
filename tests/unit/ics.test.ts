import { describe, expect, it } from 'vitest';
import { buildIcs, escapeIcsText, foldLine, formatIcsDate } from '../../server/lib/ics.js';
import { googleCalendarUrl } from '../../shared/calendar-links.js';

const event = {
  uid: 'booking-123@slotwise',
  start: new Date('2026-03-08T16:00:00Z'),
  end: new Date('2026-03-08T17:00:00Z'),
  stamp: new Date('2026-03-01T10:20:30Z'),
  summary: "Women's cut with Maya, Juniper Hair Studio",
  description: 'Manage or cancel: https://slotwise.example/manage/abc\nSee you soon; bring photos.',
  location: '1234 SE Example St, Portland, OR',
};

describe('ics', () => {
  it('formats UTC timestamps in basic format', () => {
    expect(formatIcsDate(new Date('2026-03-08T16:05:09.123Z'))).toBe('20260308T160509Z');
  });

  it('escapes commas, semicolons, backslashes and newlines', () => {
    expect(escapeIcsText('a,b;c\\d\ne')).toBe(String.raw`a\,b\;c\\d\ne`);
  });

  it('builds a valid single-event calendar with CRLF line endings', () => {
    const ics = buildIcs(event);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('UID:booking-123@slotwise\r\n');
    expect(ics).toContain('DTSTART:20260308T160000Z\r\n');
    expect(ics).toContain('DTEND:20260308T170000Z\r\n');
    expect(ics).toContain('DTSTAMP:20260301T102030Z\r\n');
    expect(ics).toContain("SUMMARY:Women's cut with Maya\\, Juniper Hair Studio");
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it('folds every physical line to at most 75 octets, without splitting characters', () => {
    const ics = buildIcs({ ...event, description: 'Café visit — ' + 'é'.repeat(120) });
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('DESCRIPTION:Café visit — ' + 'é'.repeat(120));
  });

  it('leaves short lines untouched', () => {
    expect(foldLine('SUMMARY:Short')).toBe('SUMMARY:Short');
  });

  it('marks cancelled events', () => {
    expect(buildIcs({ ...event, status: 'CANCELLED', sequence: 1 })).toContain('STATUS:CANCELLED\r\nSEQUENCE:1');
  });
});

describe('googleCalendarUrl', () => {
  it('builds an event template link with UTC dates', () => {
    const url = new URL(googleCalendarUrl({ title: 'Haircut', start: event.start, end: event.end, location: 'Portland' }));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('dates')).toBe('20260308T160000Z/20260308T170000Z');
    expect(url.searchParams.get('location')).toBe('Portland');
  });
});
