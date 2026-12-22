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
    // Evenings with a dinner hero: the next event is listed here instead, and tomorrow has its own card.
    var evening = phase() === 'evening', inHero = evening && App.dinnerOn(App.dayStart(now)) ? null : next;
    var list = App.timedOn(now).filter(function (e) { return e.end > now && e !== inHero && keep(e); });
    var head = evening ? 'Tonight' : 'Later today', day = now;
    if (!list.length && !next && !evening) { day = App.addDays(App.dayStart(now), 1); list = App.timedOn(day).filter(keep); head = 'Tomorrow'; }
    // The TTC and commute cards sit under the agenda, except in the morning (they're in the side column).
    var under = phase() === 'morning' ? 0 : (App.transitNow().length ? 1 : 0) + (App.commutes().length ? 1 : 0);
    var rows = Math.max(1, AGENDA_ROWS - (bins.length ? 1 : 0) - under);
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
  function transit(stopsOnly) {
    var stops = App.transitNow(), go = stopsOnly ? '' : commutes();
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

  // ------------------------------------------------------------ time of day
  // Morning (5–10 AM): getting out the door. Evening (from 4 PM): dinner and tomorrow.
  // The rest of the day: what's next, and the meals.
  function phase() {
    var h = App.now().getHours();
    return h >= 5 && h < 10 ? 'morning' : h >= 16 || h < 5 ? 'evening' : 'day';
  }

  // Morning side column: when everyone leaves, the streetcars, and what today's weather means.
  function outTheDoor() {
    var go = commutes(), stops = transit(true);
    var W = D.weather, day = W && W.days && W.days[0], uv = App.uvToday();
    var today = App.dayStart(App.now()), dn = App.dinnerOn(today), warn = App.fridgeWarning(dn);
    var facts = [];
    if (day) facts.push('<span>' + App.icon(day.c, 26) + '<b class="num">' + day.hi + '° / ' + day.lo + '°</b></span>');
    if (day && day.p >= 30) facts.push('<span>' + App.icon('drop', 22) + '<b>' + day.p + '%</b> ' + (day.snow >= 0.5 ? 'snow' : 'rain') + '</span>');
    if (uv && uv.max >= 3) facts.push('<span>' + App.icon('sun', 22) + '<b>UV ' + uv.max + '</b></span>');
    return '<div class="label">' + App.icon('door', 18) + 'Out the door</div>' +
      (go ? go : '<div class="h-free serif"><i>' + (App.dayOff(today) ? 'No commutes today · ' + App.esc(App.dayOff(today)) : 'No commutes this morning') + '</i></div>') +
      stops +
      (facts.length ? '<div class="h-out-wx" data-go="weather"><small>Today</small><div class="h-out-facts">' + facts.join('') + '</div></div>' : '') +
      (dn ? '<button class="h-out-meal' + (warn ? ' is-warn' : '') + '" data-meal-day="' + (+today) + '">' + App.icon('utensils', 20) +
        '<span><b>Tonight:</b> ' + App.esc(dn.name) + (warn ? '<small>' + App.esc(warn) + '</small>' : '') + '</span></button>' : '');
  }

  // Evening main column: tonight's dinner, big. Falls back to the next event when there's none.
  function dinnerHero() {
    var today = App.dayStart(App.now()), dn = App.dinnerOn(today);
    if (!dn) return hero();
    var r = dn.recipe, warn = App.fridgeWarning(dn);
    var line = warn || dn.notes || (r && r.reheat) || (r ? 'Tap for the recipe' : '');
    return '<button class="h-hero h-hero--dinner' + (warn ? ' is-warn' : '') + '" data-meal-day="' + (+today) + '">' +
      '<div class="h-hero-main"><div class="label label--light">' + App.icon('utensils', 18) + 'Tonight’s dinner</div>' +
      '<div class="h-hero-title serif">' + App.esc(dn.name) + '</div>' +
      (line ? '<div class="h-hero-meta">' + App.esc(line) + '</div>' : '') +
      (r && r.totalMinutes && !r.reheat ? '<div class="h-hero-foot"><span class="pill">' + App.icon('clock', 20) + App.fmt.mins(r.totalMinutes) + ' to make</span></div>' : '') +
      '</div></button>';
  }

  // Tomorrow morning's leave times (typical traffic), for getting ready the night before.
  function leaving(day) {
    var list = App.commutesOn ? App.commutesOn(day) : [];
    var off = D.commutes.length && day.getDay() > 0 && day.getDay() < 6 && App.dayOff(day);
    if (off) return '<div class="h-tm-go is-off">' + App.icon('door', 20) + '<small>No commute</small><span>' + App.esc(off) + '</span></div>';
    if (!list.length) return '';
    return '<div class="h-tm-go">' + App.icon('door', 20) + '<small>Leaving</small>' + list.map(function (p) {
      return '<span><b>' + App.esc(p.name) + '</b> ' + App.fmt.time(p.leave, false) + '</span>';
    }).join('') + '</div>';
  }

  // Evening side column: tomorrow at a glance.
  function tomorrowCard() {
    var day = App.addDays(App.dayStart(App.now()), 1);
    var W = D.weather, wd = W && W.days ? W.days.filter(function (d) { return App.sameDay(d.date, day); })[0] : null;
    var timed = App.timedOn(day).filter(function (e) { return !App.isBinReminder(e) && e.start >= day; });
    var ad = App.allDayOn(day), first = timed[0], rest = timed.slice(1, 4);
    var dn = App.dinnerOn(day), prep = App.prepOn(day);
    return '<div class="label">Tomorrow · ' + App.fmt.day(day) + '</div>' +
      (wd ? '<div class="h-tm-wx" data-go="weather">' + App.icon(wd.c, 34) + '<b class="num">' + wd.hi + '° / ' + wd.lo + '°</b>' +
        '<span>' + (wd.p >= 30 ? wd.p + '% ' + (wd.snow >= 0.5 ? 'snow' : 'rain') : 'Dry') + (wd.sunrise ? ' · sunrise ' + App.fmt.time(wd.sunrise) : '') + '</span></div>' : '') +
      (ad.length ? '<div class="h-allday">' + ad.slice(0, 2).map(function (e) {
        return '<button class="h-sum-chip" data-ev="' + e.id + '">' + App.esc(e.title) + '</button>';
      }).join('') + (ad.length > 2 ? '<small>+' + (ad.length - 2) + '</small>' : '') + '</div>' : '') +
      (first ? '<button class="h-tm-first" style="' + App.calStyle() + '" data-ev="' + first.id + '"><small>First up</small>' +
        '<span class="num">' + App.fmt.time(first.start, false) + '<i>' + App.fmt.ampm(first.start) + '</i></span>' +
        '<b class="serif">' + App.esc(first.title) + '</b></button>'
        : '<div class="h-tm-none serif"><i>Nothing on the calendar</i></div>') +
      (rest.length ? '<div class="h-tm-rest">' + rest.map(function (e) {
        return '<button data-ev="' + e.id + '"><span class="num">' + App.fmt.time(e.start) + '</span><b>' + App.esc(e.title) + '</b></button>';
      }).join('') + (timed.length > 4 ? '<button data-day="' + (+day) + '"><span></span><b>+' + (timed.length - 4) + ' more</b></button>' : '') + '</div>' : '') +
      leaving(day) +
      '<button class="h-tm-meal" data-meal-day="' + (+day) + '">' + App.icon('utensils', 20) +
        '<span>' + (dn ? '<b>Dinner:</b> ' + App.esc(dn.name) : '<i class="serif">' + (App.planned(day) ? 'No dinner planned' : 'No meal plan yet') + '</i>') +
        (prep ? ' · <b>prep session</b>' : '') + '</span></button>';
  }

  var BUILT = '';
  function paint() {
    var el = V.el, ph = phase();
    if (BUILT !== ph) {
      // Same grid, different blocks per time of day.
      var side = ph === 'morning' ? '<div class="h-out card"></div>'
        : ph === 'evening' ? '<div class="h-tm card"></div>'
          : '<div class="h-meals card"></div><div class="h-week card"></div>';
      el.firstChild.className = 'home home--' + ph;
      el.firstChild.innerHTML =
        '<div class="h-clock" data-go="calendar"></div>' +
        '<div class="h-weather"></div>' +
        '<div class="h-main"><div class="h-hero-slot"></div><div class="h-agenda"></div><div class="h-ttc-slot"></div></div>' +
        '<div class="h-side">' + side + '</div>';
      BUILT = ph;
    }
    var q = function (s) { return el.querySelector(s); };
    q('.h-clock').innerHTML = clock();
    q('.h-weather').innerHTML = weather();
    q('.h-hero-slot').innerHTML = ph === 'evening' ? dinnerHero() : hero();
    q('.h-agenda').innerHTML = agenda();
    q('.h-ttc-slot').innerHTML = ph === 'morning' ? '' : transit();
    if (ph === 'morning') q('.h-out').innerHTML = outTheDoor();
    else if (ph === 'evening') q('.h-tm').innerHTML = tomorrowCard();
    else { q('.h-meals').innerHTML = meals(); q('.h-week').innerHTML = comingUp(); }
  }
  App.homePhase = phase;

  App.register('home', {
    show: function (el) {
      V.el = el;
      if (!el.firstChild) {
        el.innerHTML = '<div class="home"></div>';
        BUILT = '';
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
  // The whole page is small: repaint it every minute and whenever any of its data changes
  // (that also switches the layout at 5 AM, 10 AM and 4 PM).
  function repaint() { if (V.el && V.el.firstChild) paint(); }
  ['minute', 'weather', 'data', 'commute', 'transit', 'meals'].forEach(function (ev) { App.on(ev, repaint); });
})();
