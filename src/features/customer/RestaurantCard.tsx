import { BadgePercent, Clock, Heart } from 'lucide-react';
import { Link } from 'react-router';
import type { RestaurantSummary } from '../../../shared/types.ts';
import { FoodArt } from '../../components/food/FoodArt.tsx';
import { VegMark } from '../../components/food/VegMark.tsx';
import { RatingPill } from '../../components/ui/Misc.tsx';
import { useMoney } from '../../state/config.tsx';
import { t } from '../../lib/i18n.ts';

export function RestaurantCard({
  restaurant,
  favorite,
  onToggleFavorite,
}: {
  restaurant: RestaurantSummary;
  favorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const money = useMoney();
  const r = restaurant;
  return (
    <article className={`rcard ${r.isOpen ? '' : 'closed'}`}>
      <Link to={`/r/${r.slug}`} className="rcard-link">
        <div className="rcard-media">
          <FoodArt src={r.imageUrl} name={r.name} hints={r.cuisines} />
          {r.offerText && r.isOpen && (
            <span className="rcard-offer">
              <BadgePercent size={16} aria-hidden="true" />
              {r.offerText}
            </span>
          )}
          {!r.isOpen && <span className="rcard-closed">{t('Closed right now')}</span>}
        </div>
        <div className="rcard-title">
          <h3>{r.name}</h3>
          <RatingPill rating={r.ratingAvg} count={r.ratingCount} />
        </div>
        {r.forYou && (
          <p className="rcard-foryou">
            <Heart size={14} aria-hidden="true" /> {t('Matches your taste')}
          </p>
        )}
        <p className="rcard-cuisines">
          {r.isPureVeg && <VegMark veg />}
          {r.cuisines.join(', ')}
        </p>
        <p className="rcard-meta">
          <span>
            <Clock size={14} aria-hidden="true" /> {t('{0} min', r.deliveryMinutes)}
          </span>
          {r.costForTwo > 0 && <span>{t('{0} for two', money(r.costForTwo))}</span>}
        </p>
      </Link>
      {onToggleFavorite && (
        <button
          type="button"
          className="fav-button"
          aria-pressed={favorite}
          aria-label={favorite ? t('Remove {0} from favourites', r.name) : t('Add {0} to favourites', r.name)}
          onClick={onToggleFavorite}
        >
          <Heart size={18} />
        </button>
      )}
    </article>
  );
}
