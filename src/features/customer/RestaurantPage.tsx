import { useQuery } from '@tanstack/react-query';
import { Clock, Heart, MapPin, Search, ShoppingBag, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { SPICE_LABELS } from '../../../shared/constants.ts';
import type { MenuItem, RestaurantDetail, Review } from '../../../shared/types.ts';
import { api, ApiError } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { Switch } from '../../components/ui/Form.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { RatingPill, Stepper } from '../../components/ui/Misc.tsx';
import { formatDate, plural } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useAuth } from '../../state/auth.tsx';
import { useCart, type NewCartLine } from '../../state/cart.tsx';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useFavorites } from './favorites.ts';
import { ItemDialog } from './ItemDialog.tsx';

export default function RestaurantPage() {
  const { slug = '' } = useParams();
  const { settings } = useConfig();
  const query = useQuery({
    queryKey: ['restaurant', slug],
    queryFn: () => api.get<{ restaurant: RestaurantDetail }>(`/restaurants/${encodeURIComponent(slug)}`),
  });
  usePageTitle(query.data?.restaurant.name ?? 'Restaurant', settings.appName);

  if (query.error instanceof ApiError && query.error.status === 404) {
    return (
      <EmptyState
        title="Restaurant not found"
        text="It may have been removed or is not taking orders."
        action={
          <Link className={buttonClass()} to="/">
            See other restaurants
          </Link>
        }
      />
    );
  }
  return <Loadable query={query}>{({ restaurant }) => <Menu key={restaurant.id} restaurant={restaurant} />}</Loadable>;
}

