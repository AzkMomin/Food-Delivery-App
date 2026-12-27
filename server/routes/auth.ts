import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  APP_NAMES,
  APP_ROLES,
  appForRole,
  DEFAULT_MEAL_ALERTS,
  isPhoneRole,
  LANGUAGE_IDS,
  OTP_MINUTES,
  PHONE_ROLES,
  ROLE_LABELS,
  ROLES,
  VEHICLE_TYPES,
  type PhoneRole,
  type Role,
} from '../../shared/constants.ts';

const articleFor = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
import type { AppContext } from '../context.ts';
import type { Queryable } from '../db/types.ts';
import { badRequest, conflict, forbidden, HttpError, unauthorized } from '../lib/errors.ts';
import { isDemoEmail } from '../lib/demo.ts';
import { hashPassword, verifyPassword } from '../lib/password.ts';
import { clearRateLimit, rateLimit } from '../lib/rateLimit.ts';
import {
  readJson,
  zDiet,
  zEmail,
  zFssai,
  zLat,
  zLng,
  zMobile,
  zName,
  zOptionalText,
  zPassword,
  zPhone,
  zPincode,
  zTastes,
  zText,
} from '../lib/validate.ts';
import { appKind, currentUser, endSession, isIosWeb, riderMayWorkHere, startSession } from '../middleware/auth.ts';
import { checkOtp, createSignupTicket, findUserByPhone, readSignupTicket, sendOtp } from '../services/otp.ts';
import { useReferralCode } from '../services/rewards.ts';
import { createRestaurant } from '../services/restaurants.ts';
import { assertAdminMayLogin } from '../services/officeLogin.ts';
import { logRider } from '../services/riderDay.ts';
import { getSettings } from '../services/settings.ts';
import { createUser, findUserByEmail, findUserById, setPassword, toSessionUser, toUser, type UserRow } from '../services/users.ts';

export const authRoutes = new Hono<AppContext>();

// ---------- Phone number and OTP (customers, riders, restaurants) ----------

const zRole = z.enum(PHONE_ROLES);
const APP_FOR_ROLE_ERROR = 'On Android, riders work in the Wahh! Zaika Rider app. Download it on your phone and log in there.';

/** Each app is for its own people, and Android riders use the Rider app. */
async function assertRightPlace(c: Context<AppContext>, role: Role) {
  const app = appKind(c);
  if (app && !APP_ROLES[app].includes(role)) {
    const right = appForRole(role);
    const label = ROLE_LABELS[role];
    throw new HttpError(
      403,
      'wrong_app',
      `This is ${articleFor(label)} ${label.toLowerCase()} account. Please use the ${APP_NAMES[right]} app${right === 'rider' ? '' : ' or the website'}.`,
      { app: right },
    );
  }
  if (!app && role === 'rider' && !(await riderMayWorkHere(c, (await getSettings(c.var.db)).riderWebAccess))) {
    throw new HttpError(403, 'use_rider_app', APP_FOR_ROLE_ERROR);
  }
}

/** "Android app", "iPhone browser"...: shown next to a rider's login. */
function deviceName(c: Context<AppContext>): string {
  const agent = c.req.header('user-agent') ?? '';
  const system = isIosWeb(c)
    ? 'iPhone'
    : /Android/i.test(agent)
      ? 'Android'
      : /Windows/i.test(agent)
        ? 'Windows'
        : /Mac OS/i.test(agent)
          ? 'Mac'
          : '';
  return `${system || 'Phone'} ${appKind(c) ? 'app' : 'browser'}`;
}

async function signIn(c: Context<AppContext>, user: UserRow) {
  if (user.status === 'disabled') throw forbidden('This account has been disabled. Please contact support.');
  const session = await startSession(c, user.id, user.token_version);
  if (user.role === 'rider') await logRider(c.var.db, user.id, 'login', deviceName(c));
  return { user: await toSessionUser(c.var.db, toUser(user)), ...session };
}

/** Step 1: send a 4-digit OTP to the number. */
authRoutes.post('/otp/send', async (c) => {
  const { role, phone } = await readJson(c, z.object({ role: zRole, phone: zMobile }));
  await assertRightPlace(c, role);
  const db = c.var.db;
  await rateLimit(db, `otp-send:${phone}`, 6, 3600);
  if (c.var.ip !== 'unknown') await rateLimit(db, `otp-ip:${c.var.ip}`, 40, 3600);
  // A last stop, so nobody can run up a large SMS bill.
  await rateLimit(db, 'otp-all', 3000, 86_400);
  await sendOtp(db, c.var.env, role, phone);
  return c.json({ sent: true, minutes: OTP_MINUTES });
});

