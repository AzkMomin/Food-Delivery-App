import { Link, Navigate } from 'react-router';
import { homePathFor, VEHICLE_TYPES } from '../../../shared/constants.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, SelectField, TextField } from '../../components/ui/Form.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { AuthShell } from './AuthShell.tsx';
import { useSignupForm } from './useSignupForm.ts';

export default function RiderSignupPage() {
  const { user } = useAuth();
  const { settings } = useConfig();
  const form = useSignupForm('/auth/register/rider', {
    name: '',
    email: '',
    phone: '',
    password: '',
    vehicleType: 'motorbike',
    vehicleNumber: '',
  });
  usePageTitle('Deliver with us', settings.appName);

  if (user) return <Navigate to={homePathFor(user.role)} replace />;

  return (
    <AuthShell title="Deliver with us" intro="Sign up, get approved, then accept deliveries near you.">
      <form onSubmit={form.submit} className="stack" noValidate>
        <TextField label="Full name" autoComplete="name" {...form.bind('name')} />
        <TextField label="Mobile number" type="tel" autoComplete="tel" inputMode="tel" {...form.bind('phone')} />
        <TextField label="Email" type="email" autoComplete="email" {...form.bind('email')} />
        <PasswordField label="Password" autoComplete="new-password" hint="At least 8 characters" {...form.bind('password')} />
        <SelectField label="Vehicle" {...form.bind('vehicleType')}>
          {VEHICLE_TYPES.map((type) => (
            <option key={type} value={type}>
              {type[0]!.toUpperCase() + type.slice(1)}
            </option>
          ))}
        </SelectField>
        {form.values.vehicleType !== 'bicycle' && <TextField label="Vehicle number" autoCapitalize="characters" {...form.bind('vehicleNumber')} />}
        <FormError message={form.formError} />
        <Button type="submit" size="lg" block loading={form.pending}>
          Send application
        </Button>
      </form>
      <p>
        Already registered? <Link to="/login?role=rider">Log in</Link>
      </p>
    </AuthShell>
  );
}
