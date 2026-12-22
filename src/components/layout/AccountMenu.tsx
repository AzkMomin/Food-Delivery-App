// The top-right corner on every screen: a "Log in" button for guests, and for
// signed-in people a round button with their initial that opens a small menu
// (dashboard or orders, account, store, log out).
import { ChevronDown, LayoutDashboard, LogOut, ReceiptText, Store, User } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { accountPathFor, homePathFor, ROLE_LABELS, type Role } from '../../../shared/constants.ts';
import { errorMessage } from '../../api/client.ts';
import { APP_KIND } from '../../lib/platform.ts';
import { useAuth } from '../../state/auth.tsx';
import { useToast } from '../../state/toast.tsx';
import { buttonClass } from '../ui/Button.tsx';
import { t } from '../../lib/i18n.ts';

/** The login page, optionally with a role already chosen and a page to return to. */
export function loginPath({ role, next }: { role?: Role; next?: string } = {}): string {
  const params = new URLSearchParams();
  if (role) params.set('role', role);
  if (next && next !== '/') params.set('next', next);
  const query = params.toString();
  return query ? `/login?${query}` : '/login';
}

export function useSignOut() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  return async () => {
    try {
      navigate('/', { replace: true });
      await signOut();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };
}

export function AccountMenu({ storeLink = false }: { storeLink?: boolean }) {
  const { user } = useAuth();
  const location = useLocation();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) {
    return (
      <Link className={`${buttonClass({ size: 'sm' })} account-login`} to={loginPath({ next: location.pathname })}>
        {t('Log in')}
      </Link>
    );
  }

  const staff = user.role !== 'customer';
  const firstName = user.name.trim().split(/\s+/)[0] ?? user.name;

  return (
    <div className="account-menu" ref={wrapper}>
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('Account menu for {0}', user.name)}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="avatar" aria-hidden="true">
          {firstName.charAt(0).toUpperCase()}
        </span>
        <span className="account-name">{firstName}</span>
        <ChevronDown className="account-chevron" size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="account-pop" id={menuId}>
          <div className="account-who">
            <strong>{user.name}</strong>
            <span>{t(ROLE_LABELS[user.role])}</span>
            <span className="account-email">{user.email || user.phone}</span>
          </div>
          {staff ? (
            <Link to={homePathFor(user.role)}>
              <LayoutDashboard size={18} aria-hidden="true" />
              {t('Dashboard')}
            </Link>
          ) : (
            <Link to="/orders">
              <ReceiptText size={18} aria-hidden="true" />
              {t('My orders')}
            </Link>
          )}
          <Link to={accountPathFor(user.role)}>
            <User size={18} aria-hidden="true" />
            {t('My account')}
          </Link>
          {storeLink && (!APP_KIND || APP_KIND === 'customer') && (
            <Link to="/">
              <Store size={18} aria-hidden="true" />
              {t('Browse food')}
            </Link>
          )}
          <button type="button" className="account-logout" onClick={() => void signOut()}>
            <LogOut size={18} aria-hidden="true" />
            {t('Log out')}
          </button>
        </div>
      )}
    </div>
  );
}
