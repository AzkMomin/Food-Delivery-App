import { House, LayoutDashboard, ReceiptText, ShoppingBag, User } from "lucide-react";
import { Suspense, useEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { accountPathFor, homePathFor, POLICIES } from "../../../shared/constants.ts";
import { useAuth } from "../../state/auth.tsx";
import { useCart } from "../../state/cart.tsx";
import { useConfig } from "../../state/config.tsx";
import { CustomerLocationProvider } from "../../state/customerLocation.tsx";
import { onNativeAlertTap, scheduleNativeAlerts } from "../../lib/mealAlertsNative.ts";
import { Brand } from "../Logo.tsx";
import { APP_KIND, websiteUrl } from "../../lib/platform.ts";
import { AccountMenu, loginPath } from "./AccountMenu.tsx";
import { ThemeToggle } from "./ThemeToggle.tsx";
import { buttonClass } from "../ui/Button.tsx";
import { PageSpinner } from "../ui/Feedback.tsx";

export function CustomerLayout() {
  const { user } = useAuth();
  const { count } = useCart();
  const { settings, policies } = useConfig();
  const location = useLocation();
  const staff = user && user.role !== "customer";
  const accountLink = user ? accountPathFor(user.role) : loginPath({ next: location.pathname });
  const navigate = useNavigate();

  // In the phone app: keep the week of meal-time suggestions scheduled, and open
  // the suggested restaurant when one is tapped.
  useEffect(() => {
    if (APP_KIND !== "customer" || user?.role !== "customer") return;
    void scheduleNativeAlerts().catch(() => undefined);
    let stop = () => {};
    void onNativeAlertTap((url) => navigate(url)).then((remove) => {
      stop = remove;
    });
    return () => stop();
  }, [user?.id, user?.role, navigate]);

  const cartBadge = count > 0 && (
    <span className="nav-badge" aria-label={`${count} items in cart`}>
      {count > 99 ? "99+" : count}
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
          <span className="topbar-spacer" />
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
          </nav>
          {staff && (
            <Link
              className={`${buttonClass({ variant: "secondary", size: "sm" })} topbar-dashboard`}
              to={homePathFor(user.role)}
            >
              <LayoutDashboard size={16} aria-hidden="true" />
              <span>Dashboard</span>
            </Link>
          )}
          <ThemeToggle />
          <AccountMenu />
        </div>
      </header>

      <main id="main" className="container page">
        <CustomerLocationProvider>
          <Suspense fallback={<PageSpinner />}>
            <Outlet />
          </Suspense>
        </CustomerLocationProvider>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <Brand name={settings.appName} />
            <p>{settings.tagline}</p>
          </div>
          <nav aria-label="Join us">
            {APP_KIND ? (
              <>
                <a
                  href={websiteUrl("/partner-signup")}
                  target="_blank"
                  rel="noreferrer"
                >
                  List your restaurant
                </a>
                <a
                  href={websiteUrl("/rider-signup")}
                  target="_blank"
                  rel="noreferrer"
                >
                  Deliver with us
                </a>
              </>
            ) : (
              <>
                <Link to="/apps">Get the app</Link>
                <Link to="/partner-signup">List your restaurant</Link>
                <Link to="/rider-signup">Deliver with us</Link>
              </>
            )}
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
              {settings.supportPhone && (
                <a href={`tel:${settings.supportPhone}`}>
                  {settings.supportPhone}
                </a>
              )}
              {settings.supportEmail && (
                <a href={`mailto:${settings.supportEmail}`}>
                  {settings.supportEmail}
                </a>
              )}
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
          {user ? "Account" : "Log in"}
        </NavLink>
      </nav>
    </div>
  );
}
