// Ambient (idle: big clock, weather, what's next) and Night (dim red clock) overlays.
(function () {
  'use strict';
  var $ = App.$;
  var shiftTimer = null;

  function ambientInfo() {
    var n = App.now(), w = App.weatherNow(), next = App.nextEvent(), dn = App.dinnerOn(n);
    var meal = dn ? 'Dinner: <b>' + App.esc(dn.name) + '</b>' : '';
    var bins = App.binsTomorrow().map(function (b) { return b.label; });
    if (next && App.isBinReminder(next)) next = null;
    return '<div class="amb-clock"><div class="amb-time num">' + App.fmt.time(n, false) + '</div>' +
      '<div class="amb-date">' + App.fmt.day(n) + ', ' + App.fmt.month(n) + ' ' + n.getDate() + '</div></div>' +
      '<div class="amb-right">' +
      '<div class="amb-wx">' + App.icon(w.cond, 44) + '<span class="num">' + w.temp + '°</span><small>' + w.summary + '</small></div>' +
      (next ? '<div class="amb-next" style="' + App.calStyle() + '"><i></i>' + App.esc(next.title) + ' · ' + App.fmt.time(next.start) + '</div>' : '') +
      (bins.length ? '<div class="amb-next amb-meal">' + App.icon('bin', 22) + '<span>Bins out tonight: <b>' + bins.join(' + ') + '</b></span></div>' : '') +
      (meal ? '<div class="amb-next amb-meal">' + App.icon('utensils', 22) + '<span>' + meal + '</span></div>' : '') +
      transitLine() + commuteLine() +
      '</div>';
  }
  function commuteLine() {
    var list = App.commutes();
    if (!list.length) return '';
    return '<div class="amb-next amb-ttc">' + list.map(function (p) {
      return '<span>' + App.esc(p.name) + ' <b class="amb-go is-' + p.state + '">' + (p.state === 'now' ? 'Leave now' : 'leave ' + App.fmt.time(p.leave, false)) + '</b></span>';
    }).join('') + '</div>';
  }
  function transitLine() {
    var stops = App.transitNow().filter(function (s) { return s.mins.length; });
    if (!stops.length) return '';
    return '<div class="amb-next amb-ttc">' + stops.map(function (s) {
      return '<span><b>' + App.esc(s.route) + '</b>' + (s.mins[0] === 0 ? 'Due' : s.mins[0] + ' min') + '</span>';
    }).join('') + '</div>';
  }
  // Night: just the dim red clock. A tap shows a short summary of the next day; another tap (or
  // half a minute) goes back to the clock, and "Open dashboard" shows the dimmed dashboard.
  var summaryOpen = false, summaryTimer = null;
  function nextDay() {
    var n = App.now();
    // After midnight but before wake-up, "tomorrow" is the day that has just started.
    return App.addDays(App.dayStart(n), n.getHours() * 60 + n.getMinutes() < App.night.end ? 0 : 1);
  }
  function nightClock() {
    var n = App.now();
    return '<div class="nt-time num">' + App.fmt.time(n, false) + '</div>' +
      '<div class="nt-hint">Tap for tomorrow</div>';
  }
  function nightSummary() {
    var day = nextDay(), W = window.DATA.weather;
    var wd = W && W.days ? W.days.filter(function (d) { return App.sameDay(d.date, day); })[0] : null;
    var allDay = App.allDayOn(day).map(function (e) { return App.esc(e.title); });
    var timed = App.timedOn(day).filter(function (e) { return !App.isBinReminder(e) && e.start >= day; });
    var dn = App.dinnerOn(day), prep = App.prepOn(day);
    var rows = timed.slice(0, 5).map(function (e) {
      return '<li><span class="num">' + App.fmt.time(e.start) + '</span><b>' + App.esc(e.title) + '</b></li>';
    }).join('');
    if (timed.length > 5) rows += '<li><span></span><b>+' + (timed.length - 5) + ' more</b></li>';
    return '<div class="nt-sum">' +
      '<div class="nt-sum-h"><b>' + (App.sameDay(day, App.now()) ? 'Today' : 'Tomorrow') + '</b> ' + App.fmt.day(day) + ', ' + App.fmt.month(day) + ' ' + day.getDate() + '</div>' +
      (wd ? '<div class="nt-sum-wx">' + App.icon(wd.c, 40) + '<span class="num">' + wd.hi + '° / ' + wd.lo + '°</span>' +
        '<small>' + (wd.p >= 30 ? wd.p + '% chance of ' + (wd.snow >= 0.5 ? 'snow' : 'rain') : 'Dry') +
        (wd.sunrise ? ' · sunrise ' + App.fmt.time(wd.sunrise) : '') + '</small></div>' : '') +
      (allDay.length ? '<div class="nt-sum-ad">' + allDay.join(' · ') + '</div>' : '') +
      (rows ? '<ul class="nt-sum-ev">' + rows + '</ul>' : '<div class="nt-sum-none">Nothing on the calendar</div>') +
      (dn || prep ? '<div class="nt-sum-meal">' + App.icon('utensils', 20) +
        [prep ? 'Prep session' : '', dn ? 'Dinner: ' + App.esc(dn.name) : ''].filter(Boolean).join(' · ') + '</div>' : '') +
      '<button class="nt-open" data-open>Open dashboard</button>' +
      '</div>';
  }
  function setSummary(on) {
    summaryOpen = on;
    clearTimeout(summaryTimer);
    if (on) summaryTimer = setTimeout(function () { setSummary(false); }, 30000);
    paint();
  }

  function paint() {
    if (App.mode === 'ambient') $('#ambient .amb-info').innerHTML = ambientInfo();
    if (App.mode === 'night') $('#night .nt-inner').innerHTML = summaryOpen ? nightSummary() : nightClock();
  }

  // Nudge static content a few px every minute so nothing sits still for hours (image retention)
  function pixelShift() {
    var x = Math.round(Math.random() * 8 - 4), y = Math.round(Math.random() * 8 - 4);
    App.$$('.amb-info, .nt-inner').forEach(function (el) { el.style.transform = 'translate(' + x + 'px,' + y + 'px)'; });
  }

  // Idle screen: the album's photos behind the clock (full-screen photos only, no captions, since
  // the clock and weather sit along the bottom). Plain black when there are no photos.
  var show = null;
  function photosOn(on) {
    if (!show) return;
    if (on && window.DATA.photos.length) show.start(); else show.stop();
  }

  App.on('ready', function () {
    $('#ambient').innerHTML = '<div class="amb-stage"></div><div class="amb-scrim"></div><div class="amb-info"></div>';
    show = new App.Slideshow($('#ambient .amb-stage'), { layout: 'cover', interval: 20000, captions: false });
    $('#night').innerHTML = '<div class="nt-inner"></div>';
    $('#ambient').addEventListener('click', function () { App.setMode('day'); App.go('home'); });
    $('#night').addEventListener('click', function (ev) {
      if (ev.target.closest('[data-open]')) { setSummary(false); App.setMode('nightdash'); return; }
      setSummary(!summaryOpen);
    });
  });

  App.on('mode', function (m) {
    clearInterval(shiftTimer);
    if (m !== 'night') { summaryOpen = false; clearTimeout(summaryTimer); }
    if (m === 'ambient' || m === 'night') { paint(); shiftTimer = setInterval(pixelShift, 60000); }
    photosOn(m === 'ambient');
    App.resetIdle();
  });
  App.on('minute', paint);
  App.on('weather', paint);
  App.on('meals', paint);
  App.on('transit', paint);
  App.on('commute', paint);
  App.on('photos', function () { if (show) { show.refill(); photosOn(App.mode === 'ambient'); } });
})();
