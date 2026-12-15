import { useMemo } from 'react';
import { useConfig } from '../state/config.tsx';

/** Short axis labels in Indian units: ₹1.2K, ₹3.5L, ₹2Cr. */
export function useShortMoney() {
  const { currency, locale } = useConfig().settings;
  return useMemo(() => {
    const symbol =
      new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;
    return (paise: number) => {
      const value = paise / 100;
      const abs = Math.abs(value);
      const sign = value < 0 ? '-' : '';
      const [divisor, unit] = abs >= 1e7 ? [1e7, 'Cr'] : abs >= 1e5 ? [1e5, 'L'] : abs >= 1e3 ? [1e3, 'K'] : [1, ''];
      return `${sign}${symbol}${Math.round((abs / divisor) * 10) / 10}${unit}`;
    };
  }, [currency, locale]);
}
