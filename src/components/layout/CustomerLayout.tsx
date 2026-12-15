import { House, LayoutDashboard, ReceiptText, ShoppingBag, User } from 'lucide-react';
import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { accountPathFor, homePathFor, POLICIES } from '../../../shared/constants.ts';
import { useAuth } from '../../state/auth.tsx';
import { useCart } from '../../state/cart.tsx';
import { useConfig } from '../../state/config.tsx';
import { Brand } from '../Logo.tsx';
import { buttonClass } from '../ui/Button.tsx';
import { PageSpinner } from '../ui/Feedback.tsx';

export function CustomerLayout() {
  const { user } = useAuth();
  const { count } = useCart();
  const { settings, policies } = useConfig();
  const location = useLocation();
  const staff = user && user.role !== 'customer';
  const signInLink = `/login?next=${encodeURIComponent(location.pathname)}`;
  const accountLink = user ? accountPathFor(user.role) : signInLink;

  const cartBadge = count > 0 && (
    <span className="nav-badge" aria-label={`${count} items in cart`}>
      {count > 99 ? '99+' : count}
    </span>
  );

  return (
    <div className="customer-app">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="brand-link">
            <Brand name={settings.appName} />
          </Link>
          {staff && (
            <Link className={buttonClass({ variant: 'secondary', size: 'sm' })} to={homePathFor(user.role)}>
              <LayoutDashboard size={16} aria-hidden="true" />
              <span>Dashboard</span>
            </Link>
          )}
          <nav className="topnav" aria-label="Main">
            <NavLink to="/" end>
              Home
            </NavLink>
            {!staff && <NavLink to="/orders">My orders</NavLink>}
            <NavLink to="/cart" className="topnav-cart">
              <ShoppingBag size={18} aria-hidden="true" />
              Cart
              {cartBadge}
            </NavLink>
            {user ? (
              <NavLink to={accountLink} className="topnav-user">
                <User size={18} aria-hidden="true" />
                {user.name.split(' ')[0]}
              </NavLink>
            ) : (
              <Link className={buttonClass({ size: 'sm' })} to={signInLink}>
                Sign in
              </Link>
            )}
          </nav>
          {!user && (
            <Link className={`${buttonClass({ size: 'sm' })} topbar-signin`} to={signInLink}>
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main id="main" className="container page">
        <Suspense fallback={<PageSpinner />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <Brand name={settings.appName} />
            <p>{settings.tagline}</p>
          </div>
          <nav aria-label="Join us">
            <Link to="/partner-signup">List your restaurant</Link>
            <Link to="/rider-signup">Deliver with us</Link>
          </nav>
          {policies.length > 0 && (
            <nav aria-label="Policies">
              {POLICIES.filter((p) => policies.includes(p.slug)).map((p) => (
                <Link key={p.slug} to={`/policies/${p.slug}`}>
                  {p.title}
                </Link>
              ))}
            </nav>
          )}
          {(settings.supportPhone || settings.supportEmail) && (
            <div>
              <strong>Help</strong>
              {settings.supportPhone && <a href={`tel:${settings.supportPhone}`}>{settings.supportPhone}</a>}
              {settings.supportEmail && <a href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a>}
            </div>
          )}
        </div>
      </footer>

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end>
          <House size={22} aria-hidden="true" />
          Home
        </NavLink>
        {staff ? (
          <NavLink to={homePathFor(user.role)}>
            <LayoutDashboard size={22} aria-hidden="true" />
            Dashboard
          </NavLink>
        ) : (
          <NavLink to="/orders">
            <ReceiptText size={22} aria-hidden="true" />
            Orders
          </NavLink>
        )}
        <NavLink to="/cart">
          <ShoppingBag size={22} aria-hidden="true" />
          Cart
          {cartBadge}
        </NavLink>
        <NavLink to={accountLink}>
          <User size={22} aria-hidden="true" />
          {user ? 'Account' : 'Sign in'}
        </NavLink>
      </nav>
    </div>
  );
}
