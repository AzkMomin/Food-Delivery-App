import type { Bill } from '../../../shared/types.ts';
import { useMoney } from '../../state/config.tsx';
import { t } from '../../lib/i18n.ts';

export function BillSummary({ bill, couponCode, totalLabel = t('To pay') }: { bill: Bill; couponCode?: string | null; totalLabel?: string }) {
  const money = useMoney();
  return (
    <dl className="bill">
      <div>
        <dt>{t('Item total')}</dt>
        <dd>{money(bill.subtotal)}</dd>
      </div>
      {bill.discount - bill.pointsUsed * 100 > 0 && (
        <div className="bill-discount">
          <dt>{couponCode ? `${t('Discount')} (${couponCode})` : t('Discount')}</dt>
          <dd>-{money(bill.discount - bill.pointsUsed * 100)}</dd>
        </div>
      )}
      {bill.pointsUsed > 0 && (
        <div className="bill-discount">
          <dt>{t('Points used')}</dt>
          <dd>-{money(bill.pointsUsed * 100)}</dd>
        </div>
      )}
      <div>
        <dt>{t('Delivery fee')}</dt>
        <dd>{bill.deliveryFee ? money(bill.deliveryFee) : t('Free')}</dd>
      </div>
      {bill.platformFee > 0 && (
        <div>
          <dt>{t('Platform fee')}</dt>
          <dd>{money(bill.platformFee)}</dd>
        </div>
      )}
      {bill.tax > 0 && (
        <div>
          <dt>{t('Taxes')}</dt>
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
