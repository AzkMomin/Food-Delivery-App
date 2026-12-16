// Shown instead of the rider app while location is off. Riders can only work
// with location on; the app carries on by itself once it is back.
import { LocateFixed, MapPinOff } from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { Spinner } from '../../components/ui/Feedback.tsx';
import type { LocationState } from './useRider.ts';

const TITLES: Record<Exclude<LocationState, 'on'>, string> = {
  checking: 'Finding your location…',
  denied: 'Location is blocked',
  unavailable: "Turn on your phone's location",
  unsupported: 'This browser cannot share location',
};

export function LocationGate({ state, onRetry }: { state: Exclude<LocationState, 'on'>; onRetry: () => void }) {
  return (
    <section className={`location-gate ${state}`} aria-live="polite">
      <span className="location-gate-icon" aria-hidden="true">
        {state === 'checking' ? <LocateFixed size={34} /> : <MapPinOff size={34} />}
      </span>
      <h1>{TITLES[state]}</h1>
      <p>
        The rider app works only while your location is on. It shows customers where their food is and finds orders near you.
        Everything continues as soon as location is back.
      </p>

      {state === 'checking' && (
        <div className="location-gate-wait">
          <Spinner label="Finding your location" />
          <span>
            If your phone asks, tap <strong>Allow</strong>.
          </span>
        </div>
      )}

      {state === 'denied' && (
        <div className="location-steps">
          <div>
            <h2>Android (Chrome)</h2>
            <ol>
              <li>Tap the icon to the left of the web address at the top.</li>
              <li>
                Tap <strong>Permissions</strong>, then <strong>Location</strong>, and choose <strong>Allow</strong>.
              </li>
            </ol>
          </div>
          <div>
            <h2>iPhone (Safari)</h2>
            <ol>
              <li>
                Tap <strong>aA</strong> in the address bar, then <strong>Website Settings</strong>.
              </li>
              <li>
                Set <strong>Location</strong> to <strong>Allow</strong>. If it stays off: Settings, Privacy &amp; Security, Location Services,
                Safari Websites, <strong>While Using the App</strong>.
              </li>
            </ol>
          </div>
        </div>
      )}

      {state === 'unavailable' && (
        <ol className="location-steps single">
          <li>
            Swipe down from the top of your phone and turn on <strong>Location</strong>.
          </li>
          <li>If you are indoors, move near a window or step outside for a moment.</li>
        </ol>
      )}

      {state === 'unsupported' && <p>Open this page in Chrome or Safari on your phone.</p>}

      {state !== 'checking' && (
        <Button size="lg" onClick={onRetry}>
          Try again
        </Button>
      )}
    </section>
  );
}
