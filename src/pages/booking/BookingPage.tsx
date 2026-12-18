import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { customerSchema } from '../../../shared/schemas';
import type {
  AvailabilityResponse,
  CreatePublicBookingResponse,
  PublicBusinessResponse,
  PublicServiceDto,
  PublicStaffDto,
} from '../../../shared/types';
import { DatePicker } from '../../components/booking/DatePicker';
import { BusinessHeader, PublicShell } from '../../components/booking/PublicShell';
import { SlotGrid } from '../../components/booking/SlotGrid';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Field, FormError, Input, Textarea } from '../../components/ui/Field';
import { ErrorBlock, LoadingBlock, StaffDot } from '../../components/ui/misc';
import { ApiError, api } from '../../lib/api';
import { addDays, addMonths, daysInMonth, formatPlainDate, startOfMonth } from '../../lib/dates';
import { formatDateTime, formatDuration, formatMoney, formatTime, initials, todayInZone, zoneCity, zoneName } from '../../lib/format';
import { keys } from '../../lib/queries';

type Step = 'service' | 'staff' | 'time' | 'details' | 'review';
const STEPS: { id: Step; label: string }[] = [
  { id: 'service', label: 'Service' },
  { id: 'staff', label: 'Staff' },
  { id: 'time', label: 'Date and time' },
  { id: 'details', label: 'Your details' },
  { id: 'review', label: 'Confirm' },
];

interface Details {
  name: string;
  email: string;
  phone: string;
  note: string;
}
const EMPTY: Details = { name: '', email: '', phone: '', note: '' };

export default function BookingPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: keys.publicBusiness(slug),
    queryFn: () => api<PublicBusinessResponse>(`/public/${slug}`),
  });

  if (query.isPending) {
    return (
      <PublicShell>
        <title>Book online | Slotwise</title>
        <LoadingBlock label="Loading booking page" />
      </PublicShell>
    );
  }
  if (query.error) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <PublicShell>
        <title>Booking page not found | Slotwise</title>
        <h1 className="mb-4 text-2xl font-extrabold">{missing ? 'No booking page here' : 'Booking page unavailable'}</h1>
        <ErrorBlock message={query.error.message} onRetry={missing ? undefined : () => void query.refetch()} />
        <ButtonLink to="/" variant="secondary" className="mt-6">
          Go to Slotwise
        </ButtonLink>
      </PublicShell>
    );
  }
  return <BookingFlow slug={slug} data={query.data} />;
}

