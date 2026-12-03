import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Spotify only accepts loopback IPs (not "localhost") for http redirect URIs,
// so the dev server listens on 127.0.0.1:5173 to match the default redirect.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: { environment: 'jsdom' },
});
