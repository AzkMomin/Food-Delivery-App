// Every screen and who may open it. The API enforces the same rules.
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import type { Role } from '../shared/constants.ts';
import { CustomerLayout } from './components/layout/CustomerLayout.tsx';
import { RequireRole } from './components/layout/RequireRole.tsx';
import { PageSpinner } from './components/ui/Feedback.tsx';
import { NotFound } from './components/ui/NotFound.tsx';
import LoginPage from './features/auth/LoginPage.tsx';
import PartnerSignupPage from './features/auth/PartnerSignupPage.tsx';
import RegisterPage from './features/auth/RegisterPage.tsx';
import RiderSignupPage from './features/auth/RiderSignupPage.tsx';
import AccountPage from './features/customer/AccountPage.tsx';
import CartPage from './features/customer/CartPage.tsx';
import CheckoutPage from './features/customer/CheckoutPage.tsx';
import HomePage from './features/customer/HomePage.tsx';
import OrderPage from './features/customer/OrderPage.tsx';
import OrdersPage from './features/customer/OrdersPage.tsx';
import RestaurantPage from './features/customer/RestaurantPage.tsx';

// Staff screens are downloaded only by the people who use them.
const PolicyPage = lazy(() => import('./features/customer/PolicyPage.tsx'));
const PartnerLayout = lazy(() => import('./features/partner/PartnerLayout.tsx'));
const PartnerOrdersPage = lazy(() => import('./features/partner/PartnerOrdersPage.tsx'));
const PartnerMenuPage = lazy(() => import('./features/partner/PartnerMenuPage.tsx'));
const PartnerSalesPage = lazy(() => import('./features/partner/PartnerSalesPage.tsx'));
const PartnerRestaurantPage = lazy(() => import('./features/partner/PartnerRestaurantPage.tsx'));
const PartnerAccountPage = lazy(() => import('./features/partner/PartnerAccountPage.tsx'));

const RiderLayout = lazy(() => import('./features/rider/RiderLayout.tsx'));
const DeliveriesPage = lazy(() => import('./features/rider/DeliveriesPage.tsx'));
const RiderHistoryPage = lazy(() => import('./features/rider/HistoryPage.tsx'));
const RiderEarningsPage = lazy(() => import('./features/rider/EarningsPage.tsx'));
const RiderAccountPage = lazy(() => import('./features/rider/AccountPage.tsx'));

const AdminLayout = lazy(() => import('./features/admin/AdminLayout.tsx'));
const OverviewPage = lazy(() => import('./features/admin/OverviewPage.tsx'));
const AdminOrdersPage = lazy(() => import('./features/admin/OrdersPage.tsx'));
const AdminRestaurantsPage = lazy(() => import('./features/admin/RestaurantsPage.tsx'));
const AdminRestaurantEditPage = lazy(() => import('./features/admin/RestaurantEditPage.tsx'));
const AdminRestaurantMenuPage = lazy(() => import('./features/admin/RestaurantMenuPage.tsx'));
const AdminUsersPage = lazy(() => import('./features/admin/UsersPage.tsx'));
const AdminCouponsPage = lazy(() => import('./features/admin/CouponsPage.tsx'));
const AdminReviewsPage = lazy(() => import('./features/admin/ReviewsPage.tsx'));
const AdminAccountPage = lazy(() => import('./features/admin/AccountPage.tsx'));

const OwnerSalesPage = lazy(() => import('./features/owner/SalesPage.tsx'));
const OwnerPayoutsPage = lazy(() => import('./features/owner/PayoutsPage.tsx'));
const OwnerStaffPage = lazy(() => import('./features/owner/StaffPage.tsx'));
const OwnerSettingsPage = lazy(() => import('./features/owner/SettingsPage.tsx'));

const only = (roles: Role[], page: ReactNode) => <RequireRole roles={roles}>{page}</RequireRole>;

function ScrollToTop() {
  const { pathname } = useLocation();
  // Braces matter: newer browsers return a Promise from scrollTo, and an effect must not return it.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}


export function App() {
  return (
    <Suspense fallback={<PageSpinner />}>
      <ScrollToTop />
      <Routes>
        <Route element={<CustomerLayout />}>
          <Route index element={<HomePage />} />
          <Route path="r/:slug" element={<RestaurantPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={only(['customer'], <CheckoutPage />)} />
          <Route path="orders" element={only(['customer'], <OrdersPage />)} />
          <Route path="orders/:id" element={only(['customer'], <OrderPage />)} />
          <Route path="account" element={only(['customer'], <AccountPage />)} />
          <Route path="policies/:slug" element={<PolicyPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="partner-signup" element={<PartnerSignupPage />} />
        <Route path="rider-signup" element={<RiderSignupPage />} />

        <Route path="partner" element={only(['restaurant'], <PartnerLayout />)}>
          <Route index element={<PartnerOrdersPage />} />
          <Route path="menu" element={<PartnerMenuPage />} />
          <Route path="sales" element={<PartnerSalesPage />} />
          <Route path="restaurant" element={<PartnerRestaurantPage />} />
          <Route path="account" element={<PartnerAccountPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="rider" element={only(['rider'], <RiderLayout />)}>
          <Route index element={<DeliveriesPage />} />
          <Route path="history" element={<RiderHistoryPage />} />
          <Route path="earnings" element={<RiderEarningsPage />} />
          <Route path="account" element={<RiderAccountPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="admin" element={only(['admin', 'owner'], <AdminLayout />)}>
          <Route index element={<OverviewPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="restaurants" element={<AdminRestaurantsPage />} />
          <Route path="restaurants/new" element={<AdminRestaurantEditPage />} />
          <Route path="restaurants/:id" element={<AdminRestaurantEditPage />} />
          <Route path="restaurants/:id/menu" element={<AdminRestaurantMenuPage />} />
          <Route path="riders" element={<AdminUsersPage key="rider" role="rider" />} />
          <Route path="customers" element={<AdminUsersPage key="customer" role="customer" />} />
          <Route path="coupons" element={<AdminCouponsPage />} />
          <Route path="reviews" element={<AdminReviewsPage />} />
          <Route path="account" element={<AdminAccountPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="owner" element={only(['owner'], <AdminLayout />)}>
          <Route index element={<Navigate to="sales" replace />} />
          <Route path="sales" element={<OwnerSalesPage />} />
          <Route path="payouts" element={<OwnerPayoutsPage />} />
          <Route path="staff" element={<OwnerStaffPage />} />
          <Route path="settings" element={<OwnerSettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
