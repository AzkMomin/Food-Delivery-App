import { useId } from 'react';
import { CUISINE_OPTIONS } from '../../../shared/constants.ts';
import { t } from '../../lib/i18n.ts';

export function CuisinePicker({ value, onChange, error }: { value: string[]; onChange: (v: string[]) => void; error?: string }) {
  const id = useId();
  // Keep cuisines that were added elsewhere even if they are not in the preset list.
  const options = [...new Set([...CUISINE_OPTIONS, ...value])];
  return (
    <div className={`field ${error ? 'has-error' : ''}`} role="group" aria-labelledby={id}>
      <span id={id} className="label">
        {t('Cuisines')} <span className="optional">{t('(up to 6)')}</span>
      </span>
      <div className="chip-set">
        {options.map((cuisine) => {
          const selected = value.includes(cuisine);
          return (
            <button
              key={cuisine}
              type="button"
              className="chip"
              aria-pressed={selected}
              disabled={!selected && value.length >= 6}
              onClick={() => onChange(selected ? value.filter((c) => c !== cuisine) : [...value, cuisine])}
            >
              {cuisine}
            </button>
          );
        })}
      </div>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
