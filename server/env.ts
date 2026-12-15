import type { DemoAccount } from '../shared/types.ts';

export interface AppEnv {
  jwtSecret: string;
  isProduction: boolean;
  /** Creates this owner on first start when no owner exists. */
  bootstrapOwner: { email: string; password: string; name: string } | null;
  /** Shown as one-click logins on the sign-in page. Local development only. */
  demoAccounts: DemoAccount[] | null;
}

export function readEnv(
  source: Record<string, string | undefined>,
  options: { isProduction: boolean; jwtSecret?: string; demoAccounts?: DemoAccount[] | null },
): AppEnv {
  const email = source.OWNER_EMAIL?.trim().toLowerCase();
  const password = source.OWNER_PASSWORD;
  return {
    jwtSecret: source.JWT_SECRET?.trim() || options.jwtSecret || '',
    isProduction: options.isProduction,
    bootstrapOwner: email && password ? { email, password, name: source.OWNER_NAME?.trim() || 'Owner' } : null,
    demoAccounts: options.demoAccounts ?? null,
  };
}
