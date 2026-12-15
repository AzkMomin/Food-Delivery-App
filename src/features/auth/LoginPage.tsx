import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { ROLE_LABELS } from '../../../shared/constants.ts';
import type { SessionUser } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { AuthShell, pathAfterSignIn } from './AuthShell.tsx';

export default function LoginPage() {
  const { user, setUser } = useAuth();
  const { demoAccounts, demoOnLiveSite, settings } = useConfig();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  usePageTitle('Sign in', settings.appName);

  const login = useMutation({
    mutationFn: (body: { email: string; password: string }) => api.post<{ user: SessionUser }>('/auth/login', body),
    onSuccess: ({ user }) => setUser(user),
  });
  const errors = fieldErrors(login.error);

  if (user) return <Navigate to={pathAfterSignIn(user.role, params.get('next'))} replace />;

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ email, password });
  }

  const query = params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : '';

  return (
    <AuthShell title="Sign in" intro="Customers, restaurants, riders and staff all sign in here.">
      <form onSubmit={submit} className="stack" noValidate>
        <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required />
        <PasswordField label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} required />
        <FormError message={login.error && !Object.keys(errors).length ? errorMessage(login.error) : null} />
        <Button type="submit" size="lg" block loading={login.isPending}>
          Sign in
        </Button>
      </form>
      <p>
        New here? <Link to={`/register${query}`}>Create a customer account</Link>
      </p>
      <p className="muted small">
        <Link to="/partner-signup">List your restaurant</Link> or <Link to="/rider-signup">become a delivery rider</Link>. Forgot your password? Contact support
        {settings.supportPhone ? ` on ${settings.supportPhone}` : ''}.
      </p>

      {demoAccounts && (
        <section className="demo-box">
          <h2>Demo accounts</h2>
          <p className="muted small">
            {demoOnLiveSite
              ? 'Demo mode is on, so anyone who can open this site can use these. Turn it off before real customers use the site.'
              : 'Shown only on your own computer while developing.'}{' '}
            Tap one to sign in.
          </p>
          <div className="demo-grid">
            {demoAccounts.map((account) => (
              <Button key={account.role} variant="secondary" size="sm" onClick={() => login.mutate({ email: account.email, password: account.password })}>
                {ROLE_LABELS[account.role]}
              </Button>
            ))}
          </div>
        </section>
      )}
    </AuthShell>
  );
}
