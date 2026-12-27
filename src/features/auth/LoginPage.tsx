// Choose who you are, then log in: customers, riders and restaurants with their phone
// number and an OTP (PhoneLogin.tsx), admins and owners with email and password.
import { useMutation } from '@tanstack/react-query';
import { Bike, ChefHat, ChevronRight, Crown, ShieldCheck, ShoppingBag, type LucideIcon } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { isPhoneRole, ROLE_LABELS, ROLES, type Role } from '../../../shared/constants.ts';
import type { SessionUser } from '../../../shared/types.ts';
import { ApiError, api, errorMessage, fieldErrors } from '../../api/client.ts';
import { loginPath, useSignOut } from '../../components/layout/AccountMenu.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { currentPosition } from '../../lib/geo.ts';
import { deviceId } from '../../lib/id.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { APP_KIND, ROLES_HERE, riderWebAllowed } from '../../lib/platform.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import GetRiderApp from '../rider/GetRiderApp.tsx';
import { AuthShell, pathAfterSignIn } from './AuthShell.tsx';
import { PhoneLogin } from './PhoneLogin.tsx';
import { t } from '../../lib/i18n.ts';

interface RoleInfo {
  icon: LucideIcon;
  /** What this person does in the app, shown under the role name. */
  does: string;
  /** For staff: how accounts are made. */
  join?: string;
}

const ROLE_INFO: Record<Role, RoleInfo> = {
  customer: {
    icon: ShoppingBag,
    does: t('Order food and track your delivery'),
  },
  restaurant: {
    icon: ChefHat,
    does: t('Accept orders and manage your menu'),
  },
  rider: {
    icon: Bike,
    does: t('Pick up and deliver orders'),
  },
  admin: { icon: ShieldCheck, does: t('Run orders, restaurants and riders'), join: t('Admin accounts are created by an owner.') },
  owner: { icon: Crown, does: t('Sales, payouts and settings'), join: t('Owner accounts are created by another owner.') },
};

