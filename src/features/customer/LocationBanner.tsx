// Reminds customers to turn their location on: it shows the kitchens that
// deliver to them, and it is needed to place an order.
import { MapPin } from 'lucide-react';
import { Button } from '../../components/ui/Button.tsx';
import { areaCheck } from '../../lib/geo.ts';
import { APP_KIND, IS_ANDROID, IS_IOS } from '../../lib/platform.ts';
import { useConfig } from '../../state/config.tsx';
import { useCustomerLocation, type LocationStatus } from '../../state/customerLocation.tsx';

/** How to unblock location on this kind of phone. */
export function LocationHelp({ status }: { status: LocationStatus }) {
  if (status === 'unavailable') {
    return <p className="notice small">We could not find your location. Check that Location (GPS) is on in your phone settings, then try again.</p>;
  }
  return (
    <p className="notice small">
      Location is blocked.{' '}
      {APP_KIND
        ? 'Open your phone Settings, find Wahh! Zaika, set Location to "While using the app", then try again.'
        : IS_IOS
          ? 'On iPhone: Settings, Privacy & Security, Location Services on; then Settings, Chrome (or Safari Websites), Location, "While Using the App". Then reload this page.'
          : IS_ANDROID
            ? 'Tap the icon left of the web address, then Permissions, Location, Allow. Then reload this page.'
            : 'Click the icon left of the web address and allow Location, then reload this page.'}
    </p>
  );
}

export function LocationBanner() {
  const { settings } = useConfig();
  const location = useCustomerLocation();
  if (location.status === 'checking') return null;
  if (location.status === 'on') {
    const area = location.position ? areaCheck(settings, location.position) : null;
    if (!area || area.inside) return null;
    return (
      <p className="location-banner outside" role="status">
        <MapPin size={18} aria-hidden="true" />
        <span>
          You are {area.km} km from {settings.serviceAreaName}. We deliver only in {settings.serviceAreaName} right now, so you can order to an
          address there.
        </span>
      </p>
    );
  }
  return (
    <div className="location-banner" role="status">
      <MapPin size={18} aria-hidden="true" />
      <span>
        <strong>Turn on location</strong> to see kitchens that deliver to you in {settings.serviceAreaName}. You need it to order.
      </span>
      {location.status === 'prompt' ? (
        <Button size="sm" onClick={() => void location.ask()}>
          Allow while using the app
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => void location.ask()}>
          Try again
        </Button>
      )}
      {(location.status === 'denied' || location.status === 'unavailable') && <LocationHelp status={location.status} />}
    </div>
  );
}
