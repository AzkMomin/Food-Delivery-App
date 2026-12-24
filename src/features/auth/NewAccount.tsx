// The questions for a new number: language first, then name and what we need for that role.
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { VEHICLE_TYPES, type Diet, type Language, type PhoneRole, type Taste } from '../../../shared/constants.ts';
import type { SessionUser } from '../../../shared/types.ts';
import { api, ApiError, errorMessage, fieldErrors } from '../../api/client.ts';
import { LocationField } from '../../components/map/LocationField.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, SelectField, TextField } from '../../components/ui/Form.tsx';
import { changeLanguage, currentLanguage, t } from '../../lib/i18n.ts';
import { clearFriendCode, savedFriendCode } from '../../lib/friendCode.ts';
import { useCustomerLocation } from '../../state/customerLocation.tsx';
import { DietPicker, TastePicker } from '../customer/TastePickers.tsx';
import { CuisinePicker } from '../shared/CuisinePicker.tsx';
import { AuthShell } from './AuthShell.tsx';
import { LanguageChoices } from './LanguagePicker.tsx';
import { clearSignup, saveSignup, type Signup } from './signupState.ts';

const PATHS: Record<PhoneRole, string> = { customer: '/auth/register', rider: '/auth/register/rider', restaurant: '/auth/register/restaurant' };

interface FormProps {
  pending: boolean;
  errors: Record<string, string>;
  /** Shown when the problem is not about one field. */
  problem: ReactNode;
  onSubmit: (values: Record<string, unknown>) => void;
}

interface Props {
  role: PhoneRole;
  next: string | null;
  signup: Signup;
  onRestart: () => void;
  onEnter: (user: SessionUser, path?: string) => void;
}

export function NewAccount({ role, next, signup, onRestart, onEnter }: Props) {
  const [step, setStep] = useState(signup.step);
  const [language, setLanguage] = useState<Language>(currentLanguage());
  const create = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      api.post<{ user: SessionUser }>(PATHS[role], { ...values, ticket: signup.ticket, language: currentLanguage() }),
    onSuccess: ({ user }) => {
      clearSignup();
      clearFriendCode();
      // Customers are asked once about meal-time suggestions, then see the food.
      onEnter(user, role === 'customer' ? `/welcome?step=alerts${next ? `&next=${encodeURIComponent(next)}` : ''}` : undefined);
    },
  });
  const errors = fieldErrors(create.error);

  if (step === 'language') {
    return (
      <AuthShell title={t('Which language is comfortable for you?')} intro={t('You can change it later in your account.')}>
        <LanguageChoices value={language} onPick={setLanguage} />
        <Button
          size="lg"
          block
          onClick={() => {
            saveSignup({ ...signup, step: 'details' });
            setStep('details');
            changeLanguage(language); // reloads the page in the new language, on the next step
          }}
        >
          {t('Continue')}
        </Button>
      </AuthShell>
    );
  }

  const expired = create.error instanceof ApiError && create.error.code === 'ticket_expired';
  const props: FormProps = {
    pending: create.isPending,
    errors,
    problem: (
      <>
        <FormError message={create.error && !Object.keys(errors).length ? errorMessage(create.error) : null} />
        {expired && (
          <Button type="button" variant="secondary" block onClick={onRestart}>
            {t('Enter my number again')}
          </Button>
        )}
      </>
    ),
    onSubmit: (values) => create.mutate(values),
  };
  if (role === 'rider') return <RiderForm {...props} />;
  if (role === 'restaurant') return <RestaurantForm {...props} />;
  return <CustomerForm {...props} />;
}

