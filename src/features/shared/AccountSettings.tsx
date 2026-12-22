// Name, phone and password. Used by every role.
import { useMutation } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { isPhoneRole } from '../../../shared/constants.ts';
import type { SessionUser } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { useSignOut } from '../../components/layout/AccountMenu.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { LanguageSetting } from '../auth/LanguagePicker.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { t } from '../../lib/i18n.ts';

function ProfileForm({ user }: { user: SessionUser }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const save = useMutation({
    mutationFn: () => api.patch<{ user: SessionUser }>('/auth/profile', { name, phone }),
    onSuccess: ({ user }) => {
      setUser(user);
      toast.success(t('Profile saved'));
    },
  });
  const errors = fieldErrors(save.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form className="panel stack" onSubmit={submit} noValidate>
      <h2>{t('Your details')}</h2>
      <TextField label={t('Full name')} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
      <TextField
        label={t('Mobile number')}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={errors.phone}
        readOnly={isPhoneRole(user.role)}
        disabled={isPhoneRole(user.role)}
        hint={isPhoneRole(user.role) ? t('You log in with this number. Contact support to change it.') : undefined}
      />
      {user.email && <TextField label={t('Email')} value={user.email} readOnly disabled hint={t('Email cannot be changed.')} />}
      <FormError message={save.error && !Object.keys(errors).length ? errorMessage(save.error) : null} />
      <Button type="submit" loading={save.isPending}>
        {t('Save details')}
      </Button>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const change = useMutation({
    mutationFn: () => api.post('/auth/password', { currentPassword, newPassword }),
    onSuccess: () => {
      setCurrent('');
      setNew('');
      toast.success(t('Password changed. Other devices were signed out.'));
    },
  });
  const errors = fieldErrors(change.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    change.mutate();
  };
  return (
    <form className="panel stack" onSubmit={submit} noValidate>
      <h2>{t('Change password')}</h2>
      <PasswordField
        label={t('Current password')}
        autoComplete="current-password"
        value={currentPassword}
        onChange={(e) => setCurrent(e.target.value)}
        error={errors.currentPassword}
      />
      <PasswordField
        label={t('New password')}
        autoComplete="new-password"
        hint={t('At least 8 characters')}
        value={newPassword}
        onChange={(e) => setNew(e.target.value)}
        error={errors.newPassword}
      />
      <FormError message={change.error && !Object.keys(errors).length ? errorMessage(change.error) : null} />
      <Button type="submit" variant="secondary" loading={change.isPending}>
        {t('Change password')}
      </Button>
    </form>
  );
}

export function AccountSettings() {
  const { user } = useAuth();
  const signOut = useSignOut();
  if (!user) return null;
  return (
    <div className="account-settings">
      {isPhoneRole(user.role) && <LanguageSetting />}
      <div className="account-grid">
        <ProfileForm key={user.id} user={user} />
        {user.hasPassword && <PasswordForm />}
      </div>
      <Button variant="secondary" onClick={signOut} icon={<LogOut size={16} />}>
        {t('Log out')}
      </Button>
    </div>
  );
}
