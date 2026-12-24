// Refer a friend: the customer's points, their code to share, and a friend's code to enter.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Gift, Share2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { PointsKind, Rewards } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { FormError, TextField } from '../../components/ui/Form.tsx';
import { formatDate } from '../../lib/format.ts';
import { clearFriendCode, inviteLink, savedFriendCode } from '../../lib/friendCode.ts';
import { t } from '../../lib/i18n.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';

const KIND_LABELS: Record<PointsKind, string> = {
  referred: t('A friend ordered with your code'),
  welcome: t("Your first order with a friend's code"),
  used: t('Used on an order'),
  returned: t('Returned: the order was cancelled'),
};

export function InviteFriends() {
  const query = useQuery({ queryKey: ['rewards'], queryFn: () => api.get<{ rewards: Rewards }>('/me/rewards') });
  const { settings } = useConfig();
  // Switched off by the owner: show it only to people who still have points.
  if (!settings.referrerPoints && !settings.friendPoints && !query.data?.rewards.balance) return null;
  return (
    <section className="panel stack invite" id="invite">
      <Loadable query={query}>{({ rewards }) => <Invite rewards={rewards} />}</Loadable>
    </section>
  );
}

function Invite({ rewards }: { rewards: Rewards }) {
  const toast = useToast();
  const { settings } = useConfig();
  const link = inviteLink(rewards.code);
  const text = t('Order food on {0} with my code {1} and get {2} points.', settings.appName, rewards.code, rewards.friendPoints);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${text} ${link}`);
      toast.success(t('Copied'));
    } catch {
      toast.info(link);
    }
  }
  async function share() {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ text, url: link });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') await copy();
    }
  }

  return (
    <>
      <div className="section-head">
        <h2>
          <Gift size={20} aria-hidden="true" /> {t('Invite friends, get points')}
        </h2>
        <strong className="points-balance">{t('{0} points', rewards.balance)}</strong>
      </div>
      <p className="muted">
        {t(
          "You get {0} points and your friend gets {1} points when your friend's first order is delivered. 1 point = ₹1 off food.",
          rewards.referrerPoints,
          rewards.friendPoints,
        )}
      </p>
      <div className="invite-code">
        <span>
          <span className="muted small block">{t('Your code')}</span>
          <strong>{rewards.code}</strong>
        </span>
        <span className="row-actions">
          <Button variant="secondary" size="sm" icon={<Copy size={16} />} onClick={() => void copy()}>
            {t('Copy')}
          </Button>
          <Button size="sm" icon={<Share2 size={16} />} onClick={() => void share()}>
            {t('Share')}
          </Button>
        </span>
      </div>
      {rewards.friendsJoined > 0 && <p className="small">{t('Friends who joined with your code: {0}', rewards.friendsJoined)}</p>}
      {rewards.canUseCode && <EnterCode />}
      {rewards.entries.length > 0 && (
        <ul className="points-list small">
          {rewards.entries.map((entry) => (
            <li key={entry.id}>
              <span>
                {KIND_LABELS[entry.kind]}
                <span className="muted">, {formatDate(entry.at)}</span>
              </span>
              <strong>{entry.points > 0 ? `+${entry.points}` : entry.points}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function EnterCode() {
  const client = useQueryClient();
  const toast = useToast();
  const [code, setCode] = useState(savedFriendCode);
  const save = useMutation({
    mutationFn: () => api.post<{ rewards: Rewards }>('/me/rewards/code', { code }),
    onSuccess: (data) => {
      clearFriendCode();
      client.setQueryData(['rewards'], data);
      toast.success(t('Code added. You get the points after your first order is delivered.'));
    },
  });
  return (
    <form
      className="stack tight"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (code.trim()) save.mutate();
      }}
    >
      <div className="invite-enter">
        <TextField
          label={t("Have a friend's code?")}
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={12}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <Button type="submit" variant="secondary" disabled={!code.trim()} loading={save.isPending}>
          {t('Apply')}
        </Button>
      </div>
      <FormError message={save.isError ? errorMessage(save.error) : null} />
    </form>
  );
}