/** Step 2: check the OTP. An existing account is logged in; a new number gets a sign-up ticket. */
authRoutes.post('/otp/verify', async (c) => {
  const { role, phone, code } = await readJson(
    c,
    z.object({
      role: zRole,
      phone: zMobile,
      code: z
        .string()
        .trim()
        .regex(/^\d{4}$/, 'Enter the 4-digit OTP'),
    }),
  );
  await assertRightPlace(c, role);
  await rateLimit(c.var.db, `otp-try:${phone}`, 30, 3600);
  await checkOtp(c.var.db, c.var.env, role, phone, code);
  await clearRateLimit(c.var.db, `otp-send:${phone}`);
  const user = await findUserByPhone(c.var.db, role, phone);
  if (user) return c.json({ isNew: false as const, ...(await signIn(c, user)) });
  return c.json({ isNew: true as const, ticket: await createSignupTicket(c.var.env, role, phone) });
});

/** Creates the account for a proven number once, even if the form is sent twice. */
async function signUp(c: Context<AppContext>, role: PhoneRole, ticket: string, create: (tx: Queryable, phone: string) => Promise<UserRow>) {
  const phone = await readSignupTicket(c.var.env, ticket, role);
  const user = await c.var.db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`signup:${role}:${phone}`]);
    return (await findUserByPhone(tx, role, phone)) ?? (await create(tx, phone));
  });
  return signIn(c, user);
}

const person = { ticket: z.string().min(1).max(1000), name: zName, language: z.enum(LANGUAGE_IDS).default('en') };

const customerSchema = z.object({ ...person, diet: zDiet, tastes: zTastes, friendCode: zOptionalText('Friend code', 20) });

const riderSchema = z
  .object({ ...person, vehicleType: z.enum(VEHICLE_TYPES), vehicleNumber: zOptionalText('Vehicle number', 20) })
  .refine((v) => v.vehicleType === 'bicycle' || v.vehicleNumber.length >= 4, {
    message: 'Enter your vehicle number',
    path: ['vehicleNumber'],
  });

const partnerSchema = z.object({
  ...person,
  restaurantName: zText('Restaurant name', 80),
  address: zText('Restaurant address', 200),
  city: zText('City', 60),
  pincode: zPincode,
  cuisines: z.array(zText('Cuisine', 30)).min(1, 'Choose at least one cuisine').max(6),
  fssaiNumber: zFssai,
  /** Where the restaurant is, so riders can find it (must be inside the delivery area). */
  lat: zLat,
  lng: zLng,
});

/** Step 3 for someone new: their name, language and choices. */
authRoutes.post('/register', async (c) => {
  const input = await readJson(c, customerSchema);
  const result = await signUp(c, 'customer', input.ticket, async (tx, phone) => {
    const user = await createUser(tx, { name: input.name, phone, language: input.language, role: 'customer' });
    await tx.query('INSERT INTO customer_preferences (user_id, diet, tastes, meal_alerts) VALUES ($1, $2, $3, $4)', [
      user.id,
      [...new Set(input.diet)],
      [...new Set(input.tastes)],
      DEFAULT_MEAL_ALERTS,
    ]);
    if (input.friendCode) {
      try {
        await useReferralCode(tx, user.id, input.friendCode);
      } catch (error) {
        throw new HttpError(400, 'validation_failed', (error as Error).message, [{ field: 'friendCode', message: (error as Error).message }]);
      }
    }
    return user;
  });
  return c.json(result, 201);
});

authRoutes.post('/register/rider', async (c) => {
  const input = await readJson(c, riderSchema);
  const result = await signUp(c, 'rider', input.ticket, async (tx, phone) => {
    const user = await createUser(tx, { name: input.name, phone, language: input.language, role: 'rider', status: 'pending' });
    await tx.query('INSERT INTO rider_profiles (user_id, vehicle_type, vehicle_number) VALUES ($1, $2, $3)', [
      user.id,
      input.vehicleType,
      input.vehicleNumber,
    ]);
    return user;
  });
  return c.json(result, 201);
});

authRoutes.post('/register/restaurant', async (c) => {
  const input = await readJson(c, partnerSchema);
  const result = await signUp(c, 'restaurant', input.ticket, async (tx, phone) => {
    const user = await createUser(tx, { name: input.name, phone, language: input.language, role: 'restaurant', status: 'pending' });
    await createRestaurant(
      tx,
      {
        name: input.restaurantName,
        description: '',
        cuisines: input.cuisines,
        phone,
        address: input.address,
        city: input.city,
        pincode: input.pincode,
        fssaiNumber: input.fssaiNumber,
        lat: input.lat,
        lng: input.lng,
        imageUrl: '',
        offerText: '',
        costForTwo: 0,
        deliveryMinutes: 35,
        minOrder: 0,
        isPureVeg: false,
      },
      { ownerUserId: user.id, status: 'pending' },
    );
    return user;
  });
  return c.json(result, 201);
});

authRoutes.put('/language', async (c) => {
  const user = currentUser(c);
  const { language } = await readJson(c, z.object({ language: z.enum(LANGUAGE_IDS) }));
  await c.var.db.query('UPDATE users SET language = $2 WHERE id = $1', [user.id, language]);
  return c.json({ language });
});

// ---------- Email and password (admins, owners, and older accounts) ----------

// Used to spend the same time on unknown emails as on wrong passwords.
let dummyHash: Promise<string> | null = null;

