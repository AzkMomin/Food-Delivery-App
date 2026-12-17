import { Link, Navigate, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { AuthShell, pathAfterSignIn } from './AuthShell.tsx';
import { useSignupForm } from './useSignupForm.ts';

export default function RegisterPage() {
  const { user } = useAuth();
  const { settings } = useConfig();
  const [params] = useSearchParams();
  const form = useSignupForm('/auth/register', { name: '', email: '', phone: '', password: '' });
  usePageTitle('Create account', settings.appName);

  // A new customer is asked about location and tastes first; someone already signed in goes on.
  if (user && form.done) return <Navigate to={`/welcome${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`} replace />;
  if (user) return <Navigate to={pathAfterSignIn(user.role, params.get('next'))} replace />;

  return (
    <AuthShell title="Create your account" intro="Order from restaurants near you.">
      <form onSubmit={form.submit} className="stack" noValidate>
        <TextField label="Full name" autoComplete="name" {...form.bind('name')} />
        <TextField label="Email" type="email" autoComplete="email" {...form.bind('email')} />
        <TextField label="Mobile number" type="tel" autoComplete="tel" inputMode="tel" {...form.bind('phone')} />
        <PasswordField label="Password" autoComplete="new-password" hint="At least 8 characters" {...form.bind('password')} />
        <FormError message={form.formError} />
        <Button type="submit" size="lg" block loading={form.pending}>
          Create account
        </Button>
      </form>
      <p>
        Already have an account? <Link to={`/login?role=customer${params.get('next') ? `&next=${encodeURIComponent(params.get('next')!)}` : ''}`}>Log in</Link>
      </p>
    </AuthShell>
  );
}
