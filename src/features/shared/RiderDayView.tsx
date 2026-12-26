// A rider's day: logins, time online and every order step. Riders see their own; staff see everyone's.
import {
  Bike,
  CircleCheck,
  CircleX,
  Coffee,
  HandCoins,
  LogIn,
  LogOut,
  MapPin,
  PackageCheck,
  Power,
  PowerOff,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { RiderDay, RiderMoment } from '../../../shared/types.ts';
import { StatTile } from '../../components/ui/Misc.tsx';
import { formatTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useMoney } from '../../state/config.tsx';

const KINDS: Record<RiderMoment['kind'], { icon: LucideIcon; label: string }> = {
  login: { icon: LogIn, label: t('Logged in') },
  logout: { icon: LogOut, label: t('Logged out') },
  online: { icon: Power, label: t('Went online') },
  break: { icon: Coffee, label: t('Took a break') },
  offline: { icon: PowerOff, label: t('Went offline') },
  assigned: { icon: Bike, label: t('Got an order') },
  removed: { icon: Undo2, label: t('Order given to another rider') },
  reached_restaurant: { icon: MapPin, label: t('Reached the restaurant') },
  picked_up: { icon: PackageCheck, label: t('Picked up the food') },
  reached_customer: { icon: MapPin, label: t('Reached the customer') },
  delivered: { icon: CircleCheck, label: t('Delivered the order') },
  cancelled: { icon: CircleX, label: t('Order cancelled') },
  handover: { icon: HandCoins, label: t('Asked to hand over cash') },
};

const hours = (minutes: number) => (minutes < 60 ? t('{0} min', minutes) : t('{0} h {1} min', Math.floor(minutes / 60), minutes % 60));

export function DayPicker({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  return (
    <label className="day-picker">
      <span>{t('Day')}</span>
      <input className="input" type="date" value={day} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  );
}

export function RiderDayView({
  day,
  orderLink,
  extra,
}: {
  day: RiderDay;
  /** Staff can open the order. */ orderLink?: (id: number, text: string) => ReactNode;
  extra?: ReactNode;
}) {
  const money = useMoney();
  return (
    <div className="stack">
      <div className="stats">
        <StatTile label={t('Time online')} value={hours(day.onlineMinutes)} />
        <StatTile label={t('Orders delivered')} value={day.deliveries} />
        {extra}
      </div>
      {day.moments.length ? (
        <ol className="day-log">
          {day.moments.map((moment, index) => {
            const { icon: Icon, label } = KINDS[moment.kind];
            const order = moment.orderNo ? `#${moment.orderNo}` : '';
            return (
              <li key={index} className={`moment-${moment.kind}`}>
                <time dateTime={moment.at}>{formatTime(moment.at)}</time>
                <Icon size={17} aria-hidden="true" />
                <span>
                  <strong>{label}</strong>
                  {moment.amount !== undefined && <> {money(moment.amount)}</>}
                  {moment.device && <span className="muted">, {moment.device}</span>}
                  {order && (
                    <span className="muted small block">
                      {orderLink ? orderLink(moment.orderId!, order) : order}, {moment.restaurantName}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="muted">{t('Nothing recorded on this day.')}</p>
      )}
    </div>
  );
}
