import mongoose, { type Model, Schema, type Types } from 'mongoose';
import { BOOKING_STATUSES, type BookingStatus } from '../../shared/constants.js';
import type { BusinessKind, WeeklyInterval } from '../../shared/types.js';

function defineModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}

/** Documents with a Date in `expiresAt` are removed by MongoDB's TTL monitor; null means keep. */
function addTtl(schema: Schema) {
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

const weeklyIntervalSchema = new Schema<WeeklyInterval>(
  {
    day: { type: Number, required: true, min: 1, max: 7 },
    start: { type: String, required: true },
    end: { type: String, required: true },
  },
  { _id: false },
);

// ---------- users ----------

export interface UserDoc {
  _id: Types.ObjectId;
  email: string;
  name: string;
  passwordHash: string | null;
  isSandbox: boolean;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, default: null },
    isSandbox: { type: Boolean, default: false },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
addTtl(userSchema);
export const User = defineModel('User', userSchema);

// ---------- businesses ----------

export interface BusinessDoc {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId | null;
  name: string;
  slug: string;
  timezone: string;
  description: string;
  location: string;
  currency: string;
  bookingWindowDays: number;
  minNoticeMinutes: number;
  cancellationCutoffHours: number;
  slotIntervalMinutes: number;
  defaultWeeklyHours: WeeklyInterval[];
  kind: BusinessKind;
  seededAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<BusinessDoc>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    timezone: { type: String, required: true },
    description: { type: String, default: '' },
    location: { type: String, default: '' },
    currency: { type: String, default: 'USD' },
    bookingWindowDays: { type: Number, default: 30 },
    minNoticeMinutes: { type: Number, default: 120 },
    cancellationCutoffHours: { type: Number, default: 24 },
    slotIntervalMinutes: { type: Number, default: 15 },
    defaultWeeklyHours: { type: [weeklyIntervalSchema], default: [] },
    kind: { type: String, enum: ['standard', 'demo', 'sandbox'], default: 'standard' },
    seededAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
// One business per owner (the shared demo has no owner).
businessSchema.index({ ownerId: 1 }, { unique: true, partialFilterExpression: { ownerId: { $type: 'objectId' } } });
addTtl(businessSchema);
export const Business = defineModel('Business', businessSchema);

// ---------- services ----------

export interface ServiceDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
  bufferAfterMinutes: number;
  color: string;
  active: boolean;
  archived: boolean;
  position: number;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const serviceSchema = new Schema<ServiceDoc>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    durationMinutes: { type: Number, required: true },
    priceCents: { type: Number, required: true },
    bufferAfterMinutes: { type: Number, default: 0 },
    color: { type: String, required: true },
    active: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
    position: { type: Number, default: 0 },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
serviceSchema.index({ businessId: 1, archived: 1, position: 1 });
addTtl(serviceSchema);
export const Service = defineModel('Service', serviceSchema);

// ---------- staff ----------

export interface TimeOffDoc {
  _id: Types.ObjectId;
  startDate: string;
  endDate: string;
  start: Date;
  end: Date;
  reason: string;
}

export interface StaffDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  color: string;
  serviceIds: Types.ObjectId[];
  weeklyHours: WeeklyInterval[];
  timeOff: TimeOffDoc[];
  active: boolean;
  archived: boolean;
  position: number;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const timeOffSchema = new Schema<TimeOffDoc>({
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  start: { type: Date, required: true },
  end: { type: Date, required: true },
  reason: { type: String, default: '' },
});

const staffSchema = new Schema<StaffDoc>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    color: { type: String, required: true },
    serviceIds: { type: [Schema.Types.ObjectId], ref: 'Service', default: [] },
    weeklyHours: { type: [weeklyIntervalSchema], default: [] },
    timeOff: { type: [timeOffSchema], default: [] },
    active: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
    position: { type: Number, default: 0 },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
staffSchema.index({ businessId: 1, archived: 1, position: 1 });
addTtl(staffSchema);
export const Staff = defineModel('Staff', staffSchema);

// ---------- bookings ----------

export interface BookingDoc {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  serviceId: Types.ObjectId;
  staffId: Types.ObjectId;
  start: Date;
  end: Date;
  /** end + the service buffer: the staff member is busy until then. */
  blockedUntil: Date;
  status: BookingStatus;
  serviceName: string;
  durationMinutes: number;
  priceCents: number;
  customer: { name: string; email: string; phone: string; note: string };
  manageTokenHash: string | null;
  source: 'public' | 'owner' | 'seed';
  rescheduleCount: number;
  cancelledAt: Date | null;
  cancelledBy: 'customer' | 'owner' | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<BookingDoc>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    blockedUntil: { type: Date, required: true },
    status: { type: String, enum: BOOKING_STATUSES, default: 'confirmed' },
    serviceName: { type: String, required: true },
    durationMinutes: { type: Number, required: true },
    priceCents: { type: Number, required: true },
    customer: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, default: '' },
      note: { type: String, default: '' },
    },
    manageTokenHash: { type: String, default: null },
    source: { type: String, enum: ['public', 'owner', 'seed'], default: 'public' },
    rescheduleCount: { type: Number, default: 0 },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, enum: ['customer', 'owner', null], default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
bookingSchema.index({ businessId: 1, start: 1 });
bookingSchema.index({ businessId: 1, status: 1, start: 1 });
bookingSchema.index({ staffId: 1, start: 1 });
bookingSchema.index(
  { manageTokenHash: 1 },
  { unique: true, partialFilterExpression: { manageTokenHash: { $type: 'string' } } },
);
addTtl(bookingSchema);
export const Booking = defineModel('Booking', bookingSchema);

// ---------- slot locks (the double-booking guarantee) ----------

export interface SlotLockDoc {
  _id: Types.ObjectId;
  staffId: Types.ObjectId;
  /** Index of a 5-minute unit of real time: floor(epochMs / 300000). */
  unit: number;
  bookingId: Types.ObjectId;
  businessId: Types.ObjectId;
  expiresAt: Date;
}

const slotLockSchema = new Schema<SlotLockDoc>({
  staffId: { type: Schema.Types.ObjectId, required: true },
  unit: { type: Number, required: true },
  bookingId: { type: Schema.Types.ObjectId, required: true },
  businessId: { type: Schema.Types.ObjectId, required: true },
  expiresAt: { type: Date, required: true },
});
slotLockSchema.index({ staffId: 1, unit: 1 }, { unique: true });
slotLockSchema.index({ bookingId: 1 });
addTtl(slotLockSchema);
export const SlotLock = defineModel('SlotLock', slotLockSchema);

// ---------- rate limits ----------

export interface RateLimitDoc {
  _id: Types.ObjectId;
  key: string;
  count: number;
  expiresAt: Date;
}

const rateLimitSchema = new Schema<RateLimitDoc>({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
addTtl(rateLimitSchema);
export const RateLimit = defineModel('RateLimit', rateLimitSchema);

export const allModels = [User, Business, Service, Staff, Booking, SlotLock, RateLimit] as const;
