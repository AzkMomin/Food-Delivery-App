import { createECDH, createHmac } from 'node:crypto';
import { SMS_PROVIDERS, type SmsConfig } from './services/sms.ts';
import type { DemoAccount } from '../shared/types.ts';

export interface AppEnv {
  jwtSecret: string;
  isProduction: boolean;
  /** Creates this owner on first start when no owner exists. */
  bootstrapOwner: { email: string; password: string; name: string } | null;
  /** Shown as one-click logins on the sign-in page. Local development only. */
  demoAccounts: DemoAccount[] | null;
  /** Sends login OTPs. Null: no SMS, the owner sees the codes instead. */
  sms?: SmsConfig | null;
  /**
   * Keys for browser notifications. Made from JWT_SECRET unless VAPID_PUBLIC_KEY and
   * VAPID_PRIVATE_KEY are set (make a pair with: npx web-push generate-vapid-keys).
   */
  push?: { publicKey: string; privateKey: string; subject: string } | null;
}

export function readEnv(
  source: Record<string, string | undefined>,
  options: { isProduction: boolean; jwtSecret?: string; demoAccounts?: DemoAccount[] | null },
): AppEnv {
  const email = source.OWNER_EMAIL?.trim().toLowerCase();
  const password = source.OWNER_PASSWORD;
  const jwtSecret = source.JWT_SECRET?.trim() || options.jwtSecret || '';
  const ownKeys =
    source.VAPID_PUBLIC_KEY?.trim() && source.VAPID_PRIVATE_KEY?.trim()
      ? { publicKey: source.VAPID_PUBLIC_KEY.trim(), privateKey: source.VAPID_PRIVATE_KEY.trim() }
      : null;
  const keys = ownKeys ?? (jwtSecret.length >= 32 ? vapidKeysFrom(jwtSecret) : null);
  return {
    jwtSecret,
    isProduction: options.isProduction,
    bootstrapOwner: email && password ? { email, password, name: source.OWNER_NAME?.trim() || 'Owner' } : null,
    demoAccounts: options.demoAccounts ?? null,
    sms: readSms(source),
    push: keys
      ? {
          ...keys,
          // Push services ask for a way to reach the site's owner.
          subject: source.VAPID_SUBJECT?.trim() || (email ? `mailto:${email}` : 'mailto:owner@example.com'),
        }
      : null,
  };
}

function readSms(source: Record<string, string | undefined>): SmsConfig | null {
  const provider = source.SMS_PROVIDER?.trim().toLowerCase();
  const apiKey = source.SMS_API_KEY?.trim();
  if (!provider || !apiKey) return null;
  const known = SMS_PROVIDERS.find((p) => p === provider);
  if (!known) throw new Error(`SMS_PROVIDER must be one of: ${SMS_PROVIDERS.join(', ')}`);
  return { provider: known, apiKey, templateId: source.SMS_TEMPLATE_ID?.trim() ?? '', senderId: source.SMS_SENDER_ID?.trim() ?? '' };
}

/**
 * Notification keys made from the JWT secret, so notifications work with no extra
 * setup. The same secret always gives the same keys. If JWT_SECRET changes, the keys
 * change too, and customers turn notifications on again (everyone logs in again anyway).
 */
export function vapidKeysFrom(secret: string): { publicKey: string; privateKey: string } {
  for (let round = 0; round < 10; round++) {
    const privateKey = createHmac('sha256', secret).update(`wahhzaika-notification-keys-${round}`).digest();
    try {
      const ecdh = createECDH('prime256v1');
      ecdh.setPrivateKey(privateKey);
      return { publicKey: ecdh.getPublicKey().toString('base64url'), privateKey: privateKey.toString('base64url') };
    } catch {
      // Not a valid key for this curve (about 1 in 4 billion): try the next one.
    }
  }
  throw new Error('Could not make notification keys from JWT_SECRET');
}
