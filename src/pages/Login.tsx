import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { MeResponse } from '../../shared/types';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/ui/Button';
import { Field, FormError, Input } from '../components/ui/Field';
import { ApiError, api } from '../lib/api';
import { keys } from '../lib/queries';
import { useStartSandbox } from './Landing';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const sandbox = useStartSandbox();
  const login = useMutation({
    mutationFn: () => api<MeResponse>('/auth/login', { method: 'POST', body: { email, password } }),
    onSuccess: (me) => {
      client.clear();
      client.setQueryData(keys.me, me);
      navigate(me.business ? '/app' : '/onboarding');
    },
  });
  const fieldErrors = login.error instanceof ApiError ? login.error.fieldErrors() : {};
  const reason = params.get('reason');

  function submit(e: FormEvent) {
    e.preventDefault();
    login.mutate();
  }

  return (
    <AuthLayout
      title="Log in"
      subtitle={reason === 'expired' ? 'Your session ended. Log in again or start a new demo.' : 'Welcome back.'}
      footer={
        <>
          New here?{' '}
          <Link to="/signup" className="font-semibold text-juniper underline-offset-2 hover:underline">
            Create an account
          </Link>{' '}
          or{' '}
          <button type="button" className="font-semibold text-juniper underline-offset-2 hover:underline" onClick={() => sandbox.mutate()}>
            try the live demo
          </button>
          .
        </>
      }
    >
      <title>Log in | Slotwise</title>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <FormError message={login.error && !Object.keys(fieldErrors).length ? login.error.message : sandbox.error?.message} />
        <Field label="Email" error={fieldErrors.email}>
          {(c) => <Input {...c} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
        </Field>
        <Field label="Password" error={fieldErrors.password}>
          {(c) => <Input {...c} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
        </Field>
        <Button type="submit" size="lg" loading={login.isPending} className="mt-1">
          Log in
        </Button>
      </form>
    </AuthLayout>
  );
}
