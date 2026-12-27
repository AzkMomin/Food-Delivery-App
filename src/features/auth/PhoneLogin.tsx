// Logging in for customers, riders and restaurants:
//   location on -> phone number -> OTP -> (known number) straight to the dashboard
//                                      -> (new number)   language, name and choices
import { useMutation } from '@tanstack/react-query';
import { MapPin, Pencil } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { OTP_MINUTES, OTP_RESEND_SECONDS, type PhoneRole } from '../../../shared/constants.ts';
import type { SessionUser } from '../../../shared/types.ts';
import { api, ApiError, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError } from '../../components/ui/Form.tsx';
import { currentLanguage, t } from '../../lib/i18n.ts';
import { useConfig } from '../../state/config.tsx';
import { CustomerLocationProvider, useCustomerLocation } from '../../state/customerLocation.tsx';
import { LocationHelp } from '../customer/LocationBanner.tsx';
import { AuthShell } from './AuthShell.tsx';
import { languageWasPicked } from './LanguagePicker.tsx';
import { NewAccount } from './NewAccount.tsx';
import { clearSignup, savedSignup, saveSignup, type Signup } from './signupState.ts';

const WHY_LOCATION: Record<PhoneRole, string> = {
  customer: t('We need it to show restaurants that deliver to you and to bring your food to the right door. We use it only while you use the app.'),
  rider: t('We need it to give you orders near you and to show customers where their food is.'),
  restaurant: t('We need it to put your restaurant on the map, so riders can find you.'),
};

type VerifyResult = { isNew: false; user: SessionUser } | { isNew: true; ticket: string };

interface Props {
  role: PhoneRole;
  next: string | null;
  /** The person is logged in: remember them and go to `path`, or to their first page. */
  onEnter: (user: SessionUser, path?: string) => void;
}

export function PhoneLogin(props: Props) {
  return (
    <CustomerLocationProvider>
      <Steps {...props} />
    </CustomerLocationProvider>
  );
}

function Steps({ role, next, onEnter }: Props) {
  const location = useCustomerLocation();
  // Kept for this tab, because choosing a language reloads the page.
  const [signup, setSignup] = useState<Signup | null>(() => savedSignup(role));
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (location.status !== 'on') return <LocationStep role={role} />;

  if (signup) {
    return (
      <NewAccount
        role={role}
        next={next}
        signup={signup}
        onEnter={onEnter}
        onRestart={() => {
          clearSignup();
          setSignup(null);
          setSentTo(null);
        }}
      />
    );
  }

  if (!sentTo) return <PhoneStep role={role} phone={phone} onPhone={setPhone} onSent={setSentTo} />;

  return (
    <OtpStep
      role={role}
      phone={sentTo}
      onChangeNumber={() => setSentTo(null)}
      onDone={(result) => {
        if (result.isNew) {
          const fresh: Signup = { role, phone: sentTo, ticket: result.ticket, step: 'language', at: Date.now() };
          saveSignup(fresh);
          setSignup(fresh);
        } else if (languageWasPicked()) {
          // They chose a language on this page just now: keep that one.
          const language = currentLanguage();
          void api
            .put('/auth/language', { language })
            .catch(() => undefined)
            .then(() => onEnter({ ...result.user, language }));
        } else {
          onEnter(result.user);
        }
      }}
    />
  );
}

function LocationStep({ role }: { role: PhoneRole }) {
  const location = useCustomerLocation();
  const blocked = location.status === 'denied' || location.status === 'unavailable';
  return (
    <AuthShell title={t('Turn on your location')}>
      <span className="welcome-art location">
        <MapPin size={40} aria-hidden="true" />
      </span>
      <p>{t(WHY_LOCATION[role])}</p>
      <Button size="lg" block icon={<MapPin size={18} />} loading={location.status === 'checking'} onClick={() => void location.ask()}>
        {blocked ? t('Try again') : t('Allow while using the app')}
      </Button>
      {blocked && <LocationHelp status={location.status} />}
    </AuthShell>
  );
}

