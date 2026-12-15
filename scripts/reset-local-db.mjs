// "npm run db:reset": deletes the local development database. Demo data is
// recreated the next time you run "npm run dev". Does not touch any server.
import { rmSync } from 'node:fs';

rmSync('.data', { recursive: true, force: true });
console.log('Local database removed. Run "npm run dev" to create a fresh one.');
