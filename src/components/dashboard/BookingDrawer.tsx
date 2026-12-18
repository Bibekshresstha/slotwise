import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import type { BookingDto } from '../../../shared/types';
import { api } from '../../lib/api';
import { useNow } from '../../lib/hooks';
import { formatDay, formatDuration, formatMoney, formatTime } from '../../lib/format';
import { invalidateBookings } from '../../lib/queries';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { FormError } from '../ui/Field';
import { useToast } from '../ui/Toast';
import { StaffDot, StatusBadge } from '../ui/misc';

interface Props {
  booking: BookingDto | null;
  timezone: string;
  onClose: () => void;
}

const MESSAGES = { completed: 'Marked as completed', no_show: 'Marked as no-show', cancelled: 'Booking cancelled' } as const;

export function BookingDrawer({ booking, timezone, onClose }: Props) {
  const client = useQueryClient();
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const now = useNow(15_000);
  const update = useMutation({
    mutationFn: (status: 'completed' | 'no_show' | 'cancelled') =>
      api<{ booking: BookingDto }>(`/bookings/${booking!.id}`, { method: 'PATCH', body: { status } }),
    onSuccess: async (_res, status) => {
      await invalidateBookings(client);
      toast(MESSAGES[status]);
      setConfirmCancel(false);
      onClose();
    },
  });

  const close = () => {
    setConfirmCancel(false);
    update.reset();
    onClose();
  };

  if (!booking) return <Dialog open={false} onClose={close} title="" variant="drawer">{null}</Dialog>;
  const started = new Date(booking.start).getTime() <= now;
  const ended = new Date(booking.end).getTime() <= now;

  return (
    <Dialog
      open={Boolean(booking)}
      onClose={close}
      variant="drawer"
      title={booking.customer.name}
      description={`${booking.serviceName}, ${formatDay(booking.start, timezone, { weekday: 'short', month: 'short' })}`}
      footer={
        booking.status === 'cancelled' ? undefined : (
          <div className="flex w-full flex-wrap gap-2">
            {started && booking.status !== 'completed' && (
              <Button loading={update.isPending && update.variables === 'completed'} onClick={() => update.mutate('completed')}>
                Mark completed
              </Button>
            )}
            {started && booking.status !== 'no_show' && (
              <Button variant="secondary" loading={update.isPending && update.variables === 'no_show'} onClick={() => update.mutate('no_show')}>
                Mark no-show
              </Button>
            )}
            {booking.status === 'confirmed' && !ended && !confirmCancel && (
              <Button variant="quiet-danger" className="ml-auto" onClick={() => setConfirmCancel(true)}>
                Cancel booking
              </Button>
            )}
            {confirmCancel && (
              <div role="group" aria-label="Confirm cancellation" className="flex w-full flex-wrap items-center gap-2 rounded-[var(--radius-control)] bg-danger-tint p-3">
                <p className="mr-auto text-sm font-semibold text-danger">Cancel and release this time?</p>
                <Button variant="secondary" size="sm" onClick={() => setConfirmCancel(false)}>
                  Keep it
                </Button>
                <Button variant="danger" size="sm" loading={update.isPending} onClick={() => update.mutate('cancelled')}>
                  Yes, cancel
                </Button>
              </div>
            )}
          </div>
        )
      }
    >
      <FormError message={update.error?.message} />
      <div className="mb-5 mt-1 flex items-center gap-2">
        <StatusBadge status={booking.status} />
        {booking.source === 'public' && <span className="text-[0.8125rem] text-ink-muted">Booked online</span>}
      </div>
      <dl className="stagger-in flex flex-col gap-4 text-[0.9375rem]">
        <Row term="When">
          <span className="tabular-nums">
            {formatDay(booking.start, timezone)}
            <br />
            {formatTime(booking.start, timezone)} to {formatTime(booking.end, timezone)}
          </span>
        </Row>
        <Row term="Service">
          {booking.serviceName}, {formatDuration(booking.durationMinutes)}
        </Row>
        <Row term="Staff">
          <span className="inline-flex items-center gap-2">
            <StaffDot color={booking.staffColor} />
            {booking.staffName}
          </span>
        </Row>
        <Row term="Price">
          <span className="tabular-nums">{formatMoney(booking.priceCents)}</span>
        </Row>
        <Row term="Email">
          <a href={`mailto:${booking.customer.email}`} className="text-juniper underline-offset-2 hover:underline">
            {booking.customer.email}
          </a>
        </Row>
        {booking.customer.phone && (
          <Row term="Phone">
            <a href={`tel:${booking.customer.phone}`} className="tabular-nums text-juniper underline-offset-2 hover:underline">
              {booking.customer.phone}
            </a>
          </Row>
        )}
        {booking.customer.note && <Row term="Note">{booking.customer.note}</Row>}
        {booking.cancelledAt && (
          <Row term="Cancelled">
            {formatDay(booking.cancelledAt, timezone, { weekday: undefined })} by the {booking.cancelledBy ?? 'owner'}
          </Row>
        )}
      </dl>
      {booking.status === 'confirmed' && !started && (
        <p className="mt-6 text-[0.8125rem] text-ink-muted">Completed and no-show become available once the appointment starts.</p>
      )}
    </Dialog>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3">
      <dt className="text-ink-muted">{term}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}