function BookingFlow({ slug, data }: { slug: string; data: PublicBusinessResponse }) {
  const { business, services, staff } = data;
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const storageKey = `slotwise:details:${slug}`;
  const [details, setDetails] = useState<Details>(() => {
    try {
      return { ...EMPTY, ...(JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') as Partial<Details>) };
    } catch {
      return EMPTY;
    }
  });

  const service = services.find((s) => s.id === params.get('service'));
  const staffParam = params.get('staff');
  const member: PublicStaffDto | 'any' | undefined = staffParam === 'any' ? 'any' : staff.find((s) => s.id === staffParam);
  const date = params.get('date');
  const start = params.get('time');

  let step = (STEPS.find((s) => s.id === params.get('step'))?.id ?? 'service') as Step;
  if (!service) step = 'service';
  else if (step !== 'service' && step !== 'staff' && !member) step = 'staff';
  else if ((step === 'details' || step === 'review') && !start) step = 'time';
  else if (step === 'review' && !customerSchema.safeParse(details).success) step = 'details';
  const stepIndex = STEPS.findIndex((s) => s.id === step);

  // Remember which way the visitor moved so the next step slides in from that side.
  // (Adjusting state during render is React's documented pattern for "previous value".)
  const [lastStep, setLastStep] = useState(stepIndex);
  const [direction, setDirection] = useState<'forward' | 'back' | null>(null);
  if (lastStep !== stepIndex) {
    setLastStep(stepIndex);
    setDirection(stepIndex > lastStep ? 'forward' : 'back');
  }

  function go(next: Step, patch: Record<string, string | null> = {}, replace = false) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    p.set('step', next);
    setParams(p, { replace });
  }

  // Move focus to the new step's heading so screen reader and keyboard users land in the right place.
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const staffFor = (s: PublicServiceDto) => staff.filter((m) => m.serviceIds.includes(s.id));
  const staffName = member === 'any' ? 'Any available' : member?.name;

  const book = useMutation({
    mutationFn: () =>
      api<CreatePublicBookingResponse>(`/public/${slug}/bookings`, {
        method: 'POST',
        body: { serviceId: service!.id, staffId: member === 'any' ? 'any' : member!.id, start, customer: details },
      }),
    onSuccess: (res) => {
      sessionStorage.removeItem(storageKey);
      void queryClient.invalidateQueries({ queryKey: ['availability', slug] });
      navigate(`/b/${slug}/booked/${res.manageToken}`, { replace: true });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['availability', slug] });
    },
  });

  return (
    <PublicShell kind={business.kind}>
      <title>{`Book at ${business.name} | Slotwise`}</title>
      <BusinessHeader name={business.name} location={business.location} description={business.description} />

      <nav aria-label="Booking steps" className="mb-5">
        <p className="mb-2 text-sm font-semibold text-ink-muted sm:hidden">
          Step {stepIndex + 1} of {STEPS.length}: {STEPS[stepIndex]!.label}
        </p>
        <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
          {STEPS.map((s, i) => (
            <li key={s.id} aria-current={i === stepIndex ? 'step' : undefined} className="min-w-0">
              <span className={`block h-1.5 rounded-full ${i < stepIndex ? 'bg-juniper' : i === stepIndex ? 'bg-amber' : 'bg-line'}`} aria-hidden="true" />
              <span className={`mt-2 hidden truncate text-[0.8125rem] font-semibold sm:block ${i === stepIndex ? 'text-ink' : 'text-ink-subtle'}`}>
                {i + 1}. {s.label}
              </span>
              <span className="sr-only sm:hidden">
                {s.label}
                {i < stepIndex ? ', done' : i === stepIndex ? ', current step' : ''}
              </span>
            </li>
          ))}
        </ol>
      </nav>

      {stepIndex > 0 && service && (
        <div className="mb-5 flex flex-wrap gap-2" aria-label="Your choices so far" role="group">
          <ChoiceChip label="Service" value={`${service.name}, ${formatDuration(service.durationMinutes)}`} onClick={() => go('service')} />
          {stepIndex > 1 && staffName && <ChoiceChip label="Staff" value={staffName} onClick={() => go('staff')} />}
          {stepIndex > 2 && start && (
            <ChoiceChip label="Time" value={formatDateTime(start, business.timezone, { weekday: 'short', month: 'short' })} onClick={() => go('time')} />
          )}
        </div>
      )}

      <section aria-labelledby="step-heading" className="surface overflow-hidden p-4 sm:p-6">
        <div key={step} className={direction === 'forward' ? 'step-forward' : direction === 'back' ? 'step-back' : undefined}>
        {step === 'service' && (
          <>
            <StepHeading ref={heading}>Choose a service</StepHeading>
            <ul className="flex flex-col gap-2.5">
              {services.map((s) => (
                <li key={s.id}>
                  <OptionButton
                    pressed={service?.id === s.id}
                    onClick={() => go('staff', { service: s.id, staff: null, date: null, time: null })}
                    title={s.name}
                    subtitle={s.description}
                    meta={
                      <>
                        <span className="block font-bold tabular-nums text-ink">{formatMoney(s.priceCents)}</span>
                        <span className="block text-[0.8125rem] tabular-nums text-ink-muted">{formatDuration(s.durationMinutes)}</span>
                      </>
                    }
                    lead={<StaffDot color={s.color} className="size-3" />}
                  />
                </li>
              ))}
            </ul>
            {services.length === 0 && <p className="text-ink-muted">This business has no services to book online yet.</p>}
          </>
        )}

        {step === 'staff' && service && (
          <>
            <StepHeading ref={heading}>Who would you like?</StepHeading>
            <ul className="flex flex-col gap-2.5">
              <li>
                <OptionButton
                  pressed={member === 'any'}
                  onClick={() => go('time', { staff: 'any', date: null, time: null })}
                  title="Any available"
                  subtitle="Shows the most times. We'll pick whoever is free."
                  lead={
                    <span className="grid size-10 place-items-center rounded-full bg-amber-tint text-[#7a4a05]" aria-hidden="true">
                      <svg viewBox="0 0 20 20" className="size-5">
                        <circle cx="7" cy="8" r="2.6" fill="currentColor" />
                        <circle cx="13.5" cy="8" r="2.6" fill="currentColor" opacity=".55" />
                        <path d="M2.5 16c.6-2.6 2.4-4 4.5-4s3.9 1.4 4.5 4M9.5 16c.5-2.3 2-3.6 4-3.6s3.5 1.3 4 3.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    </span>
                  }
                />
              </li>
              {staffFor(service).map((m) => (
                <li key={m.id}>
                  <OptionButton
                    pressed={member !== 'any' && member?.id === m.id}
                    onClick={() => go('time', { staff: m.id, date: null, time: null })}
                    title={m.name}
                    lead={
                      <span className="grid size-10 place-items-center rounded-full text-sm font-bold text-ink" style={{ backgroundColor: `${m.color}2e`, boxShadow: `inset 0 0 0 2px ${m.color}` }} aria-hidden="true">
                        {initials(m.name)}
                      </span>
                    }
                  />
                </li>
              ))}
            </ul>
          </>
        )}

        {step === 'time' && service && member && (
          <TimeStep
            heading={heading}
            slug={slug}
            timezone={business.timezone}
            windowDays={business.bookingWindowDays}
            serviceId={service.id}
            staffId={member === 'any' ? 'any' : member.id}
            date={date}
            start={start}
            onDate={(d, replace) => go('time', { date: d, time: null }, replace)}
            onTime={(t) => go('details', { time: t })}
          />
        )}

        {step === 'details' && (
          <DetailsStep
            heading={heading}
            initial={details}
            onSubmit={(d) => {
              setDetails(d);
              sessionStorage.setItem(storageKey, JSON.stringify(d));
              go('review');
            }}
          />
        )}

        {step === 'review' && service && member && start && (
          <>
            <StepHeading ref={heading}>Check and confirm</StepHeading>
            <dl className="divide-y divide-line rounded-[var(--radius-control)] border border-line">
              <SummaryRow term="Service" value={`${service.name}, ${formatDuration(service.durationMinutes)}`} />
              <SummaryRow term="With" value={member === 'any' ? 'Any available (assigned when you confirm)' : member.name} />
              <SummaryRow
                term="When"
                value={
                  <>
                    <span className="tabular-nums">{formatDateTime(start, business.timezone)}</span>
                    <span className="block text-[0.8125rem] font-normal text-ink-muted">{zoneName(business.timezone)} ({zoneCity(business.timezone)})</span>
                    <VisitorTime start={start} timezone={business.timezone} />
                  </>
                }
              />
              <SummaryRow term="Price" value={<span className="tabular-nums">{formatMoney(service.priceCents)}, paid at the appointment</span>} />
              <SummaryRow
                term="Your details"
                value={
                  <>
                    {details.name}
                    <span className="block font-normal text-ink-muted">{details.email}</span>
                    <span className="block font-normal tabular-nums text-ink-muted">{details.phone}</span>
                    {details.note && <span className="mt-1 block font-normal text-ink-muted">“{details.note}”</span>}
                  </>
                }
                action={<button type="button" className="text-sm font-semibold text-juniper underline-offset-2 hover:underline" onClick={() => go('details')}>Edit</button>}
              />
            </dl>
            <p className="mt-4 text-[0.8125rem] text-ink-muted">
              You can cancel or reschedule online up to {business.cancellationCutoffHours} hours before your appointment.
            </p>
            {book.error && (
              <div className="mt-4">
                {book.error instanceof ApiError && book.error.status === 409 ? (
                  <div role="alert" className="flex flex-col items-start gap-3 rounded-[var(--radius-control)] border border-amber bg-amber-tint p-4">
                    <p className="font-semibold text-ink">{book.error.message}</p>
                    <Button variant="secondary" size="sm" onClick={() => go('time', { time: null })}>
                      Choose another time
                    </Button>
                  </div>
                ) : (
                  <FormError message={book.error.message} />
                )}
              </div>
            )}
            <Button size="lg" className="mt-5 w-full sm:w-auto" loading={book.isPending} onClick={() => book.mutate()}>
              Confirm booking
            </Button>
          </>
        )}
        </div>
      </section>

      {stepIndex > 0 && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink"
        >
          <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
            <path d="M12.5 4.5L7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Back
        </button>
      )}
    </PublicShell>
  );
}

