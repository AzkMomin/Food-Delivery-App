import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { homePathFor, type Role } from '../../../shared/constants.ts';
import { ThemeToggle } from '../../components/layout/ThemeToggle.tsx';
import { Brand } from '../../components/Logo.tsx';
import { LanguageMenu } from './LanguagePicker.tsx';
import { useConfig } from '../../state/config.tsx';

export function AuthShell({ title, intro, children, wide = false }: { title: string; intro?: string; children: ReactNode; wide?: boolean }) {
  const { settings } = useConfig();
  return (
    <div className="auth-page">
      <div className="auth-tools">
        <LanguageMenu />
        <ThemeToggle />
      </div>
      <Link to="/" className="brand-link">
        <Brand name={settings.appName} tagline={settings.tagline} />
      </Link>
      <main id="main" className={`auth-card ${wide ? 'wide' : ''}`}>
        <h1>{title}</h1>
        {intro && <p className="muted">{intro}</p>}
        {children}
      </main>
    </div>
  );
}

/** Where to go after signing in: back to the page you wanted, if your role may open it. */
export function pathAfterSignIn(role: Role, next: string | null): string {
  const home = homePathFor(role);
  if (!next || !next.startsWith('/') || next.startsWith('//')) return home;
  const area = next.split(/[/?#]/)[1] ?? '';
  const allowed: Record<string, Role[]> = {
    partner: ['restaurant'],
    rider: ['rider'],
    admin: ['admin', 'owner'],
    owner: ['owner'],
    checkout: ['customer'],
    orders: ['customer'],
    account: ['customer'],
  };
  if (area in allowed) return allowed[area]!.includes(role) ? next : home;
  return role === 'customer' ? next : home;
}
