// Travel times from Google's Routes API, for the frame's morning leave-by countdowns.
// The frame POSTs { mode: "DRIVE", from: "<address>", to: "<address>" }; the Worker asks Google
// (live traffic) and answers { minutes, typical }. WALK works the same way, but the dashboard
// doesn't use it: walking times are fixed in family.json.
// For a streetcar or bus ride: { mode: "TRANSIT", from, to, route: "504", departAt: "<ISO time>" }
// answers { minutes, dep, arr } for that line's ride, stop to stop.
// Answers are cached: driving for 4 minutes, transit for 10, walking for a day.
// Needs the GOOGLE_MAPS_KEY secret (Routes API enabled).
const API = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TTL = { DRIVE: 240, WALK: 86400, TRANSIT: 600 };

function secs(d) { return d ? parseInt(String(d), 10) || 0 : 0; } // "1234s" → 1234

export function checkRouteBody(b) {
  if (!b || typeof b !== 'object') return 'body: expected JSON';
  if (!TTL[b.mode]) return 'mode: DRIVE, WALK or TRANSIT';
  for (const k of ['from', 'to']) {
    if (typeof b[k] !== 'string' || !b[k].trim() || b[k].length > 200) return k + ': an address (up to 200 characters)';
  }
  if (b.mode === 'TRANSIT') {
    if (typeof b.route !== 'string' || !/^[0-9A-Za-z]{1,6}$/.test(b.route)) return 'route: a line number, e.g. 504';
    if (b.departAt != null && isNaN(Date.parse(b.departAt))) return 'departAt: an ISO time';
  }
  return null;
}

// The ride on the asked-for line, in any of Google's suggested routes: its own departure and
// arrival at the stops, so walking to and from them isn't counted.
function rideOn(data, line) {
  for (const r of data.routes || []) {
    for (const leg of r.legs || []) {
      for (const s of leg.steps || []) {
        const t = s.transitDetails, n = t && t.transitLine && (t.transitLine.nameShort || t.transitLine.name);
        const sd = t && t.stopDetails;
        if (n && String(n).replace(/[A-Za-z]+$/, '') === line && sd && sd.departureTime && sd.arrivalTime) {
          const dep = Date.parse(sd.departureTime), arr = Date.parse(sd.arrivalTime);
          return { minutes: Math.round((arr - dep) / 60000), dep: sd.departureTime, arr: sd.arrivalTime };
        }
      }
    }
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

  const transit = b.mode === 'TRANSIT';
  // Google won't plan transit for a time already gone: those ask for the next departure instead.
  const departAt = transit && b.departAt && Date.parse(b.departAt) > Date.now() + 60000 ? new Date(b.departAt).toISOString() : null;
  const norm = JSON.stringify({ mode: b.mode, from: b.from.trim(), to: b.to.trim(), route: transit ? b.route : undefined, departAt });
  const cache = caches.default;
  // The cache key is a hash: no addresses in URLs or logs.
  const cacheKey = new Request('https://home-hq.internal/route/' + (await hash(norm)));
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const req = {
    origin: { address: b.from.trim() },
    destination: { address: b.to.trim() },
    travelMode: b.mode,
    ...(b.mode === 'DRIVE' ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
    ...(transit ? { computeAlternativeRoutes: true, ...(departAt ? { departureTime: departAt } : {}) } : {})
  };
  const mask = transit ? 'routes.legs.steps.transitDetails' : 'routes.duration,routes.staticDuration';
  let res;
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_MAPS_KEY, 'X-Goog-FieldMask': mask },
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
  if (transit) {
    const ride = rideOn(data, b.route);
    if (!ride) return json({ error: 'Google Routes: no ' + b.route + ' ride between those places' }, 502);
    const out = json({ ...ride, at: new Date().toISOString() }, 200, TTL.TRANSIT);
    ctx.waitUntil(cache.put(cacheKey, out.clone()));
    return out;
  }
  const out = json({ minutes:Math.round(secs(r.duration) / 60), typical: Math.round(secs(r.staticDuration || r.duration) / 60), at: new Date().toISOString() }, 200, TTL[b.mode]);
  ctx.waitUntil(cache.put(cacheKey, out.clone()));
  return out;
}
