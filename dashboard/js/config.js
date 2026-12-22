// Loads the household config (public/family.json, falling back to family.example.json), turns it
// into the shapes the views use, then starts the app and the live calendar.
(function () {
  'use strict';
  var D = window.DATA;
  var DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var REPEAT_BACK = 21, REPEAT_AHEAD = 70; // days of weekly events to generate around today

  function hexRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var v = parseInt(h, 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function inkFor(rgb) {
    var l = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    return l > 0.62 ? '#111111' : '#FFFFFF';
  }
  function parseDay(s) {
    var a = String(s).split('-');
    return new Date(+a[0], +a[1] - 1, +a[2]);
  }
  function at(day, hm) {
    var p = String(hm || '00:00').split(':'), d = new Date(day);
    d.setHours(+p[0], +(p[1] || 0), 0, 0);
    return d;
  }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }

  // One hand-typed entry → one event on `day`.
  function make(e, day) {
    var ev = { id: D._eid(), title: e.title || 'Untitled' };
    if (e.where) ev.loc = e.where;
    if (e.notes) ev.notes = e.notes;
    if (e.travel) ev.travel = +e.travel;
    if (e.allDay || !e.start) {
      ev.allDay = true;
      ev.start = at(day, '00:00');
      var last = e.endDate && !e.repeat ? parseDay(e.endDate) : day;
      ev.end = addDays(at(last, '00:00'), 1);
    } else {
      ev.start = at(day, e.start);
      ev.end = e.end ? at(day, e.end) : new Date(+ev.start + 60 * 60000);
      if (ev.end <= ev.start) ev.end = new Date(+ev.start + 60 * 60000);
    }
    return ev;
  }

  function events(list) {
    var out = [], today = new Date(); today.setHours(0, 0, 0, 0);
    (list || []).forEach(function (e) {
      if (e.repeat === 'weekly') {
        var days = (e.days || []).map(function (d) { return DOW.indexOf(String(d).slice(0, 3).toLowerCase()); });
        var from = e.from ? parseDay(e.from) : null, until = e.until ? parseDay(e.until) : null;
        for (var i = -REPEAT_BACK; i <= REPEAT_AHEAD; i++) {
          var day = addDays(today, i);
          if (days.indexOf(day.getDay()) < 0) continue;
          if ((from && day < from) || (until && day > until)) continue;
          out.push(make(e, day));
        }
      } else if (e.date) {
        out.push(make(e, parseDay(e.date)));
      }
    });
    return out;
  }

  // ------------------------------------------------------------ live calendar (Cloudflare Worker)
  // The Worker answers ./calendar with the events from your calendar. Where there is no Worker
  // (the dev server, or the copy bundled in the kiosk) the request fails and only family.json's
  // own events show.
  var CAL_KEY = 'hq-calendar', CAL_EVERY = 10 * 60000, CAL_MAX_AGE = 3 * 864e5;
  var typedEvents = [], calTimer = null, calFailures = 0;

  function liveEvent(e) {
    var ev = { id: D._eid(), title: e.title || 'Busy' };
    if (e.where) ev.loc = e.where;
    if (e.notes) ev.notes = e.notes;
    if (e.allDay) { ev.allDay = true; ev.start = parseDay(e.start); ev.end = parseDay(e.end); }
    else { ev.start = new Date(e.start); ev.end = new Date(e.end); }
    return ev;
  }
  function setLive(data, fetched) {
    D.events = typedEvents.concat((data.events || []).map(liveEvent));
    App.calendar = { updated: fetched, error: data.error || null };
  }
  function redraw() {
    App.emit('data');
    if (App.current && App.current !== 'home') App.rerender();
  }
  function refreshCalendar() {
    clearTimeout(calTimer);
    fetch('calendar', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        // A feed error comes with no events: keep showing the last good copy instead.
        if (data.error && App.calendar) { App.calendar.error = data.error; throw new Error(data.error); }
        var t = Date.now();
        setLive(data, t);
        calFailures = 0;
        try { localStorage.setItem(CAL_KEY, JSON.stringify({ t: t, data: data })); } catch (e) { /* ignore */ }
        redraw();
        calTimer = setTimeout(refreshCalendar, CAL_EVERY);
      })
      .catch(function () {
        // Retry soon (Wi-Fi is often late at boot), backing off to 10 min.
        calFailures++;
        calTimer = setTimeout(refreshCalendar, Math.min(CAL_EVERY, 15000 * Math.pow(2, calFailures - 1)));
      });
  }

  function apply(cfg) {
    cfg = cfg || {};
    if (cfg.location) D.location = Object.assign({}, D.location, cfg.location);
    if (cfg.night) App.setNight(cfg.night);
    if (cfg.routines && cfg.routines.morning && cfg.routines.evening) {
      var steps = function (l) { return l.filter(function (s) { return s && s.label; }).slice(0, 6); };
      D.routines = { name: cfg.routines.name || '', morning: steps(cfg.routines.morning), evening: steps(cfg.routines.evening) };
    }
    D.commutes = (cfg.commutes || []).filter(function (c) { return c && c.name && c.arrive && c.legs; });
    // No commutes on these dates (YYYY-MM-DD), besides holidays and "closed" days (js/holidays.js).
    D.daysOff = [].concat(cfg.daysOff || []).filter(function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); });
    D.holidayOptions = { civic: cfg.civicHoliday !== false };
    D.transitStops = (cfg.transit || []).filter(function (s) { return s && s.route && s.stop; })
      .map(function (s) { return { route: String(s.route), stop: String(s.stop), name: s.name, toward: s.toward }; });
    if (cfg.calendarColor) {
      var rgb = hexRgb(cfg.calendarColor);
      D.cal = { color: cfg.calendarColor, rgb: rgb.join(' '), ink: inkFor(rgb) };
    }
    // The theme may have its own calendar colour; family.json's is Paper's (js/theme.js).
    D.calBase = D.cal;
    if (App.applyTheme) App.applyTheme();
    typedEvents = events(cfg.events);
    D.events = typedEvents.slice();
    // Show the last calendar we fetched straight away (e.g. after a reboot, before Wi-Fi is up).
    try {
      var c = JSON.parse(localStorage.getItem(CAL_KEY) || 'null');
      if (c && Date.now() - c.t < CAL_MAX_AGE) setLive(c.data, c.t);
    } catch (e) { /* ignore a bad cache */ }
  }

  function load(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
      return r.json();
    });
  }

  // Relative URLs: the page may live at /, at the Worker's /<key>/, or inside the kiosk.
  var source = 'family.json';
  load(source)
    .catch(function () { source = 'family.example.json'; return load(source); })
    .then(function (cfg) { apply(cfg); App.configSource = source; })
    .catch(function (err) {
      apply({});
      App.configError = String(err && err.message || err);
    })
    .then(function () {
      App.start();
      refreshCalendar();
      if (App.configError) App.toast('Couldn’t read <b>family.json</b> · ' + App.esc(App.configError), { tone: 'error', ms: 15000 });
      else if (source !== 'family.json') App.toast('Showing the <b>example</b> setup · copy family.example.json to family.json', { ms: 8000, icon: 'bolt' });
    });
  // Back from sleep or another app: fetch at once if the calendar is older than the interval.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && (!App.calendar || Date.now() - App.calendar.updated > CAL_EVERY)) refreshCalendar();
  });
})();
