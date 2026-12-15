import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiPort = process.env.API_PORT ?? '8787';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development the website runs on 5173 and forwards /api calls to the API server.
    proxy: { '/api': { target: `http://localhost:${apiPort}`, changeOrigin: false } },
  },
  build: {
    target: 'es2020',
    // Source maps make production errors readable in the browser. Set to false to hide source code.
    sourcemap: true,
  },
});
