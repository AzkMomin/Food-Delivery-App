// Fees, commission, delivery area and store details.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { POLICIES } from '../../../shared/constants.ts';
import { fromPaise, toPaise } from '../../../shared/money.ts';
import type { Settings } from '../../../shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable, Skeleton } from '../../components/ui/Feedback.tsx';
import { FormError, Switch, TextAreaField, TextField } from '../../components/ui/Form.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { TestDataPanel } from './TestDataPanel.tsx';

const PinPicker = lazy(() => import('../../components/map/PinPicker.tsx'));

export default function OwnerSettingsPage() {
  const { settings } = useConfig();
  usePageTitle('Settings', settings.appName);
  const query = useQuery({ queryKey: ['owner-settings'], queryFn: () => api.get<{ settings: Settings }>('/owner/settings'), staleTime: 0 });
  return (
    <div>
      <PageHeader title="Settings" />
      <Loadable query={query}>{(data) => <SettingsForm initial={data.settings} />}</Loadable>
    </div>
  );
}

const MONEY_KEYS = ['deliveryFee', 'freeDeliveryAbove', 'platformFee', 'riderPayoutPerDelivery'] as const;
const NUMBER_KEYS = ['taxPercent', 'feeTaxPercent', 'defaultCommissionPercent', 'maxDeliveryKm', 'serviceAreaKm', 'referrerPoints', 'friendPoints'] as const;

function toText(s: Settings) {
  return {
    ...s,
    deliveryFee: fromPaise(s.deliveryFee),
    freeDeliveryAbove: fromPaise(s.freeDeliveryAbove),
    platformFee: fromPaise(s.platformFee),
    riderPayoutPerDelivery: fromPaise(s.riderPayoutPerDelivery),
    taxPercent: String(s.taxPercent),
    feeTaxPercent: String(s.feeTaxPercent),
    defaultCommissionPercent: String(s.defaultCommissionPercent),
    maxDeliveryKm: String(s.maxDeliveryKm),
    serviceAreaKm: String(s.serviceAreaKm),
    referrerPoints: String(s.referrerPoints),
    friendPoints: String(s.friendPoints),
    serviceablePincodes: s.serviceablePincodes.join(', '),
  };
}

