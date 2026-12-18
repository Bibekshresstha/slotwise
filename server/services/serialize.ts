import type { HydratedDocument } from 'mongoose';
import type {
  BookingDto,
  BusinessDto,
  PublicBookingDto,
  ServiceDto,
  StaffDto,
  UserDto,
} from '../../shared/types.js';
import type { BookingDoc, BusinessDoc, ServiceDoc, StaffDoc, UserDoc } from '../models/index.js';

type Doc<T> = HydratedDocument<T> | (T & { _id: { toString(): string } });

export function toUserDto(user: Doc<UserDoc>): UserDto {
  return { id: user._id.toString(), name: user.name, email: user.email, isSandbox: user.isSandbox };
}

export function toBusinessDto(b: Doc<BusinessDoc>): BusinessDto {
  return {
    id: b._id.toString(),
    name: b.name,
    slug: b.slug,
    timezone: b.timezone,
    description: b.description ?? '',
    location: b.location ?? '',
    bookingWindowDays: b.bookingWindowDays,
    minNoticeMinutes: b.minNoticeMinutes,
    cancellationCutoffHours: b.cancellationCutoffHours,
    slotIntervalMinutes: b.slotIntervalMinutes,
    defaultWeeklyHours: (b.defaultWeeklyHours ?? []).map((i) => ({ day: i.day, start: i.start, end: i.end })),
    kind: b.kind,
    expiresAt: b.expiresAt ? b.expiresAt.toISOString() : null,
  };
}

export function toServiceDto(s: Doc<ServiceDoc>): ServiceDto {
  return {
    id: s._id.toString(),
    name: s.name,
    description: s.description ?? '',
    durationMinutes: s.durationMinutes,
    priceCents: s.priceCents,
    bufferAfterMinutes: s.bufferAfterMinutes,
    color: s.color,
    active: s.active,
  };
}

export function toStaffDto(s: Doc<StaffDoc>): StaffDto {
  return {
    id: s._id.toString(),
    name: s.name,
    color: s.color,
    serviceIds: s.serviceIds.map((id) => id.toString()),
    weeklyHours: s.weeklyHours.map((i) => ({ day: i.day, start: i.start, end: i.end })),
    timeOff: s.timeOff
      .map((t) => ({ id: t._id.toString(), startDate: t.startDate, endDate: t.endDate, reason: t.reason ?? '' }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    active: s.active,
  };
}

export type StaffLookup = Map<string, { name: string; color: string }>;

export function staffLookup(staff: Doc<StaffDoc>[]): StaffLookup {
  return new Map(staff.map((s) => [s._id.toString(), { name: s.name, color: s.color }]));
}

export function toBookingDto(b: Doc<BookingDoc>, staff: StaffLookup): BookingDto {
  const member = staff.get(b.staffId.toString());
  return {
    id: b._id.toString(),
    start: b.start.toISOString(),
    end: b.end.toISOString(),
    status: b.status,
    serviceId: b.serviceId.toString(),
    serviceName: b.serviceName,
    durationMinutes: b.durationMinutes,
    priceCents: b.priceCents,
    staffId: b.staffId.toString(),
    staffName: member?.name ?? 'Former staff member',
    staffColor: member?.color ?? '#6b7280',
    customer: {
      name: b.customer.name,
      email: b.customer.email,
      phone: b.customer.phone ?? '',
      note: b.customer.note ?? '',
    },
    source: b.source,
    createdAt: b.createdAt.toISOString(),
    cancelledAt: b.cancelledAt ? b.cancelledAt.toISOString() : null,
    cancelledBy: b.cancelledBy ?? null,
  };
}

export function toPublicBookingDto(b: Doc<BookingDoc>, staffName: string): PublicBookingDto {
  return {
    id: b._id.toString(),
    start: b.start.toISOString(),
    end: b.end.toISOString(),
    status: b.status,
    serviceName: b.serviceName,
    durationMinutes: b.durationMinutes,
    priceCents: b.priceCents,
    staffName,
    customerName: b.customer.name,
    customerEmail: b.customer.email,
  };
}