/** A page you were sent from tells us who you probably are. */
function roleForPage(next: string | null): Role | null {
  const area = next?.split(/[/?#]/)[1] ?? '';
  const byArea: Record<string, Role> = {
    checkout: 'customer',
    orders: 'customer',
    account: 'customer',
    partner: 'restaurant',
    rider: 'rider',
    admin: 'admin',
    owner: 'owner',
  };
  return byArea[area] ?? null;
}

/** A role this build can log in, or null. On the website every role can. */
function asRole(value: string | null): Role | null {
  if (!ROLES.includes(value as Role)) return null;
  return !ROLES_HERE || ROLES_HERE.includes(value as Role) ? (value as Role) : null;
}

/** The Customer and Rider apps have one role each, so they skip the role picker. */
const ONLY_ROLE: Role | null = ROLES_HERE?.length === 1 ? ROLES_HERE[0]! : null;

export default function LoginPage() {
  const { user, setUser } = useAuth();
  const { demoAccounts, demoOnLiveSite, settings } = useConfig();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const next = params.get('next');
  const role = ONLY_ROLE ?? asRole(params.get('role')) ?? asRole(roleForPage(next));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /** Admins on a new device or away from the office type a key from the owner. */
  const [needsKey, setNeedsKey] = useState(false);
  const [key, setKey] = useState('');
  const here = useRef<{ lat: number; lng: number } | null>(null);
  /** Where to go once logged in. */
  const [goTo, setGoTo] = useState<string | null>(null);
  const enter = (signedIn: SessionUser, path = pathAfterSignIn(signedIn.role, next)) => {
    setGoTo(path);
    setUser(signedIn);
  };
  usePageTitle(role ? t('Log in as {0}', t(ROLE_LABELS[role]).toLowerCase()) : t('Log in'), settings.appName);

  const login = useMutation({
    mutationFn: async (body: { email: string; password: string; role: Role }) => {
      const send = (extra: object) => api.post<{ user: SessionUser }>('/auth/login', { ...body, ...extra });
      if (body.role !== 'admin') return send({});
      const place = { ...here.current, deviceId: deviceId(), ...(needsKey ? { key } : {}) };
      try {
        return await send(place);
      } catch (error) {
        // The office lock is on: the server wants to know where this device is.
        if (!(error instanceof ApiError) || error.code !== 'location_needed') throw error;
        here.current = await currentPosition();
        return send({ ...place, ...here.current });
      }
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      if (error.code === 'key_needed') setNeedsKey(true);
      if (error.code === 'key_expired') {
        setNeedsKey(false);
        setKey('');
      }
    },
    onSuccess: ({ user: signedIn }) => enter(signedIn),
  });
  const errors = fieldErrors(login.error);
  const wrongRole =
    login.error instanceof ApiError && login.error.code === 'wrong_role' ? asRole((login.error.details as { role?: string })?.role ?? null) : null;

  if (user && goTo) return <Navigate to={goTo} replace />;

  if (user) {
    return (
      <AuthShell title={t('You are already logged in')} intro={t('{0}, {1} account.', user.name, t(ROLE_LABELS[user.role]).toLowerCase())}>
        <Link className={buttonClass({ size: 'lg', block: true })} to={pathAfterSignIn(user.role, next)}>
          {t('Continue as {0}', user.name.split(' ')[0])}
        </Link>
        <Button
          variant="secondary"
          size="lg"
          block
          onClick={() => void signOut().then(() => navigate(loginPath({ role: role ?? undefined, next: next ?? undefined })))}
        >
          {t('Log out and use another account')}
        </Button>
      </AuthShell>
    );
  }

  const choose = (chosen: Role) => loginPath({ role: chosen, next: next ?? undefined });

  if (!role) {
    // The Partner app: restaurants and the team. The website: everyone.
    const team = APP_KIND === 'partner' ? (['restaurant', 'admin', 'owner'] as const) : (['restaurant', 'rider', 'admin', 'owner'] as const);
    const riderNote = !riderWebAllowed(settings.riderWebAccess) ? t('Use the Wahh! Zaika Rider app on your phone') : undefined;
    return (
      <AuthShell title={t('Log in')} intro={t('Who is logging in?')}>
        {!APP_KIND && <RoleOption role="customer" to={choose('customer')} featured />}
        {!APP_KIND && <h2 className="role-group">{t('Partners and team')}</h2>}
        <ul className="role-list">
          {team.map((r) => (
            <li key={r}>
              <RoleOption role={r} to={r === 'rider' && riderNote ? '/rider-app' : choose(r)} does={r === 'rider' ? riderNote : undefined} />
            </li>
          ))}
        </ul>
        {!APP_KIND && (
          <p className="muted small">
            {t('Just want to look around?')} <Link to="/">{t('Browse restaurants')}</Link>
            {t(', no login needed.')}
          </p>
        )}
      </AuthShell>
    );
  }

  // Android riders log in from the Rider app; iPhone riders use the website (no iPhone app yet).
  if (!APP_KIND && role === 'rider' && !riderWebAllowed(settings.riderWebAccess)) return <GetRiderApp />;

  if (isPhoneRole(role) && params.get('with') !== 'password') return <PhoneLogin key={role} role={role} next={next} onEnter={enter} />;

  const info = ROLE_INFO[role];
  const Icon = info.icon;
  const demo = demoAccounts?.find((account) => account.role === role);

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ email, password, role: role! });
  }

  function switchTo(actual: Role) {
    navigate(choose(actual), { replace: true });
    login.mutate({ email, password, role: actual });
  }

  return (
    <AuthShell title={t('Log in as {0}', t(ROLE_LABELS[role]).toLowerCase())}>
      <div className="role-chosen">
        <span className="role-icon" aria-hidden="true">
          <Icon size={20} />
        </span>
        <span>
          <strong>{t(ROLE_LABELS[role])}</strong>
          <span>{info.does}</span>
        </span>
        {!ONLY_ROLE && <Link to={loginPath({ next: next ?? undefined })}>{t('Change')}</Link>}
      </div>

      <form onSubmit={submit} className="stack" noValidate>
        <TextField
          label={isPhoneRole(role) ? t('Mobile number or email') : t('Email')}
          type={isPhoneRole(role) ? 'text' : 'email'}
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          required
        />
        <PasswordField
          label={t('Password')}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          required
        />
        {needsKey && role === 'admin' && (
          <TextField
            label="Key from the owner"
            hint="20 letters and numbers. The owner sees it under Admin access. It works once, on this device, for 30 minutes."
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={30}
            value={key}
            onChange={(e) => setKey(e.target.value.toUpperCase())}
          />
        )}
        <FormError message={login.error && !Object.keys(errors).length ? errorMessage(login.error) : null} />
        {wrongRole && (!ROLES_HERE || ROLES_HERE.includes(wrongRole)) && (
          <Button type="button" variant="secondary" block onClick={() => switchTo(wrongRole)} loading={login.isPending}>
            {t('Log in as {0} instead', t(ROLE_LABELS[wrongRole]).toLowerCase())}
          </Button>
        )}
        <Button type="submit" size="lg" block loading={login.isPending && !wrongRole}>
          {t('Log in')}
        </Button>
      </form>

      {isPhoneRole(role) ? (
        <p>
          <Link to={choose(role)}>{t('Log in with my phone number instead')}</Link>
        </p>
      ) : (
        <p>{info.join}</p>
      )}
      <p className="muted small">
        {settings.supportPhone
          ? t('Forgot your password? Contact support on {0}.', settings.supportPhone)
          : t('Forgot your password? Contact support.')}
      </p>

      {demo && (
        <section className="demo-box">
          <h2>{t('Demo {0}', t(ROLE_LABELS[role]).toLowerCase())}</h2>
          <p className="muted small">
            {demoOnLiveSite
              ? t('Demo mode is on, so anyone who can open this site can use the demo accounts. Turn it off before real customers use the site.')
              : t('Shown only on your own computer while developing.')}
          </p>
          <Button variant="secondary" onClick={() => login.mutate({ email: demo.email, password: demo.password, role })} loading={login.isPending}>
            {t('Log in with the demo account')}
          </Button>
        </section>
      )}
    </AuthShell>
  );
}

function RoleOption({ role, to, featured = false, does: doesOverride }: { role: Role; to: string; featured?: boolean; does?: string }) {
  const { icon: Icon } = ROLE_INFO[role];
  const does = doesOverride ?? ROLE_INFO[role].does;
  return (
    <Link to={to} className={`role-option ${featured ? 'featured' : ''}`}>
      <span className="role-icon" aria-hidden="true">
        <Icon size={featured ? 24 : 20} />
      </span>
      <span className="role-text">
        <strong>{t(ROLE_LABELS[role])}</strong>
        <span>{does}</span>
      </span>
      <ChevronRight className="role-chevron" size={20} aria-hidden="true" />
    </Link>
  );
}