function StepHeading({ children, ref }: { children: ReactNode; ref: Ref<HTMLHeadingElement> }) {
  return (
    <h2 id="step-heading" ref={ref} tabIndex={-1} className="mb-4 text-xl font-extrabold tracking-tight outline-none sm:text-2xl">
      {children}
    </h2>
  );
}

function OptionButton(props: { pressed: boolean; onClick: () => void; title: string; subtitle?: string; meta?: ReactNode; lead?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={`flex min-h-16 w-full items-center gap-3.5 rounded-[var(--radius-control)] border px-4 py-3.5 text-left transition-colors ${
        props.pressed ? 'border-juniper bg-juniper-tint' : 'border-line-strong bg-surface hover:border-juniper hover:bg-canvas'
      }`}
    >
      {props.lead}
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{props.title}</span>
        {props.subtitle && <span className="mt-0.5 block text-[0.8125rem] text-ink-muted">{props.subtitle}</span>}
      </span>
      {props.meta && <span className="shrink-0 text-right">{props.meta}</span>}
      <svg viewBox="0 0 20 20" className="size-4 shrink-0 text-ink-subtle" aria-hidden="true">
        <path d="M7.5 4.5L13 10l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  );
}

function ChoiceChip({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1.5 text-[0.8125rem] hover:border-juniper"
    >
      <span className="text-ink-subtle">{label}:</span>
      <span className="truncate font-semibold">{value}</span>
      <span className="sr-only">, change</span>
    </button>
  );
}

function SummaryRow({ term, value, action }: { term: string; value: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3 sm:gap-4">
      <dt className="w-20 shrink-0 text-sm text-ink-muted sm:w-28">{term}</dt>
      <dd className="min-w-0 flex-1 text-[0.9375rem] font-semibold [overflow-wrap:anywhere]">{value}</dd>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function VisitorTime({ start, timezone }: { start: string; timezone: string }) {
  const visitorZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!visitorZone || visitorZone === timezone || formatTime(start, visitorZone) === formatTime(start, timezone)) return null;
  return (
    <span className="mt-0.5 block text-[0.8125rem] font-normal text-ink-muted">
      That is {formatDateTime(start, visitorZone, { weekday: 'short', month: 'short' })} where you are.
    </span>
  );
}

function TimeStep(props: {
  heading: Ref<HTMLHeadingElement>;
  slug: string;
  timezone: string;
  windowDays: number;
  serviceId: string;
  staffId: string;
  date: string | null;
  start: string | null;
  onDate: (date: string, replace?: boolean) => void;
  onTime: (start: string) => void;
}) {
  const { heading, slug, timezone, windowDays, serviceId, staffId, date, start, onDate, onTime } = props;
  const today = todayInZone(timezone);
  const maxDate = addDays(today, windowDays - 1);
  const [month, setMonth] = useState(() => startOfMonth(date ?? today));
  const from = month < today ? today : month;
  const monthEnd = addDays(month, daysInMonth(month) - 1);
  const to = monthEnd > maxDate ? maxDate : monthEnd;

  const availability = useQuery({
    queryKey: keys.availability(slug, serviceId, staffId, from, to),
    queryFn: () => api<AvailabilityResponse>(`/public/${slug}/availability`, { query: { serviceId, staffId, from, to } }),
    enabled: from <= to,
    staleTime: 15_000,
  });
  const days = availability.data?.days ?? [];
  const counts = new Map(days.map((d) => [d.date, d.slots.length]));
  const firstOpen = days.find((d) => d.slots.length > 0)?.date;

  // Pick the first open day automatically so times show straight away.
  useEffect(() => {
    if (!date && firstOpen) onDate(firstOpen, true);
  }, [date, firstOpen, onDate]);

  const slots = days.find((d) => d.date === date)?.slots ?? [];
  const dateLabel = date ? formatPlainDate(date, { weekday: 'long', month: 'long', day: 'numeric' }) : '';
  const slotsHeading = useRef<HTMLHeadingElement>(null);
  const monthHasNone = availability.isSuccess && !firstOpen;

  return (
    <>
      <StepHeading ref={heading}>Pick a date and time</StepHeading>
      <p className="-mt-2 mb-5 text-sm text-ink-muted">
        Times are in {zoneName(timezone)} ({zoneCity(timezone)}).
      </p>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-8">
        <DatePicker
          month={month}
          onMonthChange={setMonth}
          selected={date}
          onSelect={(d) => {
            onDate(d);
            requestAnimationFrame(() => slotsHeading.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
          }}
          counts={counts}
          minDate={today}
          maxDate={maxDate}
          loading={availability.isFetching}
        />
        <div aria-live="polite">
          <h3 ref={slotsHeading} className="mb-3 scroll-mt-4 text-base font-bold">
            {date ? dateLabel : 'Times'}
          </h3>
          {availability.isPending ? (
            <LoadingBlock label="Finding open times" />
          ) : availability.error ? (
            <ErrorBlock message={availability.error.message} onRetry={() => void availability.refetch()} />
          ) : monthHasNone ? (
            <div className="rounded-[var(--radius-control)] bg-canvas p-4 text-sm text-ink-muted">
              <p>No open times left in {formatPlainDate(month, { month: 'long' })}.</p>
              {addMonths(month, 1) <= maxDate && (
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => setMonth(addMonths(month, 1))}>
                  Show {formatPlainDate(addMonths(month, 1), { month: 'long' })}
                </Button>
              )}
            </div>
          ) : date && slots.length > 0 ? (
            <SlotGrid key={date} slots={slots} timezone={timezone} selected={start} onSelect={onTime} dateLabel={dateLabel} />
          ) : (
            <p className="rounded-[var(--radius-control)] bg-canvas p-4 text-sm text-ink-muted">
              {date ? 'No open times on this day. Pick another date.' : 'Pick a date to see open times.'}
            </p>
          )}
        </div>
      </div>
    </>
  );
}

function DetailsStep({ heading, initial, onSubmit }: { heading: Ref<HTMLHeadingElement>; initial: Details; onSubmit: (d: Details) => void }) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const form = useRef<HTMLFormElement>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const result = customerSchema.safeParse(values);
    if (!result.success) {
      const next: Partial<Record<keyof Details, string>> = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof Details;
        next[key] ??= issue.message;
      }
      setErrors(next);
      const firstKey = (['name', 'email', 'phone', 'note'] as const).find((k) => next[k]);
      form.current?.querySelector<HTMLElement>(`[name="${firstKey}"]`)?.focus();
      return;
    }
    setErrors({});
    onSubmit({ ...values, ...result.data, note: result.data.note ?? '' });
  }

  const bind = (key: keyof Details) => ({
    name: key,
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
  });

  return (
    <>
      <StepHeading ref={heading}>Your details</StepHeading>
      <form ref={form} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Full name" error={errors.name}>
          {(c) => <Input {...c} {...bind('name')} autoComplete="name" />}
        </Field>
        <Field label="Email" hint="Used only for this booking." error={errors.email}>
          {(c) => <Input {...c} {...bind('email')} type="email" autoComplete="email" inputMode="email" />}
        </Field>
        <Field label="Phone" hint="In case the studio needs to reach you." error={errors.phone}>
          {(c) => <Input {...c} {...bind('phone')} type="tel" autoComplete="tel" inputMode="tel" />}
        </Field>
        <Field label="Anything we should know?" optional error={errors.note}>
          {(c) => <Textarea {...c} {...bind('note')} rows={3} maxLength={500} />}
        </Field>
        <Button type="submit" size="lg" className="mt-1 w-full sm:w-auto sm:self-start">
          Review booking
        </Button>
      </form>
    </>
  );
}
