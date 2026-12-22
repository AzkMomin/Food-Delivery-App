// The choices a customer makes about food: veg or non-veg, tastes, and which
// meal times to get suggestions for. Used after sign-up and on the Account page.
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { ALERT_MEALS, MEALS, TASTES, type Diet, type MealId, type Taste } from '../../../shared/constants.ts';
import { VegMark } from '../../components/food/VegMark.tsx';
import { t } from '../../lib/i18n.ts';

function toggle<T>(list: T[], item: T, on: boolean): T[] {
  return on ? [...new Set([...list, item])] : list.filter((x) => x !== item);
}

function ChoiceCard({
  checked,
  onChange,
  title,
  detail,
  icon,
  tone,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  detail: string;
  icon: ReactNode;
  tone?: 'veg' | 'nonveg';
}) {
  return (
    <label className={`choice-card ${checked ? 'checked' : ''} ${tone ?? ''}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="choice-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="choice-text">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
      <span className="choice-tick" aria-hidden="true">
        <Check size={16} strokeWidth={3} />
      </span>
    </label>
  );
}

export function DietPicker({ value, onChange }: { value: Diet[]; onChange: (diet: Diet[]) => void }) {
  return (
    <div className="choice-grid two">
      <ChoiceCard
        tone="veg"
        checked={value.includes('veg')}
        onChange={(on) => onChange(toggle(value, 'veg', on))}
        icon={<VegMark veg />}
        title={t('Veg')}
        detail={t('Paneer, dal, sabzi, dosa and more')}
      />
      <ChoiceCard
        tone="nonveg"
        checked={value.includes('nonveg')}
        onChange={(on) => onChange(toggle(value, 'nonveg', on))}
        icon={<VegMark veg={false} />}
        title={t('Non-veg')}
        detail={t('Chicken, mutton, fish and egg')}
      />
    </div>
  );
}

export function TastePicker({ value, onChange }: { value: Taste[]; onChange: (tastes: Taste[]) => void }) {
  return (
    <div className="taste-grid">
      {TASTES.map((taste) => {
        const checked = value.includes(taste.id);
        return (
          <label key={taste.id} className={`taste-chip ${checked ? 'checked' : ''}`}>
            <input type="checkbox" checked={checked} onChange={(e) => onChange(toggle(value, taste.id, e.target.checked))} />
            <span className="taste-emoji" aria-hidden="true">
              {taste.emoji}
            </span>
            <span className="taste-text">
              <strong>{t(taste.label)}</strong>
              <span>{t(taste.hint)}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

const TIMES: Record<MealId, string> = {
  breakfast: t('8:30 am'),
  lunch: t('12:30 pm'),
  snacks: t('5:30 pm'),
  dinner: t('8:30 pm'),
  latenight: '',
};

export function MealAlertPicker({ value, onChange }: { value: MealId[]; onChange: (meals: MealId[]) => void }) {
  return (
    <div className="choice-grid">
      {MEALS.filter((meal) => ALERT_MEALS.includes(meal.id)).map((meal) => (
        <ChoiceCard
          key={meal.id}
          checked={value.includes(meal.id)}
          onChange={(on) => onChange(toggle(value, meal.id, on))}
          icon={<span className="meal-emoji">{meal.emoji}</span>}
          title={t(meal.label)}
          detail={t('Around {0}', TIMES[meal.id])}
        />
      ))}
    </div>
  );
}
