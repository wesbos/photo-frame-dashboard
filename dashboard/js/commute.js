// Weekday-morning leave-by countdowns, from "commutes" in family.json. Each commute starts at
// "start" and is a list of legs, worked backwards from the "arrive" time:
//   { "mode": "drive", "to": "<address>", "minutes": 25 }            (minutes: used until Google answers)
//   { "mode": "walk", "to": "<address>", "minutes": 6 }              (always these minutes)
//   { "mode": "stop", "minutes": 10, "label": "Drop-off" }           (time spent at the last place)
//   { "mode": "ttc", "route": "504", "from": "<stop tag>", "to": "<stop tag>", "toPlace": "<address>", "minutes": 28 }
// Drive times (live traffic) and ride times come from Google through the Worker's /route, when its
// GOOGLE_MAPS_KEY is set; until then, the set minutes. Walks don't change, so they're never asked.
// Which streetcar comes from the TTC's live feed: the latest one that, with the ride time, gets
// there in time. Shown from "showFrom" until ten minutes after leaving.
(function () {
  'use strict';
  var D = window.DATA;
  var TTC = 'https://webservices.umoiq.com/service/publicJSONFeed?command=predictionsForMultiStops&a=ttc';
  var ROUTE_EVERY = 4 * 60000, TTC_EVERY = 60000, GONE = 10 * 60000;
  var live = {};   // "mode|from|to" → { minutes, typical, at }
  var trips = {};  // "route|from|to" → [{ dep, arr }]
  var routeTimer = null, ttcTimer = null;

  function list(x) { return x == null ? [] : [].concat(x); }
  function at(day, hhmm) {
    var m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/), d = new Date(day);
    if (!m) return null;
    d.setHours(+m[1], +m[2], 0, 0);
    return d;
  }

  // Each leg with the place it starts from.
  function legs(c) {
    var place = c.start, out = [];
    (c.legs || []).forEach(function (l) {
      out.push(Object.assign({ from: place, fromPlace: place }, l));  // a ttc leg's "from" is its stop tag
      if (l.mode === 'drive' || l.mode === 'walk') place = l.to;
      if (l.mode === 'ttc') place = l.toPlace || place;
    });
    return out;
  }
  function key(l) { return l.mode + '|' + l.from + '|' + l.to; }
  function ttcKey(l) { return l.route + '|' + l.from + '|' + l.to; }

  function activeToday(c, now) {
    var days = c.days || [1, 2, 3, 4, 5];
    if (days.indexOf(now.getDay()) < 0 || App.dayOff(now)) return false;  // holidays, "closed" days
    var from = at(now, c.showFrom || '6:00'), arrive = at(now, c.arrive);
    return from && arrive && now >= from && now < arrive;
  }
  function anyActive() { var n = App.now(); return D.commutes.some(function (c) { return activeToday(c, n); }); }

  // ------------------------------------------------------------ fetching
  function refreshRoutes() {
    clearTimeout(routeTimer);
    if (!anyActive() || document.hidden) return;
    var n = App.now(), seen = {};
    D.commutes.filter(function (c) { return activeToday(c, n); }).forEach(function (c) {
      var p = plan(c, n);
      legs(c).forEach(function (l) {
        // Drives (live traffic) and streetcar rides. Walking times don't change: walks use their minutes.
        var body;
        if (l.mode === 'drive' && l.from && l.to) body = { mode: 'DRIVE', from: l.from, to: l.to };
        // The ride around when they'd catch it, to five minutes, so the Worker's cache can answer repeats.
        if (l.mode === 'ttc' && l.fromPlace && l.toPlace && p.ride) {
          body = { mode: 'TRANSIT', from: l.fromPlace, to: l.toPlace, route: l.route,
            departAt: new Date(Math.round(p.ride.dep / 300000) * 300000).toISOString() };
        }
        if (!body || seen[key(l)]) return;
        seen[key(l)] = 1;
        fetch('route', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && typeof j.minutes === 'number') { live[key(l)] = { minutes: j.minutes, typical: j.typical, at: Date.now() }; App.emit('commute'); }
            else App.commuteError = j && j.error;
          })
          .catch(function () { /* keep the last answer, or the fixed minutes */ });
      });
    });
    routeTimer = setTimeout(refreshRoutes, ROUTE_EVERY);
  }

  function refreshTtc() {
    clearTimeout(ttcTimer);
    if (!anyActive() || document.hidden) return;
    var n = App.now(), want = {};
    D.commutes.filter(function (c) { return activeToday(c, n); }).forEach(function (c) {
      legs(c).forEach(function (l) { if (l.mode === 'ttc') want[ttcKey(l)] = l; });
    });
    var ls = Object.keys(want).map(function (k) { return want[k]; });
    if (!ls.length) return;
    var q = '';
    ls.forEach(function (l) { q += '&stops=' + encodeURIComponent(l.route + '|' + l.from) + '&stops=' + encodeURIComponent(l.route + '|' + l.to); });
    fetch(TTC + q, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var byStop = {};
        list(j.predictions).forEach(function (p) {
          var m = byStop[p.routeTag + '|' + p.stopTag] = {};
          list(p.direction).forEach(function (d) { list(d.prediction).forEach(function (x) { m[x.tripTag] = +x.epochTime; }); });
        });
        ls.forEach(function (l) {
          var a = byStop[l.route + '|' + l.from] || {}, b = byStop[l.route + '|' + l.to] || {};
          trips[ttcKey(l)] = Object.keys(a).filter(function (t) { return b[t] > a[t]; })
            .map(function (t) { return { dep: a[t], arr: b[t] }; })
            .sort(function (x, y) { return x.dep - y.dep; });
        });
        App.emit('commute');
      })
      .catch(function () { /* try again next minute */ })
      .then(function () { ttcTimer = setTimeout(refreshTtc, TTC_EVERY); });
  }

  // ------------------------------------------------------------ planning
  // Work back from the arrival time, leg by leg, to when to walk out the door.
  function plan(c, now) {
    var t = +at(now, c.arrive), drive = 0, traffic = false, usual = 0, ride = null;
    legs(c).reverse().forEach(function (l) {
      if (l.mode === 'ttc') {
        // Ride time from Google (or the set minutes); the car itself from the TTC's live feed: the
        // latest one that gets there in time, still to come (or just gone) and not absurdly early.
        var g = live[key(l)], rideMs = (g ? g.minutes : (l.minutes || 0)) * 60000;
        var fits = (trips[ttcKey(l)] || []).filter(function (x) { return x.dep + rideMs <= t && x.dep > t - rideMs - 45 * 60000 && x.dep > +now - GONE; });
        var best = fits[fits.length - 1];
        if (best) { ride = { dep: best.dep, live: true }; t = best.dep - 60000; }  // a minute to spare at the stop
        else { t -= rideMs; ride = { dep: t, live: false }; t -= 60000; }
        ride.route = l.route; ride.mins = Math.round(rideMs / 60000); ride.google = !!g;
        return;
      }
      var got = (l.mode === 'drive' || l.mode === 'walk') && live[key(l)];
      var mins = got ? got.minutes : (l.minutes || 0);
      if (l.mode === 'drive') { drive += mins; usual += got ? got.typical : mins; traffic = traffic || !!got; }
      t -= mins * 60000;
    });
    return { name: c.name, leave: new Date(t), arrive: at(now, c.arrive), drive: drive, usual: usual, traffic: traffic, ride: ride };
  }

  // Today's commutes still to come (until ten minutes after leave time), soonest first.
  App.commutes = function () {
    var now = App.now();
    return D.commutes.filter(function (c) { return activeToday(c, now); })
      .map(function (c) {
        var p = plan(c, now);
        p.mins = (p.leave - now) / 60000;
        p.state = p.mins <= 0 ? 'now' : p.mins <= 15 ? 'soon' : 'ok';
        return p;
      })
      .filter(function (p) { return p.leave - now > -GONE; })
      .sort(function (a, b) { return a.leave - b.leave; });
  };

  // Another day's commutes (for the evening's "tomorrow"), from the typical times.
  App.commutesOn = function (day) {
    var d = App.dayStart(day);
    if (App.dayOff(d)) return [];
    return D.commutes.filter(function (c) { return (c.days || [1, 2, 3, 4, 5]).indexOf(d.getDay()) >= 0; })
      .map(function (c) { return plan(c, d); })
      .sort(function (a, b) { return a.leave - b.leave; });
  };

  // One line about how they get there, for the cards.
  App.commuteDetail = function (p) {
    var bits = [];
    if (p.drive) bits.push('Drive ' + p.drive + ' min' + (p.traffic ? (p.drive - p.usual >= 3 ? ', ' + (p.drive - p.usual) + ' min of traffic' : ' with traffic') : ''));
    if (p.ride) bits.push(p.ride.route + (p.ride.live ? ' at ' : ' around ') + App.fmt.time(new Date(p.ride.dep), false) + (p.ride.google ? ', ' + p.ride.mins + ' min ride' : ''));
    bits.push('arrive ' + App.fmt.time(p.arrive, false));
    return bits.join(' · ');
  };

  // wasActive: already started for this morning, so the minute tick doesn't start it again.
  var wasActive = false;
  function kick() { wasActive = anyActive(); if (wasActive) { refreshRoutes(); refreshTtc(); } }
  App.on('ready', kick);
  // Start when the morning window opens (checked each minute) and after the screen wakes.
  App.on('minute', function () { var a = anyActive(); if (a && !wasActive) kick(); wasActive = a; if (a) App.emit('commute'); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) kick(); });
  App.refreshCommutes = kick;
})();
