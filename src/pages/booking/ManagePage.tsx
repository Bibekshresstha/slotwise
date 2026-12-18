import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { AvailabilityResponse, ManageBookingResponse } from '../../../shared/types';
import { AppointmentCard } from '../../components/booking/AppointmentCard';
import { DatePicker } from '../../components/booking/DatePicker';
import { BusinessHeader, PublicShell } from '../../components/booking/PublicShell';
import { SlotGrid } from '../../components/booking/SlotGrid';
import { Button, buttonClass } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { FormError } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { ErrorBlock, LoadingBlock } from '../../components/ui/misc';
import { ApiError, api } from '../../lib/api';
import { addDays, daysInMonth, formatPlainDate, startOfMonth } from '../../lib/dates';
import { formatDateTime, todayInZone, zoneCity, zoneName } from '../../lib/format';
import { keys } from '../../lib/queries';

export default function ManagePage() {
  const { token = '' } = useParams();
  const client = useQueryClient();
  const toast = useToast();
  const query = useQuery({ queryKey: keys.manage(token), queryFn: () => api<ManageBookingResponse>(`/manage/${token}`) });
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  const cancel = useMutation({
    mutationFn: () => api<ManageBookingResponse>(`/manage/${token}/cancel`, { method: 'POST' }),
    onSuccess: (data) => {
      client.setQueryData(keys.manage(token), data);
      setConfirmCancel(false);
      toast('Booking cancelled');
    },
  });

  if (query.isPending) return <PublicShell><LoadingBlock label="Loading your booking" /></PublicShell>;
  if (query.error) {
    return (
      <PublicShell>
        <title>Booking not found | Slotwise</title>
        <h1 className="mb-4 text-2xl font-extrabold">We could not find that booking</h1>
        <ErrorBlock message={query.error.message} />
      </PublicShell>
    );
  }

  const data = query.data;
  const { booking, business } = data;
  const cancelled = booking.status === 'cancelled';

  return (
    <PublicShell kind={business.kind}>
      <title>{`Your booking at ${business.name} | Slotwise`}</title>
      <BusinessHeader name={business.name} location={business.location} />
      <h2 className="mb-4 text-xl font-extrabold tracking-tight sm:text-2xl">{cancelled ? 'This booking is cancelled' : 'Your booking'}</h2>
      <AppointmentCard data={data}>
        {!cancelled && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-4">
            {data.canChange ? (
              <>
                <Button variant="secondary" onClick={() => setRescheduling((r) => !r)} aria-expanded={rescheduling} aria-controls="reschedule-panel">
                  {rescheduling ? 'Keep current time' : 'Reschedule'}
                </Button>
                <Button variant="quiet-danger" onClick={() => setConfirmCancel(true)}>
                  Cancel booking
                </Button>
                <a className={buttonClass('ghost', 'md', 'sm:ml-auto')} href={`/api/manage/${token}/calendar.ics`} download="appointment.ics">
                  Download .ics
                </a>
              </>
            ) : (
              <p className="text-sm text-ink-muted">
                Online changes closed {formatDateTime(data.changeDeadline, business.timezone)} ({business.cancellationCutoffHours} hours before the
                appointment). Contact {business.name} to change it.
              </p>
            )}
          </div>
        )}
      </AppointmentCard>

      {cancelled && (
        <p className="mt-5">
          <Link to={`/b/${business.slug}`} className={buttonClass('primary')}>
            Book a new time
          </Link>
        </p>
      )}

      {rescheduling && !cancelled && (
        <div id="reschedule-panel">
          <Reschedule token={token} data={data} onDone={() => setRescheduling(false)} />
        </div>
      )}

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel this booking?"
        description={`${booking.serviceName} on ${formatDateTime(booking.start, business.timezone)}. The time will be released for someone else.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
              Keep booking
            </Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              Cancel booking
            </Button>
          </>
        }
      >
        <FormError message={cancel.error?.message} />
        <p className="text-sm text-ink-muted">You can book a new time afterwards.</p>
      </Dialog>
    </PublicShell>
  );
}

function Reschedule({ token, data, onDone }: { token: string; data: ManageBookingResponse; onDone: () => void }) {
  const { business } = data;
  const client = useQueryClient();
  const toast = useToast();
  const tz = business.timezone;
  const today = todayInZone(tz);
  const maxDate = addDays(today, business.bookingWindowDays - 1);
  const [month, setMonth] = useState(startOfMonth(today));
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const from = month < today ? today : month;
  const monthEnd = addDays(month, daysInMonth(month) - 1);
  const to = monthEnd > maxDate ? maxDate : monthEnd;

  const availability = useQuery({
    queryKey: ['manage-availability', token, from, to],
    queryFn: () => api<AvailabilityResponse>(`/manage/${token}/availability`, { query: { from, to } }),
  });
  const days = availability.data?.days ?? [];
  const counts = new Map(days.map((d) => [d.date, d.slots.length]));

  const move = useMutation({
    mutationFn: () => api<ManageBookingResponse>(`/manage/${token}/reschedule`, { method: 'POST', body: { start } }),
    onSuccess: (res) => {
      client.setQueryData(keys.manage(token), res);
      void client.invalidateQueries({ queryKey: ['manage-availability', token] });
      toast('Booking moved');
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) void availability.refetch();
    },
  });

  return (
    <section aria-labelledby="reschedule-heading" className="surface mt-5 p-4 sm:p-6">
      <h3 id="reschedule-heading" ref={heading} className="text-lg font-extrabold">
        Choose a new time
      </h3>
      <p className="mb-5 text-sm text-ink-muted">
        Same service and staff member. Times are in {zoneName(tz)} ({zoneCity(tz)}).
      </p>
      <div className="grid gap-6 md:grid-cols-2">
        <DatePicker
          month={month}
          onMonthChange={setMonth}
          selected={date}
          onSelect={(d) => {
            setDate(d);
            setStart(null);
          }}
          counts={counts}
          minDate={today}
          maxDate={maxDate}
          loading={availability.isFetching}
          label="Choose a new date"
        />
        <div aria-live="polite">
          {availability.isPending ? (
            <LoadingBlock label="Finding open times" />
          ) : date ? (
            (days.find((d) => d.date === date)?.slots.length ?? 0) > 0 ? (
              <SlotGrid
                slots={days.find((d) => d.date === date)!.slots}
                timezone={tz}
                selected={start}
                onSelect={setStart}
                dateLabel={formatPlainDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
              />
            ) : (
              <p className="rounded-[var(--radius-control)] bg-canvas p-4 text-sm text-ink-muted">No open times on this day.</p>
            )
          ) : (
            <p className="rounded-[var(--radius-control)] bg-canvas p-4 text-sm text-ink-muted">Pick a date to see open times.</p>
          )}
        </div>
      </div>
      <FormError message={move.error?.message} />
      <div className="mt-5 flex flex-wrap gap-2">
        <Button disabled={!start} loading={move.isPending} onClick={() => move.mutate()}>
          {start ? `Move to ${formatDateTime(start, tz, { weekday: 'short', month: 'short' })}` : 'Pick a new time'}
        </Button>
      </div>
    </section>
  );
}
