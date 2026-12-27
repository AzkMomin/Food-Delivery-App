// Every screen and who may open it. The API enforces the same rules.
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { homePathFor, type Role } from "../shared/constants.ts";
import { CustomerLayout } from "./components/layout/CustomerLayout.tsx";
import { loginPath } from "./components/layout/AccountMenu.tsx";
import { RequireRole } from "./components/layout/RequireRole.tsx";
import { PageSpinner } from "./components/ui/Feedback.tsx";
import { NotFound } from "./components/ui/NotFound.tsx";
import LoginPage from "./features/auth/LoginPage.tsx";
import AccountPage from "./features/customer/AccountPage.tsx";
import CartPage from "./features/customer/CartPage.tsx";
import CheckoutPage from "./features/customer/CheckoutPage.tsx";
import HomePage from "./features/customer/HomePage.tsx";
import OrderPage from "./features/customer/OrderPage.tsx";
import OrdersPage from "./features/customer/OrdersPage.tsx";
import RestaurantPage from "./features/customer/RestaurantPage.tsx";
import { APP_KIND, riderWebAllowed } from "./lib/platform.ts";
import { useAuth } from "./state/auth.tsx";
import { useConfig } from "./state/config.tsx";

// Staff screens are downloaded only by the people who use them.
const PolicyPage = lazy(() => import("./features/customer/PolicyPage.tsx"));
const PartnerLayout = lazy(
  () => import("./features/partner/PartnerLayout.tsx"),
);
const PartnerOrdersPage = lazy(
  () => import("./features/partner/PartnerOrdersPage.tsx"),
);
const PartnerMenuPage = lazy(
  () => import("./features/partner/PartnerMenuPage.tsx"),
);
const PartnerSalesPage = lazy(
  () => import("./features/partner/PartnerSalesPage.tsx"),
);
const PartnerRestaurantPage = lazy(
  () => import("./features/partner/PartnerRestaurantPage.tsx"),
);
const PartnerAccountPage = lazy(
  () => import("./features/partner/PartnerAccountPage.tsx"),
);

const RiderLayout = lazy(() => import("./features/rider/RiderLayout.tsx"));
const GetRiderApp = lazy(() => import("./features/rider/GetRiderApp.tsx"));
const GetAppsPage = lazy(() => import("./features/customer/GetAppsPage.tsx"));
const WelcomePage = lazy(() => import("./features/customer/WelcomePage.tsx"));
const DeliveriesPage = lazy(() => import("./features/rider/DeliveriesPage.tsx"));
const RiderHistoryPage = lazy(() => import("./features/rider/HistoryPage.tsx"));
const RiderEarningsPage = lazy(
  () => import("./features/rider/EarningsPage.tsx"),
);
const RiderAccountPage = lazy(() => import("./features/rider/AccountPage.tsx"));

const AdminLayout = lazy(() => import("./features/admin/AdminLayout.tsx"));
const OverviewPage = lazy(() => import("./features/admin/OverviewPage.tsx"));
const AdminOrdersPage = lazy(() => import("./features/admin/OrdersPage.tsx"));
const AdminOrderPage = lazy(() => import("./features/admin/AdminOrderPage.tsx"));
const AdminRestaurantsPage = lazy(() => import("./features/admin/RestaurantsPage.tsx"));
const AdminRestaurantEditPage = lazy(() => import("./features/admin/RestaurantEditPage.tsx"));
const AdminRestaurantMenuPage = lazy(() => import("./features/admin/RestaurantMenuPage.tsx"));
const AdminUsersPage = lazy(() => import("./features/admin/UsersPage.tsx"));
const AdminRiderPage = lazy(() => import("./features/admin/RiderPage.tsx"));
const AdminHandoversPage = lazy(() => import("./features/admin/HandoversPage.tsx"));
const AdminsPage = lazy(() => import("./features/admin/AdminsPage.tsx"));
const AdminCouponsPage = lazy(() => import("./features/admin/CouponsPage.tsx"));
const AdminReviewsPage = lazy(() => import("./features/admin/ReviewsPage.tsx"));
const AdminAccountPage = lazy(() => import("./features/admin/AccountPage.tsx"));

const OwnerSalesPage = lazy(() => import("./features/owner/SalesPage.tsx"));
const OwnerPayoutsPage = lazy(() => import("./features/owner/PayoutsPage.tsx"));
const OwnerAdminAccessPage = lazy(() => import("./features/owner/AdminAccessPage.tsx"));
const OwnerLoginCodesPage = lazy(() => import("./features/owner/LoginCodesPage.tsx"));
const OwnerStaffPage = lazy(() => import("./features/owner/StaffPage.tsx"));
const OwnerSettingsPage = lazy(
  () => import("./features/owner/SettingsPage.tsx"),
);

const only = (roles: Role[], page: ReactNode) => (
  <RequireRole roles={roles}>{page}</RequireRole>
);

