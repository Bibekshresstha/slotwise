import { DateTime } from 'luxon';
import type { HydratedDocument } from 'mongoose';
import type { DashboardSummary, WeeklyCount } from '../../shared/types.js';
import { addDays, localDayBounds, todayIn } from '../engine/slots.js';
import { Booking, type BusinessDoc, Staff } from '../models/index.js';
import { staffLookup, toBookingDto } from './serialize.js';

const WEEKS = 8;

export function mondayOf(date: string): string {
  return DateTime.fromISO(date, { zone: 'utc' }).startOf('week').toISODate()!; // ISO weeks start on Monday
}

export async function dashboardSummary(business: HydratedDocument<BusinessDoc>, now = new Date()): Promise<DashboardSummary> {
  const tz = business.timezone;
  const today = todayIn(tz, now);
  const weekStart = mondayOf(today);
  const firstWeek = addDays(weekStart, -7 * (WEEKS - 1));
  const rangeStart = localDayBounds(firstWeek, tz).start;
  const rangeEnd = localDayBounds(addDays(weekStart, 6), tz).end;
  const todayBounds = localDayBounds(today, tz);
  const thisWeek = { start: localDayBounds(weekStart, tz).start, end: rangeEnd };
  const lastWeek = { start: localDayBounds(addDays(weekStart, -7), tz).start, end: thisWeek.start };
  const noShowWindowStart = new Date(now.getTime() - 30 * 86_400_000);

  const [staff, todays, weekly, weekTotals, noShow, upcomingCount] = await Promise.all([
    Staff.find({ businessId: business._id }),
    Booking.find({
      businessId: business._id,
      status: { $ne: 'cancelled' },
      start: { $gte: todayBounds.start, $lt: todayBounds.end },
    }).sort({ start: 1 }),
    // Bookings per local week (Monday start, business time zone), computed in the database.
    Booking.aggregate<{ _id: Date; count: number }>([
      { $match: { businessId: business._id, status: { $ne: 'cancelled' }, start: { $gte: rangeStart, $lt: rangeEnd } } },
      {
        $group: {
          _id: { $dateTrunc: { date: '$start', unit: 'week', timezone: tz, startOfWeek: 'monday' } },
          count: { $sum: 1 },
        },
      },
    ]),
    Booking.aggregate<{ _id: 'this' | 'last'; count: number; revenue: number }>([
      {
        $match: {
          businessId: business._id,
          status: { $ne: 'cancelled' },
          start: { $gte: lastWeek.start, $lt: thisWeek.end },
        },
      },
      {
        $group: {
          _id: { $cond: [{ $gte: ['$start', thisWeek.start] }, 'this', 'last'] },
          count: { $sum: 1 },
          revenue: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'completed']] }, '$priceCents', 0] } },
        },
      },
    ]),
    Booking.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          businessId: business._id,
          status: { $in: ['completed', 'no_show'] },
          start: { $gte: noShowWindowStart, $lt: now },
        },
      },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Booking.countDocuments({ businessId: business._id, status: 'confirmed', start: { $gte: now } }),
  ]);

  const lookup = staffLookup(staff);
  const counts = new Map(weekly.map((w) => [DateTime.fromJSDate(w._id, { zone: tz }).toISODate()!, w.count]));
  const weeklySeries: WeeklyCount[] = Array.from({ length: WEEKS }, (_, i) => {
    const start = addDays(firstWeek, i * 7);
    return { weekStart: start, count: counts.get(start) ?? 0 };
  });
  const thisTotals = weekTotals.find((w) => w._id === 'this');
  const lastTotals = weekTotals.find((w) => w._id === 'last');
  const noShows = noShow.find((n) => n._id === 'no_show')?.count ?? 0;
  const completed = noShow.find((n) => n._id === 'completed')?.count ?? 0;
  const sample = noShows + completed;

  return {
    timezone: tz,
    today: { date: today, bookings: todays.map((b) => toBookingDto(b, lookup)) },
    stats: {
      weekStart,
      weekBookings: thisTotals?.count ?? 0,
      prevWeekBookings: lastTotals?.count ?? 0,
      weekRevenueCents: thisTotals?.revenue ?? 0,
      noShowRate: sample > 0 ? noShows / sample : null,
      noShowSample: sample,
      upcomingCount,
    },
    weekly: weeklySeries,
  };
}
