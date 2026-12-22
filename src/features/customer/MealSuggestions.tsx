// "Lunch time, Arham!": dishes for the current meal, matched to the customer's tastes.
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import type { MealSuggestion } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import { useAuth } from '../../state/auth.tsx';
import { useMoney } from '../../state/config.tsx';
import { t } from '../../lib/i18n.ts';

export function MealSuggestions() {
  const { user } = useAuth();
  const money = useMoney();
  const query = useQuery({
    queryKey: ['suggestions', user?.id ?? 0],
    queryFn: () => api.get<{ suggestion: MealSuggestion; personal: boolean }>('/suggestions'),
    staleTime: 10 * 60_000,
  });
  const data = query.data;
  if (!data || !data.suggestion.dishes.length) return null;
  const { suggestion, personal } = data;

  return (
    <section className={`meal-picks meal-${suggestion.meal}`} aria-labelledby="meal-picks-title">
      <div className="meal-picks-head">
        <div>
          <h2 id="meal-picks-title">{suggestion.title}</h2>
          <p>{suggestion.subtitle}</p>
        </div>
        {user?.role === 'customer' && !personal && (
          <Link className="meal-picks-setup" to="/welcome">
            <Sparkles size={16} aria-hidden="true" /> {t('Tell us what you like')}
          </Link>
        )}
      </div>
      <ul className="meal-picks-rail">
        {suggestion.dishes.map((dish) => (
          <li key={dish.itemId}>
            <Link to={`/r/${dish.restaurantSlug}?item=${dish.itemId}`}>
              <FoodArt src={dish.imageUrl} name={dish.name} hints={dish.artHints} />
              <span className="meal-pick-reason">{dish.reason}</span>
              <strong>
                <VegMark veg={dish.isVeg} /> {dish.name}
              </strong>
              <span className="muted small">{dish.restaurantName}</span>
              <span className="price">{money(dish.price)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
