import type { User } from '../shared/types.ts';
import type { Db } from './db/types.ts';
import type { AppEnv } from './env.ts';

export interface AuthUser extends User {
  tokenVersion: number;
}

export interface AppContext {
  Variables: {
    db: Db;
    env: AppEnv;
    user: AuthUser | null;
    ip: string;
  };
  Bindings: {
    ip?: string;
  };
}
