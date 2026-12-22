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
      '</div>';
  }
  function nightInfo() {
    var n = App.now(), tomorrow = App.addDays(App.dayStart(n), n.getHours() < 6 ? 0 : 1);
    var first = App.timedOn(tomorrow)[0], w = App.weatherNow();
    var dn = App.dinnerOn(tomorrow), prep = App.prepOn(tomorrow);
    return '<div class="nt-time num">' + App.fmt.time(n, false) + '</div>' +
      '<div class="nt-line">' + App.icon(w.cond, 26) + ' ' + w.temp + '° · ' + (first ? 'First up ' + App.fmt.rel(first.start).toLowerCase() + ': <b>' + App.esc(first.title) + '</b> ' + App.fmt.time(first.start) :'Nothing early tomorrow') + '</div>' +
      (dn || prep ? '<div class="nt-lock">' + App.icon('utensils', 20) + ' ' +
        [prep ? 'Prep session' : '', dn ? 'Dinner: ' + App.esc(dn.name) : ''].filter(Boolean).join(' · ') + '</div>' : '');
  }

  function paint() {
    if (App.mode === 'ambient') $('#ambient .amb-info').innerHTML = ambientInfo();
    if (App.mode === 'night') $('#night .nt-inner').innerHTML = nightInfo();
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
    $('#night').addEventListener('click', function () { App.setMode('nightdash'); });
  });

  App.on('mode', function (m) {
    clearInterval(shiftTimer);
    if (m === 'ambient' || m === 'night') { paint(); shiftTimer = setInterval(pixelShift, 60000); }
    photosOn(m === 'ambient');
    App.resetIdle();
  });
  App.on('minute', paint);
  App.on('weather', paint);
  App.on('meals', paint);
  App.on('photos', function () { if (show) { show.refill(); photosOn(App.mode === 'ambient'); } });
})();
