import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Coupon } from '../../../shared/types.ts';
import { t } from '../../lib/i18n.ts';

/** A coupon drawn as a tear-off ticket. */
export function CouponTicket({ coupon, action }: { coupon: Coupon; action?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="ticket">
      <div>
        <strong>{coupon.code}</strong>
        <p>{coupon.description}</p>
      </div>
      {action ?? (
        <button type="button" className="ticket-copy" onClick={copy} aria-label={t('Copy code {0}', coupon.code)}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? t('Copied') : t('Copy')}
        </button>
      )}
    </div>
  );
}
