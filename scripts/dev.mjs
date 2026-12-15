// "npm run dev": starts the API and the website together and stops both together.
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

try {
  process.loadEnvFile('.env'); // so both halves see the same settings (API_PORT and so on)
} catch {
  // No .env file: that is fine.
}

const apiPort = Number(process.env.PORT ?? process.env.API_PORT ?? 8787);
const windows = process.platform === 'win32';
// Windows runs these through a shell, so the path is quoted in case a folder name has spaces.
const bin = (name) => (windows ? `"${path.resolve('node_modules', '.bin', `${name}.cmd`)}"` : path.resolve('node_modules', '.bin', name));

const processes = [];
let stopping = false;

function start(name, args) {
  const child = spawn(bin(name), args, { stdio: 'inherit', shell: windows });
  child.on('exit', (code) => stopAll(code ?? 0));
  processes.push(child);
}

function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of processes) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());

const apiIsUp = () =>
  new Promise((resolve) => {
    const socket = net.connect({ port: apiPort, host: 'localhost' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

start('tsx', ['watch', '--clear-screen=false', 'server/node.ts']);
// Start the website once the API answers (or after a minute), so the first visit never errors.
for (let tries = 0; tries < 120 && !stopping && !(await apiIsUp()); tries++) {
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!stopping) start('vite', []);
