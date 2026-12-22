import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Address } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, SelectField, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { LocationField } from '../../components/map/LocationField.tsx';
import { useAuth } from '../../state/auth.tsx';
import { t } from '../../lib/i18n.ts';

export function AddressDialog({ address, onClose, onSaved }: { address?: Address; onClose: () => void; onSaved?: (a: Address) => void }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [form, setForm] = useState(() => ({
    label: address?.label ?? 'Home',
    recipientName: address?.recipientName ?? user?.name ?? '',
    phone: address?.phone ?? user?.phone ?? '',
    line1: address?.line1 ?? '',
    line2: address?.line2 ?? '',
    landmark: address?.landmark ?? '',
    city: address?.city ?? '',
    pincode: address?.pincode ?? '',
    lat: address?.lat ?? null,
    lng: address?.lng ?? null,
  }));

  const save = useMutation({
    mutationFn: () =>
      address ? api.put<{ address: Address }>(`/me/addresses/${address.id}`, form) : api.post<{ address: Address }>('/me/addresses', form),
    onSuccess: async ({ address: saved }) => {
      await client.invalidateQueries({ queryKey: ['addresses'] });
      onSaved?.(saved);
      onClose();
    },
  });
  const errors = fieldErrors(save.error);
  const bind = (key: keyof typeof form) => ({
    value: String(form[key] ?? ''),
    error: errors[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Modal
      title={address ? t('Edit address') : t('Add delivery address')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button type="submit" form="address-form" loading={save.isPending}>
            {t('Save address')}
          </Button>
        </>
      }
    >
      <form id="address-form" className="form-grid" onSubmit={submit} noValidate>
        <LocationField
          className="span-2"
          what={t('your door')}
          value={form.lat !== null && form.lng !== null ? { lat: form.lat, lng: form.lng } : null}
          onChange={(point) => setForm((f) => ({ ...f, ...point }))}
          error={errors.lat}
        />
        <TextField className="span-2" label={t('Flat / house and building')} autoComplete="address-line1" {...bind('line1')} />
        <TextField className="span-2" label={t('Area / street')} optional autoComplete="address-line2" {...bind('line2')} />
        <TextField label={t('City')} autoComplete="address-level2" {...bind('city')} />
        <TextField label={t('PIN code')} inputMode="numeric" maxLength={6} autoComplete="postal-code" {...bind('pincode')} />
        <TextField className="span-2" label={t('Landmark')} optional {...bind('landmark')} />
        <TextField label={t("Receiver's name")} autoComplete="name" {...bind('recipientName')} />
        <TextField label={t('Mobile number')} type="tel" inputMode="tel" autoComplete="tel" {...bind('phone')} />
        <SelectField label={t('Save as')} {...bind('label')}>
          {[...new Set(['Home', 'Work', 'Other', form.label])].map((label) => (
            <option key={label} value={label}>
              {t(label)}
            </option>
          ))}
        </SelectField>
        <div className="span-2">
          <FormError message={save.error && !Object.keys(errors).length ? errorMessage(save.error) : null} />
        </div>
      </form>
    </Modal>
  );
}

export function addressText(a: { line1: string; line2: string; landmark: string; city: string; pincode: string }) {
  return [a.line1, a.line2, a.landmark, a.city, a.pincode].filter(Boolean).join(', ');
}
