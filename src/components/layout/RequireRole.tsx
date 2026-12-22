// Screen-level access guard. The server enforces the same rules on every request;
// this only decides what to show.
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { homePathFor, ROLE_LABELS, type Role } from '../../../shared/constants.ts';
import { useAuth } from '../../state/auth.tsx';
import { buttonClass } from '../ui/Button.tsx';
import { loginPath } from './AccountMenu.tsx';
import { EmptyState, PageSpinner } from '../ui/Feedback.tsx';
import { currentLanguage, t } from '../../lib/i18n.ts';

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageSpinner />;
  if (!user) return <Navigate to={loginPath({ next: location.pathname + location.search })} replace />;
  if (!roles.includes(user.role)) {
    const withArticle = (role: Role) => currentLanguage() === 'en' ? `${/^[aeiou]/i.test(ROLE_LABELS[role]) ? 'an' : 'a'} ${ROLE_LABELS[role].toLowerCase()}` : t(ROLE_LABELS[role]);
    return (
      <div className="container page">
        <EmptyState
          title={t('This page is not for your account')}
          text={t('You are logged in as {0}. Log in with {1} account to open it.', withArticle(user.role), withArticle(roles[0]!))}
          action={
            <div className="row-actions">
              <Link className={buttonClass()} to={homePathFor(user.role)}>
                {t('Go to my dashboard')}
              </Link>
              <Link className={buttonClass({ variant: 'secondary' })} to={loginPath({ role: roles[0], next: location.pathname + location.search })}>
                {t('Switch account')}
              </Link>
            </div>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
