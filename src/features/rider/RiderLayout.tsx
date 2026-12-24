import { Bike, History, IndianRupee, User } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useOutletContext } from 'react-router';
import { AccountMenu } from '../../components/layout/AccountMenu.tsx';
import { ThemeToggle } from '../../components/layout/ThemeToggle.tsx';
import { Brand } from '../../components/Logo.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, PageSpinner } from '../../components/ui/Feedback.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { LocationGate } from './LocationGate.tsx';
import { RiderAlert } from './riderAlerts.tsx';
import { useRiderLocation, useRiderProfile } from './useRider.ts';
import { t } from '../../lib/i18n.ts';

const LINKS = [
  { to: '/rider', label: t('Deliveries'), icon: Bike, end: true },
  { to: '/rider/history', label: t('History'), icon: History, end: false },
  { to: '/rider/earnings', label: t('Earnings'), icon: IndianRupee, end: false },
  { to: '/rider/account', label: t('Account'), icon: User, end: false },
];

export default function RiderLayout() {
  const { user, refresh } = useAuth();
  const { settings } = useConfig();
  const pending = user?.status === 'pending';
  const profile = useRiderProfile(!pending);
  // Kept in the layout so location keeps working while the rider switches tabs.
  const location = useRiderLocation(Boolean(profile.data?.profile.isOnline), !pending);

  return (
    <div className="customer-app rider-app">
      <a href="#main" className="skip-link">
        {t('Skip to content')}
      </a>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/rider" className="brand-link">
            <Brand name={settings.appName} />
          </Link>
          <span className="topbar-spacer" />
          <nav className="topnav" aria-label={t('Main')}>
            {LINKS.map(({ to, label, end }) => (
              <NavLink key={to} to={to} end={end}>
                {label}
              </NavLink>
            ))}
          </nav>
          <ThemeToggle />
          <AccountMenu storeLink />
        </div>
      </header>
      <main id="main" className="container narrow page">
        {!pending && location.state !== 'on' ? (
          <LocationGate state={location.state} onRetry={location.retry} onOpenSettings={location.openSettings} />
        ) : (
          <Suspense fallback={<PageSpinner />}>
            <Outlet context={{ pending: pending ? <PendingRider onCheck={refresh} /> : null, position: location.position } satisfies RiderContext} />
          </Suspense>
        )}
      </main>
      {!pending && <RiderAlert />}
      <nav className="tabbar" aria-label={t('Main')}>
        {LINKS.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}>
            <Icon size={22} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function PendingRider({ onCheck }: { onCheck: () => Promise<unknown> }) {
  return (
    <EmptyState
      title={t('Your application is being reviewed')}
      text={t('You can start delivering once our team approves your account.')}
      action={
        <Button variant="secondary" onClick={() => void onCheck()}>
          {t('Check again')}
        </Button>
      }
    />
  );
}

export interface RiderContext {
  /** Set while the account waits for approval. */
  pending: ReactNode;
  /** The rider's latest position, sent along when going online. */
  position: () => { lat: number; lng: number } | null;
}

export const useRiderContext = () => useOutletContext<RiderContext>();