function CustomerForm({ pending, errors, problem, onSubmit }: FormProps) {
  const [step, setStep] = useState<'name' | 'diet' | 'taste'>('name');
  const [name, setName] = useState('');
  const [friendCode, setFriendCode] = useState(savedFriendCode);
  const [diet, setDiet] = useState<Diet[]>([]);
  const [tastes, setTastes] = useState<Taste[]>([]);
  // A refused name or friend code has to be fixed on the first question.
  const again = Boolean(errors.name || errors.friendCode);
  const shown = again ? 'name' : step;

  if (shown === 'name') {
    return (
      <AuthShell title={t('What is your name?')}>
        <form
          className="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length < 2) return;
            if (again) onSubmit({ name, diet, tastes, friendCode });
            else setStep('diet');
          }}
        >
          <TextField
            label={t('Your name')}
            autoComplete="name"
            autoFocus
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
          />
          <TextField
            label={t("Friend's code")}
            optional
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={12}
            value={friendCode}
            onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
            error={errors.friendCode}
          />
          <Button type="submit" size="lg" block loading={pending} disabled={name.trim().length < 2}>
            {t('Continue')}
          </Button>
        </form>
      </AuthShell>
    );
  }
  if (shown === 'diet') {
    return (
      <AuthShell title={t('What do you like to have?')} intro={t('Tick one, or both if you enjoy both.')}>
        <DietPicker value={diet} onChange={setDiet} />
        <Button size="lg" block disabled={!diet.length} onClick={() => setStep('taste')}>
          {t('Continue')}
        </Button>
        <BackButton onClick={() => setStep('name')} />
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t('What makes you say wahh?')} intro={t('Pick every taste you love. Restaurants that match will show first.')}>
      <TastePicker value={tastes} onChange={setTastes} />
      {problem}
      <Button size="lg" block loading={pending} onClick={() => onSubmit({ name, diet, tastes, friendCode })}>
        {tastes.length ? t('Continue') : t('Skip for now')}
      </Button>
      <BackButton onClick={() => setStep('diet')} />
    </AuthShell>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="link-button muted" onClick={onClick}>
      {t('Back')}
    </button>
  );
}

const VEHICLE_LABELS: Record<(typeof VEHICLE_TYPES)[number], string> = {
  motorbike: t('Motorbike'),
  scooter: t('Scooter'),
  bicycle: t('Bicycle'),
  car: t('Car'),
};

function RiderForm({ pending, errors, problem, onSubmit }: FormProps) {
  const [name, setName] = useState('');
  const [vehicleType, setVehicleType] = useState<string>('motorbike');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ name, vehicleType, vehicleNumber: vehicleType === 'bicycle' ? '' : vehicleNumber });
  };
  return (
    <AuthShell title={t('Deliver with us')} intro={t('You can start delivering once our team approves your account.')}>
      <form className="stack" onSubmit={submit} noValidate>
        <TextField label={t('Your name')} autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <SelectField label={t('Vehicle')} value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} error={errors.vehicleType}>
          {VEHICLE_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(VEHICLE_LABELS[type])}
            </option>
          ))}
        </SelectField>
        {vehicleType !== 'bicycle' && (
          <TextField
            label={t('Vehicle number')}
            autoCapitalize="characters"
            value={vehicleNumber}
            onChange={(e) => setVehicleNumber(e.target.value)}
            error={errors.vehicleNumber}
          />
        )}
        {problem}
        <Button type="submit" size="lg" block loading={pending}>
          {t('Send application')}
        </Button>
      </form>
    </AuthShell>
  );
}

function RestaurantForm({ pending, errors, problem, onSubmit }: FormProps) {
  const here = useCustomerLocation().position;
  const [text, setText] = useState({ name: '', restaurantName: '', address: '', city: '', pincode: '', fssaiNumber: '' });
  const [cuisines, setCuisines] = useState<string[]>([]);
  // Starts where the phone is; they can move the pin.
  const [pin, setPin] = useState(here ? { lat: here.lat, lng: here.lng } : null);
  const bind = (key: keyof typeof text) => ({
    value: text[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => setText((v) => ({ ...v, [key]: e.target.value })),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ ...text, cuisines, lat: pin?.lat ?? null, lng: pin?.lng ?? null });
  };
  return (
    <AuthShell
      wide
      title={t('List your restaurant')}
      intro={t('Fill in the basics. You can build your menu right away, and orders start once our team approves you.')}
    >
      <form className="stack" onSubmit={submit} noValidate>
        <div className="form-grid">
          <TextField label={t('Your name')} className="span-2" autoComplete="name" {...bind('name')} />
          <TextField label={t('Restaurant name')} className="span-2" {...bind('restaurantName')} />
          <TextField label={t('Address')} className="span-2" autoComplete="street-address" {...bind('address')} />
          <TextField label={t('City')} autoComplete="address-level2" {...bind('city')} />
          <TextField label={t('PIN code')} inputMode="numeric" maxLength={6} autoComplete="postal-code" {...bind('pincode')} />
          <TextField
            className="span-2"
            label={t('FSSAI licence number')}
            optional
            inputMode="numeric"
            maxLength={17}
            hint={t('14 digits. You can add it later, but we need it before listing you.')}
            {...bind('fssaiNumber')}
          />
          <div className="span-2">
            <CuisinePicker value={cuisines} onChange={setCuisines} error={errors.cuisines} />
          </div>
          <LocationField className="span-2" what={t('the restaurant')} value={pin} onChange={setPin} error={errors.lat} />
        </div>
        {problem}
        <Button type="submit" size="lg" block loading={pending}>
          {t('Send application')}
        </Button>
      </form>
    </AuthShell>
  );
}