function ScrollToTop() {
  const { pathname } = useLocation();
  // Braces matter: newer browsers return a Promise from scrollTo, and an effect must not return it.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

// Which screens this build has: the website has all of them; each phone app only its own.
const WEB = APP_KIND === null;
const HAS = {
  food: WEB || APP_KIND === "customer",
  rider: WEB || APP_KIND === "rider",
  partner: WEB || APP_KIND === "partner",
};

function ToLogin({ role }: { role: Role }) {
  const next = new URLSearchParams(useLocation().search).get("next");
  return <Navigate to={loginPath({ role, next: next ?? undefined })} replace />;
}

/** The Rider and Partner apps open on the person's dashboard, or the login page. */
function AppStart() {
  const { user, loading } = useAuth();
  if (loading) return <PageSpinner />;
  return <Navigate to={user ? homePathFor(user.role) : "/login"} replace />;
}

/** On the website, Android riders are sent to the Rider app; iPhone riders use the website. */
function RiderArea() {
  const { settings } = useConfig();
  return WEB && !riderWebAllowed(settings.riderWebAccess) ? <GetRiderApp /> : <RiderLayout />;
}

export function App() {
  return (
    <Suspense fallback={<PageSpinner />}>
      <ScrollToTop />
      <Routes>
        {HAS.food ? (
          <Route element={<CustomerLayout />}>
            <Route index element={<HomePage />} />
            <Route path="r/:slug" element={<RestaurantPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route
              path="checkout"
              element={only(["customer"], <CheckoutPage />)}
            />
            <Route path="orders" element={only(["customer"], <OrdersPage />)} />
            <Route path="orders/:id" element={only(["customer"], <OrderPage />)} />
            <Route path="account" element={only(["customer"], <AccountPage />)} />
            <Route path="welcome" element={only(["customer"], <WelcomePage />)} />
            <Route path="policies/:slug" element={<PolicyPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        ) : (
          <>
            <Route index element={<AppStart />} />
            <Route path="*" element={<NotFound />} />
          </>
        )}

        <Route path="login" element={<LoginPage />} />
        {/* Links to the old sign-up pages: everyone starts with their phone number now. */}
        <Route path="register" element={<ToLogin role="customer" />} />
        <Route path="partner-signup" element={<ToLogin role="restaurant" />} />
        <Route path="rider-signup" element={<ToLogin role="rider" />} />
        {WEB && <Route path="rider-app" element={<GetRiderApp />} />}
        {WEB && <Route path="apps" element={<GetAppsPage />} />}

        {HAS.partner && (
          <Route
            path="partner"
            element={only(["restaurant"], <PartnerLayout />)}
          >
            <Route index element={<PartnerOrdersPage />} />
            <Route path="menu" element={<PartnerMenuPage />} />
            <Route path="sales" element={<PartnerSalesPage />} />
            <Route path="restaurant" element={<PartnerRestaurantPage />} />
            <Route path="account" element={<PartnerAccountPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        )}

        {HAS.rider && (
          <Route path="rider" element={only(["rider"], <RiderArea />)}>
            <Route index element={<DeliveriesPage />} />
            <Route path="history" element={<RiderHistoryPage />} />
            <Route path="earnings" element={<RiderEarningsPage />} />
            <Route path="account" element={<RiderAccountPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        )}

        {HAS.partner && (
          <Route
            path="admin"
            element={only(["admin", "owner"], <AdminLayout />)}
          >
            <Route index element={<OverviewPage />} />
            <Route path="orders" element={<AdminOrdersPage />} />
            <Route path="orders/:id" element={<AdminOrderPage />} />
            <Route path="restaurants" element={<AdminRestaurantsPage />} />
            <Route
              path="restaurants/new"
              element={<AdminRestaurantEditPage />}
            />
            <Route
              path="restaurants/:id"
              element={<AdminRestaurantEditPage />}
            />
            <Route
              path="restaurants/:id/menu"
              element={<AdminRestaurantMenuPage />}
            />
            <Route
              path="riders"
              element={<AdminUsersPage key="rider" role="rider" />}
            />
            <Route path="riders/:id" element={<AdminRiderPage />} />
            <Route path="admins" element={<AdminsPage />} />
            <Route path="handovers" element={<AdminHandoversPage />} />
            <Route
              path="customers"
              element={<AdminUsersPage key="customer" role="customer" />}
            />
            <Route path="coupons" element={<AdminCouponsPage />} />
            <Route path="reviews" element={<AdminReviewsPage />} />
            <Route path="account" element={<AdminAccountPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        )}

        {HAS.partner && (
          <Route path="owner" element={only(["owner"], <AdminLayout />)}>
            <Route index element={<Navigate to="sales" replace />} />
            <Route path="sales" element={<OwnerSalesPage />} />
            <Route path="payouts" element={<OwnerPayoutsPage />} />
            <Route path="staff" element={<OwnerStaffPage />} />
            <Route path="admin-access" element={<OwnerAdminAccessPage />} />
            <Route path="login-codes" element={<OwnerLoginCodesPage />} />
            <Route path="settings" element={<OwnerSettingsPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        )}
      </Routes>
    </Suspense>
  );
}
