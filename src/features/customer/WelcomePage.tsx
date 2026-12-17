// Right after sign-up: location, veg or non-veg, tastes, and meal-time suggestions.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BellRing, MapPin } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { DEFAULT_MEAL_ALERTS, type Diet, type MealId, type Taste } from '../../../shared/constants.ts';
import type { CustomerPreferences } from '../../../shared/types.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Button } from '../../components/ui/Button.tsx';
import { FormError } from '../../components/ui/Form.tsx';
import { areaCheck } from '../../lib/geo.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { enableNativeAlerts } from '../../lib/mealAlertsNative.ts';
import { APP_KIND, IS_IOS } from '../../lib/platform.ts';
import { enablePush, pushState, type PushState } from '../../lib/push.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import { useCustomerLocation } from '../../state/customerLocation.tsx';
import { LocationHelp } from './LocationBanner.tsx';
import { usePreferences } from './preferences.ts';
import { DietPicker, MealAlertPicker, TastePicker } from './TastePickers.tsx';

const STEPS = ['location', 'diet', 'taste', 'alerts'] as const;

export default function WelcomePage() {
  const { user } = useAuth();
  const { settings, pushPublicKey } = useConfig();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const location = useCustomerLocation();
  const existing = usePreferences().data?.preferences ?? null;
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/';
  const [step, setStep] = useState(0);
  const [diet, setDiet] = useState<Diet[]>([]);
  const [tastes, setTastes] = useState<Taste[]>([]);
  const [meals, setMeals] = useState<MealId[]>(DEFAULT_MEAL_ALERTS);
  const [push, setPush] = useState<PushState | 'native' | null>(null);
  const [asking, setAsking] = useState(false);
  usePageTitle('Welcome', settings.appName);

  // Someone changing their answers starts from what they said before.
  useEffect(() => {
    if (!existing) return;
    setDiet(existing.diet);
    setTastes(existing.tastes);
    setMeals(existing.mealAlerts);
  }, [existing]);
  useEffect(() => {
    if (!APP_KIND) void pushState().then(setPush);
  }, []);

  const save = useMutation({
    mutationFn: () =>
      api.put<{ preferences: CustomerPreferences }>('/me/preferences', {
        diet,
        tastes,
        mealAlerts: meals,
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['preferences'] });
      await client.invalidateQueries({ queryKey: ['suggestions'] });
      navigate(next, { replace: true });
    },
  });

  if (!user || user.role !== 'customer') return <Navigate to="/" replace />;
  const first = user.name.split(' ')[0];
  const area = location.position ? areaCheck(settings, location.position) : null;

  async function turnOnAlerts() {
    setAsking(true);
    try {
      if (APP_KIND === 'customer') setPush((await enableNativeAlerts()) ? 'native' : 'denied');
      else setPush(await enablePush(pushPublicKey));
    } catch {
      setPush('unsupported');
    } finally {
      setAsking(false);
    }
  }

  const current = STEPS[step]!;
  return (
    <div className="welcome">
      <ol className="welcome-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((name, index) => (
          <li key={name} className={index < step ? 'done' : index === step ? 'current' : ''} aria-current={index === step ? 'step' : undefined} />
        ))}
      </ol>

      {current === 'location' && (
        <Step
          art={
            <span className="welcome-art location">
              <MapPin size={40} aria-hidden="true" />
            </span>
          }
          title={`Hi ${first}! Where should we bring your food?`}
          text={`Turn on location so we can show kitchens that deliver to you in ${settings.serviceAreaName}, and bring your food to the right door. We use it only while you use the app.`}
        >
          {location.status === 'on' ? (
            <>
              <p className={area?.inside === false ? 'area-bad' : 'area-ok'}>
                {area?.inside === false
                  ? `Location is on. You are ${area.km} km from ${settings.serviceAreaName}; we deliver only in ${settings.serviceAreaName} for now, so order to an address there.`
                  : `Location is on. You are in ${settings.serviceAreaName}. Wahh!`}
              </p>
              <Button size="lg" block onClick={() => setStep(1)}>
                Continue
              </Button>
            </>
          ) : (
            <>
              <Button size="lg" block icon={<MapPin size={18} />} loading={location.status === 'checking'} onClick={() => void location.ask()}>
                Allow while using the app
              </Button>
              {(location.status === 'denied' || location.status === 'unavailable') && <LocationHelp status={location.status} />}
              <button type="button" className="link-button muted" onClick={() => setStep(1)}>
                Continue without location (you will need it to order)
              </button>
            </>
          )}
        </Step>
      )}

      {current === 'diet' && (
        <Step art={<span className="welcome-art">🥗🍗</span>} title="What do you like to have?" text="Tick one, or both if you enjoy both.">
          <DietPicker value={diet} onChange={setDiet} />
          <Button size="lg" block disabled={!diet.length} onClick={() => setStep(2)}>
            Continue
          </Button>
          <BackLink onClick={() => setStep(0)} />
        </Step>
      )}

      {current === 'taste' && (
        <Step
          art={<span className="welcome-art">🌶️</span>}
          title="What makes you say wahh?"
          text="Pick every taste you love. We will suggest food to match."
        >
          <TastePicker value={tastes} onChange={setTastes} />
          <Button size="lg" block onClick={() => setStep(3)}>
            {tastes.length ? 'Continue' : 'Skip for now'}
          </Button>
          <BackLink onClick={() => setStep(1)} />
        </Step>
      )}

      {current === 'alerts' && (
        <Step
          art={
            <span className="welcome-art alerts">
              <BellRing size={38} aria-hidden="true" />
            </span>
          }
          title="Hungry at the right time?"
          text="At meal times we can send you one suggestion you will love, based on your tastes. Choose when."
        >
          <MealAlertPicker value={meals} onChange={setMeals} />
          {push === 'on' || push === 'native' ? (
            <p className="area-ok">Notifications are on. Look out for your first suggestion at the next meal time.</p>
          ) : push === 'needs-home-screen' ? (
            <p className="notice">
              On iPhone, notifications work when the site is on your Home Screen: in Safari or Chrome tap Share, then Add to Home Screen, and open
              Wahh! Zaika from there. You will still see suggestions on the home page.
            </p>
          ) : push === 'denied' ? (
            <p className="notice">Notifications are blocked for this site. You can allow them later in your browser settings.</p>
          ) : push === 'unsupported' && !APP_KIND ? (
            <p className="notice">This browser cannot show notifications. You will still see suggestions on the home page.</p>
          ) : (
            meals.length > 0 && (
              <Button size="lg" block variant="secondary" icon={<BellRing size={18} />} loading={asking} onClick={() => void turnOnAlerts()}>
                Turn on notifications
              </Button>
            )
          )}
          <FormError message={save.isError ? errorMessage(save.error) : null} />
          <Button size="lg" block loading={save.isPending} onClick={() => save.mutate()}>
            {IS_IOS ? 'Start ordering' : 'Show me the food'}
          </Button>
          <BackLink onClick={() => setStep(2)} />
        </Step>
      )}
    </div>
  );
}

function Step({ art, title, text, children }: { art: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <section className="welcome-card">
      {art}
      <h1>{title}</h1>
      <p className="welcome-text">{text}</p>
      <div className="stack">{children}</div>
    </section>
  );
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="link-button muted" onClick={onClick}>
      Back
    </button>
  );
}
