import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ButtonLink } from '../components/ui/Button';
import { Logo } from '../components/ui/misc';

export default function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error && /dynamically imported module|Failed to fetch/i.test(error.message)
      ? 'A newer version of Slotwise is available. Reload the page to continue.'
      : 'Something went wrong while showing this page.';
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
      <title>Something went wrong | Slotwise</title>
      <Logo />
      <h1 className="text-3xl font-extrabold tracking-tight">This page could not load</h1>
      <p className="text-ink-muted">{message}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => window.location.reload()} className="h-11 rounded-[var(--radius-control)] bg-juniper px-4 font-semibold text-white">
          Reload
        </button>
        <ButtonLink to="/" variant="secondary">
          Home
        </ButtonLink>
      </div>
    </main>
  );
}
