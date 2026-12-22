// Sidebar layout for restaurant, admin and owner screens.
import { LogOut, Menu, Store, X, type LucideIcon } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ROLE_LABELS } from '../../../shared/constants.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { Brand } from '../Logo.tsx';
import { PageSpinner } from '../ui/Feedback.tsx';
import { AccountMenu, useSignOut } from './AccountMenu.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { t } from '../../lib/i18n.ts';

export interface NavSection {
  title?: string;
  links: { to: string; label: string; icon: LucideIcon; end?: boolean; badge?: number }[];
}

export function PanelLayout({ sections }: { sections: NavSection[] }) {
  const { user } = useAuth();
  const { settings } = useConfig();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const signOut = useSignOut();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="panel-app">
      <a href="#main" className="skip-link">
        {t('Skip to content')}
      </a>
      <header className="panel-topbar">
        <button type="button" className="icon-btn panel-menu-btn" aria-label={t('Open menu')} aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu size={22} />
        </button>
        <span className="panel-topbar-brand">
          <Brand name={settings.appName} />
        </span>
        <span className="topbar-spacer" />
        <ThemeToggle />
        <AccountMenu storeLink />
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-head">
          <Brand name={settings.appName} />
          <button type="button" className="icon-btn sidebar-close" aria-label={t('Close menu')} onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <nav aria-label={t('Main')}>
          {sections.map((section, index) => (
            <div key={section.title ?? index} className="nav-section">
              {section.title && <h2>{section.title}</h2>}
              {section.links.map(({ to, label, icon: Icon, end, badge }) => (
                <NavLink key={to} to={to} end={end}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                  {badge ? <span className="nav-badge">{badge}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div>
            <strong>{user?.name}</strong>
            <span>{user ? t(ROLE_LABELS[user.role]) : ''}</span>
          </div>
          <Link to="/" className="sidebar-link">
            <Store size={16} aria-hidden="true" />
            {t('Browse food')}
          </Link>
          <button type="button" className="sidebar-link" onClick={signOut}>
            <LogOut size={16} aria-hidden="true" />
            {t('Log out')}
          </button>
        </div>
      </aside>
      <main id="main" className="panel-main">
        <Suspense fallback={<PageSpinner />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
