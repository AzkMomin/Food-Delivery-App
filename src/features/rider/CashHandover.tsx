// The rider hands the cash they collected to the office: they type the amount, an admin or
// owner counts it and approves. Shows every request and who approved it.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandCoins } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { HandoverStatus } from '../../../shared/constants.ts';
import { fromPaise, toPaise } from '../../../shared/money.ts';
import type { CashHandover, RiderEarnings } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Badge, Loadable, type Tone } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.tsx';
import { formatDateTime } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useMoney } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

const STATUS: Record<HandoverStatus, { label: string; tone: Tone }> = {
  pending: { label: t('Waiting for approval'), tone: 'amber' },
  approved: { label: t('Approved'), tone: 'green' },
  declined: { label: t('Declined'), tone: 'red' },
  cancelled: { label: t('Taken back'), tone: 'grey' },
};

export function CashHandoverPanel({ earnings }: { earnings: RiderEarnings }) {
  const money = useMoney();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [takingBack, setTakingBack] = useState<CashHandover | null>(null);
  const query = useQuery({
    queryKey: ['rider-handovers'],
    queryFn: () => api.get<{ handovers: CashHandover[] }>('/rider/handovers'),
    refetchInterval: earnings.pendingHandover ? 15_000 : false,
  });
  const refresh = () => Promise.all(['rider-handovers', 'rider-earnings', 'rider-day'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const waiting = earnings.pendingHandover;

  return (
    <section className="panel stack" aria-labelledby="cash-title">
      <h2 id="cash-title">{t('Cash to hand over')}</h2>
      <div className="cash-now">
        <div>
          <strong>{money(earnings.cashInHand)}</strong>
          <span className="muted small">{t('Cash you collected from customers')}</span>
        </div>
        <Button
          size="lg"
          icon={<HandCoins size={18} aria-hidden="true" />}
          onClick={() => setOpen(true)}
          disabled={Boolean(waiting) || earnings.cashInHand <= 0}
        >
          {t('Hand over cash')}
        </Button>
      </div>
      {waiting && (
        <div className="notice notice-amber cash-waiting">
          <span>{t('{0} is waiting for the office to approve.', money(waiting.amount))}</span>
          <Button size="sm" variant="ghost" onClick={() => setTakingBack(waiting)}>
            {t('Take back')}
          </Button>
        </div>
      )}
      <Loadable query={query}>
        {({ handovers }) =>
          handovers.length ? (
            <ul className="handover-list">
              {handovers.map((h) => (
                <li key={h.id}>
                  <div>
                    <strong>{money(h.amount)}</strong>
                    <span className="muted small">{formatDateTime(h.requestedAt)}</span>
                    {h.decidedByName && (
                      <span className="small">
                        {h.status === 'approved' ? t('Approved by {0}', h.decidedByName) : t('Declined by {0}', h.decidedByName)}
                      </span>
                    )}
                    {h.decisionNote && <span className="small">{h.decisionNote}</span>}
                  </div>
                  <Badge tone={STATUS[h.status].tone}>{STATUS[h.status].label}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">{t('Give the cash at the office and tap Hand over cash. The office approves it after counting.')}</p>
          )
        }
      </Loadable>
      {open && <HandoverDialog cash={earnings.cashInHand} onClose={() => setOpen(false)} onDone={refresh} />}
      {takingBack && (
        <ConfirmDialog
          title={t('Take back this request?')}
          message={t('Do this if you typed a wrong amount. You can send a new request after it.')}
          confirmLabel={t('Take back')}
          onClose={() => setTakingBack(null)}
          onConfirm={async () => {
            try {
              await api.post(`/rider/handovers/${takingBack.id}/cancel`);
            } finally {
              await refresh();
            }
          }}
        />
      )}
    </section>
  );
}

function HandoverDialog({ cash, onClose, onDone }: { cash: number; onClose: () => void; onDone: () => Promise<unknown> }) {
  const money = useMoney();
  const toast = useToast();
  const [amount, setAmount] = useState(fromPaise(cash));
  const [note, setNote] = useState('');
  const paise = toPaise(amount);
  const problem = paise === null || paise <= 0 ? t('Enter an amount') : paise > cash ? t('You have {0} to hand over.', money(cash)) : null;
  const send = useMutation({
    mutationFn: () => api.post('/rider/handovers', { amount: paise, note }),
    onSuccess: async () => {
      toast.success(t('Sent to the office. Wait for the approval.'));
      onClose();
      await onDone();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!problem) send.mutate();
  };
  return (
    <Modal
      title={t('Hand over cash')}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Go back')}
          </Button>
          <Button type="submit" form="handover-form" loading={send.isPending} disabled={Boolean(problem)}>
            {t('Submit request')}
          </Button>
        </>
      }
    >
      <form id="handover-form" className="stack" onSubmit={submit} noValidate>
        <TextField
          label={t('Amount you are handing over')}
          prefix="₹"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={problem ?? undefined}
          hint={t('You hold {0} in cash.', money(cash))}
        />
        <TextField label={t('Note')} optional maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <FormError message={send.isError ? errorMessage(send.error) : null} />
      </form>
    </Modal>
  );
}
