// Shown instead of the rider app while location is off. Riders can only work
// with location on; the app carries on by itself once it is back.
import { LocateFixed, MapPinOff } from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { Spinner } from '../../components/ui/Feedback.tsx';
import type { LocationState } from './useRider.ts';
import { t } from '../../lib/i18n.ts';

const TITLES: Record<Exclude<LocationState, 'on'>, string> = {
  checking: t('Finding your location…'),
  denied: t('Location is blocked'),
  unavailable: t("Turn on your phone's location"),
  unsupported: t('This browser cannot share location'),
};

export function LocationGate({
  state,
  onRetry,
  onOpenSettings,
}: {
  state: Exclude<LocationState, 'on'>;
  onRetry: () => void;
  /** Inside the app: jump to the phone's settings for this app. */
  onOpenSettings: (() => void) | null;
}) {
  return (
    <section className={`location-gate ${state}`} aria-live="polite">
      <span className="location-gate-icon" aria-hidden="true">
        {state === 'checking' ? <LocateFixed size={34} /> : <MapPinOff size={34} />}
      </span>
      <h1>{TITLES[state]}</h1>
      <p>
        {t(
          'The rider app works only while your location is on. It shows customers where their food is and finds orders near you. Everything continues as soon as location is back.',
        )}
      </p>

      {state === 'checking' && (
        <div className="location-gate-wait">
          <Spinner label={t('Finding your location')} />
          <span>{t('If your phone asks, tap Allow.')}</span>
        </div>
      )}

      {state === 'denied' && onOpenSettings && (
        <>
          <ol className="location-steps single">
            <li>{t('Tap "Open settings" below.')}</li>
            <li>{t('Under Location, choose "Allow all the time" (Android) or "Always" (iPhone), and turn on "Precise location".')}</li>
            <li>{t('Come back to the app. It continues by itself.')}</li>
          </ol>
          <Button size="lg" onClick={onOpenSettings}>
            {t('Open settings')}
          </Button>
        </>
      )}

      {state === 'denied' && !onOpenSettings && (
        <div className="location-steps">
          <div>
            <h2>Android (Chrome)</h2>
            <ol>
              <li>{t('Tap the icon to the left of the web address at the top.')}</li>
              <li>{t('Tap Permissions, then Location, and choose Allow.')}</li>
            </ol>
          </div>
          <div>
            <h2>iPhone (Safari)</h2>
            <ol>
              <li>{t('Tap aA in the address bar, then Website Settings.')}</li>
              <li>
                {t('Set Location to Allow. If it stays off: Settings, Privacy & Security, Location Services, Safari Websites, "While Using the App".')}
              </li>
            </ol>
          </div>
        </div>
      )}

      {state === 'unavailable' && (
        <ol className="location-steps single">
          <li>{t('Swipe down from the top of your phone and turn on Location.')}</li>
          <li>{t('If you are indoors, move near a window or step outside for a moment.')}</li>
        </ol>
      )}

      {state === 'unsupported' && <p>{t('Open this page in Chrome or Safari on your phone.')}</p>}

      {state !== 'checking' && (
        <Button size="lg" variant={state === 'denied' && onOpenSettings ? 'secondary' : 'primary'} onClick={onRetry}>
          {t('Try again')}
        </Button>
      )}
    </section>
  );
}