function PhoneStep({
  role,
  phone,
  onPhone,
  onSent,
}: {
  role: PhoneRole;
  phone: string;
  onPhone: (phone: string) => void;
  onSent: (phone: string) => void;
}) {
  const { smsReady, demoAccounts } = useConfig();
  const send = useMutation({
    mutationFn: () => api.post('/auth/otp/send', { role, phone }),
    onSuccess: () => onSent(phone),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate();
  };
  const problem = send.error ? (fieldErrors(send.error).phone ?? errorMessage(send.error)) : null;
  return (
    <AuthShell title={t('Enter your mobile number')} intro={t('We will send you a 4-digit OTP.')}>
      <form className="stack" onSubmit={submit} noValidate>
        <label className="field">
          <span>{t('Mobile number')}</span>
          <span className="input-wrap">
            <span className="input-prefix" aria-hidden="true">
              +91
            </span>
            <input
              className="input"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              autoFocus
              required
              value={phone}
              // A pasted number may have +91, a leading 0 or spaces.
              onChange={(e) =>
                onPhone(
                  e.target.value
                    .replace(/\D/g, '')
                    .replace(/^(?:91|0)(?=\d{10}$)/, '')
                    .slice(0, 10),
                )
              }
              aria-invalid={Boolean(problem)}
              aria-describedby="phone-problem"
            />
          </span>
        </label>
        <div id="phone-problem">
          <FormError message={problem} />
        </div>
        <Button type="submit" size="lg" block loading={send.isPending} disabled={phone.length !== 10}>
          {t('Send OTP')}
        </Button>
      </form>
      {(role !== 'customer' || !smsReady || demoAccounts) && (
        <p className="muted small">
          {t('Have a password?')} <Link to={`/login?role=${role}&with=password`}>{t('Log in with password')}</Link>
        </p>
      )}
    </AuthShell>
  );
}

function OtpStep({
  role,
  phone,
  onChangeNumber,
  onDone,
}: {
  role: PhoneRole;
  phone: string;
  onChangeNumber: () => void;
  onDone: (result: VerifyResult) => void;
}) {
  const { smsReady } = useConfig();
  const [code, setCode] = useState('');
  const [sentAt, setSentAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((sentAt + OTP_MINUTES * 60_000 - now) / 1000));
  const resendIn = Math.max(0, Math.ceil((sentAt + OTP_RESEND_SECONDS * 1000 - now) / 1000));

  const verify = useMutation({
    mutationFn: (value: string) => api.post<VerifyResult>('/auth/otp/verify', { role, phone, code: value }),
    onSuccess: onDone,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 400) setCode('');
    },
  });
  const resend = useMutation({
    mutationFn: () => api.post('/auth/otp/send', { role, phone }),
    onSuccess: () => {
      setCode('');
      verify.reset();
      setSentAt(Date.now());
      setNow(Date.now());
    },
  });
  const error = verify.error ?? resend.error;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === 4 && !verify.isPending) verify.mutate(code);
  };

  return (
    <AuthShell title={t('Enter the OTP')}>
      <p className="otp-sent">
        {t('Sent to +91 {0}', phone)}{' '}
        <button type="button" className="link-button" onClick={onChangeNumber}>
          <Pencil size={14} aria-hidden="true" /> {t('Change number')}
        </button>
      </p>
      {!smsReady && (
        <p className="notice small">{t('SMS is not set up yet, so no message will come. The owner can see your OTP under Owner, Login codes.')}</p>
      )}
      <form className="stack" onSubmit={submit} noValidate>
        <label className="field">
          <span>{t('4-digit OTP')}</span>
          <input
            className="input otp-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            autoFocus
            value={code}
            onChange={(e) => {
              const value = e.target.value.replace(/\D/g, '').slice(0, 4);
              setCode(value);
              if (value.length === 4 && !verify.isPending) verify.mutate(value);
            }}
            aria-invalid={Boolean(verify.error)}
          />
        </label>
        <FormError message={error ? (fieldErrors(error).code ?? errorMessage(error)) : null} />
        <Button type="submit" size="lg" block loading={verify.isPending} disabled={code.length !== 4}>
          {t('Submit')}
        </Button>
      </form>
      <div className="otp-foot small">
        <span className="muted" role="timer">
          {left ? t('OTP is valid for {0}', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`) : t('This OTP has expired.')}
        </span>
        {resendIn ? (
          <span className="muted">{t('Resend in {0} s', resendIn)}</span>
        ) : (
          <button type="button" className="link-button" disabled={resend.isPending} onClick={() => resend.mutate()}>
            {t('Resend OTP')}
          </button>
        )}
      </div>
    </AuthShell>
  );
}