function SettingsForm({ initial }: { initial: Settings }) {
  const client = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState(() => toText(initial));
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((current) => ({ ...current, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = { ...v };
      for (const key of MONEY_KEYS) {
        const paise = toPaise(v[key] || '0');
        if (paise === null) throw new Error('Amounts must be numbers, such as 39 or 39.50.');
        body[key] = paise;
      }
      for (const key of NUMBER_KEYS) {
        const n = Number(v[key]);
        if (!Number.isFinite(n)) throw new Error('Percentages and distance must be numbers.');
        body[key] = n;
      }
      body.serviceablePincodes = v.serviceablePincodes.split(/[\s,]+/).filter(Boolean);
      return api.put<{ settings: Settings }>('/owner/settings', body);
    },
    onSuccess: ({ settings }) => {
      client.setQueryData(['owner-settings'], { settings });
      setV(toText(settings));
      void client.invalidateQueries({ queryKey: ['config'] });
      toast.success('Settings saved');
    },
  });
  const errors = fieldErrors(save.error);
  const bind = (key: Exclude<keyof typeof v, 'acceptingOrders' | 'riderWebAccess' | 'riderSelfAssign' | 'serviceAreaLat' | 'serviceAreaLng'>) => ({
    value: v[key] as string,
    error: errors[key],
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <div className="stack">
      <form className="stack" onSubmit={submit} noValidate>
        <section className="panel stack">
          <h2>Store</h2>
          <Switch
            label={v.acceptingOrders ? 'Taking orders' : 'Paused. No new orders are accepted.'}
            checked={v.acceptingOrders}
            onChange={(x) => set('acceptingOrders', x)}
          />
          <div className="form-grid">
            <TextField label="App name" maxLength={30} {...bind('appName')} />
            <TextField label="Tagline" maxLength={80} {...bind('tagline')} />
            <TextField label="Support phone" optional type="tel" {...bind('supportPhone')} />
            <TextField label="Support email" optional type="email" {...bind('supportEmail')} />
          </div>
        </section>

        <section className="panel stack">
          <h2>Charges to customers</h2>
          <div className="form-grid">
            <TextField label="Delivery fee" prefix="₹" inputMode="decimal" {...bind('deliveryFee')} />
            <TextField
              label="Free delivery above"
              prefix="₹"
              inputMode="decimal"
              hint="0 means delivery is never free."
              {...bind('freeDeliveryAbove')}
            />
            <TextField label="Platform fee" prefix="₹" inputMode="decimal" {...bind('platformFee')} />
            <TextField label="Tax on food (%)" inputMode="decimal" hint="Confirm both tax rates with your accountant." {...bind('taxPercent')} />
            <TextField label="Tax on delivery and platform fees (%)" inputMode="decimal" {...bind('feeTaxPercent')} />
          </div>
        </section>

        <section className="panel stack">
          <h2>Refer a friend</h2>
          <p className="muted">
            Points are given after the new friend's first order is delivered. One point pays for ₹1 of food, and that ₹1 is your cost, not the
            restaurant's. Use 0 for both to switch this off.
          </p>
          <div className="form-grid">
            <TextField label="Points for the customer who shares" inputMode="numeric" {...bind('referrerPoints')} />
            <TextField label="Points for the new friend" inputMode="numeric" {...bind('friendPoints')} />
          </div>
        </section>

        <section className="panel stack">
          <h2>Restaurants and riders</h2>
          <div className="form-grid">
            <TextField
              label="Default commission (%)"
              inputMode="decimal"
              hint="Applies to orders placed from now on."
              {...bind('defaultCommissionPercent')}
            />
            <TextField label="Rider pay per delivery" prefix="₹" inputMode="decimal" {...bind('riderPayoutPerDelivery')} />
          </div>
        </section>

        <section className="panel stack">
          <h2>Rider app</h2>
          <p className="muted">
            Riders work in the Wahh! Zaika Rider app, which keeps sharing their location while the phone is locked. On the website they see these
            download links instead.
          </p>
          <div className="form-grid">
            <TextField label="Android download link" optional type="url" placeholder="https://" {...bind('riderAppAndroidUrl')} />
            <TextField
              label="iPhone download link"
              optional
              type="url"
              placeholder="https://"
              hint="An App Store or TestFlight link, once you have one."
              {...bind('riderAppIosUrl')}
            />
          </div>
          <p className="muted small">iPhone riders always use the website in Safari or Chrome, because there is no iPhone rider app yet.</p>
          <Switch
            label={v.riderWebAccess ? 'Android riders may also use the website (no background location)' : 'Android riders must use the app'}
            checked={v.riderWebAccess}
            onChange={(x) => set('riderWebAccess', x)}
          />
        </section>

        <section className="panel stack">
          <h2>Giving orders to riders</h2>
          <Switch
            label={v.riderSelfAssign ? 'Riders can also take new orders themselves' : 'Only admins assign orders to riders'}
            checked={v.riderSelfAssign}
            onChange={(x) => set('riderSelfAssign', x)}
          />
          <p className="muted small">
            When this is off, riders wait for an admin to assign them an order. Admins can change the rider of an order at any time.
          </p>
        </section>

        <section className="panel stack">
          <h2>{v.serviceAreaName || 'Delivery'} zone</h2>
          <p className="muted">
            Customers can order only to addresses inside this circle, and restaurants must be inside it too. Tap the map or drag the pin to move the
            centre.
          </p>
          <div className="form-grid">
            <TextField label="Area name" maxLength={40} hint="Shown to customers, for example Bhiwandi." {...bind('serviceAreaName')} />
            <TextField label="Area radius (km)" inputMode="decimal" hint="0 means deliver anywhere." {...bind('serviceAreaKm')} />
          </div>
          <Suspense fallback={<Skeleton className="live-map" />}>
            <PinPicker
              label="Centre of the delivery area"
              zoom={12}
              fitArea
              value={{ lat: v.serviceAreaLat, lng: v.serviceAreaLng }}
              onChange={(point) =>
                setV((current) => ({
                  ...current,
                  serviceAreaLat: point.lat,
                  serviceAreaLng: point.lng,
                }))
              }
              area={{
                lat: v.serviceAreaLat,
                lng: v.serviceAreaLng,
                km: Number(v.serviceAreaKm) || 0,
              }}
            />
          </Suspense>
          <p className="muted small">
            Centre: {v.serviceAreaLat.toFixed(5)}, {v.serviceAreaLng.toFixed(5)}
          </p>
          <div className="form-grid">
            <TextField label="Maximum distance from the restaurant (km)" inputMode="decimal" hint="0 means no limit." {...bind('maxDeliveryKm')} />
            <TextAreaField
              className="span-2"
              label="Serviceable PIN codes"
              optional
              rows={3}
              hint="Separate with commas. Leave empty to deliver to any PIN code."
              {...bind('serviceablePincodes')}
            />
          </div>
        </section>

        <section className="panel stack">
          <h2>Region</h2>
          <div className="form-grid">
            <TextField label="Currency code" maxLength={3} {...bind('currency')} />
            <TextField label="Number format" hint="For example en-IN" {...bind('locale')} />
            <TextField label="Time zone" hint="For example Asia/Kolkata" {...bind('timezone')} />
          </div>
        </section>

        <section className="panel stack">
          <h2>Policy pages</h2>
          <p className="muted small">
            Write your own, or paste what your lawyer gives you. A page is linked at the bottom of the site once it has text.
          </p>
          {POLICIES.map((policy) => (
            <TextAreaField key={policy.slug} label={policy.title} optional rows={5} maxLength={20000} {...bind(policy.field)} />
          ))}
        </section>

        <FormError message={save.error ? (Object.values(errors)[0] ?? errorMessage(save.error)) : null} />
        <div className="sticky-save">
          <Button type="submit" size="lg" loading={save.isPending}>
            Save settings
          </Button>
        </div>
      </form>
      <TestDataPanel />
    </div>
  );
}
