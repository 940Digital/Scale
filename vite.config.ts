import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Spotify only accepts loopback IPs (not "localhost") for http redirect URIs,
// so the dev server listens on 127.0.0.1:5173 to match the default redirect.
export default defineConfig({
  plugins: [react()],
  // Which build is running, shown in the ?debug log so an old open tab is easy to spot.
  define: { __BUILD__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7)) },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: { environment: 'jsdom' },
});
