import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { businessSettingsSchema } from '../../../shared/schemas';
import type { BusinessDto, MeResponse } from '../../../shared/types';
import { TimezoneSelect } from '../../components/forms/TimezoneSelect';
import { Button } from '../../components/ui/Button';
import { Field, FormError, Input, Select, Textarea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { ApiError, api } from '../../lib/api';
import { keys, useBusiness } from '../../lib/queries';

const NOTICE = [
  [0, 'No minimum'],
  [30, '30 minutes'],
  [60, '1 hour'],
  [120, '2 hours'],
  [240, '4 hours'],
  [720, '12 hours'],
  [1440, '1 day'],
  [2880, '2 days'],
] as const;
const CUTOFF = [0, 1, 2, 4, 12, 24, 48, 72];

export default function Settings() {
  const business = useBusiness();
  const client = useQueryClient();
  const toast = useToast();
  const [values, setValues] = useState({
    name: business.name,
    slug: business.slug,
    timezone: business.timezone,
    description: business.description,
    location: business.location,
    bookingWindowDays: business.bookingWindowDays,
    minNoticeMinutes: business.minNoticeMinutes,
    cancellationCutoffHours: business.cancellationCutoffHours,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => setValues((v) => ({ ...v, [key]: value }));

  const slugCheck = useQuery({
    queryKey: ['slug-check', values.slug],
    queryFn: () => api<{ available: boolean; reason: string | null }>('/business/slug-availability', { query: { slug: values.slug } }),
    enabled: values.slug.length >= 3 && values.slug !== business.slug,
  });

  const save = useMutation({
    mutationFn: (body: unknown) => api<{ business: BusinessDto }>('/business', { method: 'PATCH', body }),
    onSuccess: (res) => {
      client.setQueryData<MeResponse>(keys.me, (me) => (me ? { ...me, business: res.business } : me));
      void client.invalidateQueries({ queryKey: ['calendar'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
      toast('Settings saved');
    },
    onError: (err) => err instanceof ApiError && setErrors(err.fieldErrors()),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const result = businessSettingsSchema.safeParse(values);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    save.mutate(result.data);
  }

  const slugError = errors.slug ?? (slugCheck.data && !slugCheck.data.available ? (slugCheck.data.reason ?? 'That address is taken') : undefined);

  return (
    <>
      <title>{`Settings | ${business.name}`}</title>
      <h1 className="mb-1 text-3xl font-extrabold tracking-tight">Settings</h1>
      <p className="mb-6 text-ink-muted">{business.kind === 'sandbox' ? 'Changes stay inside your private sandbox.' : 'How your business appears and when customers can book.'}</p>
      <form noValidate onSubmit={submit} className="flex max-w-3xl flex-col gap-6">
        <FormError message={save.error && !Object.keys(errors).length ? save.error.message : null} />
        <Section title="Business profile" description="Shown at the top of your booking page.">
          <Field label="Business name" error={errors.name}>
            {(c) => <Input {...c} value={values.name} onChange={(e) => set('name', e.target.value)} />}
          </Field>
          <Field label="Location" optional error={errors.location}>
            {(c) => <Input {...c} value={values.location} onChange={(e) => set('location', e.target.value)} />}
          </Field>
          <Field label="Description" optional error={errors.description} className="sm:col-span-2">
            {(c) => <Textarea {...c} rows={2} maxLength={300} value={values.description} onChange={(e) => set('description', e.target.value)} />}
          </Field>
        </Section>

        <Section title="Booking page" description="The address customers use, and the time zone every time is shown in.">
          <Field label="Address" hint={`Your page: /b/${values.slug}`} error={slugError}>
            {(c) => <Input {...c} value={values.slug} spellCheck={false} autoCapitalize="none" onChange={(e) => set('slug', e.target.value.toLowerCase())} />}
          </Field>
          <Field label="Time zone" hint="Changing it keeps bookings at the same real time." error={errors.timezone}>
            {(c) => <TimezoneSelect {...c} value={values.timezone} onChange={(e) => set('timezone', e.target.value)} />}
          </Field>
        </Section>

        <Section title="Booking rules">
          <Field label="Booking window" hint="How many days ahead customers can book, including today." error={errors.bookingWindowDays}>
            {(c) => (
              <div className="flex items-center gap-2">
                <Input {...c} type="number" min={1} max={365} inputMode="numeric" className="w-28 tabular-nums" value={values.bookingWindowDays} onChange={(e) => set('bookingWindowDays', Number(e.target.value))} />
                <span className="text-sm text-ink-muted">days</span>
              </div>
            )}
          </Field>
          <Field label="Minimum notice" hint="The soonest a customer can book from now." error={errors.minNoticeMinutes}>
            {(c) => (
              <Select {...c} value={values.minNoticeMinutes} onChange={(e) => set('minNoticeMinutes', Number(e.target.value))}>
                {NOTICE.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Cancellation cut-off" hint="Customers can cancel or reschedule online until this long before." error={errors.cancellationCutoffHours}>
            {(c) => (
              <Select {...c} value={values.cancellationCutoffHours} onChange={(e) => set('cancellationCutoffHours', Number(e.target.value))}>
                {(CUTOFF.includes(values.cancellationCutoffHours) ? CUTOFF : [...CUTOFF, values.cancellationCutoffHours].sort((a, b) => a - b)).map((h) => (
                  <option key={h} value={h}>
                    {h === 0 ? 'Up to the start time' : `${h} hour${h === 1 ? '' : 's'} before`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </Section>

        <div className="flex items-center gap-3">
          <Button type="submit" size="lg" loading={save.isPending}>
            Save settings
          </Button>
        </div>
      </form>
    </>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <fieldset className="surface p-5 sm:p-6">
      <legend className="sr-only">{title}</legend>
      <h2 className="text-lg font-bold" aria-hidden="true">
        {title}
      </h2>
      {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
