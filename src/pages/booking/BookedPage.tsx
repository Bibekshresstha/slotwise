import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { googleCalendarUrl } from '../../../shared/calendar-links';
import type { ManageBookingResponse } from '../../../shared/types';
import { AppointmentCard } from '../../components/booking/AppointmentCard';
import { BusinessHeader, PublicShell } from '../../components/booking/PublicShell';
import { Button, buttonClass } from '../../components/ui/Button';
import { ErrorBlock, LoadingBlock } from '../../components/ui/misc';
import { api } from '../../lib/api';
import { keys } from '../../lib/queries';

export default function BookedPage() {
  const { slug = '', token = '' } = useParams();
  const query = useQuery({ queryKey: keys.manage(token), queryFn: () => api<ManageBookingResponse>(`/manage/${token}`) });
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (query.data) heading.current?.focus();
  }, [query.data]);

  if (query.isPending) return <PublicShell><LoadingBlock label="Loading your booking" /></PublicShell>;
  if (query.error) return <PublicShell><ErrorBlock message={query.error.message} /></PublicShell>;

  const { booking, business } = query.data;
  const manageUrl = `${window.location.origin}/manage/${token}`;
  const firstName = booking.customerName.split(' ')[0];
  const gcal = googleCalendarUrl({
    title: `${booking.serviceName} at ${business.name}`,
    start: new Date(booking.start),
    end: new Date(booking.end),
    details: `With ${booking.staffName}. Manage or cancel: ${manageUrl}`,
    location: business.location,
  });

  return (
    <PublicShell kind={business.kind}>
      <title>{`Booked at ${business.name} | Slotwise`}</title>
      <BusinessHeader name={business.name} location={business.location} />
      <div className="mb-6 flex items-center gap-4">
        <span className="check-pop grid size-12 shrink-0 place-items-center rounded-full bg-juniper text-white" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="size-6">
            <path className="check-draw" pathLength={24} d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div>
          <h2 ref={heading} tabIndex={-1} className="text-2xl font-extrabold tracking-tight outline-none sm:text-[1.75rem]">
            You're booked, {firstName}.
          </h2>
          <p className="text-[0.9375rem] text-ink-muted">Your appointment is confirmed. Save it to your calendar below.</p>
        </div>
      </div>

      <AppointmentCard data={query.data} drop>
        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4">
          <a className={buttonClass('primary')} href={`/api/manage/${token}/calendar.ics`} download="appointment.ics">
            Add to Apple or Outlook calendar
          </a>
          <a className={buttonClass('secondary')} href={gcal} target="_blank" rel="noreferrer noopener">
            Add to Google Calendar
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </AppointmentCard>

      <section aria-labelledby="manage-heading" className="mt-6 rounded-[var(--radius-surface)] border border-dashed border-line-strong p-5">
        <h3 id="manage-heading" className="font-bold">
          Need to change it?
        </h3>
        <p className="mt-1 text-sm text-ink-muted">
          Keep this private link. It lets you cancel or reschedule up to {business.cancellationCutoffHours} hours before the appointment.
          This demo does not send emails.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Link to={`/manage/${token}`} className="min-w-0 truncate rounded-[var(--radius-control)] bg-canvas px-3 py-2.5 font-mono text-[0.8125rem] text-juniper underline-offset-2 hover:underline">
            {manageUrl}
          </Link>
          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              void navigator.clipboard?.writeText(manageUrl).then(() => setCopied(true));
            }}
          >
            {copied ? 'Link copied' : 'Copy link'}
          </Button>
        </div>
        <Link to={`/manage/${token}`} className={buttonClass('ghost', 'sm', 'mt-3 -ml-3 text-juniper')}>
          Manage booking
        </Link>
      </section>
      <p className="mt-8 text-center text-sm text-ink-muted">
        <Link to={`/b/${slug}`} className="font-semibold text-juniper underline-offset-2 hover:underline">
          Book another appointment
        </Link>
      </p>
    </PublicShell>
  );
}
