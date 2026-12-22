// Home / Today: the glanceable overview. Never scrolls.
(function () {
  'use strict';
  var D = window.DATA, V = {};

  function clock() {
    var n = App.now();
    return '<div class="h-time num">' + App.fmt.time(n, false) + '<span class="h-ampm">' + App.fmt.ampm(n) + '</span></div>' +
      '<div class="h-date"><b>' + App.fmt.day(n) + '</b> ' + App.fmt.month(n) + ' ' + n.getDate() + '</div>' +
      allDay(n);
  }

  // Today's all-day events, one line under the date. Tapping one opens it.
  function allDay(n) {
    var ad = App.allDayOn(n);
    if (!ad.length) return '';
    return '<div class="h-allday">' + ad.slice(0, 2).map(function (e) {
      return '<button class="h-sum-chip" data-ev="' + e.id + '">' + App.esc(e.title) + '</button>';
    }).join('') + (ad.length > 2 ? '<small>+' + (ad.length - 2) + '</small>' : '') + '</div>';
  }

  // Right of the temperature: sunset and daylight, then UV and air quality (highlighted when high).
  function extras() {
    var sun = App.sunToday(), uv = App.uvToday(), air = App.airNow(), now = App.now();
    var sunLine = '';
    if (sun) {
      // Before sunrise: this morning's. After sunset: tomorrow's (a minute or so later, close enough).
      var rise = now < sun.sunrise ? sun.sunrise : now > sun.sunset ? App.sunToday(1).sunrise : null;
      sunLine = '<span>' + App.icon(rise ? 'sunrise' : 'sunset', 18) + (rise ? 'Sunrise ' + App.fmt.time(rise) : 'Sunset ' + App.fmt.time(sun.sunset)) +
        (sun.change ? '<small> · ' + sun.change + '</small>' : '') + '</span>';
    }
    var chips = [
      uv ? '<b class="h-wx-chip' + (uv.alert ? ' is-alert' : '') + '">UV ' + uv.max + ' · ' + uv.level + '</b>' : '',
      air ? '<b class="h-wx-chip' + (air.alert ? ' is-alert' : '') + '">Air ' + air.aqi + ' · ' + air.level + '</b>' : ''
    ].join('');
    if (!sunLine && !chips) return '';
    return '<span class="h-wx-extra">' + sunLine + (chips ? '<span class="h-wx-chips">' + chips + '</span>' : '') + '</span>';
  }

  function weather() {
    var w = App.weatherNow();
    var hours = App.hourly(12);
    var tmin = Math.min.apply(null, hours.map(function (h) { return h.t; }));
    var tmax = Math.max.apply(null, hours.map(function (h) { return h.t; }));
    return '<div class="h-wx-top" data-go="weather">' +
      '<span class="h-wx-icon">' + App.icon(w.cond, 60) + '</span>' +
      '<span class="h-wx-temp num">' + w.temp + '°</span>' +
      '<span class="h-wx-meta"><b>' + App.esc(D.location.name || '') + ' · ' + w.label + '</b><span>H ' + w.hi + '°  L ' + w.lo + '°' +
      (w.feels != null && w.feels !== w.temp ? '  Feels ' + w.feels + '°' : '') + '</span></span>' +
      extras() +
      '</div>' +
      '<div class="h-wx-say"><b>' + w.summary + '.</b> ' + w.advice + '.' + (w.stale ? ' <small class="h-wx-stale">(' + w.stale + ')</small>' : '') + '</div>' +
      '<div class="h-wx-hours">' + hours.map(function (h) {
        var lift = tmax === tmin ? 0 : Math.round((h.t - tmin) / (tmax - tmin) * 8);
        return '<div class="h-hr' + (h.p >= 50 ? ' is-wet' : '') + '"><span class="h-hr-l">' + h.label + '</span>' +
          '<span class="h-hr-i" style="transform:translateY(' + -lift + 'px)">' + App.icon(h.c, 22) + '</span><b>' + h.t + '°</b>' +
          '<span class="h-hr-p">' + (h.p >= 30 ? h.p + '%' : '') + '</span></div>';
      }).join('') + '</div>';
  }

  function hero() {
    var e = App.nextEvent(), now = App.now();
    if (!e) {
      // Tomorrow's events are listed in the agenda underneath.
      return '<div class="h-hero h-hero--empty" data-go="calendar">' +
        '<div class="label label--light">Rest of today</div>' +
        '<div class="h-hero-title serif">Nothing else scheduled.<br><i>Enjoy the quiet.</i></div>' +
        '</div>';
    }
    var mins = (e.start - now) / 60000;
    var leave = (App.leaveBy(e) - now) / 60000;
    var big = mins < 100
      ? '<div class="h-hero-count num">' + Math.round(mins) + '<small>min</small></div>'
      : '<div class="h-hero-count num">' + App.fmt.time(e.start, false) + '<small>' + App.fmt.ampm(e.start) + '</small></div>';
    var leavePill = '';
    if (e.travel) {
      leavePill = leave <= 0
        ? '<span class="pill pill--alert"><i class="pulse"></i>Leave now</span>'
        : '<span class="pill' + (leave <= 15 ? ' pill--soon' : '') + '">' + App.icon('car', 20) + 'Leave in ' + App.fmt.mins(leave) + '</span>';
    }
    return '<button class="h-hero" style="' + App.calStyle() + '" data-ev="' + e.id + '">' +
      '<div class="h-hero-main">' +
      '  <div class="label label--on">Next up</div>' +
      '  <div class="h-hero-title serif">' + App.esc(e.title) + '</div>' +
      '  <div class="h-hero-meta">' + App.fmt.range(e.start, e.end) + (App.place(e) ? ' · ' + App.esc(App.place(e)) : '') + '</div>' +
      '  <div class="h-hero-foot">' + leavePill + '</div>' +
      '</div>' + big + '</button>';
  }

  // The rest of today as one list (what's on now, then what's after the hero's event). When the
  // day is done it shows tomorrow instead.
  var AGENDA_ROWS = 4;
  function agenda() {
    var now = App.now(), next = App.nextEvent(), bins = App.binsTomorrow();
    var keep = function (e) { return !App.isBinReminder(e); };
    var list = App.timedOn(now).filter(function (e) { return e.end > now && e !== next && keep(e); });
    var head = 'Later today', day = now;
    if (!list.length && !next) { day = App.addDays(App.dayStart(now), 1); list = App.timedOn(day).filter(keep); head = 'Tomorrow'; }
    var rows = Math.max(1, AGENDA_ROWS - (bins.length ? 1 : 0) - (App.transitNow().length ? 1 : 0) - (App.commutes().length ? 1 : 0));
    var shown = list.slice(0, rows), more = list.length - shown.length;
    return binBar(bins) + '<div class="label">' + head + '</div>' +
      (shown.length ? '<div class="h-ag-list" style="' + App.calStyle() + '">' + shown.map(function (e) {
        var cur = e.start <= now;
        return '<button class="h-ag' + (cur ? ' is-now' : '') + '" data-ev="' + e.id + '">' +
          '<span class="h-ag-t num">' + (cur ? 'Now' : App.fmt.time(e.start, false) + '<small>' + App.fmt.ampm(e.start) + '</small>') + '</span>' +
          '<span class="h-ag-n">' + App.esc(e.title) + '</span>' +
          '<span class="h-ag-m">' + (cur ? App.untilText(e) : App.fmt.mins((e.end - e.start) / 60000)) + (App.place(e) ? ' · ' + App.esc(App.place(e)) : '') + '</span>' +
          '</button>';
      }).join('') + '</div>' : '<div class="h-free serif"><i>Nothing else</i> on the calendar</div>') +
      (more > 0 ? '<button class="h-more" data-day="' + (+App.dayStart(day)) + '">+' + more + ' more</button>' : '');
  }

  // Weekday mornings: when each person has to leave, counting down.
  function commutes() {
    var list = App.commutes();
    if (!list.length) return '';
    return '<div class="h-go">' + list.map(function (p) {
      var m = Math.ceil(p.mins);
      var big = p.state === 'now' ? 'Leave now' : 'Leave in ' + App.fmt.mins(m);
      return '<div class="h-go-c is-' + p.state + '">' +
        '<span class="h-go-n"><b>' + App.esc(p.name) + '</b><small>' + App.fmt.time(p.leave, false) + '</small></span>' +
        '<span class="h-go-m"><b>' + big + '</b><small>' + App.esc(App.commuteDetail(p)) + '</small></span>' +
        '</div>';
    }).join('') + '</div>';
  }

  // Live streetcar times, one card per stop: route, direction, and the next three arrivals.
  function transit() {
    var stops = App.transitNow(), go = commutes();
    if (!stops.length) return go;
    return go + '<div class="h-ttc">' + stops.map(function (s) {
      var m = s.mins;
      return '<div class="h-ttc-s">' +
        '<b class="h-ttc-r num">' + App.esc(s.route) + '</b>' +
        '<span class="h-ttc-n"><b>' + App.esc(s.name) + '</b><small>' + App.esc(s.toward) + '</small></span>' +
        (m.length ? '<span class="h-ttc-t num"><b>' + (m[0] === 0 ? 'Due' : m[0] + '<i>min</i>') + '</b>' +
          // Small: the arrival times on the clock, the next one first.
          '<small>' + s.at.map(function (d) { return App.fmt.time(d, false); }).join(' · ') + '</small></span>'
          : '<span class="h-ttc-none">None due</span>') +
        '</div>';
    }).join('') + '</div>';
  }

  // Wednesdays: which bins go out tonight for Thursday's pickup.
  function binBar(bins) {
    if (!bins.length) return '';
    return '<div class="h-bins"><div class="h-bins-l"><b>Bins out tonight</b><span>Pickup tomorrow</span></div>' +
      bins.map(function (b) { return '<span class="h-bin h-bin--' + b.key + '">' + App.icon('bin', 22) + b.label + '</span>'; }).join('') +
      '</div>';
  }

  // Tonight's dinner, big, with how to reheat it. Today's prep session above it, if any.
  function meals() {
    var today = App.dayStart(App.now()), dn = App.dinnerOn(today), prep = App.prepOn(today);
    var r = dn && dn.recipe, warn = App.fridgeWarning(dn);
    var line = dn ? (warn || dn.notes || (r && r.reheat) || (r ? 'Tap for the recipe' : '')) : '';
    var prepBtn = '';
    if (prep) {
      var start = prep.start ? prep.start.split(':') : null, s = start ? new Date(today) : null;
      if (s) s.setHours(+start[0], +start[1], 0, 0);
      prepBtn = '<button class="h-prep" data-meal-day="' + (+today) + '" data-meal-type="prep">' + App.icon('clock', 20) +
        '<span><b>Prep session today</b>' + (s ? ' · ' + App.fmt.time(s) : '') + (prep.totalMinutes ? ' · ' + App.fmt.mins(prep.totalMinutes) : '') + '</span></button>';
    }
    return '<div class="label">' + App.icon('utensils', 18) + 'Tonight</div>' + prepBtn +
      (dn ? '<button class="h-dinner' + (warn ? ' is-warn' : '') + '" data-meal-day="' + (+today) + '">' +
        '<b class="serif">' + App.esc(dn.name) + '</b>' +
        (r && r.totalMinutes && !r.reheat ? '<small>' + App.fmt.mins(r.totalMinutes) + ' to make</small>' : '') +
        (line ? '<span>' + App.esc(line) + '</span>' : '') + '</button>'
        : '<div class="h-free serif"><i>' + (App.planned(today) ? 'No dinner planned' : 'No meal plan yet') + '</i></div>');
  }

  // The next three dinners.
  function comingUp() {
    var today = App.dayStart(App.now());
    return '<div class="label">Coming up</div><div class="h-soon">' + [1, 2, 3].map(function (i) {
      var d = App.addDays(today, i), dn = App.dinnerOn(d);
      return '<button class="h-soon-row" data-meal-day="' + (+d) + '">' +
        '<b>' + App.fmt.rel(d) + '</b><span>' + (dn ? App.esc(dn.name) : '<i class="serif">' + (App.planned(d) ? 'No dinner' : 'Not planned') + '</i>') + '</span>' +
        (App.prepOn(d) ? '<em>Prep</em>' : '') + '</button>';
    }).join('') + '</div>';
  }

  function paint() {
    var el = V.el;
    el.querySelector('.h-clock').innerHTML = clock();
    el.querySelector('.h-weather').innerHTML = weather();
    el.querySelector('.h-hero-slot').innerHTML = hero();
    el.querySelector('.h-agenda').innerHTML = agenda();
    el.querySelector('.h-ttc-slot').innerHTML = transit();
    el.querySelector('.h-meals').innerHTML = meals();
    el.querySelector('.h-week').innerHTML = comingUp();
  }

  App.register('home', {
    show: function (el) {
      V.el = el;
      if (!el.firstChild) {
        el.innerHTML = '<div class="home">' +
          '<div class="h-clock" data-go="calendar"></div>' +
          '<div class="h-weather"></div>' +
          '<div class="h-main"><div class="h-hero-slot"></div><div class="h-agenda"></div><div class="h-ttc-slot"></div></div>' +
          '<div class="h-side">' +
          '  <div class="h-meals card"></div>' +
          '  <div class="h-week card"></div>' +
          '</div></div>';
        el.addEventListener('click', function (e) {
          var ev = e.target.closest('[data-ev]');
          if (ev) { App.eventSheet(App.findEvent(ev.dataset.ev)); return; }
          var s = e.target.closest('[data-meal-day]');
          if (s) { App.go('meals', { rerender: true, day: +s.dataset.mealDay, type: s.dataset.mealType || 'dinner' }); return; }
          var d = e.target.closest('[data-day]');
          if (d) { App.go('calendar', { rerender: true, day: +d.dataset.day }); return; }
          var g = e.target.closest('[data-go]');
          if (g) App.go(g.dataset.go);
        });
      }
      paint();
    }
  });
  // Every minute: the clock, the next-up countdown and the agenda (events end and drop off).
  // Meals on the hour, weather whenever a new forecast arrives.
  App.on('minute', function (n) {
    if (!V.el || !V.el.firstChild) return;
    V.el.querySelector('.h-clock').innerHTML = clock();
    V.el.querySelector('.h-hero-slot').innerHTML = hero();
    V.el.querySelector('.h-agenda').innerHTML = agenda();
    V.el.querySelector('.h-ttc-slot').innerHTML = transit();
    if (n.getMinutes() === 0) {
      V.el.querySelector('.h-weather').innerHTML = weather();
      V.el.querySelector('.h-meals').innerHTML = meals();
      if (n.getHours() === 0) V.el.querySelector('.h-week').innerHTML = comingUp();
    }
  });
  App.on('weather', function () { if (V.el && V.el.firstChild) V.el.querySelector('.h-weather').innerHTML = weather(); });
  App.on('data', function () { if (App.current === 'home') paint(); });
  // New times: the cards, and the agenda (it shows one row fewer while the cards are up).
  App.on('commute', function () {
    if (!V.el || !V.el.firstChild) return;
    V.el.querySelector('.h-ttc-slot').innerHTML = transit();
    V.el.querySelector('.h-agenda').innerHTML = agenda();
  });
  App.on('transit', function () {
    if (!V.el || !V.el.firstChild) return;
    V.el.querySelector('.h-ttc-slot').innerHTML = transit();
    V.el.querySelector('.h-agenda').innerHTML = agenda();
  });
  App.on('meals', function () {
    if (!V.el || !V.el.firstChild) return;
    V.el.querySelector('.h-meals').innerHTML = meals();
    V.el.querySelector('.h-week').innerHTML = comingUp();
  });
})();
