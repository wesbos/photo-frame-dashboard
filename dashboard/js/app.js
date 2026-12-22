// Core shell: router, demo clock, idle/ambient, toasts, sheets, helpers.
(function () {
  'use strict';
  var D = window.DATA;
  var App = window.App = { state: D, views: {}, current: null, mode: 'day', calMode: 'normal' };
  var $ = App.$ = function (s, r) { return (r || document).querySelector(s); };
  App.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ------------------------------------------------------------ events
  var handlers = {};
  App.on = function (e, fn) { (handlers[e] = handlers[e] || []).push(fn); };
  App.emit = function (e, a) { (handlers[e] || []).forEach(function (fn) { fn(a); }); };

  // ------------------------------------------------------------ time (demo clock)
  var offset = 0;
  App.now = function () { return new Date(Date.now() + offset); };
  App.setTime = function (h, m) {
    if (h == null) offset = 0;
    else { var d = new Date(); d.setHours(h, m, 0, 0); offset = d - Date.now(); }
    lastMin = -1;
    App.emit('time');
    App.rerender();
  };
  App.dayStart = function (d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  App.addDays = function (d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; };
  App.sameDay = function (a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
  // Bedtime and wake-up ("22:00", "6:30"), from "night" in family.json. Night mode runs between them.
  App.night = { start: 22 * 60, end: 6 * 60 + 30 };
  App.setNight = function (n) {
    function mins(s, d) { var m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : d; }
    if (n) App.night = { start: mins(n.start, App.night.start), end: mins(n.end, App.night.end) };
  };
  App.isNight = function () {
    var n = App.now(), m = n.getHours() * 60 + n.getMinutes(), s = App.night.start, e = App.night.end;
    return s > e ? (m >= s || m < e) : (m >= s && m < e);
  };

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
  App.fmt = {
    time: function (d, ampm) {
      var h = d.getHours(), m = d.getMinutes();
      var s = (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m;
      return ampm === false ? s : s + ' ' + (h >= 12 ? 'PM' : 'AM');
    },
    // "4 PM", "3:45 PM"
    hour: function (d) {
      var h = d.getHours(), m = d.getMinutes();
      return (h % 12 || 12) + (m ? ':' + (m < 10 ? '0' : '') + m : '') + ' ' + (h >= 12 ? 'PM' : 'AM');
    },
    ampm: function (d) { return d.getHours() >= 12 ? 'PM' : 'AM'; },
    range: function (a, b) {
      // Over several days: "1:00 PM – Wednesday 2:00 PM".
      if (!App.sameDay(a, new Date(+b - 1))) return App.fmt.time(a) + ' – ' + App.fmt.rel(b) + ' ' + App.fmt.time(b);
      var same = App.fmt.ampm(a) === App.fmt.ampm(b);
      return (same ? App.fmt.time(a, false) : App.fmt.time(a)) + ' – ' + App.fmt.time(b);
    },
    day: function (d) { return DAYS[d.getDay()]; },
    dayShort: function (d) { return DAYS[d.getDay()].slice(0, 3); },
    month: function (d) { return MONTHS[d.getMonth()]; },
    monthShort: function (d) { return MON_SHORT[d.getMonth()]; },
    mins: function (m) {
      m = Math.max(0, Math.round(m));
      if (m < 60) return m + ' min';
      var h = Math.floor(m / 60), r = m % 60;
      return h + ' hr' + (r ? ' ' + r + ' min' : '');
    },
    rel: function (d) {
      var t = App.dayStart(App.now()), x = App.dayStart(d), diff = Math.round((x - t) / 864e5);
      if (diff === 0) return 'Today';
      if (diff === 1) return 'Tomorrow';
      if (diff === -1) return 'Yesterday';
      return DAYS[d.getDay()];
    }
  };
  App.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // ------------------------------------------------------------ icons + calendar colour
  App.icon = function (name, size, cls) {
    size = size || 24;
    return '<svg class="i ' + (cls || '') + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (window.ICONS[name] || '') + '</svg>';
  };
  // CSS variables for the calendar's colour (--c, --c-rgb, --c-ink), used by every event block.
  App.calStyle = function () { var c = D.cal; return '--c:' + c.color + ';--c-rgb:' + c.rgb + ';--c-ink:' + c.ink; };

  // ------------------------------------------------------------ calendar helpers
  App.events = function () {
    var list = D.events.slice();
    var today = App.dayStart(App.now());
    if (App.calMode === 'busy') list = list.concat(D.busyExtras);
    if (App.calMode === 'empty') list = list.filter(function (e) { return e.allDay || !App.sameDay(e.start, today); });
    return list;
  };
  App.timedOn = function (day) {
    var s = App.dayStart(day), e = App.addDays(s, 1);
    return App.events().filter(function (ev) {
      return !ev.allDay && ev.start < e && ev.end > s;
    }).sort(function (a, b) { return a.start - b.start || b.end - a.end; });
  };
  App.allDayOn = function (day) {
    var s = App.dayStart(day), e = App.addDays(s, 1);
    return App.events().filter(function (ev) {
      return ev.allDay && ev.start < e && ev.end > s;
    });
  };
  // "until 2:00 PM", or "until Wednesday 2:00 PM" for an event that ends on another day.
  App.untilText = function (e) {
    var last = new Date(+e.end - 1);
    return 'until ' + (App.sameDay(last, App.now()) ? '' : App.fmt.rel(last) + ' ') + App.fmt.time(e.end);
  };
  // Where to show for an event's location: a meeting link reads as "Video call".
  App.place = function (e) {
    if (!e.loc) return '';
    return /^(https?:\/\/|www\.)|meet\.google|zoom\.us|teams\.microsoft|webex\.com/i.test(e.loc) ? 'Video call' : e.loc;
  };
  App.leaveBy = function (e) { return e.travel ? new Date(+e.start - e.travel * 60000) : e.start; };
  // The next thing someone needs to act on: earliest upcoming "leave by" today.
  // Bin day. Collection is Thursday; the calendar has 7 PM Wednesday reminders titled "Garbage",
  // "Recycling" or "Yard Waste Pickup Tomorrow". On Wednesday, Today shows tomorrow's bins all
  // day, and those reminders stay out of Next up and the agenda (the Calendar still shows them).
  var BINS = [
    { key: 'garbage', label: 'Garbage', re: /garbage|trash/i },
    { key: 'recycling', label: 'Recycling', re: /recycl/i },
    { key: 'yard', label: 'Yard waste', re: /yard/i }
  ];
  App.binOf = function (e) {
    for (var i = 0; i < BINS.length; i++) if (BINS[i].re.test(e.title || '')) return BINS[i];
    return null;
  };
  function isBinDay(now) { return now.getDay() === 3; } // Wednesday, the night before pickup
  // Tomorrow's bins, from reminders on Wednesday or pickup events on Thursday. Empty on other days.
  App.binsTomorrow = function () {
    var now = App.now();
    if (!isBinDay(now)) return [];
    var s = App.dayStart(now), e = App.addDays(s, 2), found = {};
    App.events().forEach(function (ev) {
      var b = ev.start < e && ev.end > s && App.binOf(ev);
      if (b) found[b.key] = b;
    });
    return BINS.filter(function (b) { return found[b.key]; });
  };
  App.isBinReminder = function (e) { return isBinDay(App.now()) && !!App.binOf(e); };

  App.nextEvent = function () {
    var now = App.now();
    var list = App.timedOn(now).filter(function (e) { return e.start > now && !App.isBinReminder(e); });
    list.sort(function (a, b) { return App.leaveBy(a) - App.leaveBy(b); });
    return list[0] || null;
  };
  App.findEvent = function (id) {
    return App.events().filter(function (e) { return e.id === id; })[0];
  };

  // ------------------------------------------------------------ weather helpers
  // D.weather comes from js/weather.js (Open-Meteo). Until the first fetch lands it is null, and
  // weatherNow() returns a placeholder the views can draw without special cases.
  var WX_LABELS = { sun: 'Sunny', moon: 'Clear', partly: 'Partly cloudy', cloud: 'Overcast', fog: 'Fog', rain: 'Rain', snow: 'Snow', storm: 'Thunderstorms' };
  function upcoming() {
    var W = D.weather, now = App.now(), hr = new Date(now); hr.setMinutes(0, 0, 0);
    return W ? W.hours.filter(function (h) { return h.time >= hr; }) : [];
  }
  App.weatherNow = function () {
    var W = D.weather;
    if (!W) return { ready: false, temp: '–', cond: 'cloud', label: 'Weather', hi: '–', lo: '–', feels: null, summary: 'Getting the forecast', advice: 'One moment' };
    var next = upcoming().slice(0, 12), now = App.now();
    var wetIdx = -1;
    for (var i = 0; i < next.length; i++) if (next[i].p >= 50 && (next[i].c === 'rain' || next[i].c === 'snow' || next[i].c === 'storm')) { wetIdx = i; break; }
    var summary, advice, t = W.now.t;
    if (wetIdx > -1) {
      var kind = next[wetIdx].c === 'snow' ? 'Snow' : next[wetIdx].c === 'storm' ? 'Storms' : 'Rain';
      if (wetIdx === 0) {
        var stop = 0; while (stop < next.length && next[stop].p >= 50) stop++;
        summary = kind + (stop < next.length ? ' until ' + App.fmt.hour(next[stop].time) : ' for a while');
      } else summary = kind + ' from ' + App.fmt.hour(next[wetIdx].time);
      advice = kind === 'Snow' ? 'Boots and mitts' : 'Grab an umbrella';
    } else {
      summary = 'Dry for the next ' + next.length + ' hours';
      advice = t <= -10 ? 'Bundle up, it’s bitter' : t <= 0 ? 'Hat and gloves' : t < 10 ? 'Jacket weather' : t < 18 ? 'Light layers' : 'T-shirt weather';
    }
    var age = (now - W.fetched) / 60000;
    return {
      ready: true, temp: W.now.t, cond: W.now.c, label: WX_LABELS[W.now.c] || '', hi: W.hi, lo: W.lo, feels: W.now.feels,
      summary: summary, advice: advice, stale: age > 90 ? 'as of ' + App.fmt.time(new Date(W.fetched)) : ''
    };
  };
  // Sunrise, sunset and how much daylight today has gained or lost since yesterday.
  App.sunToday = function (ahead) {
    var W = D.weather, d = W && W.days && (W.days[ahead || 0] || W.days[0]);
    if (!d || !d.sunset) return null;
    var light = d.light != null ? Math.round(d.light / 60) : null;
    var delta = d.light != null && d.lightBefore != null ? (d.light - d.lightBefore) / 60 : null;
    return {
      sunrise: d.sunrise, sunset: d.sunset,
      daylight: light != null ? Math.floor(light / 60) + ' h ' + (light % 60) + ' min' : '',
      // Rounded to whole minutes; under 30 seconds reads as "about the same".
      change: delta == null ? '' : Math.abs(delta) < 0.5 ? 'about the same as yesterday'
        : Math.round(Math.abs(delta)) + ' min ' + (delta > 0 ? 'more' : 'less') + ' than yesterday',
      gaining: delta != null && delta >= 0.5
    };
  };
  // UV: today's peak, and its level on the usual scale.
  App.uvToday = function () {
    var W = D.weather, d = W && W.days && W.days[0];
    if (!d || d.uv == null) return null;
    var v = Math.round(d.uv);
    var level = v <= 2 ? 'Low' : v <= 5 ? 'Moderate' : v <= 7 ? 'High' : v <= 10 ? 'Very high' : 'Extreme';
    return { max: v, level: level, alert: v >= 6, advice: v >= 6 ? 'Sunscreen and a hat' : v >= 3 ? 'Sunscreen if you’re out long' : '' };
  };
  // Air quality now (US AQI), with its category; alert from "unhealthy for sensitive groups" up.
  App.airNow = function () {
    var A = D.air;
    if (!A || A.aqi == null) return null;
    var v = Math.round(A.aqi);
    var level = v <= 50 ? 'Good' : v <= 100 ? 'Moderate' : v <= 150 ? 'Unhealthy for some' : v <= 200 ? 'Unhealthy' : v <= 300 ? 'Very unhealthy' : 'Hazardous';
    return { aqi: v, level: level, pm25: A.pm25 != null ? Math.round(A.pm25) : null, peak: A.peak, alert: v > 100 };
  };
  App.hourly = function (count) {
    return upcoming().slice(0, count).map(function (h, i) {
      var x = h.time.getHours();
      return { h: x, t: h.t, c: h.c, p: h.p, label: i === 0 ? 'Now' : ((x % 12 || 12) + (x >= 12 ? 'p' : 'a')) };
    });
  };

  // ------------------------------------------------------------ router
  App.register = function (name, view) { App.views[name] = view; };
  // Views are built once and kept laid out (hidden with content-visibility), so switching tabs
  // only has to paint. A view is rebuilt when its data changed ('data'/'time' events) or, for
  // time-sensitive views (minutely: true), when the minute has rolled over since it was built.
  function minuteKey() { return Math.floor(App.now().getTime() / 60000); }
  function build(name, opts) {
    var view = App.views[name];
    view.show($('#view-' + name), opts || {});
    view._built = true; view._dirty = false; view._min = minuteKey();
  }
  App.go = function (name, opts) {
    opts = opts || {};
    if (!App.views[name]) name = 'home';
    if (App.current && App.current !== name && App.views[App.current].hide) App.views[App.current].hide();
    App.$$('.view').forEach(function (v) { v.classList.toggle('is-active', v.dataset.view === name); });
    App.$$('.rail-item').forEach(function (b) { b.classList.toggle('is-active', b.dataset.go === name); });
    App.current = name;
    var view = App.views[name];
    if (!view._built || view._dirty || opts.rerender || (view.minutely && view._min !== minuteKey())) build(name, opts);
    else if (view.resume) view.resume($('#view-' + name));
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  };
  // Build a hidden view and lay it out now (cached by content-visibility; no paint happens).
  function prebuild(name) {
    var el = $('#view-' + name), view = App.views[name];
    build(name);
    if (view.hide) view.hide();
    el.classList.add('is-warming');
    el.offsetHeight;
    el.classList.remove('is-warming');
  }
  // Pre-build (startup) and re-build (after data changes) hidden views in the background, one per
  // slot, so navigating to them never pays the rebuild cost.
  var refreshTimer = null;
  function refreshStale(delay) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function next() {
      var name = Object.keys(App.views).filter(function (k) {
        var v = App.views[k];
        return k !== App.current && (!v._built || v._dirty);
      })[0];
      if (!name) return;
      prebuild(name);
      refreshTimer = setTimeout(next, 400);
    }, delay);
  }
  function markStale() {
    Object.keys(App.views).forEach(function (k) { if (k !== App.current) App.views[k]._dirty = true; });
    refreshStale(1500);
  }
  App.on('data', markStale);
  App.on('time', markStale);
  App.rerender = function () {
    if (App.current) App.views[App.current].show($('#view-' + App.current), { rerender: true });
  };

  // ------------------------------------------------------------ toasts (single, with undo)
  var toastTimer;
  App.toast = function (html, opts) {
    opts = opts || {};
    var box = $('#toasts');
    box.innerHTML = '';
    clearTimeout(toastTimer);
    var ms = opts.ms || 5000;
    var t = document.createElement('div');
    t.className = 'toast' + (opts.tone ? ' toast--' + opts.tone : '');
    t.style.setProperty('--ms', ms + 'ms');
    t.innerHTML = (opts.icon ? App.icon(opts.icon, 26) : '') + '<span class="toast-msg">' + html + '</span>' +
      (opts.undo ? '<button class="toast-undo">' + App.icon('undo', 22) + 'Undo</button>' : '');
    box.appendChild(t);
    t.classList.add('is-in');
    function kill() { t.remove(); }
    toastTimer = setTimeout(kill, ms);
    if (opts.undo) t.querySelector('.toast-undo').addEventListener('click', function () { clearTimeout(toastTimer); opts.undo(); kill(); });
  };

  // ------------------------------------------------------------ sheets (modal cards)
  App.sheet = function (html, opts) {
    opts = opts || {};
    var layer = $('#sheetLayer');
    layer.innerHTML = '<div class="sheet-scrim"></div><div class="sheet ' + (opts.cls || '') + '">' +
      '<button class="sheet-x" data-close aria-label="Close">' + App.icon('x', 28) + '</button>' + html + '</div>';
    layer.classList.add('is-open');
    function close() {
      if (!layer.classList.contains('is-open')) return;
      layer.classList.remove('is-open');
      if (opts.onClose) opts.onClose();
      layer.innerHTML = '';
    }
    App.closeSheet = close;
    layer.querySelector('.sheet-scrim').addEventListener('click', close);
    App.$$('[data-close]', layer).forEach(function (b) { b.addEventListener('click', close); });
    if (opts.onMount) opts.onMount(layer.querySelector('.sheet'), close);
    return close;
  };
  App.closeSheet = function () {};

  // Stage-local coordinates for an element's center (stage may be scaled on desktop)
  App.centerOf = function (el) {
    var stage = $('#stage').getBoundingClientRect(), r = el.getBoundingClientRect(), k = stage.height / 800;
    return { x: (r.left + r.width / 2 - stage.left) / k, y: (r.top + r.height / 2 - stage.top) / k };
  };

  // ------------------------------------------------------------ press-and-hold
  App.hold = function (el, ms, cb) {
    var t = null;
    el.style.setProperty('--hold', ms + 'ms');
    el.addEventListener('pointerdown', function () {
      if (cb.enabled && !cb.enabled()) return;
      el.classList.add('is-holding');
      t = setTimeout(function () { t = null; el.classList.remove('is-holding'); cb.done(); }, ms);
    });
    function cancel(e) {
      if (!t) return;
      clearTimeout(t); t = null;
      el.classList.remove('is-holding');
      if (cb.cancel && e.type === 'pointerup') cb.cancel();
    }
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointerleave', cancel);
    el.addEventListener('pointercancel', cancel);
  };

  // ------------------------------------------------------------ modes: day / ambient / night
  App.setMode = function (m) {
    var stage = $('#stage');
    App.mode = m;
    stage.dataset.mode = m;
    App.emit('mode', m);
  };

  // ------------------------------------------------------------ idle
  App.idle = { home: 60, ambient: 120 };
  var idleSec = 0, wasNight = null;
  function onIdleTick() {
    idleSec++;
    var blocked = $('#takeover').classList.contains('is-open');
    if (App.mode === 'nightdash' && idleSec >= 20) { App.setMode('night'); return; }
    // On schedule: the idle screen turns into the night clock at bedtime, and back at wake-up.
    // (In use, the dashboard is left alone; it goes to the night clock once idle, below.)
    var night = App.isNight(), turned = wasNight !== null && night !== wasNight;
    wasNight = night;
    if (turned && night && App.mode === 'ambient') { App.setMode('night'); return; }
    if (turned && !night && (App.mode === 'night' || App.mode === 'nightdash')) { App.setMode('ambient'); return; }
    if (App.mode !== 'day' || blocked) return;
    if (idleSec === App.idle.home && App.current !== 'home') { App.closeSheet(); App.go('home'); }
    if (idleSec >= App.idle.ambient) {
      App.closeSheet();
      App.go('home');
      App.setMode(App.isNight() ? 'night' : 'ambient');
    }
  }
  App.resetIdle = function () { idleSec = 0; };

  // ------------------------------------------------------------ stage scaling
  // Designed at 1280×800. Screens wider than 16:10 (e.g. 1920×1080 frames) widen the stage to their
  // aspect instead of pillarboxing; narrower screens letterbox as before.
  var STAGE_H = 800, STAGE_MIN_W = 1280;
  function fit() {
    var stage = $('#stage');
    var w = Math.max(STAGE_MIN_W, Math.round(STAGE_H * window.innerWidth / window.innerHeight));
    stage.style.setProperty('--stage-w', w + 'px');
    var s = Math.min(window.innerWidth / w, window.innerHeight / STAGE_H);
    stage.style.transform = Math.abs(s - 1) < 0.01 ? '' : 'scale(' + s + ')';
  }

  // ------------------------------------------------------------ clock tick
  var lastMin = -1;
  function tick() {
    var n = App.now();
    App.emit('second', n);
    if (n.getMinutes() !== lastMin) {
      lastMin = n.getMinutes();
      $('#railClock').innerHTML = '<b>' + App.fmt.time(n, false) + '</b><span>' + App.fmt.ampm(n) + '</span>';
      App.emit('minute', n);
    }
    onIdleTick();
    // Reload once a day at 3:30 AM to clear slow leaks (the frame runs for weeks unattended).
    if (n.getHours() === 3 && n.getMinutes() === 30 && Date.now() - bootedAt > 36e5) location.reload();
  }
  var bootedAt = Date.now();

  // ------------------------------------------------------------ boot
  // Called by js/config.js once the family config has loaded.
  App.start = function () {
    fit();
    window.addEventListener('resize', fit);
    // Switch tabs the instant a finger lands (pointerdown), not on release. Keyboard "clicks"
    // (detail === 0) still work.
    $('#rail').addEventListener('pointerdown', function (e) {
      var b = e.target.closest('[data-go]');
      if (b && e.button === 0) App.go(b.dataset.go);
    });
    $('#rail').addEventListener('click', function (e) {
      var b = e.target.closest('[data-go]');
      if (b && e.detail === 0) App.go(b.dataset.go);
    });
    document.addEventListener('pointerdown', App.resetIdle, true);
    window.addEventListener('hashchange', function () { App.go(location.hash.slice(1)); });
    App.go(location.hash.slice(1) || 'home');
    tick();
    setInterval(tick, 1000);
    App.emit('ready');
    refreshStale(1500);
  };
})();
