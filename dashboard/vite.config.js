import { defineConfig } from 'vite';
import { existsSync, readFileSync } from 'node:fs';

// `npm run dev` can show the live calendar and meal plans: put the dashboard's private URL
// (https://<worker>/<ACCESS_KEY>/) in .dev-worker (git-ignored) and the dev server forwards
// /calendar, /meals and /photos to it. Without the file, the page falls back to the example data.
const devWorkerFile = new URL('./.dev-worker', import.meta.url);
const devWorker = existsSync(devWorkerFile) ? readFileSync(devWorkerFile, 'utf8').trim().replace(/\/?$/, '/') : '';
const proxy = {};
if (devWorker) {
  const target = new URL(devWorker);
  for (const path of ['/calendar', '/meals', '/photos', '/route']) {
    proxy[path] = { target: target.origin, changeOrigin: true, rewrite: () => target.pathname + path.slice(1) };
  }
}

// The wall tablet runs Android WebView 106 — keep JS output within Chromium 106.
// CSS targets chrome61 on purpose: the tablet's WebView rejects 4/8-digit hex colours (#0000,
// #ffffffbf) even though Chrome 106 should support them, and a newer target lets the minifier
// rewrite transparent/rgba() into that form. Verified on-device with CSS.supports().
export default defineConfig({
  // Relative URLs, so the same build works at the Worker's private path (/<key>/) and at the
  // kiosk's bundled address (http://127.0.0.1:8765/).
  base: './',
  build: {
    target: 'chrome106',
    cssTarget: 'chrome61',
  },
  server: { host: true, proxy },
});
