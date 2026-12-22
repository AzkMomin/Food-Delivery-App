// Report period: quick presets or exact dates.
import { useState } from 'react';
import { Segmented } from '../../components/ui/Misc.tsx';
import { TextField } from '../../components/ui/Form.tsx';
import { t } from '../../lib/i18n.ts';

export interface Period {
  preset: '7' | '30' | '90' | 'custom';
  from: string;
  to: string;
}

export const defaultPeriod: Period = { preset: '30', from: '', to: '' };

export function periodQuery(period: Period): string {
  if (period.preset !== 'custom') return `days=${period.preset}`;
  const params = new URLSearchParams();
  if (period.from) params.set('from', period.from);
  if (period.to) params.set('to', period.to);
  return params.toString();
}

/** yyyy-mm-dd for the date `daysAgo` days before today, on this device. */
function isoDay(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function DateRange({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);

  function apply(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    // Only ask the server once both dates make sense.
    if (nextFrom && nextTo && nextFrom <= nextTo) onChange({ preset: 'custom', from: nextFrom, to: nextTo });
  }

  return (
    <div className="date-range">
      <Segmented
        label={t('Period')}
        value={value.preset}
        onChange={(preset) => {
          if (preset !== 'custom') onChange({ ...value, preset });
          // Start with real dates so the boxes always match the figures on screen.
          else if (from && to && from <= to) apply(from, to);
          else apply(isoDay(29), isoDay(0));
        }}
        options={[
          { value: '7', label: t('7 days') },
          { value: '30', label: t('30 days') },
          { value: '90', label: t('90 days') },
          { value: 'custom', label: t('Dates') },
        ]}
      />
      {value.preset === 'custom' && (
        <div className="date-fields">
          <TextField label={t('From')} type="date" value={from} max={to || undefined} onChange={(e) => apply(e.target.value, to)} />
          <TextField label={t('To')} type="date" value={to} min={from || undefined} onChange={(e) => apply(from, e.target.value)} />
        </div>
      )}
    </div>
  );
}
