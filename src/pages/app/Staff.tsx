import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { PALETTE } from '../../../shared/constants';
import { staffInputSchema, timeOffInputSchema } from '../../../shared/schemas';
import type { StaffDto, WeeklyInterval } from '../../../shared/types';
import { ColorPicker } from '../../components/forms/ColorPicker';
import { WeeklyHoursEditor, summarizeHours, timeLabel } from '../../components/forms/WeeklyHoursEditor';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, FormError, Input } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { ErrorBlock, LoadingBlock } from '../../components/ui/misc';
import { ApiError, api } from '../../lib/api';
import { formatPlainDate } from '../../lib/dates';
import { initials, todayInZone } from '../../lib/format';
import { keys, useBusiness, useServices, useStaff } from '../../lib/queries';

export default function Staff() {
  const business = useBusiness();
  const staff = useStaff();
  const services = useServices();
  const [editing, setEditing] = useState<StaffDto | 'new' | null>(null);
  const serviceName = new Map(services.data?.data.map((s) => [s.id, s.name]));

  return (
    <>
      <title>{`Staff | ${business.name}`}</title>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Staff</h1>
          <p className="mt-1 text-ink-muted">Who works when, what they offer, and their time off.</p>
        </div>
        <Button onClick={() => setEditing('new')}>Add staff member</Button>
      </div>
      {staff.isPending ? (
        <LoadingBlock />
      ) : staff.error ? (
        <ErrorBlock message={staff.error.message} onRetry={() => void staff.refetch()} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {staff.data.data.map((s) => (
            <li key={s.id} className="surface flex flex-col p-5">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full text-sm font-extrabold" style={{ backgroundColor: `color-mix(in srgb, ${s.color} 18%, white)`, boxShadow: `inset 0 0 0 2px ${s.color}` }} aria-hidden="true">
                  {initials(s.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{s.name}</p>
                  <p className="text-[0.8125rem] text-ink-muted">{summarizeHours(s.weeklyHours)}</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}>
                  Edit
                </Button>
              </div>
              <HoursTable hours={s.weeklyHours} />
              <p className="mt-3 text-[0.8125rem] text-ink-muted">
                <span className="font-semibold text-ink">Offers: </span>
                {s.serviceIds.map((id) => serviceName.get(id)).filter(Boolean).join(', ') || 'No services yet'}
              </p>
              {s.timeOff.length > 0 && (
                <p className="mt-2 text-[0.8125rem] text-ink-muted">
                  <span className="font-semibold text-ink">Time off: </span>
                  {s.timeOff.map((t) => rangeLabel(t.startDate, t.endDate) + (t.reason ? ` (${t.reason})` : '')).join('; ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <StaffDialog key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')} editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function rangeLabel(a: string, b: string) {
  const fmt = (d: string) => formatPlainDate(d, { month: 'short', day: 'numeric' });
  return a === b ? fmt(a) : `${fmt(a)} to ${fmt(b)}`;
}

function HoursTable({ hours }: { hours: WeeklyInterval[] }) {
  const short = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (
    <table className="mt-4 w-full text-[0.8125rem]">
      <caption className="sr-only">Weekly hours</caption>
      <tbody>
        {short.map((d, i) => {
          const h = hours.filter((x) => x.day === i + 1);
          return (
            <tr key={d} className="border-t border-line/70">
              <th scope="row" className="w-12 py-1 text-left font-semibold text-ink-muted">
                {d}
              </th>
              <td className={`py-1 tabular-nums ${h.length ? '' : 'text-ink-subtle'}`}>
                {h.length ? h.map((x) => `${timeLabel(x.start)} to ${timeLabel(x.end)}`).join(', ') : 'Off'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function StaffDialog({ editing, onClose }: { editing: StaffDto | 'new' | null; onClose: () => void }) {
  const business = useBusiness();
  const client = useQueryClient();
  const toast = useToast();
  const services = useServices();
  const existing = editing && editing !== 'new' ? editing : null;
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState(existing?.color ?? PALETTE[3].hex);
  const [serviceIds, setServiceIds] = useState<string[]>(existing?.serviceIds ?? services.data?.data.map((s) => s.id) ?? []);
  const [hours, setHours] = useState<WeeklyInterval[]>(existing?.weeklyHours ?? business.defaultWeeklyHours);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmRemove, setConfirmRemove] = useState(false);

  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: keys.staff }), client.invalidateQueries({ queryKey: ['calendar'] })]);

  const save = useMutation({
    mutationFn: (body: unknown) => (existing ? api(`/staff/${existing.id}`, { method: 'PATCH', body }) : api('/staff', { method: 'POST', body })),
    onSuccess: async () => {
      await refresh();
      toast(existing ? 'Staff member saved' : 'Staff member added');
      onClose();
    },
    onError: (err) => err instanceof ApiError && setErrors(err.fieldErrors()),
  });
  const remove = useMutation({
    mutationFn: () => api(`/staff/${existing!.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await refresh();
      toast('Staff member removed');
      onClose();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = { name, color, serviceIds, weeklyHours: hours };
    const result = staffInputSchema.safeParse(body);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    save.mutate(result.data);
  }

  return (
    <Dialog
      open={editing !== null}
      onClose={onClose}
      size="lg"
      title={existing ? `Edit ${existing.name}` : 'Add staff member'}
      footer={
        <>
          {existing && !confirmRemove && (
            <Button variant="quiet-danger" className="mr-auto" onClick={() => setConfirmRemove(true)}>
              Remove
            </Button>
          )}
          {confirmRemove && (
            <Button variant="danger" className="mr-auto" loading={remove.isPending} onClick={() => remove.mutate()}>
              Yes, remove {existing?.name.split(' ')[0]}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="staff-form" loading={save.isPending}>
            {existing ? 'Save changes' : 'Add staff member'}
          </Button>
        </>
      }
    >
      <form id="staff-form" noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError message={(save.error && !Object.keys(errors).length ? save.error.message : null) ?? remove.error?.message} />
        <Field label="Name" error={errors.name}>
          {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <ColorPicker value={color} onChange={setColor} error={errors.color} legend="Calendar colour" />
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Services they offer</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {services.data?.data.map((s) => (
              <label key={s.id} className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-line px-3 py-2.5 text-[0.9375rem] font-medium">
                <input
                  type="checkbox"
                  className="size-4.5 accent-juniper"
                  checked={serviceIds.includes(s.id)}
                  onChange={(e) => setServiceIds((ids) => (e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id)))}
                />
                {s.name}
              </label>
            ))}
          </div>
          {errors.serviceIds && <p className="mt-1.5 text-[0.8125rem] font-medium text-danger">{errors.serviceIds}</p>}
        </fieldset>
        <WeeklyHoursEditor idPrefix={`staff-${existing?.id ?? 'new'}`} value={hours} onChange={setHours} error={errors.weeklyHours} />
      </form>
      {existing && <TimeOffEditor staff={existing} timezone={business.timezone} onChanged={refresh} />}
    </Dialog>
  );
}

function TimeOffEditor({ staff, timezone, onChanged }: { staff: StaffDto; timezone: string; onChanged: () => Promise<unknown> }) {
  const today = todayInZone(timezone);
  const [list, setList] = useState(staff.timeOff);
  const [form, setForm] = useState({ startDate: today, endDate: today, reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const add = useMutation({
    mutationFn: () => api<{ staff: StaffDto }>(`/staff/${staff.id}/time-off`, { method: 'POST', body: form }),
    onSuccess: async (res) => {
      setList(res.staff.timeOff);
      setForm({ startDate: today, endDate: today, reason: '' });
      await onChanged();
    },
    onError: (err) => err instanceof ApiError && setErrors(err.fieldErrors()),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<{ staff: StaffDto }>(`/staff/${staff.id}/time-off/${id}`, { method: 'DELETE' }),
    onSuccess: async (res) => {
      setList(res.staff.timeOff);
      await onChanged();
    },
  });

  return (
    <section aria-labelledby="time-off-heading" className="mt-6 border-t border-line pt-5">
      <h3 id="time-off-heading" className="font-bold">
        Time off
      </h3>
      <p className="mb-3 text-[0.8125rem] text-ink-muted">Whole days, in {timezone.replace(/_/g, ' ')} time. Existing bookings are not cancelled.</p>
      {list.length > 0 && (
        <ul className="mb-4 divide-y divide-line rounded-[var(--radius-control)] border border-line">
          {list.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                <span className="font-semibold">{rangeLabel(t.startDate, t.endDate)}</span>
                {t.reason && <span className="text-ink-muted">, {t.reason}</span>}
              </span>
              <Button variant="quiet-danger" size="sm" loading={remove.isPending && remove.variables === t.id} onClick={() => remove.mutate(t.id)} aria-label={`Remove time off ${rangeLabel(t.startDate, t.endDate)}`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        className="grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const result = timeOffInputSchema.safeParse(form);
          if (!result.success) {
            setErrors(Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message])));
            return;
          }
          setErrors({});
          add.mutate();
        }}
      >
        <Field label="From" error={errors.startDate}>
          {(c) => <Input {...c} type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value, endDate: f.endDate < e.target.value ? e.target.value : f.endDate }))} />}
        </Field>
        <Field label="To" error={errors.endDate}>
          {(c) => <Input {...c} type="date" min={form.startDate} value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} />}
        </Field>
        <Field label="Reason" optional>
          {(c) => <Input {...c} value={form.reason} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />}
        </Field>
        <Button type="submit" variant="secondary" loading={add.isPending}>
          Add time off
        </Button>
      </form>
      <FormError message={add.error && !Object.keys(errors).length ? add.error.message : null} />
    </section>
  );
}
