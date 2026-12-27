// Where admins may log in: the office on the map, keys for logins that wait, and approved devices.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import type { AdminDevice, AdminLoginRequest, Settings } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable, Skeleton } from '../../components/ui/Feedback.tsx';
import { FormError, Switch, TextField } from '../../components/ui/Form.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { formatDateTime, formatDistance, formatTime } from '../../lib/format.ts';
import { currentPosition } from '../../lib/geo.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

const PinPicker = lazy(() => import('../../components/map/PinPicker.tsx'));

type Office = Pick<Settings, 'officeLock' | 'officeLat' | 'officeLng' | 'officeRadiusMetres'>;
interface Access {
  office: Office;
  requests: AdminLoginRequest[];
  devices: AdminDevice[];
}
const KEY = ['owner-admin-access'];

export default function AdminAccessPage() {
  const { settings } = useConfig();
  usePageTitle('Admin access', settings.appName);
  const client = useQueryClient();
  const [removing, setRemoving] = useState<AdminDevice | null>(null);
  const query = useQuery({ queryKey: KEY, queryFn: () => api.get<Access>('/owner/admin-access'), refetchInterval: 5000 });
  return (
    <div>
      <PageHeader title="Admin access" subtitle="Admins log in at the office. A new device or another place needs a key from you." />
      <Loadable query={query}>
        {({ office, requests, devices }) => (
          <div className="stack">
            {office.officeLock && (
              <section className="panel stack" aria-labelledby="keys-title">
                <h2 id="keys-title">Keys to give</h2>
                {requests.length ? (
                  <ul className="handover-list">
                    {requests.map((r) => (
                      <li key={r.id}>
                        <div>
                          <strong>{r.name}</strong>
                          <span className="small">
                            {r.device}, <Place place={r} />
                          </span>
                          <strong className="made-password">{r.key}</strong>
                          <span className="muted small">Works once, on that device only, until {formatTime(r.expiresAt)}.</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No admin is waiting for a key.</p>
                )}
                <p className="notice notice-amber small">Call the admin before you give a key. Never give it to someone who calls you.</p>
              </section>
            )}
            <OfficeForm office={office} />
            <section className="panel stack" aria-labelledby="devices-title">
              <h2 id="devices-title">Approved devices</h2>
              {devices.length ? (
                <ul className="handover-list">
                  {devices.map((d) => (
                    <li key={d.id}>
                      <div>
                        <strong>{d.name}</strong>
                        <span className="small">
                          {d.device}, <Place place={d} />
                        </span>
                        <span className="muted small">Last login {formatDateTime(d.lastUsedAt)}</span>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(d)}>
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">None yet. A device appears here after its first key.</p>
              )}
            </section>
          </div>
        )}
      </Loadable>
      {removing && (
        <ConfirmDialog
          title={`Remove this device of ${removing.name}?`}
          message="They are logged out everywhere and need a new key on this device."
          confirmLabel="Remove device"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            client.setQueryData(KEY, await api.delete<Access>(`/owner/admin-access/devices/${removing.id}`));
          }}
        />
      )}
    </div>
  );
}

function Place({ place }: { place: { lat: number; lng: number; metresFromOffice: number | null } }) {
  return (
    <a href={`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`} target="_blank" rel="noreferrer">
      {place.metresFromOffice === null ? 'see the place' : `${formatDistance(Math.round(place.metresFromOffice / 100) / 10)} from the office`}
    </a>
  );
}

function OfficeForm({ office }: { office: Office }) {
  const { settings } = useConfig();
  const client = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(office);
  const [radius, setRadius] = useState(String(office.officeRadiusMetres));
  const save = useMutation({
    mutationFn: () => api.put<Access>('/owner/admin-access', { ...value, officeRadiusMetres: Number(radius) || 0 }),
    onSuccess: (data) => {
      client.setQueryData(KEY, data);
      toast.success(data.office.officeLock ? 'Saved. Admins now log in at the office.' : 'Saved. The office lock is off.');
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const pin = value.officeLat !== null && value.officeLng !== null ? { lat: value.officeLat, lng: value.officeLng } : null;
  const locate = () =>
    currentPosition()
      .then(({ lat, lng }) => setValue((v) => ({ ...v, officeLat: lat, officeLng: lng })))
      .catch((error) => toast.error(errorMessage(error)));
  return (
    <form className="panel stack" onSubmit={submit} noValidate>
      <h2>Office</h2>
      <Switch
        label={value.officeLock ? 'Admins log in only at the office, or with a key' : 'Off: admins can log in anywhere'}
        checked={value.officeLock}
        onChange={(officeLock) => setValue((v) => ({ ...v, officeLock }))}
      />
      <div>
        <Button type="button" size="sm" variant="secondary" icon={<MapPin size={15} />} onClick={() => void locate()}>
          I am at the office now
        </Button>
      </div>
      <Suspense fallback={<Skeleton className="live-map pin-picker" />}>
        <PinPicker
          label="Office on the map"
          value={pin}
          area={settings}
          onChange={({ lat, lng }) => setValue((v) => ({ ...v, officeLat: lat, officeLng: lng }))}
        />
      </Suspense>
      <TextField
        label="How far around the office counts as the office (metres)"
        inputMode="numeric"
        hint="Indoors, a phone's location can be 50 to 100 metres off. Laptops can be further off: use more metres if they are refused."
        value={radius}
        onChange={(e) => setRadius(e.target.value)}
      />
      <p className="muted small">Switching this on logs every admin out once. Owners can always log in anywhere, so you cannot lock yourself out.</p>
      <FormError message={save.isError ? errorMessage(save.error) : null} />
      <div>
        <Button type="submit" loading={save.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}
