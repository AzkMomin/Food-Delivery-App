import { Link, Navigate } from 'react-router';
import { homePathFor } from '../../../shared/constants.ts';
import { LocationField } from '../../components/map/LocationField.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { CuisinePicker } from '../shared/CuisinePicker.tsx';
import { AuthShell } from './AuthShell.tsx';
import { useSignupForm } from './useSignupForm.ts';

export default function PartnerSignupPage() {
  const { user } = useAuth();
  const { settings } = useConfig();
  const form = useSignupForm('/auth/register/restaurant', {
    name: '',
    email: '',
    phone: '',
    password: '',
    restaurantName: '',
    address: '',
    city: '',
    pincode: '',
    fssaiNumber: '',
    cuisines: [] as string[],
    lat: null as number | null,
    lng: null as number | null,
  });
  usePageTitle('List your restaurant', settings.appName);

  if (user) return <Navigate to={homePathFor(user.role)} replace />;

  return (
    <AuthShell wide title="List your restaurant" intro="Fill in the basics. You can build your menu right away, and orders start once our team approves you.">
      <form onSubmit={form.submit} className="stack" noValidate>
        <fieldset className="form-grid">
          <legend>About you</legend>
          <TextField label="Your name" autoComplete="name" {...form.bind('name')} />
          <TextField label="Mobile number" type="tel" autoComplete="tel" inputMode="tel" {...form.bind('phone')} />
          <TextField label="Email" type="email" autoComplete="email" {...form.bind('email')} />
          <PasswordField label="Password" autoComplete="new-password" hint="At least 8 characters" {...form.bind('password')} />
        </fieldset>
        <fieldset className="form-grid">
          <legend>About the restaurant</legend>
          <TextField label="Restaurant name" className="span-2" {...form.bind('restaurantName')} />
          <TextField label="Address" className="span-2" autoComplete="street-address" {...form.bind('address')} />
          <TextField label="City" autoComplete="address-level2" {...form.bind('city')} />
          <TextField label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...form.bind('pincode')} />
          <TextField className="span-2" label="FSSAI licence number" optional inputMode="numeric" maxLength={17} hint="14 digits. You can add it later, but we need it before listing you." {...form.bind('fssaiNumber')} />
          <div className="span-2">
            <CuisinePicker value={form.values.cuisines} onChange={(v) => form.set('cuisines', v)} error={form.errors.cuisines} />
          </div>
          <LocationField
            className="span-2"
            what="the restaurant"
            value={form.values.lat !== null && form.values.lng !== null ? { lat: form.values.lat, lng: form.values.lng } : null}
            onChange={(point) => {
              form.set('lat', point.lat);
              form.set('lng', point.lng);
            }}
            error={form.errors.lat}
          />
        </fieldset>
        <FormError message={form.formError} />
        <Button type="submit" size="lg" block loading={form.pending}>
          Send application
        </Button>
      </form>
      <p>
        Already registered? <Link to="/login?role=restaurant">Log in</Link>
      </p>
    </AuthShell>
  );
}
