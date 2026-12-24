// Small account dialogs shared by the admin and owner screens.
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { VEHICLE_TYPES, type VehicleType } from '../../../shared/constants.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, SelectField, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { useToast } from '../../state/toast.tsx';
import { t } from '../../lib/i18n.ts';

export interface PersonValues {
  name: string;
  email: string;
  phone: string;
  password: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
}

export function AddPersonDialog({
  title,
  vehicle = false,
  phoneOnly = false,
  extra,
  onSave,
  onClose,
}: {
  title: string;
  vehicle?: boolean;
  /** Customers and riders log in with their phone number and an OTP: no email or password. */
  phoneOnly?: boolean;
  extra?: ReactNode;
  onSave: (values: PersonValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState<PersonValues>({ name: '', email: '', phone: '', password: '', vehicleType: 'motorbike', vehicleNumber: '' });
  const save = useMutation({
    mutationFn: () => onSave(values),
    onSuccess: () => {
      toast.success(t('Account created'));
      onClose();
    },
  });
  const errors = fieldErrors(save.error);
  const bind = (key: 'name' | 'email' | 'phone' | 'password' | 'vehicleNumber') => ({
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
        {phoneOnly ? (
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
        {vehicle && (
          <>
            <SelectField
              label={t('Vehicle')}
              value={values.vehicleType}
              onChange={(e) => setValues((v) => ({ ...v, vehicleType: e.target.value as VehicleType }))}
            >
              {VEHICLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type[0]!.toUpperCase() + type.slice(1)}
                </option>
              ))}
            </SelectField>
            <TextField
              label={t('Vehicle number')}
              optional={values.vehicleType === 'bicycle'}
              autoCapitalize="characters"
              {...bind('vehicleNumber')}
            />
          </>
        )}
        <FormError message={save.error && !Object.keys(errors).length ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}

export function ResetPasswordDialog({ name, path, onClose }: { name: string; path: string; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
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
        <PasswordField
          label={t('New password')}
          autoComplete="new-password"
          hint={t('At least 8 characters')}
          data-autofocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors(save.error).password}
        />
        <FormError message={save.error && !fieldErrors(save.error).password ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}
