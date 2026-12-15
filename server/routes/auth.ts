import { Hono } from 'hono';
import { z } from 'zod';
import { ROLE_LABELS, ROLES, VEHICLE_TYPES } from '../../shared/constants.ts';
import type { AppContext } from '../context.ts';
import { badRequest, forbidden, HttpError, unauthorized } from '../lib/errors.ts';
import { isDemoEmail } from '../lib/demo.ts';
import { hashPassword, verifyPassword } from '../lib/password.ts';
import { clearRateLimit, rateLimit } from '../lib/rateLimit.ts';
import { readJson, zEmail, zFssai, zName, zOptionalText, zPassword, zPhone, zPincode, zText } from '../lib/validate.ts';
import { currentUser, endSession, startSession } from '../middleware/auth.ts';
import { createRestaurant } from '../services/restaurants.ts';
import { createUser, findUserByEmail, findUserById, setPassword, toSessionUser, toUser } from '../services/users.ts';

export const authRoutes = new Hono<AppContext>();

const account = { name: zName, email: zEmail, phone: zPhone, password: zPassword };

const riderSchema = z
  .object({ ...account, vehicleType: z.enum(VEHICLE_TYPES), vehicleNumber: zOptionalText('Vehicle number', 20) })
  .refine((v) => v.vehicleType === 'bicycle' || v.vehicleNumber.length >= 4, {
    message: 'Enter your vehicle number',
    path: ['vehicleNumber'],
  });

const partnerSchema = z.object({
  ...account,
  restaurantName: zText('Restaurant name', 80),
  address: zText('Restaurant address', 200),
  city: zText('City', 60),
  pincode: zPincode,
  cuisines: z.array(zText('Cuisine', 30)).min(1, 'Choose at least one cuisine').max(6),
  fssaiNumber: zFssai,
});

// Slows down bots creating accounts. Skipped if the host does not tell us the visitor's address.
async function limitSignups(c: { var: AppContext['Variables'] }) {
  if (c.var.ip !== 'unknown') await rateLimit(c.var.db, `signup:${c.var.ip}`, 10, 3600);
}

authRoutes.post('/register', async (c) => {
  const input = await readJson(c, z.object(account));
  await limitSignups(c);
  const user = await createUser(c.var.db, { ...input, role: 'customer' });
  await startSession(c, user.id, user.token_version);
  return c.json({ user: await toSessionUser(c.var.db, toUser(user)) }, 201);
});

authRoutes.post('/register/rider', async (c) => {
  const input = await readJson(c, riderSchema);
  await limitSignups(c);
  const user = await c.var.db.transaction(async (tx) => {
    const created = await createUser(tx, { ...input, role: 'rider', status: 'pending' });
    await tx.query('INSERT INTO rider_profiles (user_id, vehicle_type, vehicle_number) VALUES ($1, $2, $3)', [
      created.id,
      input.vehicleType,
      input.vehicleNumber,
    ]);
    return created;
  });
  await startSession(c, user.id, user.token_version);
  return c.json({ user: await toSessionUser(c.var.db, toUser(user)) }, 201);
});

authRoutes.post('/register/restaurant', async (c) => {
  const input = await readJson(c, partnerSchema);
  await limitSignups(c);
  const user = await c.var.db.transaction(async (tx) => {
    const created = await createUser(tx, { ...input, role: 'restaurant', status: 'pending' });
    await createRestaurant(
      tx,
      {
        name: input.restaurantName,
        description: '',
        cuisines: input.cuisines,
        phone: input.phone,
        address: input.address,
        city: input.city,
        pincode: input.pincode,
        fssaiNumber: input.fssaiNumber,
        lat: null,
        lng: null,
        imageUrl: '',
        offerText: '',
        costForTwo: 0,
        deliveryMinutes: 35,
        minOrder: 0,
        isPureVeg: false,
      },
      { ownerUserId: created.id, status: 'pending' },
    );
    return created;
  });
  await startSession(c, user.id, user.token_version);
  return c.json({ user: await toSessionUser(c.var.db, toUser(user)) }, 201);
});

// Used to spend the same time on unknown emails as on wrong passwords.
let dummyHash: Promise<string> | null = null;

authRoutes.post('/login', async (c) => {
  const input = await readJson(
    c,
    z.object({
      email: zEmail,
      password: z.string().min(1, 'Enter your password').max(200),
      /** The role chosen on the login page. Optional, so older apps keep working. */
      role: z.enum(ROLES).optional(),
    }),
  );
  await rateLimit(c.var.db, `login:${input.email}`, 10, 900);
  if (c.var.ip !== 'unknown') await rateLimit(c.var.db, `login-ip:${c.var.ip}`, 60, 900);

  const found = await findUserByEmail(c.var.db, input.email);
  // Demo accounts only work while demo mode is on.
  const user = found && (c.var.env.demoAccounts || !isDemoEmail(found.email)) ? found : null;
  dummyHash ??= hashPassword('not-a-real-password');
  const passwordOk = await verifyPassword(input.password, user?.password_hash ?? (await dummyHash));
  if (!user || !passwordOk) throw new HttpError(401, 'invalid_login', 'Email or password is incorrect.');
  if (user.status === 'disabled') throw forbidden('This account has been disabled. Please contact support.');
  // Checked only after the password, so it never tells strangers what an email is used for.
  if (input.role && input.role !== user.role) {
    const label = ROLE_LABELS[user.role];
    throw new HttpError(403, 'wrong_role', `This is ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.toLowerCase()} account. Choose ${label} to log in.`, {
      role: user.role,
    });
  }

  await clearRateLimit(c.var.db, `login:${input.email}`);
  await startSession(c, user.id, user.token_version);
  return c.json({ user: await toSessionUser(c.var.db, toUser(user)) });
});

authRoutes.post('/logout', (c) => {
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
  await c.var.db.query('UPDATE users SET name = $2, phone = $3 WHERE id = $1', [user.id, input.name, input.phone]);
  const updated = await findUserById(c.var.db, user.id);
  return c.json({ user: await toSessionUser(c.var.db, updated!) });
});

authRoutes.post('/password', async (c) => {
  const user = currentUser(c);
  const input = await readJson(c, z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: zPassword }));
  await rateLimit(c.var.db, `password:${user.id}`, 10, 900);
  const row = await findUserByEmail(c.var.db, user.email);
  if (!row) throw unauthorized();
  if (!(await verifyPassword(input.currentPassword, row.password_hash))) throw badRequest('Your current password is not correct.');
  const tokenVersion = await setPassword(c.var.db, user.id, input.newPassword);
  await startSession(c, user.id, tokenVersion);
  return c.json({ ok: true });
});
