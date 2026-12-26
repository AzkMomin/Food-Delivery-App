// What needs doing today. No sales figures here: those are for owners.
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import type { AdminOverview } from '../../../shared/types.ts';
import { AlertSwitch } from '../../components/ui/AlertSwitch.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { PageHeader, StatTile } from '../../components/ui/Misc.tsx';
import { plural } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig } from '../../state/config.tsx';
import { useOverview } from './AdminLayout.tsx';
import { LiveBoard } from './LiveBoard.tsx';

function tasks(o: AdminOverview) {
  return [
    { count: o.approvals.length, text: `${plural(o.approvals.length, 'order')} waiting for your approval`, to: '/admin/orders?status=pending' },
    {
      count: o.awaitingAcceptance,
      text: `${plural(o.awaitingAcceptance, 'order')} waiting for a restaurant to accept`,
      to: '/admin/orders?status=placed',
    },
    { count: o.unassignedOrders, text: `${plural(o.unassignedOrders, 'order')} without a rider`, to: '/admin/orders?status=active' },
    { count: o.handovers.length, text: `${plural(o.handovers.length, 'cash handover')} waiting for approval`, to: '/admin/handovers?status=pending' },
    { count: o.pendingRestaurants, text: `${plural(o.pendingRestaurants, 'restaurant')} waiting for approval`, to: '/admin/restaurants' },
    { count: o.pendingRiders, text: `${plural(o.pendingRiders, 'rider')} waiting for approval`, to: '/admin/riders' },
  ].filter((task) => task.count > 0);
}

export default function OverviewPage() {
  const { settings } = useConfig();
  const query = useOverview();
  usePageTitle('Overview', settings.appName);
  return (
    <div>
      <PageHeader title="Overview" subtitle="Updates by itself." />
      <Loadable query={query}>
        {({ overview }) => (
          <div className="stack">
            {!settings.acceptingOrders && (
              <p className="notice notice-amber">The store is paused and is not taking new orders. An owner can resume it in Settings.</p>
            )}
            <AlertSwitch />
            <LiveBoard />
            <div className="stats">
              <StatTile label="Orders today" value={overview.ordersToday} />
              <StatTile label="Delivered today" value={overview.deliveredToday} />
              <StatTile label="Cancelled today" value={overview.cancelledToday} />
              <StatTile label="In progress now" value={overview.activeOrders} />
              <StatTile label="Riders online" value={overview.ridersOnline} />
              <StatTile label="Live restaurants" value={overview.activeRestaurants} />
              <StatTile label="Customers" value={overview.customers} />
            </div>
            <section className="panel">
              <h2>Needs attention</h2>
              {tasks(overview).length ? (
                <ul className="task-list">
                  {tasks(overview).map((task) => (
                    <li key={task.text}>
                      <Link to={task.to}>
                        <span>{task.text}</span>
                        <ChevronRight size={18} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">All clear. Nothing is waiting on you.</p>
              )}
            </section>
          </div>
        )}
      </Loadable>
    </div>
  );
}
