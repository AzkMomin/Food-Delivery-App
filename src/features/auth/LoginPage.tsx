// Log in in two steps: choose who you are, then enter email and password.
// The server checks that the account really has the chosen role.
import { useMutation } from '@tanstack/react-query';
import { Bike, ChefHat, ChevronRight, Crown, ShieldCheck, ShoppingBag, type LucideIcon } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { ROLE_LABELS, ROLES, type Role } from '../../../shared/constants.ts';
import type { SessionUser } from '../../../shared/types.ts';
import { ApiError, api, errorMessage, fieldErrors } from '../../api/client.ts';
import { loginPath, useSignOut } from '../../components/layout/AccountMenu.tsx';
import { Button, buttonClass } from '../../components/ui/Button.tsx';
import { FormError, PasswordField, TextField } from '../../components/ui/Form.tsx';
import { usePageTitle } from '../../lib/hooks.ts';
import { APP_KIND, ROLES_HERE, riderWebAllowed } from '../../lib/platform.ts';
import { useAuth } from '../../state/auth.tsx';
import { useConfig } from '../../state/config.tsx';
import GetRiderApp from '../rider/GetRiderApp.tsx';
import { AuthShell, pathAfterSignIn } from './AuthShell.tsx';

interface RoleInfo {
  icon: LucideIcon;
  /** What this person does in the app, shown under the role name. */
  does: string;
  /** Where someone without an account goes. */
  join: ReactNode;
}

