import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { onboardingSchema } from '../../shared/schemas';
import type { BusinessDto, WeeklyInterval } from '../../shared/types';
import { AuthLayout } from '../components/AuthLayout';
import { TimezoneSelect, browserTimeZone } from '../components/forms/TimezoneSelect';
import { WeeklyHoursEditor } from '../components/forms/WeeklyHoursEditor';
import { Button } from '../components/ui/Button';
import { Field, FormError, Input, Select } from '../components/ui/Field';
import { LoadingBlock } from '../components/ui/misc';
import { ApiError, api } from '../lib/api';
import { keys, useMe } from '../lib/queries';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const DEFAULT_HOURS: WeeklyInterval[] = [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '17:00' }));

export default function Onboarding() {
  const me = useMe();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [customSlug, setCustomSlug] = useState<string | null>(null);
  const [timezone, setTimezone] = useState(browserTimeZone);
  const [service, setService] = useState({ name: '', durationMinutes: 60, price: '50' });
  const [hours, setHours] = useState<WeeklyInterval[]>(DEFAULT_HOURS);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const slug = customSlug ?? slugify(name);

  const slugCheck = useQuery({
    queryKey: ['slug-check', slug],
    queryFn: () => api<{ available: boolean; reason: string | null }>('/business/slug-availability', { query: { slug } }),
    enabled: slug.length >= 3,
    staleTime: 10_000,
  });

  const create = useMutation({
    mutationFn: (body: unknown) => api<{ business: BusinessDto }>('/business', { method: 'POST', body }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.me });
      navigate('/app');
    },
    onError: (err) => {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
    },
  });

  if (me.isPending) return <LoadingBlock />;
  if (me.error) return <Navigate to="/login" replace />;
  if (me.data.business) return <Navigate to="/app" replace />;

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = {
      name,
      slug,
      timezone,
      service: { name: service.name, durationMinutes: service.durationMinutes, priceCents: Math.round(Number(service.price || 0) * 100) },
      weeklyHours: hours,
    };
    const result = onboardingSchema.safeParse(body);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    create.mutate(result.data);
  }

  const slugError = errors.slug ?? (slugCheck.data && !slugCheck.data.available ? (slugCheck.data.reason ?? 'That address is taken') : undefined);

  return (
    <AuthLayout title="Set up your booking page" subtitle="You can change all of this later in Settings.">
      <title>Set up your business | Slotwise</title>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError message={create.error && !Object.keys(errors).length ? create.error.message : null} />
        <Field label="Business name" error={errors.name}>
          {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" />}
        </Field>
        <Field label="Booking page address" hint={slug ? `Customers book at /b/${slug}` : 'Lowercase letters, numbers and hyphens.'} error={slugError}>
          {(c) => (
            <Input
              {...c}
              value={slug}
              onChange={(e) => setCustomSlug(e.target.value.toLowerCase())}
              autoCapitalize="none"
              spellCheck={false}
            />
          )}
        </Field>
        <Field label="Time zone" error={errors.timezone}>
          {(c) => <TimezoneSelect {...c} value={timezone} onChange={(e) => setTimezone(e.target.value)} />}
        </Field>

        <fieldset className="flex flex-col gap-4 border-t border-line pt-5">
          <legend className="mb-1 text-base font-bold">Your first service</legend>
          <Field label="Service name" error={errors['service.name']}>
            {(c) => <Input {...c} value={service.name} onChange={(e) => setService((s) => ({ ...s, name: e.target.value }))} placeholder="For example, Haircut" />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Length" error={errors['service.durationMinutes']}>
              {(c) => (
                <Select {...c} value={service.durationMinutes} onChange={(e) => setService((s) => ({ ...s, durationMinutes: Number(e.target.value) }))}>
                  {[15, 30, 45, 60, 75, 90, 120, 150, 180].map((m) => (
                    <option key={m} value={m}>
                      {m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Price (USD)" error={errors['service.priceCents']}>
              {(c) => (
                <Input {...c} inputMode="decimal" value={service.price} onChange={(e) => setService((s) => ({ ...s, price: e.target.value.replace(/[^\d.]/g, '') }))} />
              )}
            </Field>
          </div>
        </fieldset>

        <div className="border-t border-line pt-5">
          <WeeklyHoursEditor idPrefix="onboarding-hours" value={hours} onChange={setHours} error={errors.weeklyHours ?? Object.entries(errors).find(([k]) => k.startsWith('weeklyHours'))?.[1]} />
        </div>

        <Button type="submit" size="lg" loading={create.isPending}>
          Create my booking page
        </Button>
      </form>
    </AuthLayout>
  );
}
