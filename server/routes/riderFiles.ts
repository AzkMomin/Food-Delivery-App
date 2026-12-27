// Riders' papers (Aadhaar, vehicle RC, PAN, licence) and details. A rider reaches only their own
// file, also while waiting for approval; admins and owners reach every rider's.
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { LIMITS, RIDER_DOCUMENTS, VEHICLE_TYPES, type RiderDocumentKind } from '../../shared/constants.ts';
import type { AppContext } from '../context.ts';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../lib/errors.ts';
import { detectImageType } from '../lib/imageType.ts';
import { rateLimit } from '../lib/rateLimit.ts';
import { idParam, readJson, zEmail, zOptionalText } from '../lib/validate.ts';
import { assertMayChangeAccount, currentUser, requireRole } from '../middleware/auth.ts';
import { BANK_PROBLEM, bankIsComplete, riderDetailsFields, riderFile, saveRiderDetails } from '../services/riderFile.ts';
import { findUserByEmail, findUserById } from '../services/users.ts';

export const riderFileRoutes = new Hono<AppContext>();
riderFileRoutes.use('*', requireRole(['rider', 'admin', 'owner'], { allowPending: true }));

async function riderIdFor(c: Context<AppContext>): Promise<number> {
  const user = currentUser(c);
  const id = idParam(c);
  if (user.role === 'rider') {
    // The same answer as for a rider who does not exist.
    if (id !== user.id) throw notFound('Rider');
    return id;
  }
  const rider = await findUserById(c.var.db, id);
  if (rider?.role !== 'rider') throw notFound('Rider');
  assertMayChangeAccount(c, rider);
  return id;
}

function kindOf(c: Context<AppContext>): RiderDocumentKind {
  const kind = RIDER_DOCUMENTS.find((d) => d.kind === c.req.param('kind'))?.kind;
  if (!kind) throw notFound('Document');
  return kind;
}

riderFileRoutes.get('/:id', async (c) => c.json({ file: await riderFile(c.var.db, await riderIdFor(c)) }));

/** Staff change the details; riders ask the office. */
riderFileRoutes.put('/:id', async (c) => {
  const id = await riderIdFor(c);
  if (currentUser(c).role === 'rider') throw forbidden();
  const input = await readJson(
    c,
    z
      .object({
        ...riderDetailsFields,
        email: z.union([z.literal(''), zEmail]).default(''),
        vehicleType: z.enum(VEHICLE_TYPES),
        vehicleNumber: zOptionalText('Vehicle number', 20),
      })
      .refine(bankIsComplete, BANK_PROBLEM),
  );
  if (input.email) {
    const other = await findUserByEmail(c.var.db, input.email);
    if (other && other.id !== id) throw conflict('An account with this email already exists.', 'email_taken');
  }
  await c.var.db.transaction(async (tx) => {
    await tx.query('UPDATE users SET email = $2 WHERE id = $1', [id, input.email || null]);
    await tx.query(
      `INSERT INTO rider_profiles (user_id, vehicle_type, vehicle_number) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET vehicle_type = $2, vehicle_number = $3`,
      [id, input.vehicleType, input.vehicleNumber],
    );
    await saveRiderDetails(tx, id, input);
  });
  return c.json({ file: await riderFile(c.var.db, id) });
});

riderFileRoutes.get('/:id/documents/:kind', async (c) => {
  const [row] = await c.var.db.query<{ content_type: string; data: Uint8Array }>(
    'SELECT content_type, data FROM rider_documents WHERE rider_id = $1 AND kind = $2',
    [await riderIdFor(c), kindOf(c)],
  );
  if (!row) throw notFound('Document');
  // Private papers: never kept by a browser or the network in between.
  return c.body(new Uint8Array(row.data), 200, { 'Content-Type': row.content_type, 'Cache-Control': 'private, no-store' });
});

riderFileRoutes.put(
  '/:id/documents/:kind',
  bodyLimit({
    maxSize: LIMITS.maxUploadBytes,
    onError: () => {
      throw new HttpError(413, 'too_large', 'The photo is too large. Please choose a smaller one.');
    },
  }),
  async (c) => {
    const user = currentUser(c);
    const id = await riderIdFor(c);
    const kind = kindOf(c);
    await rateLimit(c.var.db, `upload:${user.id}`, 120, 3600);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const type = detectImageType(bytes);
    if (!type) throw badRequest('Please upload a JPG, PNG or WebP photo.');
    await c.var.db.query(
      `INSERT INTO rider_documents (rider_id, kind, content_type, data, uploaded_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (rider_id, kind) DO UPDATE SET content_type = $3, data = $4, uploaded_by = $5, uploaded_at = now()`,
      [id, kind, type, Buffer.from(bytes), user.id],
    );
    return c.json({ file: await riderFile(c.var.db, id) });
  },
);

/** A wrong picture. Only staff can take one away; a rider replaces it. */
riderFileRoutes.delete('/:id/documents/:kind', async (c) => {
  if (currentUser(c).role === 'rider') throw forbidden();
  const id = await riderIdFor(c);
  await c.var.db.query('DELETE FROM rider_documents WHERE rider_id = $1 AND kind = $2', [id, kindOf(c)]);
  return c.json({ file: await riderFile(c.var.db, id) });
});