const ROLE_INFO: Record<Role, RoleInfo> = {
  customer: {
    icon: ShoppingBag,
    does: 'Order food and track your delivery',
    join: null, // built in the component, because it keeps the page to return to
  },
  restaurant: {
    icon: ChefHat,
    does: 'Accept orders and manage your menu',
    join: (
      <>
        Not a partner yet? <Link to="/partner-signup">List your restaurant</Link>
      </>
    ),
  },
  rider: {
    icon: Bike,
    does: 'Pick up and deliver orders',
    join: (
      <>
        Want to deliver with us? <Link to="/rider-signup">Become a rider</Link>
      </>
    ),
  },
  admin: { icon: ShieldCheck, does: 'Run orders, restaurants and riders', join: 'Admin accounts are created by an owner.' },
  owner: { icon: Crown, does: 'Sales, payouts and settings', join: 'Owner accounts are created by another owner.' },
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
  const [justLoggedIn, setJustLoggedIn] = useState(false);
  usePageTitle(role ? `Log in as ${ROLE_LABELS[role].toLowerCase()}` : 'Log in', settings.appName);

  const login = useMutation({
    mutationFn: (body: { email: string; password: string; role: Role }) => api.post<{ user: SessionUser }>('/auth/login', body),
    onSuccess: ({ user: signedIn }) => {
      setJustLoggedIn(true);
      setUser(signedIn);
    },
  });
  const errors = fieldErrors(login.error);
  const wrongRole = login.error instanceof ApiError && login.error.code === 'wrong_role' ? asRole((login.error.details as { role?: string })?.role ?? null) : null;

  if (user && justLoggedIn) return <Navigate to={pathAfterSignIn(user.role, next)} replace />;

  if (user) {
    return (
      <AuthShell title="You are already logged in" intro={`${user.name}, ${ROLE_LABELS[user.role].toLowerCase()} account.`}>
        <Link className={buttonClass({ size: 'lg', block: true })} to={pathAfterSignIn(user.role, next)}>
          Continue as {user.name.split(' ')[0]}
        </Link>
        <Button variant="secondary" size="lg" block onClick={() => void signOut().then(() => navigate(loginPath({ role: role ?? undefined, next: next ?? undefined })))}>
          Log out and use another account
        </Button>
      </AuthShell>
    );
  }

  const choose = (chosen: Role) => loginPath({ role: chosen, next: next ?? undefined });

  if (!role) {
    // The Partner app: restaurants and the team. The website: everyone.
    const team = APP_KIND === 'partner' ? (['restaurant', 'admin', 'owner'] as const) : (['restaurant', 'rider', 'admin', 'owner'] as const);
    const riderNote = !riderWebAllowed(settings.riderWebAccess) ? 'Use the Wahh! Zaika Rider app on your phone' : undefined;
    return (
      <AuthShell title="Log in" intro="Who is logging in?">
        {!APP_KIND && <RoleOption role="customer" to={choose('customer')} featured />}
        {!APP_KIND && <h2 className="role-group">Partners and team</h2>}
        <ul className="role-list">
          {team.map((r) => (
            <li key={r}>
              <RoleOption role={r} to={r === 'rider' && riderNote ? '/rider-app' : choose(r)} does={r === 'rider' ? riderNote : undefined} />
            </li>
          ))}
        </ul>
        {!APP_KIND && (
          <p className="muted small">
            Just want to look around? <Link to="/">Browse restaurants</Link>, no login needed.
          </p>
        )}
      </AuthShell>
    );
  }

  // Android riders log in from the Rider app; iPhone riders use the website (no iPhone app yet).
  if (!APP_KIND && role === 'rider' && !riderWebAllowed(settings.riderWebAccess)) return <GetRiderApp />;

  const info = ROLE_INFO[role];
  const Icon = info.icon;
  const demo = demoAccounts?.find((account) => account.role === role);
  const registerLink = `/register${next ? `?next=${encodeURIComponent(next)}` : ''}`;

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ email, password, role: role! });
  }

  function switchTo(actual: Role) {
    navigate(choose(actual), { replace: true });
    login.mutate({ email, password, role: actual });
  }

  return (
    <AuthShell title={`Log in as ${ROLE_LABELS[role].toLowerCase()}`}>
      <div className="role-chosen">
        <span className="role-icon" aria-hidden="true">
          <Icon size={20} />
        </span>
        <span>
          <strong>{ROLE_LABELS[role]}</strong>
          <span>{info.does}</span>
        </span>
        {!ONLY_ROLE && <Link to={loginPath({ next: next ?? undefined })}>Change</Link>}
      </div>

      <form onSubmit={submit} className="stack" noValidate>
        <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required />
        <PasswordField label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} required />
        <FormError message={login.error && !Object.keys(errors).length ? errorMessage(login.error) : null} />
        {wrongRole && (!ROLES_HERE || ROLES_HERE.includes(wrongRole)) && (
          <Button type="button" variant="secondary" block onClick={() => switchTo(wrongRole)} loading={login.isPending}>
            Log in as {ROLE_LABELS[wrongRole].toLowerCase()} instead
          </Button>
        )}
        <Button type="submit" size="lg" block loading={login.isPending && !wrongRole}>
          Log in
        </Button>
      </form>

      <p>
        {role === 'customer' ? (
          <>
            New here? <Link to={registerLink}>Create an account</Link>
          </>
        ) : (
          info.join
        )}
      </p>
      <p className="muted small">
        Forgot your password? Contact support{settings.supportPhone ? ` on ${settings.supportPhone}` : ''}.
      </p>

      {demo && (
        <section className="demo-box">
          <h2>Demo {ROLE_LABELS[role].toLowerCase()}</h2>
          <p className="muted small">
            {demoOnLiveSite
              ? 'Demo mode is on, so anyone who can open this site can use the demo accounts. Turn it off before real customers use the site.'
              : 'Shown only on your own computer while developing.'}
          </p>
          <Button variant="secondary" onClick={() => login.mutate({ email: demo.email, password: demo.password, role })} loading={login.isPending}>
            Log in with the demo account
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
        <strong>{ROLE_LABELS[role]}</strong>
        <span>{does}</span>
      </span>
      <ChevronRight className="role-chevron" size={20} aria-hidden="true" />
    </Link>
  );
}
