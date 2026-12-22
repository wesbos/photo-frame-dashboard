// Cloudflare Worker for Home HQ.
//
// Everything lives under a private path: https://<worker>.workers.dev/<ACCESS_KEY>/
//   /<key>/            the dashboard (static files from dist/)
//   /<key>/calendar    live events from your calendar, as JSON
// Any other path answers 404, so the address is the only thing that grants access.
//
// Secrets (set with `npx wrangler secret put <NAME>`, never committed):
//   ACCESS_KEY       a long random string; part of the dashboard's address
//   CALENDAR_FEEDS   your calendar's iCalendar (.ics) subscription URL
import { eventsFromIcs } from './calendar.js';

const CACHE_SECONDS = 300; // ask the calendar provider at most every 5 minutes
const DAYS_BACK = 7, DAYS_AHEAD = 62;

async function calendar(env, ctx) {
  const cache = caches.default;
  // A fixed cache key that contains no secret.
  const cacheKey = new Request('https://home-hq.internal/calendar');
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const now = Date.now();
  const from = new Date(now - DAYS_BACK * 864e5), to = new Date(now + DAYS_AHEAD * 864e5);
  const url = (env.CALENDAR_FEEDS || '').trim().replace(/^webcals?:\/\//i, 'https://');
  let events = [], error = null;
  if (!url) {
    error = 'CALENDAR_FEEDS secret is not set';
  } else {
    try {
      const res = await fetch(url, { headers: { Accept: 'text/calendar' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      events = eventsFromIcs(await res.text(), from, to);
    } catch (e) {
      // Report what went wrong, never the URL.
      error = String(e && e.message || e).slice(0, 200);
    }
  }

  const body = JSON.stringify({ updated: new Date(now).toISOString(), events, error });
  const res = new Response(body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + CACHE_SECONDS }
  });
  if (!error) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'no-store');
  return out;
}

function withHeaders(res, extra) {
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  out.headers.set('Referrer-Policy', 'no-referrer');
  for (const k in extra || {}) out.headers.set(k, extra[k]);
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const key = env.ACCESS_KEY;
    if (!key || key.length < 16) return new Response('Set the ACCESS_KEY secret (16+ characters).', { status: 503 });

    const prefix = '/' + key;
    if (url.pathname === prefix) return Response.redirect(url.origin + prefix + '/' + url.search, 302);
    if (!url.pathname.startsWith(prefix + '/')) return new Response('Not found', { status: 404 });

    const rest = url.pathname.slice(prefix.length) || '/';
    if (rest === '/calendar') return withHeaders(await calendar(env, ctx));

    const asset = await env.ASSETS.fetch(new Request(new URL(rest + url.search, url.origin), request));
    // index.html must not be cached, so a new deploy shows up at the next reload. The JS/CSS
    // have hashed names and can be cached.
    const isPage = rest === '/' || rest === '/index.html';
    return withHeaders(asset, isPage ? { 'Cache-Control': 'no-cache' } : null);
  }
};