/** Reads what was typed in the login box: an email, or a mobile number (with the role chosen on the page). */
function readLogin(typed: string, role?: Role): { email: string; phone?: undefined } | { phone: string; role: PhoneRole; email?: undefined } {
  const phoneRole = role && isPhoneRole(role) && !typed.includes('@') ? role : null;
  const result = (phoneRole ? zMobile : zEmail).safeParse(typed);
  if (!result.success) {
    const message = result.error.issues[0]!.message;
    throw new HttpError(400, 'validation_failed', message, [{ field: 'email', message }]);
  }
  return phoneRole ? { phone: result.data, role: phoneRole } : { email: result.data };
}

authRoutes.post('/login', async (c) => {
  const input = await readJson(
    c,
    z.object({
      /** An email, or the mobile number of a rider, restaurant or customer. */
      email: z.string().trim().min(1, 'Enter your email or mobile number').max(120),
      password: z.string().min(1, 'Enter your password').max(200),
      /** The role chosen on the login page. Optional, so older apps keep working. */
      role: z.enum(ROLES).optional(),
      /** Admins, while the office lock is on: the device, where it is, and the owner's key. */
      deviceId: z.string().min(32).max(100).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      key: z.string().max(60).optional(),
    }),
  );
  const login = readLogin(input.email, input.role);
  const limitKey = `login:${login.phone ? `${login.role}:${login.phone}` : login.email}`;
  await rateLimit(c.var.db, limitKey, 10, 900);
  if (c.var.ip !== 'unknown') await rateLimit(c.var.db, `login-ip:${c.var.ip}`, 60, 900);

  const found = login.phone ? await findUserByPhone(c.var.db, login.role, login.phone) : await findUserByEmail(c.var.db, login.email!);
  // Demo accounts only work while demo mode is on.
  const user = found && (c.var.env.demoAccounts || !isDemoEmail(found.email ?? '')) ? found : null;
  dummyHash ??= hashPassword('not-a-real-password');
  const passwordOk = await verifyPassword(input.password, user?.password_hash ?? (await dummyHash));
  if (!user || !passwordOk)
    throw new HttpError(401, 'invalid_login', login.phone ? 'Mobile number or password is incorrect.' : 'Email or password is incorrect.');
  if (user.status === 'disabled') throw forbidden('This account has been disabled. Please contact support.');
  // Checked only after the password, so it never tells strangers what an email is used for.
  await assertRightPlace(c, user.role);
  if (input.role && input.role !== user.role) {
    const label = ROLE_LABELS[user.role];
    throw new HttpError(403, 'wrong_role', `This is ${articleFor(label)} ${label.toLowerCase()} account. Choose ${label} to log in.`, {
      role: user.role,
    });
  }

  if (user.role === 'admin') await assertAdminMayLogin(c.var.db, c.var.env, user, input, deviceName(c));

  await clearRateLimit(c.var.db, limitKey);
  const session = await startSession(c, user.id, user.token_version);
  if (user.role === 'rider') await logRider(c.var.db, user.id, 'login', deviceName(c));
  return c.json({ user: await toSessionUser(c.var.db, toUser(user)), ...session });
});

authRoutes.post('/logout', async (c) => {
  const user = c.var.user;
  if (user?.role === 'rider') {
    // Logged out means not working: no new orders, and no location until they are back.
    await c.var.db.query('UPDATE rider_profiles SET is_online = false, break_started_at = NULL WHERE user_id = $1', [user.id]);
    await logRider(c.var.db, user.id, 'logout', deviceName(c));
  }
  endSession(c);
  return c.json({ ok: true });
});

authRoutes.get('/me', async (c) => {
  const user = c.var.user;
  return c.json({ user: user ? await toSessionUser(c.var.db, user) : null });
});

authRoutes.patch('/profile', async (c) => {
  const user = currentUser(c);
  const input = await readJson(c, z.object({ name: zName, phone: zPhone }));
  // The phone number is how these people log in, so it cannot be changed without proving the new one.
  if (isPhoneRole(user.role) && input.phone !== user.phone)
    throw conflict('Your phone number is your login. Contact support to change it.', 'phone_locked');
  await c.var.db.query('UPDATE users SET name = $2, phone = $3 WHERE id = $1', [user.id, input.name, input.phone]);
  const updated = await findUserById(c.var.db, user.id);
  return c.json({ user: await toSessionUser(c.var.db, updated!) });
});

authRoutes.post('/password', async (c) => {
  const user = currentUser(c);
  const input = await readJson(c, z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: zPassword }));
  await rateLimit(c.var.db, `password:${user.id}`, 10, 900);
  const [row] = await c.var.db.query<UserRow>('SELECT * FROM users WHERE id = $1', [user.id]);
  if (!row) throw unauthorized();
  if (!(await verifyPassword(input.currentPassword, row.password_hash))) throw badRequest('Your current password is not correct.');
  const tokenVersion = await setPassword(c.var.db, user.id, input.newPassword);
  const session = await startSession(c, user.id, tokenVersion);
  return c.json({ ok: true, ...session });
});
