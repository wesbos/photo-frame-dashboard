// Cloudflare Worker for Home HQ.
//
// The dashboard lives under a private path: https://<worker>.workers.dev/<ACCESS_KEY>/
//   /<key>/            the dashboard (static files from dist/)
//   /<key>/calendar    live events from your calendar, as JSON
//   /<key>/meals       the dinner plans around today, as JSON
//   /<key>/photos      the photos in your Google Photos shared albums, as JSON
//   /<key>/route       POST: driving time with live traffic, or a streetcar/bus ride time (route.js)
// The meal-planning agent writes plans through /api/meal-plan with its own token (see
// MEAL-PLAN-API.md). Any other path answers 404.
//
// Secrets (set with `npx wrangler secret put <NAME>`, never committed):
//   ACCESS_KEY       a long random string; part of the dashboard's address
//   CALENDAR_FEEDS   your calendar's iCalendar (.ics) subscription URL
//   PLAN_TOKEN       the meal-planning agent's token (write plans; can't open the dashboard)
//   PHOTO_ALBUMS     Google Photos shared-album links (link sharing on), space-separated
//   GOOGLE_MAPS_KEY  optional: a Google Maps Platform key with the Routes API, for commute times
// Storage: KV namespace MEAL_PLANS, one key per plan: "plan:<weekStart>".
import { eventsFromIcs } from './calendar.js';
import { checkPlan } from './plan.js';
import { albumLinks, fetchAlbum } from './photos.js';
import { checkRouteBody, route } from './route.js';
import SCHEMA from './meal-plan.schema.json';

const MAX_PLAN_BYTES = 256 * 1024;
const PLAN_WINDOW_BACK = 14, PLAN_WINDOW_AHEAD = 14; // days around today that the frame gets

