import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { PALETTE } from '../../../shared/constants';
import { serviceInputSchema } from '../../../shared/schemas';
import type { ServiceDto } from '../../../shared/types';
import { ColorPicker } from '../../components/forms/ColorPicker';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, FormError, Input, Select, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorBlock, LoadingBlock, StaffDot } from '../../components/ui/misc';
import { ApiError, api } from '../../lib/api';
import { formatDuration, formatMoney } from '../../lib/format';
import { keys, useBusiness, useServices } from '../../lib/queries';

const DURATIONS = [15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240];
const BUFFERS = [0, 5, 10, 15, 20, 30, 45, 60];

export default function Services() {
  const business = useBusiness();
  const services = useServices();
  const [editing, setEditing] = useState<ServiceDto | 'new' | null>(null);

  return (
    <>
      <title>{`Services | ${business.name}`}</title>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Services</h1>
          <p className="mt-1 text-ink-muted">What customers can book, how long it takes and what it costs.</p>
        </div>
        <Button onClick={() => setEditing('new')}>New service</Button>
      </div>
      {services.isPending ? (
        <LoadingBlock />
      ) : services.error ? (
        <ErrorBlock message={services.error.message} onRetry={() => void services.refetch()} />
      ) : services.data.data.length === 0 ? (
        <div className="surface">
          <EmptyState title="No services yet" action={<Button onClick={() => setEditing('new')}>New service</Button>}>
            Add at least one service so customers can book.
          </EmptyState>
        </div>
      ) : (
        <ul className="surface divide-y divide-line">
          {services.data.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4">
              <StaffDot color={s.color} className="size-3" />
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {s.name}
                  {!s.active && <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted ring-1 ring-line">Hidden from booking page</span>}
                </p>
                {s.description && <p className="truncate text-[0.8125rem] text-ink-muted">{s.description}</p>}
              </div>
              <dl className="flex gap-6 text-sm tabular-nums">
                <div>
                  <dt className="sr-only">Length</dt>
                  <dd>{formatDuration(s.durationMinutes)}</dd>
                </div>
                <div className="hidden sm:block">
                  <dt className="sr-only">Buffer after</dt>
                  <dd className="text-ink-muted">{s.bufferAfterMinutes ? `+${s.bufferAfterMinutes} min buffer` : 'No buffer'}</dd>
                </div>
                <div>
                  <dt className="sr-only">Price</dt>
                  <dd className="w-14 text-right font-bold">{formatMoney(s.priceCents)}</dd>
                </div>
              </dl>
              <Button variant="secondary" size="sm" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}>
                Edit
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ServiceDialog key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')} editing={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function ServiceDialog({ editing, onClose }: { editing: ServiceDto | 'new' | null; onClose: () => void }) {
  const client = useQueryClient();
  const toast = useToast();
  const existing = editing && editing !== 'new' ? editing : null;
  const [values, setValues] = useState({
    name: existing?.name ?? '',
    description: existing?.description ?? '',
    durationMinutes: existing?.durationMinutes ?? 60,
    price: existing ? String(existing.priceCents / 100) : '',
    bufferAfterMinutes: existing?.bufferAfterMinutes ?? 0,
    color: existing?.color ?? PALETTE[6].hex,
    active: existing?.active ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmArchive, setConfirmArchive] = useState(false);

  const save = useMutation({
    mutationFn: (body: unknown) =>
      existing ? api(`/services/${existing.id}`, { method: 'PATCH', body }) : api('/services', { method: 'POST', body }),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: keys.services }), client.invalidateQueries({ queryKey: keys.staff })]);
      toast(existing ? 'Service saved' : 'Service added');
      onClose();
    },
    onError: (err) => err instanceof ApiError && setErrors(err.fieldErrors()),
  });
  const archive = useMutation({
    mutationFn: () => api(`/services/${existing!.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.services });
      toast('Service removed');
      onClose();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = {
      name: values.name,
      description: values.description,
      durationMinutes: values.durationMinutes,
      priceCents: Math.round(Number(values.price || 0) * 100),
      bufferAfterMinutes: values.bufferAfterMinutes,
      color: values.color,
    };
    const result = serviceInputSchema.safeParse(body);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate({ ...result.data, ...(existing ? { active: values.active } : {}) });
  }

  return (
    <Dialog
      open={editing !== null}
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'New service'}
      footer={
        <>
          {existing && !confirmArchive && (
            <Button variant="quiet-danger" className="mr-auto" onClick={() => setConfirmArchive(true)}>
              Remove service
            </Button>
          )}
          {confirmArchive && (
            <Button variant="danger" className="mr-auto" loading={archive.isPending} onClick={() => archive.mutate()}>
              Yes, remove it
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="service-form" loading={save.isPending}>
            {existing ? 'Save service' : 'Add service'}
          </Button>
        </>
      }
    >
      <form id="service-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={(save.error && !Object.keys(errors).length ? save.error.message : null) ?? archive.error?.message} />
        {confirmArchive && (
          <p className="rounded-[var(--radius-control)] bg-danger-tint p-3 text-sm text-danger">
            Removing hides the service from your booking page. Existing bookings keep their details.
          </p>
        )}
        <Field label="Name" error={errors.name}>
          {(c) => <Input {...c} value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} />}
        </Field>
        <Field label="Description" optional hint="Shown on your booking page." error={errors.description}>
          {(c) => <Textarea {...c} rows={2} maxLength={300} value={values.description} onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} />}
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Length" error={errors.durationMinutes}>
            {(c) => (
              <Select {...c} value={values.durationMinutes} onChange={(e) => setValues((v) => ({ ...v, durationMinutes: Number(e.target.value) }))}>
                {(DURATIONS.includes(values.durationMinutes) ? DURATIONS : [...DURATIONS, values.durationMinutes].sort((a, b) => a - b)).map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Price (USD)" error={errors.priceCents}>
            {(c) => <Input {...c} inputMode="decimal" value={values.price} onChange={(e) => setValues((v) => ({ ...v, price: e.target.value.replace(/[^\d.]/g, '') }))} />}
          </Field>
          <Field label="Buffer after" hint="Cleanup time, not bookable." error={errors.bufferAfterMinutes} className="col-span-2 sm:col-span-1">
            {(c) => (
              <Select {...c} value={values.bufferAfterMinutes} onChange={(e) => setValues((v) => ({ ...v, bufferAfterMinutes: Number(e.target.value) }))}>
                {BUFFERS.map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? 'None' : `${m} min`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <ColorPicker value={values.color} onChange={(color) => setValues((v) => ({ ...v, color }))} error={errors.color} />
        {existing && (
          <label className="flex items-center gap-2.5 text-[0.9375rem] font-semibold">
            <input type="checkbox" className="size-4.5 accent-juniper" checked={values.active} onChange={(e) => setValues((v) => ({ ...v, active: e.target.checked }))} />
            Bookable on the booking page
          </label>
        )}
      </form>
    </Dialog>
  );
}
