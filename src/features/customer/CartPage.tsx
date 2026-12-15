import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { Coupon } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { BillSummary } from '../../components/food/BillSummary.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback.tsx';
import { TextAreaField, TextField } from '../../components/ui/Form.tsx';
import { PageHeader, Stepper } from '../../components/ui/Misc.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { loginPath } from '../../components/layout/AccountMenu.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useCart } from '../../state/cart.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { CouponTicket } from './CouponTicket.tsx';
import { orderBlocker, useQuote } from './useQuote.ts';

export default function CartPage() {
  const { cart, subtotal, setQuantity, setCoupon, setInstructions, clear } = useCart();
  const { user } = useAuth();
  const { settings } = useConfig();
  const money = useMoney();
  const quoteQuery = useQuote(null);
  const [code, setCode] = useState('');
  const restaurantId = cart?.restaurant.id ?? 0;
  const coupons = useQuery({
    queryKey: ['coupons', restaurantId],
    queryFn: () => api.get<{ coupons: Coupon[] }>(`/coupons?restaurantId=${restaurantId}`),
    enabled: restaurantId > 0,
  });
  usePageTitle('Cart', settings.appName);

  if (!cart) {
    return (
      <EmptyState
        title="Your cart is empty"
        text="Pick a restaurant and add a few dishes."
        action={
          <Link className={buttonClass()} to="/">
            Browse restaurants
          </Link>
        }
      />
    );
  }

  const isCustomer = user?.role === 'customer';
  const quote = isCustomer ? quoteQuery.data?.quote : undefined;
  const blocker = orderBlocker(quote, money);

  function applyCode(event: FormEvent) {
    event.preventDefault();
    if (code.trim()) setCoupon(code.trim().toUpperCase());
    setCode('');
  }

  return (
    <div>
      <PageHeader
        title="Your cart"
        subtitle={`From ${cart.restaurant.name}`}
        actions={
          <Button variant="ghost" size="sm" onClick={clear}>
            Empty cart
          </Button>
        }
      />
      <div className="checkout-columns">
        <div className="stack">
          <section className="panel">
            <ul className="cart-lines">
              {cart.lines.map((line) => (
                <li key={line.key}>
                  <VegMark veg={line.isVeg} />
                  <div className="cart-line-name">
                    <span>{line.name}</span>
                    {line.options.length > 0 && <span className="muted small">{line.options.join(', ')}</span>}
                  </div>
                  <Stepper value={line.quantity} onChange={(q) => setQuantity(line.key, q)} label={line.name} />
                  <span className="price">{money(line.unitPrice * line.quantity)}</span>
                </li>
              ))}
            </ul>
            <Link to={`/r/${cart.restaurant.slug}`}>Add more dishes</Link>
          </section>

          <section className="panel">
            <TextAreaField
              label="Cooking instructions"
              optional
              placeholder="Less spicy, no onion…"
              rows={2}
              maxLength={300}
              value={cart.instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </section>

          <section className="panel stack">
            <h2>Coupons</h2>
            {cart.couponCode ? (
              <div className={`applied ${quote?.couponMessage ? 'invalid' : ''}`}>
                <div>
                  <strong>{cart.couponCode}</strong>
                  <p className="small">
                    {quote?.couponMessage ?? (quote?.discount ? `You save ${money(quote.discount)}` : isCustomer ? 'Checking…' : 'We check it when you log in.')}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setCoupon(null)}>
                  Remove
                </Button>
              </div>
            ) : (
              <form className="inline-form" onSubmit={applyCode}>
                <TextField label="Coupon code" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" maxLength={20} />
                <Button type="submit" variant="secondary" disabled={!code.trim()}>
                  Apply
                </Button>
              </form>
            )}
            {coupons.data?.coupons
              .filter((c) => c.code !== cart.couponCode)
              .map((coupon) => (
                <CouponTicket
                  key={coupon.id}
                  coupon={coupon}
                  action={
                    <Button variant="ghost" size="sm" onClick={() => setCoupon(coupon.code)}>
                      Apply
                    </Button>
                  }
                />
              ))}
          </section>
        </div>

        <aside className="panel summary stack">
          <h2>Bill</h2>
          {isCustomer ? (
            quote ? (
              <BillSummary bill={quote} couponCode={quote.couponCode} />
            ) : quoteQuery.isError ? (
              <ErrorState error={quoteQuery.error} onRetry={() => void quoteQuery.refetch()} />
            ) : (
              <Spinner label="Calculating your bill" />
            )
          ) : (
            <>
              <dl className="bill">
                <div className="bill-total">
                  <dt>Item total</dt>
                  <dd>{money(subtotal)}</dd>
                </div>
              </dl>
              <p className="muted small">Delivery fee and taxes are shown after you log in.</p>
            </>
          )}
          {blocker && <p className="notice notice-amber">{blocker}</p>}
          {!user ? (
            <Link className={buttonClass({ size: 'lg', block: true })} to={loginPath({ role: 'customer', next: '/checkout' })}>
              Log in to place order
            </Link>
          ) : !isCustomer ? (
            <>
              <p className="notice">You are logged in as staff. Orders need a customer account.</p>
              <Link className={buttonClass({ variant: 'secondary', block: true })} to={loginPath({ role: 'customer', next: '/checkout' })}>
                Switch to a customer account
              </Link>
            </>
          ) : blocker || !quote ? (
            <Button size="lg" block disabled>
              Choose address
            </Button>
          ) : (
            <Link className={buttonClass({ size: 'lg', block: true })} to="/checkout">
              Choose address
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