function json(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

// Today's date in the household's time zone, as YYYY-MM-DD.
function today(env) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.TIME_ZONE || 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function shiftDate(ymd, days) {
  const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function tokenOk(request, env) {
  const want = env.PLAN_TOKEN || '';
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (want.length < 16 || got.length !== want.length) return false;
  const enc = new TextEncoder();
  return crypto.subtle.timingSafeEqual(enc.encode(got), enc.encode(want));
}

// /api/meal-plan for the planning agent.
async function mealPlanApi(request, env, url) {
  if (!(await tokenOk(request, env))) return json({ ok: false, error: 'Missing or wrong token. Send Authorization: Bearer <PLAN_TOKEN>.' }, 401);
  const path = url.pathname.replace(/\/+$/, '');
  const m = request.method;
  if (path === '/api/meal-plan/schema' && m === 'GET') return json(SCHEMA);

  if (path === '/api/meal-plan' && m === 'GET') {
    const week = url.searchParams.get('weekStart');
    if (week) {
      const plan = await env.MEAL_PLANS.get('plan:' + week, 'json');
      return plan ? json(plan) : json({ ok: false, error: 'No plan for weekStart ' + week }, 404);
    }
    const list = await env.MEAL_PLANS.list({ prefix: 'plan:' });
    return json({ ok: true, today: today(env), plans: list.keys.map((k) => ({ weekStart: k.name.slice(5), ...(k.metadata || {}) })) });
  }

  if (path === '/api/meal-plan' && m === 'DELETE') {
    const week = url.searchParams.get('weekStart');
    if (!week) return json({ ok: false, error: 'Give ?weekStart=YYYY-MM-DD' }, 400);
    await env.MEAL_PLANS.delete('plan:' + week);
    return json({ ok: true, deleted: week });
  }

  const validateOnly = path === '/api/meal-plan/validate' && m === 'POST';
  if ((path === '/api/meal-plan' && (m === 'PUT' || m === 'POST')) || validateOnly) {
    const text = await request.text();
    if (text.length > MAX_PLAN_BYTES) return json({ ok: false, errors: ['plan: larger than ' + MAX_PLAN_BYTES + ' bytes'] }, 413);
    let plan;
    try { plan = JSON.parse(text); } catch (e) { return json({ ok: false, errors: ['plan: not valid JSON (' + e.message + ')'] }, 400); }
    const { errors, warnings } = checkPlan(plan);
    if (errors.length) return json({ ok: false, errors, warnings }, 422);
    const summary = {
      weekStart: plan.weekStart,
      dinners: plan.days.filter((d) => d.dinner).length,
      recipes: Object.keys(plan.recipes).length,
      prep: !!plan.prep
    };
    if (validateOnly) return json({ ok: true, valid: true, ...summary, warnings });
    const metadata = { ...summary, uploadedAt: new Date().toISOString(), lastDate: plan.days.map((d) => d.date).sort().pop() };
    await env.MEAL_PLANS.put('plan:' + plan.weekStart, JSON.stringify(plan), { metadata });
    return json({ ok: true, stored: true, ...summary, warnings });
  }
  return json({ ok: false, error: 'Unknown endpoint. See MEAL-PLAN-API.md.' }, 404);
}

// /<key>/meals for the frame: every plan that touches the window around today.
async function meals(env) {
  const t = today(env), from = shiftDate(t, -PLAN_WINDOW_BACK), to = shiftDate(t, PLAN_WINDOW_AHEAD);
  const list = await env.MEAL_PLANS.list({ prefix: 'plan:' });
  const keys = list.keys.filter((k) => {
    const start = k.name.slice(5), last = (k.metadata && k.metadata.lastDate) || shiftDate(start, 13);
    return start <= to && last >= from;
  });
  const plans = (await Promise.all(keys.map((k) => env.MEAL_PLANS.get(k.name, 'json')))).filter(Boolean);
  return json({ updated: new Date().toISOString(), today: t, plans });
}

// /<key>/photos for the frame: the photos in the shared albums, read at most once an hour.
const PHOTO_CACHE_SECONDS = 3600;
async function photos(env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request('https://home-hq.internal/photos');
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const links = albumLinks(env.PHOTO_ALBUMS);
  let list = [], errors = [];
  if (!links.length) errors.push('PHOTO_ALBUMS secret is not set');
  const results = await Promise.allSettled(links.map(fetchAlbum));
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') list = list.concat(r.value);
    // Report what went wrong and which album (by number), never the link.
    else errors.push('album ' + (i + 1) + ': ' + String(r.reason && r.reason.message || r.reason).slice(0, 200));
  });
  const seen = new Set();
  list = list.filter((p) => !seen.has(p.id) && seen.add(p.id));

  const body = JSON.stringify({ updated: new Date().toISOString(), photos: list, error: errors.join('; ') || null });
  const res = new Response(body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + PHOTO_CACHE_SECONDS }
  });
  if (list.length && !errors.length) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'no-store');
  return out;
}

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
    if (url.pathname === '/api/meal-plan' || url.pathname.startsWith('/api/meal-plan/')) return mealPlanApi(request, env, url);
    const key = env.ACCESS_KEY;
    if (!key || key.length < 16) return new Response('Set the ACCESS_KEY secret (16+ characters).', { status: 503 });

    const prefix = '/' + key;
    if (url.pathname === prefix) return Response.redirect(url.origin + prefix + '/' + url.search, 302);
    if (!url.pathname.startsWith(prefix + '/')) return new Response('Not found', { status: 404 });

    const rest = url.pathname.slice(prefix.length) || '/';
    // Which deploy is live: the page reloads itself when this changes (js/updates.js).
    if (rest === '/version') {
      const id = (env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || 'dev';
      return withHeaders(new Response(JSON.stringify({ id }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }));
    }
    if (rest === '/calendar') return withHeaders(await calendar(env, ctx));
    if (rest === '/meals') return withHeaders(await meals(env));
    if (rest === '/photos') return withHeaders(await photos(env, ctx));
    if (rest === '/route' && request.method === 'POST') {
      const text = await request.text();
      let body = null;
      try { body = JSON.parse(text); } catch (e) { /* reported below */ }
      const bad = text.length > 2000 ? 'body: too large' : checkRouteBody(body);
      if (bad) return withHeaders(json({ error: bad }, 400));
      const res = await route(env, ctx, body);
      const out = new Response(res.body, res);
      out.headers.set('Cache-Control', 'no-store');
      return withHeaders(out);
    }

    const asset = await env.ASSETS.fetch(new Request(new URL(rest + url.search, url.origin), request));
    // index.html must not be cached, so a new deploy shows up at the next reload. The JS/CSS
    // have hashed names and can be cached.
    const isPage = rest === '/' || rest === '/index.html';
    return withHeaders(asset, isPage ? { 'Cache-Control': 'no-cache' } : null);
  }
};
