// Ambient (idle: big clock, weather, what's next) and Night (dim red clock) overlays.
(function () {
  'use strict';
  var $ = App.$;
  var shiftTimer = null;

  function mealLine(day, prefix) {
    var list = App.mealsOn(day), m = list[App.nextMealIndex(day)];
    return m ? prefix + ' ' + m.slot.toLowerCase() + ': <b>' + App.esc(m.name) + '</b>' : '';
  }

  function ambientInfo() {
    var n = App.now(), w = App.weatherNow(), next = App.nextEvent(), meal = mealLine(App.dayStart(n), 'Next');
    return '<div class="amb-clock"><div class="amb-time num">' + App.fmt.time(n, false) + '</div>' +
      '<div class="amb-date">' + App.fmt.day(n) + ', ' + App.fmt.month(n) + ' ' + n.getDate() + '</div></div>' +
      '<div class="amb-right">' +
      '<div class="amb-wx">' + App.icon(w.cond, 44) + '<span class="num">' + w.temp + '°</span><small>' + w.summary + '</small></div>' +
      (next ? '<div class="amb-next" style="' + App.calStyle() + '"><i></i>' + App.esc(next.title) + ' · ' + App.fmt.time(next.start) + '</div>' : '') +
      (meal ? '<div class="amb-next amb-meal">' + App.icon('utensils', 22) + '<span>' + meal + '</span></div>' : '') +
      '</div>';
  }
  function nightInfo() {
    var n = App.now(), tomorrow = App.addDays(App.dayStart(n), n.getHours() < 6 ? 0 : 1);
    var first = App.timedOn(tomorrow)[0], w = App.weatherNow();
    var meals = App.mealsOn(tomorrow), m = meals[0];
    return '<div class="nt-time num">' + App.fmt.time(n, false) + '</div>' +
      '<div class="nt-line">' + App.icon(w.cond, 26) + ' ' + w.temp + '° · ' + (first ? 'First up ' + App.fmt.rel(first.start).toLowerCase() + ': <b>' + App.esc(first.title) + '</b> ' + App.fmt.time(first.start) :'Nothing early tomorrow') + '</div>' +
      (m ? '<div class="nt-lock">' + App.icon('utensils', 20) + ' ' + App.esc(m.slot) + ': ' + App.esc(m.name) + '</div>' : '');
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

  App.on('ready', function () {
    $('#ambient').innerHTML = '<div class="amb-info"></div>';
    $('#night').innerHTML = '<div class="nt-inner"></div>';
    $('#ambient').addEventListener('click', function () { App.setMode('day'); App.go('home'); });
    $('#night').addEventListener('click', function () { App.setMode('nightdash'); });
  });

  App.on('mode', function (m) {
    clearInterval(shiftTimer);
    if (m === 'ambient' || m === 'night') { paint(); shiftTimer = setInterval(pixelShift, 60000); }
    App.resetIdle();
  });
  App.on('minute', paint);
  App.on('weather', paint);
})();
