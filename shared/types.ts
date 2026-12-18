import type { BookingStatus } from './constants.js';

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: ApiErrorDetail[] };
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  pagination: Pagination;
}

export interface WeeklyInterval {
  day: number; // ISO weekday, 1 = Monday
  start: string; // "HH:MM"
  end: string;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  isSandbox: boolean;
}

export type BusinessKind = 'standard' | 'demo' | 'sandbox';

export interface BusinessDto {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  description: string;
  location: string;
  bookingWindowDays: number;
  minNoticeMinutes: number;
  cancellationCutoffHours: number;
  slotIntervalMinutes: number;
  defaultWeeklyHours: WeeklyInterval[];
  kind: BusinessKind;
  expiresAt: string | null;
}

export interface MeResponse {
  user: UserDto;
  business: BusinessDto | null;
}

export interface ServiceDto {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
  bufferAfterMinutes: number;
  color: string;
  active: boolean;
}

export interface TimeOffDto {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface StaffDto {
  id: string;
  name: string;
  color: string;
  serviceIds: string[];
  weeklyHours: WeeklyInterval[];
  timeOff: TimeOffDto[];
  active: boolean;
}

export interface BookingDto {
  id: string;
  start: string;
  end: string;
  status: BookingStatus;
  serviceId: string;
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  staffId: string;
  staffName: string;
  staffColor: string;
  customer: { name: string; email: string; phone: string; note: string };
  source: 'public' | 'owner' | 'seed';
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: 'customer' | 'owner' | null;
}

export interface WeeklyCount {
  weekStart: string;
  count: number;
}

export interface DashboardSummary {
  timezone: string;
  today: { date: string; bookings: BookingDto[] };
  stats: {
    weekStart: string;
    weekBookings: number;
    prevWeekBookings: number;
    weekRevenueCents: number;
    noShowRate: number | null;
    noShowSample: number;
    upcomingCount: number;
  };
  weekly: WeeklyCount[];
}

export interface CalendarResponse {
  timezone: string;
  start: string;
  days: number;
  bookings: BookingDto[];
  staff: StaffDto[];
}

export interface PublicServiceDto {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
  color: string;
}

export interface PublicStaffDto {
  id: string;
  name: string;
  color: string;
  serviceIds: string[];
}

export interface PublicBusinessResponse {
  business: {
    name: string;
    slug: string;
    timezone: string;
    description: string;
    location: string;
    bookingWindowDays: number;
    minNoticeMinutes: number;
    cancellationCutoffHours: number;
    kind: BusinessKind;
  };
  services: PublicServiceDto[];
  staff: PublicStaffDto[];
}

export interface AvailabilityResponse {
  timezone: string;
  from: string;
  to: string;
  days: { date: string; slots: { start: string }[] }[];
}

export interface PublicBookingDto {
  id: string;
  start: string;
  end: string;
  status: BookingStatus;
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  staffName: string;
  customerName: string;
  customerEmail: string;
}

export interface CreatePublicBookingResponse {
  booking: PublicBookingDto;
  manageToken: string;
}

export interface ManageBookingResponse {
  booking: PublicBookingDto & { serviceId: string; staffId: string };
  business: {
    name: string;
    slug: string;
    timezone: string;
    location: string;
    cancellationCutoffHours: number;
    bookingWindowDays: number;
    kind: BusinessKind;
  };
  canChange: boolean;
  changeDeadline: string;
}
