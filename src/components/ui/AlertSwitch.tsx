// "Ring even when this page is closed": browser notifications for restaurants, and riders on iPhone.
// The phone apps ring by themselves, so it shows only on the website.
import { useMutation } from '@tanstack/react-query';
import { BellPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorMessage } from '../../api/client.ts';
import { t } from '../../lib/i18n.ts';
import { APP_KIND } from '../../lib/platform.ts';
import { enablePush, pushState, type PushState } from '../../lib/push.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { Button } from './Button.tsx';

export function AlertSwitch() {
  const { pushPublicKey } = useConfig();
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  const turnOn = useMutation({
    mutationFn: () => enablePush(pushPublicKey),
    onSuccess: (next) => {
      setState(next);
      if (next === 'on') toast.success(t('Alerts are on. This phone or computer rings for new orders.'));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  if (APP_KIND || !state || state === 'on' || state === 'unsupported') return null;
  if (state === 'needs-home-screen')
    return <p className="notice small">{t('To get alerts when this page is closed: tap Share, then Add to Home Screen, and open it from there.')}</p>;
  if (state === 'denied')
    return (
      <p className="notice notice-amber small">{t('Notifications are blocked. Allow them in your browser or phone settings, then come back.')}</p>
    );
  return (
    <div className="alert-switch notice">
      <span>{t('Get an alert for new orders even when this page is closed.')}</span>
      <Button size="sm" icon={<BellPlus size={16} />} onClick={() => turnOn.mutate()} loading={turnOn.isPending}>
        {t('Turn on alerts')}
      </Button>
    </div>
  );
}
