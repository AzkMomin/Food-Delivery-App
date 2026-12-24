import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import type { Address, OrderDetail } from '../../../shared/types.ts';
import { api, ApiError, errorMessage } from '../../api/client.ts';
import { BillSummary } from '../../components/food/BillSummary.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, ErrorState, Loadable, PageSpinner, Spinner } from '../../components/ui/Feedback.tsx';
import { FormError, Switch } from '../../components/ui/Form.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { randomId } from '../../lib/id.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { toLineInputs, useCart } from '../../state/cart.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useCustomerLocation } from '../../state/customerLocation.tsx';
import { useToast } from '../../state/toast.tsx';
import { addressText, AddressDialog } from './AddressDialog.tsx';
import { LocationHelp } from './LocationBanner.tsx';
import { orderBlocker, useQuote } from './useQuote.ts';
import { t } from '../../lib/i18n.ts';

export default function CheckoutPage() {
  const { cart, clear, removeItems } = useCart();
  const { settings } = useConfig();
  const money = useMoney();
  const toast = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: () => api.get<{ addresses: Address[] }>('/me/addresses') });
  const [chosen, setChosen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [placed, setPlaced] = useState(false);
  const list = addresses.data?.addresses ?? [];
  const addressId = chosen && list.some((a) => a.id === chosen) ? chosen : (list[0]?.id ?? null);
  const [usePoints, setUsePoints] = useState(false);
  const quoteQuery = useQuote(addressId, usePoints);
  const quote = quoteQuery.data?.quote;
  const location = useCustomerLocation();
  usePageTitle(t('Checkout'), settings.appName);

  // The same order sent twice (double tap, weak network) must be created only once.
  const request = useRef({ signature: '', id: '' });

  const place = useMutation({
    mutationFn: () => {
      const order = {
        restaurantId: cart!.restaurant.id,
        lines: toLineInputs(cart!),
        addressId,
        couponCode: cart!.couponCode,
        usePoints,
        instructions: cart!.instructions,
        paymentMethod: 'cod',
        expectedTotal: quote!.total,
      };
      const signature = JSON.stringify(order);
      if (request.current.signature !== signature) request.current = { signature, id: randomId() };
      return api.post<{ order: OrderDetail }>('/me/orders', { ...order, clientRequestId: request.current.id });
    },
    onSuccess: ({ order }) => {
      setPlaced(true);
      client.setQueryData(['order', order.id], { order });
      void client.invalidateQueries({ queryKey: ['orders'] });
      void client.invalidateQueries({ queryKey: ['rewards'] });
      clear();
      toast.success(t('Order placed'));
      navigate(`/orders/${order.id}`, { replace: true });
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      if (error.code === 'items_unavailable') {
        removeItems((error.details as { menuItemIds: number[] }).menuItemIds);
        toast.error(error.message);
        navigate('/cart');
      } else {
        void quoteQuery.refetch();
      }
    },
  });

  if (placed) return <PageSpinner />;
  if (!cart) return <Navigate to="/cart" replace />;

  const blocker = orderBlocker(quote, money);
  // Orders are placed with location on (it also helps if the rider needs to find you).
  const locationOn = location.status === 'on';
  const ready = addressId !== null && quote && !quoteQuery.isFetching && !quoteQuery.isPlaceholderData && !blocker && locationOn;

  return (
    <div>
      <PageHeader title={t('Checkout')} subtitle={t('From {0}', cart.restaurant.name)} />
      <div className="checkout-columns">
        <div className="stack">
          <section className="panel stack">
            <div className="section-head">
              <h2>{t('Deliver to')}</h2>
              <Button variant="ghost" size="sm" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
                {t('New address')}
              </Button>
            </div>
            <Loadable query={addresses}>
              {() =>
                list.length ? (
                  <div className="address-list" role="radiogroup" aria-label={t('Delivery address')}>
                    {list.map((a) => (
                      <label key={a.id} className={`address-option ${a.id === addressId ? 'selected' : ''}`}>
                        <input type="radio" name="address" checked={a.id === addressId} onChange={() => setChosen(a.id)} />
                        <div>
                          <strong>{t(a.label)}</strong>
                          <span>{addressText(a)}</span>
                          <span className="muted small">
                            {a.recipientName}, {a.phone}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : (
                  <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
                    {t('Add your delivery address')}
                  </Button>
                )
              }
            </Loadable>
          </section>

          <section className="panel stack">
            <h2>{t('Payment')}</h2>
            <label className="address-option selected">
              <input type="radio" name="payment" defaultChecked />
              <div>
                <strong>{t('Cash on delivery')}</strong>
                <span className="muted small">{t('Pay the rider when your food arrives.')}</span>
              </div>
            </label>
            <label className="address-option disabled">
              <input type="radio" name="payment" disabled />
              <div>
                <strong>
                  {t('Pay online')} <Badge>{t('Coming soon')}</Badge>
                </strong>
                <span className="muted small">{t('Cards, UPI and wallets.')}</span>
              </div>
            </label>
          </section>
        </div>

        <aside className="panel summary stack">
          <h2>{t('Bill')}</h2>
          <ul className="summary-lines">
            {cart.lines.map((line) => (
              <li key={line.key}>
                <span>
                  {line.quantity} × {line.name}
                </span>
                <span>{money(line.unitPrice * line.quantity)}</span>
              </li>
            ))}
          </ul>
          {quote && quote.pointsUsable > 0 && (
            <Switch
              label={t('Use {0} points, save {1}', quote.pointsUsable, money(quote.pointsUsable * 100))}
              checked={usePoints}
              onChange={setUsePoints}
            />
          )}
          {quote ? (
            <BillSummary bill={quote} couponCode={quote.couponCode} />
          ) : quoteQuery.isError ? (
            <ErrorState error={quoteQuery.error} onRetry={() => void quoteQuery.refetch()} />
          ) : (
            <Spinner label={t('Calculating your bill')} />
          )}
          {blocker && (
            <p className="notice notice-amber">
              {blocker} {blocker !== quote?.deliveryProblem && <Link to="/cart">{t('Edit cart')}</Link>}
            </p>
          )}
          {!locationOn && location.status !== 'checking' && (
            <div className="stack tight">
              <p className="notice notice-amber">{t('Turn on your location to place the order.')}</p>
              <Button variant="secondary" onClick={() => void location.ask()}>
                {t('Allow location while using the app')}
              </Button>
              {(location.status === 'denied' || location.status === 'unavailable') && <LocationHelp status={location.status} />}
            </div>
          )}
          <FormError message={place.isError ? errorMessage(place.error) : null} />
          <Button size="lg" block disabled={!ready} loading={place.isPending} onClick={() => place.mutate()}>
            {addressId === null
              ? t('Add an address to continue')
              : !locationOn
                ? t('Turn on location to order')
                : quote
                  ? t('Place order, {0}', money(quote.total))
                  : t('Place order')}
          </Button>
        </aside>
      </div>
      {adding && <AddressDialog onClose={() => setAdding(false)} onSaved={(a) => setChosen(a.id)} />}
    </div>
  );
}
