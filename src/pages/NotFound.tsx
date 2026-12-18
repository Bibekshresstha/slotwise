import { ButtonLink } from '../components/ui/Button';
import { Logo } from '../components/ui/misc';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
      <title>Page not found | Slotwise</title>
      <Logo />
      <h1 className="text-3xl font-extrabold tracking-tight">This page does not exist</h1>
      <p className="text-ink-muted">The link may be old or mistyped.</p>
      <div className="flex gap-2">
        <ButtonLink to="/">Go to the home page</ButtonLink>
        <ButtonLink to="/b/juniper-demo" variant="secondary">
          See a booking page
        </ButtonLink>
      </div>
    </main>
  );
}
