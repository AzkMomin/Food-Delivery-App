// Name, phone and password. Used by every role.
import { useMutation } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { SessionUser } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { useSignOut } from '../../components/layout/PanelLayout.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';

function ProfileForm({ user }: { user: SessionUser }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const save = useMutation({
    mutationFn: () => api.patch<{ user: SessionUser }>('/auth/profile', { name, phone }),
    onSuccess: ({ user }) => {
      setUser(user);
      toast.success('Profile saved');
    },
  });
  const errors = fieldErrors(save.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form className="panel stack" onSubmit={submit} noValidate>
      <h2>Your details</h2>
      <TextField label="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
      <TextField label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} />
      <TextField label="Email" value={user.email} readOnly disabled hint="Email cannot be changed." />
      <FormError message={save.error && !Object.keys(errors).length ? errorMessage(save.error) : null} />
      <Button type="submit" loading={save.isPending}>
        Save details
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
      toast.success('Password changed. Other devices were signed out.');
    },
  });
  const errors = fieldErrors(change.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    change.mutate();
  };
  return (
    <form className="panel stack" onSubmit={submit} noValidate>
      <h2>Change password</h2>
      <PasswordField label="Current password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} error={errors.currentPassword} />
      <PasswordField label="New password" autoComplete="new-password" hint="At least 8 characters" value={newPassword} onChange={(e) => setNew(e.target.value)} error={errors.newPassword} />
      <FormError message={change.error && !Object.keys(errors).length ? errorMessage(change.error) : null} />
      <Button type="submit" variant="secondary" loading={change.isPending}>
        Change password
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
      <div className="account-grid">
        <ProfileForm key={user.id} user={user} />
        <PasswordForm />
      </div>
      <Button variant="secondary" onClick={signOut} icon={<LogOut size={16} />}>
        Sign out
      </Button>
    </div>
  );
}
