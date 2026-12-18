import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { signupSchema } from '../../shared/schemas';
import type { MeResponse } from '../../shared/types';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/ui/Button';
import { Field, FormError, Input } from '../components/ui/Field';
import { ApiError, api } from '../lib/api';
import { keys } from '../lib/queries';

export default function Signup() {
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const client = useQueryClient();
  const signup = useMutation({
    mutationFn: () => api<MeResponse>('/auth/signup', { method: 'POST', body: values }),
    onSuccess: (me) => {
      client.clear();
      client.setQueryData(keys.me, me);
      navigate('/onboarding');
    },
    onError: (err) => {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const result = signupSchema.safeParse(values);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    signup.mutate();
  }

  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up a booking page for your business in a couple of minutes."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-juniper underline-offset-2 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <title>Sign up | Slotwise</title>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={signup.error && !Object.keys(errors).length ? signup.error.message : null} />
        <Field label="Your name" error={errors.name}>
          {(c) => <Input {...c} autoComplete="name" value={values.name} onChange={set('name')} />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(c) => <Input {...c} type="email" autoComplete="email" value={values.email} onChange={set('email')} />}
        </Field>
        <Field label="Password" hint="At least 10 characters." error={errors.password}>
          {(c) => <Input {...c} type="password" autoComplete="new-password" value={values.password} onChange={set('password')} />}
        </Field>
        <Button type="submit" size="lg" loading={signup.isPending} className="mt-1">
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
