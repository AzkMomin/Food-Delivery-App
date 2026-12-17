// Account page: what the customer likes, and meal-time notifications.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { DIETS, TASTES } from '../../../shared/constants.ts';
import type { CustomerPreferences } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Loadable } from '../../components/ui/Feedback.tsx';
import { enableNativeAlerts, nativeAlertsAllowed } from '../../lib/mealAlertsNative.ts';
import { APP_KIND } from '../../lib/platform.ts';
import { disablePush, enablePush, pushState, type PushState } from '../../lib/push.ts';
import { useConfig } from '../../state/config.tsx';
import { useToast } from '../../state/toast.tsx';
import { usePreferences } from './preferences.ts';

const DIET_LABEL = { veg: 'Veg', nonveg: 'Non-veg' } as const;

export function FoodPreferences() {
  const query = usePreferences();
  return (
    <section className="panel stack">
      <div className="section-head">
        <h2>Your food preferences</h2>
        <Link className="small" to="/welcome?next=/account">
          Change
        </Link>
      </div>
      <Loadable query={query}>
        {({ preferences }) =>
          preferences ? (
            <Summary preferences={preferences} />
          ) : (
            <p className="muted">
              Not set yet. <Link to="/welcome?next=/account">Tell us what you like</Link> and we will suggest food to match.
            </p>
          )
        }
      </Loadable>
      <Notifications />
    </section>
  );
}

function Summary({ preferences }: { preferences: CustomerPreferences }) {
  const diet = DIETS.filter((d) => preferences.diet.includes(d)).map((d) => DIET_LABEL[d]);
  const tastes = TASTES.filter((t) => preferences.tastes.includes(t.id));
  return (
    <div className="pref-summary">
      <p>
        <strong>You like:</strong> {diet.join(' and ')}
      </p>
      {tastes.length > 0 && (
        <ul className="pref-tags">
          {tastes.map((t) => (
            <li key={t.id}>
              <span aria-hidden="true">{t.emoji}</span> {t.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Notifications() {
  const { pushPublicKey } = useConfig();
  const toast = useToast();
  const client = useQueryClient();
  const [state, setState] = useState<PushState | 'native-on' | 'native-off' | null>(null);

  useEffect(() => {
    if (APP_KIND === 'customer') void nativeAlertsAllowed().then((on) => setState(on ? 'native-on' : 'native-off'));
    else void pushState().then(setState);
  }, []);

  const turnOn = useMutation({
    mutationFn: async () => (APP_KIND === 'customer' ? ((await enableNativeAlerts()) ? 'native-on' : 'denied') : enablePush(pushPublicKey)),
    onSuccess: (next) => {
      setState(next);
      if (next === 'on' || next === 'native-on') toast.success('Meal-time notifications are on');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const turnOff = useMutation({
    mutationFn: disablePush,
    onSuccess: () => setState('off'),
  });
  const test = useMutation({
    mutationFn: () => api.post<{ sent: number; message: { title: string; body: string } }>('/me/push/test'),
    onSuccess: ({ sent, message }) => {
      if (sent) toast.success('Sent. Check your notifications.');
      else toast.info(`${message.title} ${message.body}`);
      void client.invalidateQueries({ queryKey: ['suggestions'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!state) return null;
  return (
    <div className="pref-alerts">
      <BellRing size={20} aria-hidden="true" />
      <div className="stack tight">
        <strong>Meal-time suggestions</strong>
        {state === 'on' || state === 'native-on' ? (
          <>
            <span className="muted small">On. We send one suggestion at the meal times you chose.</span>
            <div className="row-actions">
              {state === 'on' && (
                <Button size="sm" variant="secondary" loading={test.isPending} onClick={() => test.mutate()}>
                  Send me one now
                </Button>
              )}
              {state === 'on' && (
                <Button size="sm" variant="ghost" loading={turnOff.isPending} onClick={() => turnOff.mutate()}>
                  Turn off
                </Button>
              )}
            </div>
          </>
        ) : state === 'needs-home-screen' ? (
          <span className="muted small">
            On iPhone: tap Share, then Add to Home Screen, and open Wahh! Zaika from your Home Screen. Then turn notifications on here.
          </span>
        ) : state === 'denied' ? (
          <span className="muted small">Notifications are blocked. Allow them in your browser or phone settings, then come back.</span>
        ) : state === 'unsupported' ? (
          <span className="muted small">This browser cannot show notifications. Suggestions still appear on the home page.</span>
        ) : (
          <div className="row-actions">
            <Button size="sm" loading={turnOn.isPending} onClick={() => turnOn.mutate()}>
              Turn on notifications
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
