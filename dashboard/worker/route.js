// Travel times from Google's Routes API, for the frame's morning leave-by countdowns.
// The frame POSTs { mode: "DRIVE" | "WALK", from: "<address>", to: "<address>" }; the Worker asks
// Google (driving with live traffic) and answers { minutes, typical }. Answers are cached: driving
// for 4 minutes, walking for a day. Needs the GOOGLE_MAPS_KEY secret (Routes API enabled).
const API = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TTL = { DRIVE: 240, WALK: 86400 };

function secs(d) { return d ? parseInt(String(d), 10) || 0 : 0; } // "1234s" → 1234

export function checkRouteBody(b) {
  if (!b || typeof b !== 'object') return 'body: expected JSON';
  if (!TTL[b.mode]) return 'mode: DRIVE or WALK';
  for (const k of ['from', 'to']) {
    if (typeof b[k] !== 'string' || !b[k].trim() || b[k].length > 200) return k + ': an address (up to 200 characters)';
  }
  return null;
}

async function hash(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function route(env, ctx, b) {
  const json = (body, status = 200, maxAge = 0) => new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': maxAge ? 'public, max-age=' + maxAge : 'no-store' }
  });
  if (!env.GOOGLE_MAPS_KEY) return json({ error: 'GOOGLE_MAPS_KEY secret is not set' }, 503);

  const norm = JSON.stringify({ mode: b.mode, from: b.from.trim(), to: b.to.trim() });
  const cache = caches.default;
  // The cache key is a hash: no addresses in URLs or logs.
  const cacheKey = new Request('https://home-hq.internal/route/' + (await hash(norm)));
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const req = {
    origin: { address: b.from.trim() },
    destination: { address: b.to.trim() },
    travelMode: b.mode,
    ...(b.mode === 'DRIVE' ? { routingPreference: 'TRAFFIC_AWARE' } : {})
  };
  let res;
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_MAPS_KEY, 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration' },
      body: JSON.stringify(req)
    });
  } catch (e) {
    return json({ error: 'Google Routes: ' + String(e && e.message || e).slice(0, 200) }, 502);
  }
  const data = await res.json().catch(() => ({}));
  const r = data.routes && data.routes[0];
  if (!res.ok || !r) {
    const msg = (data.error && data.error.message) || ('HTTP ' + res.status + (r ? '' : ', no route found'));
    return json({ error: 'Google Routes: ' + String(msg).slice(0, 200) }, 502);
  }
  const out = json({ minutes: Math.round(secs(r.duration) / 60), typical: Math.round(secs(r.staticDuration || r.duration) / 60), at: new Date().toISOString() }, 200, TTL[b.mode]);
  ctx.waitUntil(cache.put(cacheKey, out.clone()));
  return out;
}
