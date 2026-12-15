// Screen-level access guard. The server enforces the same rules on every request;
// this only decides what to show.
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { homePathFor, ROLE_LABELS, type Role } from '../../../shared/constants.ts';
import { useAuth } from '../../state/auth.tsx';
import { buttonClass } from '../ui/Button.tsx';
import { EmptyState, PageSpinner } from '../ui/Feedback.tsx';

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageSpinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (!roles.includes(user.role)) {
    const withArticle = (role: Role) => `${/^[aeiou]/i.test(ROLE_LABELS[role]) ? 'an' : 'a'} ${ROLE_LABELS[role].toLowerCase()}`;
    return (
      <div className="container page">
        <EmptyState
          title="This page is not for your account"
          text={`You are signed in as ${withArticle(user.role)}. Sign out and use ${withArticle(roles[0]!)} account to open it.`}
          action={
            <Link className={buttonClass()} to={homePathFor(user.role)}>
              Go to my home page
            </Link>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
