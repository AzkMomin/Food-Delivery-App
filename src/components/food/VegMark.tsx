import { t } from '../../lib/i18n.ts';
// The standard Indian veg / non-veg symbol.
export function VegMark({ veg }: { veg: boolean }) {
  return (
    <span
      className={`veg-mark ${veg ? 'veg' : 'nonveg'}`}
      role="img"
      aria-label={veg ? t('Vegetarian') : t('Non-vegetarian')}
      title={veg ? t('Vegetarian') : t('Non-vegetarian')}
    >
      <span />
    </span>
  );
}
