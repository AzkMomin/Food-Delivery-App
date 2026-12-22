// "Where exactly?": a pin on a map, with a button to use the phone's location,
// and a line saying whether the pin is inside the delivery area.
import { CircleAlert, CircleCheck, LocateFixed } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import { areaCheck, currentPosition } from '../../lib/geo.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from '../ui/Button.tsx';
import { Skeleton } from '../ui/Feedback.tsx';
import type { LatLng } from './LiveMap.tsx';
import { t } from '../../lib/i18n.ts';

const PinPicker = lazy(() => import('./PinPicker.tsx'));

export function LocationField({
  value,
  onChange,
  error,
  what,
  className = '',
}: {
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  error?: string;
  /** What the pin marks: "your door", "the restaurant". */
  what: string;
  className?: string;
}) {
  const { settings } = useConfig();
  const toast = useToast();
  const [locating, setLocating] = useState(false);
  const check = value ? areaCheck(settings, value) : null;
  // A server error about the pin is about where the pin was; hide it once the pin moves.
  const [errorFor, setErrorFor] = useState<{ error?: string; value: LatLng | null }>({ error, value });
  if (errorFor.error !== error) setErrorFor({ error, value });
  const shownError = error && samePoint(errorFor.value, value) ? error : undefined;
  const area = {
    lat: settings.serviceAreaLat,
    lng: settings.serviceAreaLng,
    km: settings.serviceAreaKm,
  };

  async function locate() {
    setLocating(true);
    try {
      onChange(await currentPosition());
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className={`location-field ${className}`}>
      <div className="location-row">
        <strong>{t('Pin {0} on the map', what)}</strong>
        <Button variant="secondary" size="sm" onClick={locate} loading={locating} icon={<LocateFixed size={16} />}>
          {t('Use my current location')}
        </Button>
      </div>
      <Suspense fallback={<Skeleton className="live-map pin-picker" />}>
        <PinPicker value={value} onChange={onChange} area={area} label={t('Pin {0}', what)} />
      </Suspense>
      {shownError ? (
        <p className="field-error" role="alert">
          {shownError}
        </p>
      ) : !check ? (
        <p className="muted small">{t('Drag the pin to {0}, or tap the map. Riders use this pin to find you.', what)}</p>
      ) : check.inside ? (
        <p className="area-ok small">
          <CircleCheck size={16} aria-hidden="true" />{' '}
          {settings.serviceAreaKm > 0 ? t('Inside {0}, {1} km from the centre', settings.serviceAreaName, check.km) : t('Inside {0}', settings.serviceAreaName)}
        </p>
      ) : (
        <p className="area-bad small" role="alert">
          <CircleAlert size={16} aria-hidden="true" />{' '}
          {t(
            'Outside {0}. We deliver within {1} km of {2} centre; this pin is {3} km away.',
            settings.serviceAreaName,
            settings.serviceAreaKm,
            settings.serviceAreaName,
            check.km,
          )}
        </p>
      )}
    </div>
  );
}

const samePoint = (a: LatLng | null, b: LatLng | null) => (a === null || b === null ? a === b : a.lat === b.lat && a.lng === b.lng);
