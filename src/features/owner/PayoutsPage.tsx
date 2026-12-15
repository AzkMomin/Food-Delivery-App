// Money owed to restaurants and riders, and cash riders still hold.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { fromPaise, toPaise } from '../../../shared/money.ts';
import type { LedgerEntry, LedgerType, PayoutsSummary } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { EmptyState, Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { PageHeader } from '../../components/ui/Misc.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useConfig, useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

const ENTRY_LABELS: Record<LedgerType, string> = {
  restaurant_payout: 'Paid to restaurant',
  rider_payout: 'Paid to rider',
  cash_deposit: 'Cash received from rider',
};

interface Entry {
  type: LedgerType;
  partyId: number;
  partyName: string;
  suggested: number;
}

export default function OwnerPayoutsPage() {
  const { settings } = useConfig();
  const money = useMoney();
  usePageTitle('Payouts', settings.appName);
  const query = useQuery({ queryKey: ['owner-payouts'], queryFn: () => api.get<{ summary: PayoutsSummary; entries: LedgerEntry[] }>('/owner/payouts') });
  const [recording, setRecording] = useState<Entry | null>(null);

  return (
    <div>
      <PageHeader title="Payouts" subtitle="Record money you pay out or collect. No money moves through the app." />
      <Loadable query={query}>
        {({ summary, entries }) => (
          <div className="stack">
            <section className="panel">
              <h2>Restaurants</h2>
              {summary.restaurants.length ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Restaurant</th>
                      <th className="num">Earned</th>
                      <th className="num">Paid</th>
                      <th className="num">To pay</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {summary.restaurants.map((r) => (
                      <tr key={r.restaurantId}>
                        <td data-label="Restaurant">{r.name}</td>
                        <td data-label="Earned" className="num">
                          {money(r.earned)}
                        </td>
                        <td data-label="Paid" className="num">
                          {money(r.paid)}
                        </td>
                        <td data-label="To pay" className="num">
                          <strong>{money(r.outstanding)}</strong>
                        </td>
                        <td className="actions">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={r.outstanding <= 0}
                            onClick={() => setRecording({ type: 'restaurant_payout', partyId: r.restaurantId, partyName: r.name, suggested: r.outstanding })}
                          >
                            Record payment
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <EmptyState title="Nothing owed to restaurants yet" />
              )}
            </section>

            <section className="panel">
              <h2>Riders</h2>
              {summary.riders.length ? (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Rider</th>
                      <th className="num">Earned</th>
                      <th className="num">Paid</th>
                      <th className="num">To pay</th>
                      <th className="num">Cash to collect</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {summary.riders.map((r) => (
                      <tr key={r.riderId}>
                        <td data-label="Rider">{r.name}</td>
                        <td data-label="Earned" className="num">
                          {money(r.earned)}
                        </td>
                        <td data-label="Paid" className="num">
                          {money(r.paid)}
                        </td>
                        <td data-label="To pay" className="num">
                          <strong>{money(r.outstanding)}</strong>
                        </td>
                        <td data-label="Cash to collect" className="num">
                          {money(r.cashInHand)}
                        </td>
                        <td className="actions">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={r.outstanding <= 0}
                            onClick={() => setRecording({ type: 'rider_payout', partyId: r.riderId, partyName: r.name, suggested: r.outstanding })}
                          >
                            Record payment
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={r.cashInHand <= 0}
                            onClick={() => setRecording({ type: 'cash_deposit', partyId: r.riderId, partyName: r.name, suggested: r.cashInHand })}
                          >
                            Record cash
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <EmptyState title="No rider activity yet" />
              )}
            </section>

            <section className="panel">
              <h2>History</h2>
              {entries.length ? (
                <ul className="manage-list">
                  {entries.map((e) => (
                    <li key={e.id}>
                      <div className="manage-main">
                        <strong>
                          {ENTRY_LABELS[e.type]}: {e.partyName}
                        </strong>
                        <span className="muted small">
                          {formatDateTime(e.createdAt)} by {e.createdByName}
                          {e.note ? `. ${e.note}` : ''}
                        </span>
                      </div>
                      <strong>{money(e.amount)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No payments recorded yet.</p>
              )}
            </section>
          </div>
        )}
      </Loadable>
      {recording && <RecordDialog entry={recording} onClose={() => setRecording(null)} />}
    </div>
  );
}

function RecordDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const client = useQueryClient();
  const toast = useToast();
  const [amount, setAmount] = useState(fromPaise(entry.suggested));
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      const paise = toPaise(amount);
      if (!amount.trim()) throw new Error('Enter the amount.');
      if (paise === null || paise <= 0) throw new Error('Enter a valid amount, such as 1500 or 1500.50.');
      await api.post('/owner/ledger', { type: entry.type, partyId: entry.partyId, amount: paise, note });
      await client.invalidateQueries({ queryKey: ['owner-payouts'] });
    },
    onSuccess: () => {
      toast.success('Recorded');
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Modal
      title={`${ENTRY_LABELS[entry.type]}: ${entry.partyName}`}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="ledger-form" loading={save.isPending}>
            Record
          </Button>
        </>
      }
    >
      <form id="ledger-form" className="stack" onSubmit={submit} onChange={() => save.isError && save.reset()} noValidate>
        <TextField label="Amount" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-autofocus />
        <TextField label="Note" optional placeholder="UPI reference" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <FormError message={save.error ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}
