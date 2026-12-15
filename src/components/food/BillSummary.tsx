import type { Bill } from '../../../shared/types.ts';
import { useMoney } from '../../state/config.tsx';

export function BillSummary({ bill, couponCode, totalLabel = 'To pay' }: { bill: Bill; couponCode?: string | null; totalLabel?: string }) {
  const money = useMoney();
  return (
    <dl className="bill">
      <div>
        <dt>Item total</dt>
        <dd>{money(bill.subtotal)}</dd>
      </div>
      {bill.discount > 0 && (
        <div className="bill-discount">
          <dt>Discount{couponCode ? ` (${couponCode})` : ''}</dt>
          <dd>-{money(bill.discount)}</dd>
        </div>
      )}
      <div>
        <dt>Delivery fee</dt>
        <dd>{bill.deliveryFee ? money(bill.deliveryFee) : 'Free'}</dd>
      </div>
      {bill.platformFee > 0 && (
        <div>
          <dt>Platform fee</dt>
          <dd>{money(bill.platformFee)}</dd>
        </div>
      )}
      {bill.tax > 0 && (
        <div>
          <dt>Taxes</dt>
          <dd>{money(bill.tax)}</dd>
        </div>
      )}
      <div className="bill-total">
        <dt>{totalLabel}</dt>
        <dd>{money(bill.total)}</dd>
      </div>
    </dl>
  );
}
