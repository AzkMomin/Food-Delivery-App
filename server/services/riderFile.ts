// A rider's file: licence, address, bank account and photos of their papers.
// Only that rider, admins and owners can read it (see server/routes/riderFiles.ts).
import { z } from 'zod';
import type { RiderDocumentKind } from '../../shared/constants.ts';
import type { RiderDetails, RiderFile } from '../../shared/types.ts';
import type { Queryable } from '../db/types.ts';
import { notFound } from '../lib/errors.ts';
import { zMobile, zOptionalText } from '../lib/validate.ts';
import { iso } from './util.ts';

const compact = (value: string) => value.replace(/[\s-]/g, '').toUpperCase();
const blankOr = <S extends z.ZodType<string, string>>(rule: S) => z.union([z.literal(''), rule]).default('');

export const riderDetailsFields = {
  address: zOptionalText('Address', 300),
  alternatePhone: blankOr(zMobile),
  licenceNumber: z
    .string()
    .transform(compact)
    .pipe(z.string().regex(/^([A-Z0-9]{8,20})?$/, 'Enter the licence number as printed on the card'))
    .default(''),
  accountName: zOptionalText('Account holder', 80),
  accountNumber: z
    .string()
    .transform(compact)
    .pipe(z.string().regex(/^(\d{9,18})?$/, 'An account number has 9 to 18 digits'))
    .default(''),
  ifsc: z
    .string()
    .transform(compact)
    .pipe(z.string().regex(/^([A-Z]{4}0[A-Z0-9]{6})?$/, 'An IFSC code looks like SBIN0001234'))
    .default(''),
};

/** Money can be sent only with both the account number and the IFSC code. */
export const bankIsComplete = (v: { accountNumber: string; ifsc: string }) => Boolean(v.accountNumber) === Boolean(v.ifsc);
export const BANK_PROBLEM = { message: 'Enter both the account number and the IFSC code', path: ['ifsc'] };

export const riderDetailsSchema = z.object(riderDetailsFields).refine(bankIsComplete, BANK_PROBLEM);

export async function saveRiderDetails(db: Queryable, riderId: number, d: RiderDetails): Promise<void> {
  await db.query(
    `INSERT INTO rider_details (user_id, address, alternate_phone, licence_number, account_name, account_number, ifsc)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO UPDATE SET address = $2, alternate_phone = $3, licence_number = $4, account_name = $5,
       account_number = $6, ifsc = $7, updated_at = now()`,
    [riderId, d.address, d.alternatePhone, d.licenceNumber, d.accountName, d.accountNumber, d.ifsc],
  );
}

/** Everything except the pictures themselves. */
export async function riderFile(db: Queryable, riderId: number): Promise<RiderFile> {
  const [row] = await db.query<{
    name: string;
    phone: string;
    email: string | null;
    vehicle_type: RiderFile['vehicleType'] | null;
    vehicle_number: string | null;
    address: string | null;
    alternate_phone: string | null;
    licence_number: string | null;
    account_name: string | null;
    account_number: string | null;
    ifsc: string | null;
  }>(
    `SELECT u.name, u.phone, u.email, p.vehicle_type, p.vehicle_number, d.* FROM users u
     LEFT JOIN rider_profiles p ON p.user_id = u.id LEFT JOIN rider_details d ON d.user_id = u.id
     WHERE u.id = $1 AND u.role = 'rider'`,
    [riderId],
  );
  if (!row) throw notFound('Rider');
  const documents = await db.query<{ kind: RiderDocumentKind; uploaded_at: Date }>(
    'SELECT kind, uploaded_at FROM rider_documents WHERE rider_id = $1 ORDER BY kind',
    [riderId],
  );
  return {
    riderId,
    name: row.name,
    phone: row.phone,
    email: row.email ?? '',
    vehicleType: row.vehicle_type ?? 'motorbike',
    vehicleNumber: row.vehicle_number ?? '',
    details: {
      address: row.address ?? '',
      alternatePhone: row.alternate_phone ?? '',
      licenceNumber: row.licence_number ?? '',
      accountName: row.account_name ?? '',
      accountNumber: row.account_number ?? '',
      ifsc: row.ifsc ?? '',
    },
    documents: documents.map((d) => ({ kind: d.kind, uploadedAt: iso(d.uploaded_at)! })),
  };
}
