// Builds the phone apps from the website's code.
//
//   npm run app -- rider            build the Rider app's pages and copy them into its Android and iOS projects
//   npm run app -- all              the same for all three apps
//   npm run app -- rider android    ...then open the Android project in Android Studio
//   npm run app -- rider ios        ...then open the iOS project in Xcode (Mac only)
//
// Apps: customer (Wahh! Zaika), rider (Wahh! Zaika Rider), partner (Wahh! Zaika Partner).
// The apps talk to the server in mobile/app.config.json (or API_ORIGIN=...).
// Needs Node 24+, like the Capacitor tools.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KINDS = ['customer', 'rider', 'partner'];
const [which = 'all', open] = process.argv.slice(2);
const kinds = which === 'all' ? KINDS : [which];

if (!kinds.every((k) => KINDS.includes(k)) || (open && !['android', 'ios'].includes(open))) {
  console.error('Usage: npm run app -- <customer|rider|partner|all> [android|ios]');
  process.exit(1);
}
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error(`The app tools need Node 24 or newer. This is Node ${process.versions.node}.`);
  process.exit(1);
}

const apiOrigin = process.env.API_ORIGIN || JSON.parse(readFileSync(path.join(root, 'mobile/app.config.json'), 'utf8')).apiOrigin;
const cap = path.join(root, 'node_modules/@capacitor/cli/bin/capacitor');
const vite = path.join(root, 'node_modules/vite/bin/vite.js');

function run(args, cwd, env = {}) {
  const result = spawnSync(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

for (const kind of kinds) {
  const dir = path.join(root, 'mobile', kind);
  console.log(`\n== ${kind}: building pages for ${apiOrigin}`);
  run([vite, 'build', '--outDir', path.join(dir, 'www'), '--emptyOutDir'], root, { VITE_APP_KIND: kind, VITE_API_ORIGIN: apiOrigin });
  console.log(`== ${kind}: copying into the Android and iOS projects`);
  run([cap, 'sync'], dir);
}
if (open) run([cap, 'open', open], path.join(root, 'mobile', kinds[0]));
