// Screen-level access guard. The server enforces the same rules on every request;
// this only decides what to show.
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { homePathFor, ROLE_LABELS, type Role } from '../../../shared/constants.ts';
import { useAuth } from '../../state/auth.tsx';
import { buttonClass } from '../ui/Button.tsx';
import { loginPath } from './AccountMenu.tsx';
import { EmptyState, PageSpinner } from '../ui/Feedback.tsx';

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageSpinner />;
  if (!user) return <Navigate to={loginPath({ next: location.pathname + location.search })} replace />;
  if (!roles.includes(user.role)) {
    const withArticle = (role: Role) => `${/^[aeiou]/i.test(ROLE_LABELS[role]) ? 'an' : 'a'} ${ROLE_LABELS[role].toLowerCase()}`;
    return (
      <div className="container page">
        <EmptyState
          title="This page is not for your account"
          text={`You are logged in as ${withArticle(user.role)}. Log in with ${withArticle(roles[0]!)} account to open it.`}
          action={
            <div className="row-actions">
              <Link className={buttonClass()} to={homePathFor(user.role)}>
                Go to my dashboard
              </Link>
              <Link className={buttonClass({ variant: 'secondary' })} to={loginPath({ role: roles[0], next: location.pathname + location.search })}>
                Switch account
              </Link>
            </div>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
