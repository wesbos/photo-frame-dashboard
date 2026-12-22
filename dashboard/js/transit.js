// Live streetcar and bus times from the TTC's public real-time feed (Umo / NextBus; free, no key,
// CORS-enabled). The stops come from "transit" in family.json:
//   { "route": "504", "stop": "<stop tag>", "name": "King", "toward": "Westbound" }
// "stop" is the feed's stop tag, which is one direction of travel. Checks every minute while the
// screen is on (the dashboard or the idle screen), not at night.
(function () {
  'use strict';
  var D = window.DATA;
  var URL = 'https://webservices.umoiq.com/service/publicJSONFeed?command=predictionsForMultiStops&a=ttc';
  var EVERY = 60000, STALE = 10 * 60000;
  var timer = null, failures = 0;

  function list(x) { return x == null ? [] : [].concat(x); }

  // One entry per configured stop: arrival times (ms) and the feed's own route and stop names.
  function shape(j) {
    var by = {};
    list(j.predictions).forEach(function (p) {
      var times = [];
      list(p.direction).forEach(function (d) {
        list(d.prediction).forEach(function (x) { times.push(+x.epochTime); });
      });
      by[p.routeTag + '|' + p.stopTag] = { times: times.sort(function (a, b) { return a - b; }), stopTitle: p.stopTitle };
    });
    return D.transitStops.map(function (s) {
      var got = by[s.route + '|' + s.stop] || { times: [] };
      return { route: s.route, name: s.name || '', toward: s.toward || '', stopTitle: got.stopTitle || '', times: got.times };
    });
  }

  function wanted() { return D.transitStops.length && (App.mode === 'day' || App.mode === 'ambient') && !document.hidden; }

  function refresh() {
    clearTimeout(timer);
    if (!wanted()) return;
    var q = D.transitStops.map(function (s) { return '&stops=' + encodeURIComponent(s.route + '|' + s.stop); }).join('');
    fetch(URL + q, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        D.transit = { stops: shape(j), fetched: Date.now() };
        failures = 0;
        App.emit('transit');
        timer = setTimeout(refresh, EVERY);
      })
      .catch(function () {
        failures++;
        timer = setTimeout(refresh, Math.min(5 * 60000, 15000 * Math.pow(2, failures - 1)));
      });
  }

  // Minutes until each upcoming arrival (real time, so the countdown moves between checks).
  App.transitNow = function () {
    var T = D.transit;
    if (!T || Date.now() - T.fetched > STALE) return [];
    var now = Date.now();
    return T.stops.map(function (s) {
      var next = s.times.filter(function (t) { return t > now - 30000; }).slice(0, 3);
      return Object.assign({}, s, {
        mins: next.map(function (t) { return Math.max(0, Math.floor((t - now) / 60000)); }),
        at: next.map(function (t) { return new Date(t); })
      });
    });
  };

  App.on('ready', function () { if (!D.transitStops.length) return; refresh(); });
  App.on('mode', function () { if (wanted() && (!D.transit || Date.now() - D.transit.fetched > EVERY)) refresh(); });
  document.addEventListener('visibilitychange', function () { if (wanted()) refresh(); });
})();
