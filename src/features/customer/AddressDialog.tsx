import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LocateFixed } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Address } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, SelectField, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { currentPosition } from '../../lib/geo.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';

export function AddressDialog({ address, onClose, onSaved }: { address?: Address; onClose: () => void; onSaved?: (a: Address) => void }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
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
  const [locating, setLocating] = useState(false);

  const save = useMutation({
    mutationFn: () => (address ? api.put<{ address: Address }>(`/me/addresses/${address.id}`, form) : api.post<{ address: Address }>('/me/addresses', form)),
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

  async function useLocation() {
    setLocating(true);
    try {
      const position = await currentPosition();
      setForm((f) => ({ ...f, ...position }));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLocating(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Modal
      title={address ? 'Edit address' : 'Add delivery address'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="address-form" loading={save.isPending}>
            Save address
          </Button>
        </>
      }
    >
      <form id="address-form" className="form-grid" onSubmit={submit} noValidate>
        <div className="span-2 location-row">
          <Button variant="secondary" size="sm" onClick={useLocation} loading={locating} icon={<LocateFixed size={16} />}>
            {form.lat ? 'Update my location' : 'Use my current location'}
          </Button>
          {form.lat ? (
            <span className="muted small">
              Location pinned.{' '}
              <button type="button" className="link-button" onClick={() => setForm((f) => ({ ...f, lat: null, lng: null }))}>
                Remove
              </button>
            </span>
          ) : (
            <span className="muted small">Helps the rider find you.</span>
          )}
        </div>
        <TextField className="span-2" label="Flat / house and building" autoComplete="address-line1" {...bind('line1')} />
        <TextField className="span-2" label="Area / street" optional autoComplete="address-line2" {...bind('line2')} />
        <TextField label="City" autoComplete="address-level2" {...bind('city')} />
        <TextField label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...bind('pincode')} />
        <TextField className="span-2" label="Landmark" optional {...bind('landmark')} />
        <TextField label="Receiver's name" autoComplete="name" {...bind('recipientName')} />
        <TextField label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" {...bind('phone')} />
        <SelectField label="Save as" {...bind('label')}>
          {[...new Set(['Home', 'Work', 'Other', form.label])].map((label) => (
            <option key={label}>{label}</option>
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
