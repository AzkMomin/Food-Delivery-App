// Small account dialogs shared by the admin and owner screens.
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { useToast } from '../../state/toast.tsx';
import { t } from '../../lib/i18n.ts';
import { emptyRider, RiderFields, type RiderValues } from './RiderFields.tsx';

export interface PersonValues extends RiderValues {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export function AddPersonDialog({
  title,
  rider = false,
  phoneOnly = false,
  extra,
  onSave,
  onClose,
}: {
  title: string;
  /** Also asks for the rider's vehicle, licence, bank account, address, email and password. */
  rider?: boolean;
  /** Customers log in with their phone number and an OTP: no email or password. */
  phoneOnly?: boolean;
  extra?: ReactNode;
  onSave: (values: PersonValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState<PersonValues>({ name: '', email: '', phone: '', password: '', ...emptyRider });
  const save = useMutation({
    mutationFn: () => onSave(values),
    onSuccess: () => {
      toast.success(t('Account created'));
      onClose();
    },
  });
  const errors = fieldErrors(save.error);
  const bind = (key: 'name' | 'email' | 'phone' | 'password') => ({
    value: values[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Modal
      title={title}
      size={rider ? 'lg' : 'md'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="person-form" loading={save.isPending}>
            {t('Create account')}
          </Button>
        </>
      }
    >
      <form id="person-form" className="stack" onSubmit={submit} noValidate>
        {extra}
        <TextField label={t('Full name')} autoComplete="off" data-autofocus {...bind('name')} />
        <TextField label={t('Mobile number')} type="tel" inputMode="tel" autoComplete="off" {...bind('phone')} />
        {rider ? null : phoneOnly ? (
          <p className="muted small">They log in with this number and an OTP. No password is needed.</p>
        ) : (
          <>
            <TextField label={t('Email')} type="email" autoComplete="off" {...bind('email')} />
            <PasswordField
              label={t('Temporary password')}
              autoComplete="new-password"
              hint={t('At least 8 characters. Ask them to change it.')}
              {...bind('password')}
            />
          </>
        )}
        {rider && (
          <>
            <RiderFields values={values} errors={errors} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />
            <fieldset className="form-group">
              <legend>Login</legend>
              <p className="muted small">
                They can always log in with their mobile number and an OTP. With a password they can also use mobile number (or email) and password.
              </p>
              <div className="form-grid">
                <TextField label={t('Email')} optional type="email" autoComplete="off" {...bind('email')} />
                <PasswordField
                  label={t('Temporary password')}
                  optional
                  autoComplete="new-password"
                  hint={t('At least 8 characters. Ask them to change it.')}
                  {...bind('password')}
                />
              </div>
            </fieldset>
          </>
        )}
        <FormError message={save.error && !Object.keys(errors).length ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}

/** Easy to read out and type: no letters and digits that look alike. */
function makePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => letters[n % letters.length]).join('');
}

/** `login`: what they type together with the password (their email or mobile number). */
export function ResetPasswordDialog({ name, path, login, onClose }: { name: string; path: string; login?: string; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [made, setMade] = useState(false);
  const save = useMutation({
    mutationFn: () => api.post(path, { password }),
    onSuccess: () => {
      toast.success(t('Password reset. Share the new password with them.'));
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Modal
      title={t('Reset password for {0}', name)}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="reset-form" loading={save.isPending}>
            {t('Set password')}
          </Button>
        </>
      }
    >
      <form id="reset-form" className="stack" onSubmit={submit} noValidate>
        {login && (
          <p>
            Login: <strong>{login}</strong>
          </p>
        )}
        {made && (
          <p className="notice">
            New password: <strong className="made-password">{password}</strong>
          </p>
        )}
        <PasswordField
          label={t('New password')}
          autoComplete="new-password"
          hint={t('At least 8 characters')}
          data-autofocus
          value={password}
          onChange={(e) => {
            setMade(false);
            setPassword(e.target.value);
          }}
          error={fieldErrors(save.error).password}
        />
        <div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setPassword(makePassword());
              setMade(true);
            }}
          >
            Make a password for me
          </Button>
        </div>
        <p className="muted small">They are logged out everywhere. Give them the new password yourself; it is not shown again.</p>
        <FormError message={save.error && !fieldErrors(save.error).password ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}
