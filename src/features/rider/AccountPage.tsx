import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Trash2 } from 'lucide-react';
import { useId, useState, type ChangeEvent } from 'react';
import type { RiderDay, RiderProfile } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { PersonPhoto } from '../../components/ui/PersonPhoto.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { t } from '../../lib/i18n.ts';
import { uploadPhoto } from '../../lib/image.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { AccountSettings } from '../shared/AccountSettings.tsx';
import { RiderDocuments, useRiderFile } from '../shared/RiderDocuments.tsx';
import { DayPicker, RiderDayView } from '../shared/RiderDayView.tsx';
import { useRiderContext } from './RiderLayout.tsx';
import { RIDER_KEY, useRiderProfile } from './useRider.ts';

export default function RiderAccountPage() {
  const { pending } = useRiderContext();
  const { settings } = useConfig();
  const profile = useRiderProfile(!pending);
  usePageTitle(t('Account'), settings.appName);
  return (
    <div className="stack">
      <PageHeader
        title={t('Account')}
        subtitle={profile.data ? `${t(profile.data.profile.vehicleType)}, ${profile.data.profile.vehicleNumber || t('no number')}` : undefined}
      />
      {profile.data && <PhotoPanel photoUrl={profile.data.profile.photoUrl} />}
      <PapersPanel />
      <AccountSettings />
      {!pending && <MyDay />}
    </div>
  );
}

/** Photos of the rider's papers, and what the office has on file. Also open while waiting for approval. */
function PapersPanel() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <section className="panel stack" aria-labelledby="papers-title">
      <h2 id="papers-title">{t('Your documents')}</h2>
      <p className="muted small">{t('Take a clear photo of each one. Only you and the office can see them.')}</p>
      <RiderDocuments riderId={user.id} />
      <OfficeDetails riderId={user.id} />
    </section>
  );
}

function OfficeDetails({ riderId }: { riderId: number }) {
  const file = useRiderFile(riderId).data?.file;
  if (!file) return null;
  const { details } = file;
  const rows = [
    [t('Driving licence number'), details.licenceNumber],
    [t('Address'), details.address],
    [t('Alternate mobile number'), details.alternatePhone],
    [t('Bank account'), details.accountNumber && `${'•'.repeat(4)}${details.accountNumber.slice(-4)}, ${details.ifsc}`],
  ].filter(([, value]) => value);
  if (!rows.length) return null;
  return (
    <>
      <dl className="bill">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="muted small">{t('Something wrong here? Ask the office to change it.')}</p>
    </>
  );
}

/** The picture customers see when this rider brings their order. */
function PhotoPanel({ photoUrl }: { photoUrl: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const id = useId();
  const save = useMutation({
    mutationFn: async (file: File | null) =>
      api.put<{ profile: RiderProfile }>('/rider/photo', { photoUrl: file ? await uploadPhoto(file, 480) : '' }),
    onSuccess: (data, file) => {
      client.setQueryData(RIDER_KEY, data);
      toast.success(file ? t('Photo saved') : t('Photo removed'));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) save.mutate(file);
  };
  return (
    <section className="panel rider-photo" aria-labelledby="photo-title">
      <PersonPhoto src={photoUrl} name={user?.name ?? ''} size={84} />
      <div>
        <h2 id="photo-title">{t('Your photo')}</h2>
        <p className="muted small">{t('Customers see it when you bring their order. Use a clear photo of your face.')}</p>
        <div className="photo-actions">
          <label htmlFor={id} className={`btn btn-secondary btn-sm ${save.isPending ? 'disabled' : ''}`}>
            <Camera size={16} aria-hidden="true" />
            <span>{save.isPending ? t('Uploading…') : photoUrl ? t('Change photo') : t('Upload photo')}</span>
          </label>
          <input id={id} className="sr-only" type="file" accept="image/*" onChange={pick} disabled={save.isPending} />
          {photoUrl && (
            <Button variant="ghost" size="sm" icon={<Trash2 size={16} />} onClick={() => save.mutate(null)} disabled={save.isPending}>
              {t('Remove')}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

function MyDay() {
  const [day, setDay] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['rider-day', day],
    queryFn: () => api.get<{ day: RiderDay }>(`/rider/day${day ? `?day=${day}` : ''}`),
    placeholderData: keepPreviousData,
  });
  return (
    <section className="panel stack" aria-labelledby="my-day">
      <Loadable query={query}>
        {({ day: data }) => (
          <>
            <div className="section-head">
              <h2 id="my-day">{t('Your login record')}</h2>
              <DayPicker day={data.day} onChange={setDay} />
            </div>
            <RiderDayView day={data} />
            <p className="muted small">{t('The admin and the owner can see this too.')}</p>
          </>
        )}
      </Loadable>
    </section>
  );
}
