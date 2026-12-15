// Restaurant details. Used by partners (their own) and admins (any).
import { LocateFixed } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { fromPaise, toPaise } from '../../../shared/money.ts';
import type { ManagedRestaurant } from '../../../shared/types.ts';
import { errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError, Switch, TextAreaField, TextField } from '../../components/ui/Form.tsx';
import { currentPosition } from '../../lib/geo.ts';
import { useToast } from '../../state/toast.tsx';
import { CuisinePicker } from './CuisinePicker.tsx';
import { PhotoUpload } from './PhotoUpload.tsx';

export function useRestaurantForm(initial?: ManagedRestaurant) {
  const [values, setValues] = useState(() => ({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    cuisines: initial?.cuisines ?? [],
    phone: initial?.phone ?? '',
    address: initial?.address ?? '',
    city: initial?.city ?? '',
    pincode: initial?.pincode ?? '',
    fssaiNumber: initial?.fssaiNumber ?? '',
    lat: initial?.lat ?? (null as number | null),
    lng: initial?.lng ?? (null as number | null),
    imageUrl: initial?.imageUrl ?? '',
    offerText: initial?.offerText ?? '',
    costForTwo: initial ? fromPaise(initial.costForTwo) : '',
    deliveryMinutes: String(initial?.deliveryMinutes ?? 35),
    minOrder: initial ? fromPaise(initial.minOrder) : '0',
    isPureVeg: initial?.isPureVeg ?? false,
  }));

  /** The request body, or an Error naming the field to fix. */
  function body() {
    const costForTwo = toPaise(values.costForTwo || '0');
    const minOrder = toPaise(values.minOrder || '0');
    if (costForTwo === null) throw new Error('Enter the average cost for two as a number.');
    if (minOrder === null) throw new Error('Enter the minimum order as a number.');
    return { ...values, costForTwo, minOrder, deliveryMinutes: Math.round(Number(values.deliveryMinutes)) || 0 };
  }

  return {
    values,
    body,
    set: <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => setValues((v) => ({ ...v, [key]: value })),
  };
}

export function RestaurantFields({ form, error }: { form: ReturnType<typeof useRestaurantForm>; error?: unknown }) {
  const toast = useToast();
  const [locating, setLocating] = useState(false);
  const errors = fieldErrors(error);
  // Fields may be nested under "restaurant." when sent by admins.
  const err = (key: string) => errors[key] ?? errors[`restaurant.${key}`];
  const bind = (key: 'name' | 'phone' | 'address' | 'city' | 'pincode' | 'fssaiNumber' | 'offerText' | 'costForTwo' | 'deliveryMinutes' | 'minOrder') => ({
    value: form.values[key],
    error: err(key),
    onChange: (e: { target: { value: string } }) => form.set(key, e.target.value),
  });

  async function locate() {
    setLocating(true);
    try {
      const position = await currentPosition();
      form.set('lat', position.lat);
      form.set('lng', position.lng);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="form-grid">
      <TextField className="span-2" label="Restaurant name" maxLength={80} {...bind('name')} />
      <TextAreaField
        className="span-2"
        label="Description"
        optional
        rows={2}
        maxLength={400}
        value={form.values.description}
        onChange={(e) => form.set('description', e.target.value)}
        error={err('description')}
      />
      <div className="span-2">
        <CuisinePicker value={form.values.cuisines} onChange={(v) => form.set('cuisines', v)} error={err('cuisines')} />
      </div>
      <TextField label="Phone number" type="tel" inputMode="tel" {...bind('phone')} />
      <TextField label="Offer line" optional placeholder="Free dessert above ₹799" maxLength={60} {...bind('offerText')} />
      <TextField
        className="span-2"
        label="FSSAI licence number"
        optional
        inputMode="numeric"
        maxLength={17}
        hint="14 digits. Shown on the restaurant page, as Indian food rules require."
        {...bind('fssaiNumber')}
      />
      <TextField className="span-2" label="Address" {...bind('address')} />
      <TextField label="City" {...bind('city')} />
      <TextField label="PIN code" inputMode="numeric" maxLength={6} {...bind('pincode')} />
      <div className="span-2 location-row">
        <Button variant="secondary" size="sm" onClick={locate} loading={locating} icon={<LocateFixed size={16} />}>
          {form.values.lat ? 'Update location' : 'Use this device’s location'}
        </Button>
        <span className="muted small">
          {form.values.lat ? `Pinned at ${form.values.lat}, ${form.values.lng}` : 'Tap while you are at the restaurant. Used for delivery distance.'}
        </span>
      </div>
      <TextField label="Average cost for two" prefix="₹" inputMode="decimal" {...bind('costForTwo')} />
      <TextField label="Minimum order" prefix="₹" inputMode="decimal" {...bind('minOrder')} />
      <TextField label="Delivery time (minutes)" type="number" inputMode="numeric" min={10} max={120} {...bind('deliveryMinutes')} />
      <div className="field switch-field">
        <Switch label="Pure vegetarian" checked={form.values.isPureVeg} onChange={(v) => form.set('isPureVeg', v)} />
      </div>
      <div className="span-2">
        <PhotoUpload label="Cover photo" name={form.values.name || 'restaurant'} value={form.values.imageUrl} onChange={(url) => form.set('imageUrl', url)} />
      </div>
    </div>
  );
}

export function RestaurantFormShell({
  onSubmit,
  pending,
  error,
  submitLabel,
  children,
}: {
  onSubmit: () => void;
  pending: boolean;
  error: unknown;
  submitLabel: string;
  children: ReactNode;
}) {
  const errors = fieldErrors(error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {children}
      <FormError message={error ? (Object.values(errors)[0] ?? errorMessage(error)) : null} />
      <div>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
