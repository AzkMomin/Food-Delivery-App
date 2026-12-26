// Cash that riders hand to the office. Approve once the money is counted; who approved is kept.
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ROLE_LABELS, type HandoverStatus } from '../../../shared/constants.ts';
import type { CashHandover, HandoverList } from '../../../shared/types.ts';
import { api } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, EmptyState, Loadable, type Tone } from '../../components/ui/Feedback.tsx';
import { ChipTabs, PageHeader, Pagination } from '../../components/ui/Misc.tsx';
import { ConfirmDialog } from '../../components/ui/Modal.tsx';
import { formatDateTime, plural } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

const STATUS: Record<HandoverStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pending approval', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  declined: { label: 'Declined', tone: 'red' },
  cancelled: { label: 'Taken back by rider', tone: 'grey' },
};
const FILTERS = [
  { value: 'all', label: 'All' },
  ...(['pending', 'approved', 'declined'] as const).map((s) => ({ value: s, label: STATUS[s].label })),
];

export default function HandoversPage() {
  const { settings } = useConfig();
  usePageTitle('Cash handovers', settings.appName);
  const money = useMoney();
  const toast = useToast();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'all';
  const riderId = params.get('rider') ?? '0';
  const approverId = params.get('by') ?? '0';
  const page = Number(params.get('page')) || 1;
  const [asking, setAsking] = useState<{ handover: CashHandover; approve: boolean } | null>(null);

  const update = (changes: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries({ page: '', ...changes })) value && value !== '0' ? next.set(key, value) : next.delete(key);
        return next;
      },
      { replace: true },
    );
  const query = useQuery({
    queryKey: ['admin-handovers', status, riderId, approverId, page],
    queryFn: () => api.get<HandoverList>(`/admin/handovers?${new URLSearchParams({ status, riderId, approverId, page: String(page) })}`),
    refetchInterval: 15_000,
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader title="Cash handovers" subtitle="Riders hand their cash on delivery money to the office here." />
      <ChipTabs
        label="Status"
        value={status}
        onChange={(value) => update({ status: value === 'all' ? '' : value })}
        options={FILTERS.map((f) => (f.value === 'pending' ? { ...f, count: query.data?.pending.count } : f))}
      />
      <div className="toolbar filter-row">
        <label>
          <span className="small muted">Rider</span>
          <select className="input" value={riderId} onChange={(e) => update({ rider: e.target.value })}>
            <option value="0">All riders</option>
            {query.data?.riders.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="small muted">Approved or declined by</span>
          <select className="input" value={approverId} onChange={(e) => update({ by: e.target.value })}>
            <option value="0">Anyone</option>
            {query.data?.approvers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Loadable query={query}>
        {({ items, total, amount, pending }) => (
          <div className="stack">
            {pending.count > 0 && (
              <p className="notice notice-amber">
                {plural(pending.count, 'request')} waiting, {money(pending.amount)} in all.
              </p>
            )}
            {items.length ? (
              <div className="panel">
                <p className="muted small">
                  {plural(total, 'request')}, {money(amount)}
                </p>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Rider</th>
                      <th className="num">Amount</th>
                      <th>Asked</th>
                      <th>Status</th>
                      <th>Approved or declined by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((h) => (
                      <tr key={h.id}>
                        <td data-label="Rider">
                          <Link to={`/admin/riders/${h.riderId}`}>{h.riderName}</Link>
                          {h.note && <span className="muted small block">{h.note}</span>}
                        </td>
                        <td data-label="Amount" className="num">
                          <strong>{money(h.amount)}</strong>
                        </td>
                        <td data-label="Asked">{formatDateTime(h.requestedAt)}</td>
                        <td data-label="Status">
                          <Badge tone={STATUS[h.status].tone}>{STATUS[h.status].label}</Badge>
                        </td>
                        <td data-label="Approved or declined by">
                          {h.status === 'pending' ? (
                            <span className="approval-buttons">
                              <Button size="sm" icon={<Check size={15} />} onClick={() => setAsking({ handover: h, approve: true })}>
                                Approve
                              </Button>
                              <Button size="sm" variant="ghost" icon={<X size={15} />} onClick={() => setAsking({ handover: h, approve: false })}>
                                Decline
                              </Button>
                            </span>
                          ) : h.decidedByName ? (
                            <>
                              <strong>{h.decidedByName}</strong> <span className="muted">({ROLE_LABELS[h.decidedByRole!].toLowerCase()})</span>
                              <span className="muted small block">
                                {formatDateTime(h.decidedAt!)}
                                {h.decisionNote ? `: ${h.decisionNote}` : ''}
                              </span>
                            </>
                          ) : (
                            <span className="muted">Rider, {h.decidedAt ? formatDateTime(h.decidedAt) : ''}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination page={page} pageSize={25} total={total} onChange={(p) => update({ page: String(p) })} />
              </div>
            ) : (
              <EmptyState title="No cash requests here" text="When a rider taps Hand over cash, the request appears here with a sound." />
            )}
          </div>
        )}
      </Loadable>
      {asking && (
        <ConfirmDialog
          title={
            asking.approve
              ? `Received ${money(asking.handover.amount)} from ${asking.handover.riderName}?`
              : `Decline ${money(asking.handover.amount)}?`
          }
          message={
            asking.approve
              ? 'Count the cash first. It comes off the cash the rider holds, and your name is saved with it.'
              : `${asking.handover.riderName} still holds the cash and can send a new request.`
          }
          reasonLabel={asking.approve ? undefined : 'Reason'}
          confirmLabel={asking.approve ? 'Yes, received' : 'Decline'}
          danger={!asking.approve}
          onClose={() => setAsking(null)}
          onConfirm={async (note) => {
            try {
              await api.post(`/admin/handovers/${asking.handover.id}/decide`, { approve: asking.approve, note });
              toast.success(asking.approve ? 'Cash received and recorded' : 'Request declined');
            } finally {
              await Promise.all(
                ['admin-handovers', 'admin-overview', 'admin-rider', 'owner-payouts'].map((key) => client.invalidateQueries({ queryKey: [key] })),
              );
            }
          }}
        />
      )}
    </div>
  );
}