function Menu({ restaurant }: { restaurant: RestaurantDetail }) {
  const money = useMoney();
  const { user } = useAuth();
  const cart = useCart();
  const favorites = useFavorites();
  const [params] = useSearchParams();
  const highlight = Number(params.get('item'));
  const [text, setText] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [choosing, setChoosing] = useState<MenuItem | null>(null);
  const [replacing, setReplacing] = useState<NewCartLine | null>(null);
  const canOrder = !user || user.role === 'customer';
  const cartRestaurant = { id: restaurant.id, slug: restaurant.slug, name: restaurant.name };

  useEffect(() => {
    if (highlight) document.getElementById(`item-${highlight}`)?.scrollIntoView({ block: 'center' });
  }, [highlight]);

  const addLine = (line: NewCartLine) => {
    if (!cart.add(cartRestaurant, line)) setReplacing(line);
  };

  const needle = text.trim().toLowerCase();
  const categories = restaurant.categories
    .map((category) => ({
      ...category,
      items: category.items.filter(
        (item) => (!vegOnly || item.isVeg) && (!needle || item.name.toLowerCase().includes(needle) || item.description.toLowerCase().includes(needle)),
      ),
    }))
    .filter((category) => category.items.length);

  const inCart = (itemId: number) =>
    cart.cart?.restaurant.id === restaurant.id
      ? cart.cart.lines.filter((l) => l.menuItemId === itemId).reduce((sum, l) => sum + l.quantity, 0)
      : 0;

  function action(item: MenuItem) {
    if (!item.isAvailable) return <span className="sold-out">Sold out</span>;
    if (!canOrder || !restaurant.isOpen) return null;
    const count = inCart(item.id);
    if (item.optionGroups.length) {
      return (
        <Button variant="secondary" size="sm" onClick={() => setChoosing(item)} aria-label={`Add ${item.name}`}>
          {count ? `Add more (${count})` : 'Add'}
        </Button>
      );
    }
    if (count) {
      const line = cart.cart!.lines.find((l) => l.menuItemId === item.id)!;
      return <Stepper value={line.quantity} onChange={(q) => cart.setQuantity(line.key, q)} label={item.name} />;
    }
    return (
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Add ${item.name}`}
        onClick={() => addLine({ menuItemId: item.id, name: item.name, isVeg: item.isVeg, unitPrice: item.price, quantity: 1, options: [], selections: [] })}
      >
        Add
      </Button>
    );
  }

  return (
    <div className="restaurant-page">
      <header className="rest-hero">
        <FoodArt src={restaurant.imageUrl} name={restaurant.name} hints={restaurant.cuisines} className="rest-cover" />
        <div className="rest-info">
          <div className="rest-title">
            <h1>{restaurant.name}</h1>
            {favorites.enabled && (
              <button
                type="button"
                className="fav-button inline"
                aria-pressed={favorites.ids.has(restaurant.id)}
                aria-label="Favourite"
                onClick={() => favorites.toggle(restaurant)}
              >
                <Heart size={20} />
              </button>
            )}
          </div>
          <p>{restaurant.cuisines.join(', ')}</p>
          <p className="muted">
            <MapPin size={14} aria-hidden="true" /> {restaurant.address}, {restaurant.city}
          </p>
          <div className="rest-facts">
            <span>
              <RatingPill rating={restaurant.ratingAvg} count={restaurant.ratingCount} />
              {restaurant.ratingCount > 0 && <span className="muted"> {plural(restaurant.ratingCount, 'rating')}</span>}
            </span>
            <span>
              <Clock size={15} aria-hidden="true" /> {restaurant.deliveryMinutes} min
            </span>
            {restaurant.costForTwo > 0 && <span>{money(restaurant.costForTwo)} for two</span>}
            {restaurant.minOrder > 0 && <span>Minimum order {money(restaurant.minOrder)}</span>}
          </div>
          {restaurant.offerText && <p className="offer-line">{restaurant.offerText}</p>}
          {restaurant.fssaiNumber && <p className="muted small">FSSAI licence no. {restaurant.fssaiNumber}</p>}
        </div>
      </header>

      {!restaurant.isOpen && <p className="notice notice-amber">Closed right now. You can look at the menu and order when it opens.</p>}
      {!canOrder && <p className="notice">You are logged in as staff. Log in with a customer account to order.</p>}

      <div className="rest-columns">
        <div className="rest-menu">
          <div className="menu-tools">
            <label className="search-box small">
              <Search size={18} aria-hidden="true" />
              <input type="search" placeholder="Search this menu" aria-label="Search this menu" value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            {!restaurant.isPureVeg && <Switch label="Veg only" checked={vegOnly} onChange={setVegOnly} />}
          </div>

          {categories.length > 1 && (
            <nav className="category-nav" aria-label="Menu sections">
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="chip"
                  onClick={() => document.getElementById(`cat-${category.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  {category.name}
                </button>
              ))}
            </nav>
          )}

          {categories.map((category) => (
            <section key={category.id} id={`cat-${category.id}`} className="menu-section">
              <h2>{category.name}</h2>
              <ul className="dish-list">
                {category.items.map((item) => (
                  <li key={item.id} id={`item-${item.id}`} className={`dish ${item.id === highlight ? 'highlight' : ''} ${item.isAvailable ? '' : 'unavailable'}`}>
                    <div className="dish-info">
                      <div className="dish-tags">
                        <VegMark veg={item.isVeg} />
                        {item.isBestseller && <Badge tone="amber">Bestseller</Badge>}
                        {item.spice && <Badge tone={item.spice === 'hot' ? 'red' : 'grey'}>{SPICE_LABELS[item.spice]}</Badge>}
                      </div>
                      <h3>{item.name}</h3>
                      <p className="price">{money(item.price)}</p>
                      {item.description && <p className="muted">{item.description}</p>}
                    </div>
                    <div className="dish-media">
                      <FoodArt src={item.imageUrl} name={item.name} hints={[category.name, ...restaurant.cuisines]} />
                      <div className="dish-action">{action(item)}</div>
                      {item.optionGroups.length > 0 && item.isAvailable && <span className="dish-custom">Customisable</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!categories.length && (
            <EmptyState
              title={restaurant.categories.length ? 'No dishes match' : 'Menu coming soon'}
              text={restaurant.categories.length ? 'Try a different word or turn off Veg only.' : 'This restaurant has not added dishes yet.'}
            />
          )}

          <Reviews restaurantId={restaurant.id} />
        </div>

        <aside className="side-cart" aria-label="Your cart">
          <h2>Your cart</h2>
          {cart.cart ? (
            <>
              {cart.cart.restaurant.id !== restaurant.id && <p className="muted small">From {cart.cart.restaurant.name}</p>}
              <ul className="side-lines">
                {cart.cart.lines.map((line) => (
                  <li key={line.key}>
                    <div>
                      <span>{line.name}</span>
                      {line.options.length > 0 && <span className="muted small">{line.options.join(', ')}</span>}
                    </div>
                    <Stepper value={line.quantity} onChange={(q) => cart.setQuantity(line.key, q)} label={line.name} />
                  </li>
                ))}
              </ul>
              <div className="side-total">
                <span>Items</span>
                <strong>{money(cart.subtotal)}</strong>
              </div>
              <Link to="/cart" className={buttonClass({ block: true })}>
                Go to cart
              </Link>
            </>
          ) : (
            <p className="muted">Dishes you add appear here.</p>
          )}
        </aside>
      </div>

      {cart.count > 0 && (
        <Link to="/cart" className="cart-bar">
          <span>
            <ShoppingBag size={18} aria-hidden="true" /> {plural(cart.count, 'item')}, {money(cart.subtotal)}
          </span>
          <strong>View cart</strong>
        </Link>
      )}

      {choosing && <ItemDialog item={choosing} onClose={() => setChoosing(null)} onAdd={addLine} />}
      {replacing && (
        <ConfirmDialog
          title="Start a new cart?"
          message={`Your cart has dishes from ${cart.cart?.restaurant.name}. Adding this removes them.`}
          confirmLabel="Start new cart"
          onConfirm={() => void cart.add(cartRestaurant, replacing, { replace: true })}
          onClose={() => setReplacing(null)}
        />
      )}
    </div>
  );
}

function Reviews({ restaurantId }: { restaurantId: number }) {
  const query = useQuery({
    queryKey: ['reviews', restaurantId],
    queryFn: () => api.get<{ reviews: Review[] }>(`/restaurants/${restaurantId}/reviews`),
  });
  const reviews = query.data?.reviews ?? [];
  if (!reviews.length) return null;
  return (
    <section className="menu-section" aria-labelledby="reviews-title">
      <h2 id="reviews-title">What customers say</h2>
      <ul className="review-list">
        {reviews.map((review) => (
          <li key={review.id}>
            <div>
              <strong>{review.customerName}</strong>
              <span className="rating">
                <Star size={13} aria-hidden="true" /> {review.rating}
              </span>
              <span className="muted small">{formatDate(review.createdAt)}</span>
            </div>
            {review.comment && <p>{review.comment}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
