// A tiny database interface so the same code runs on Netlify Database,
// any other Postgres, and the local file database used in development.

export interface Queryable {
  /** Run one SQL statement with $1, $2 ... parameters and get the rows back. */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Run a script with several statements (used for migrations). */
  exec(sql: string): Promise<void>;
}

export interface Db extends Queryable {
  /** Everything inside `work` succeeds or fails together. Use only `tx` inside it. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
