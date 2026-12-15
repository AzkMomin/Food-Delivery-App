// All money in the app is an integer number of paise (1/100 of a rupee).
// This avoids rounding mistakes such as 0.1 + 0.2 = 0.30000000000000004.

export function formatMoney(paise: number, currency = 'INR', locale = 'en-IN'): string {
  const value = paise / 100 || 0; // never prints "-₹0"
  const whole = paise % 100 === 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(value);
}

/** "249.50" -> 24950. Returns null when the text is not a valid amount. */
export function toPaise(input: string | number): number | null {
  const text = String(input).trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/** 24950 -> "249.5" for use inside number inputs. */
export function fromPaise(paise: number): string {
  return String(paise / 100);
}

export function percentOf(amount: number, percent: number): number {
  return Math.round((amount * percent) / 100);
}
