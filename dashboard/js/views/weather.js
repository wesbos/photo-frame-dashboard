// Weather: now, the next 12 hours hour by hour, and the 7-day forecast (Open-Meteo, js/weather.js).
(function () {
  'use strict';
  var D = window.DATA, V = {};
  var WET = { rain: 1, snow: 1, storm: 1 };

  function now() {
    var w = App.weatherNow();
    return '<div class="wx-now-main">' +
      '<span class="wx-now-i">' + App.icon(w.cond, 96) + '</span>' +
      '<span class="wx-now-t num">' + w.temp + '°</span>' +
      '<span class="wx-now-meta"><b>' + App.esc(D.location.name || '') + ' · ' + w.label + '</b>' +
      '<span>High ' + w.hi + '° · Low ' + w.lo + '°' + (w.feels != null && w.feels !== w.temp ? ' · Feels ' + w.feels + '°' : '') + '</span></span>' +
      '</div>' +
      '<div class="wx-now-say serif"><i>' + w.summary + '.</i> ' + w.advice + '.' +
      (w.stale ? ' <small>(' + w.stale + ')</small>' : '') + '</div>';
  }

  // 12 columns: time, sky, temperature, and a bar for the chance of rain or snow.
  function hours() {
    var list = App.hourly(12);
    if (!list.length) return '';
    var tmin = Math.min.apply(null, list.map(function (h) { return h.t; }));
    var tmax = Math.max.apply(null, list.map(function (h) { return h.t; }));
    return '<div class="label">Next 12 hours</div><div class="wx-hours">' + list.map(function (h) {
      var lift = tmax === tmin ? 0 : Math.round((h.t - tmin) / (tmax - tmin) * 14);
      return '<div class="wx-hr' + (h.p >= 50 ? ' is-wet' : '') + '">' +
        '<span class="wx-hr-l">' + h.label + '</span>' +
        '<span class="wx-hr-i" style="transform:translateY(' + -lift + 'px)">' + App.icon(h.c, 34) + '</span>' +
        '<b class="num">' + h.t + '°</b>' +
        '<span class="wx-bar"><i style="height:' + h.p + '%"></i></span>' +
        '<span class="wx-hr-p">' + h.p + '%</span></div>';
    }).join('') + '</div>';
  }

  function amount(d) {
    if (d.snow >= 0.5) return Math.round(d.snow) + ' cm snow';
    if (d.rain >= 1) return Math.round(d.rain) + ' mm rain';
    return d.p >= 30 ? 'Light' : '';
  }

  // 7 columns: day, sky, high / low, chance of rain or snow with the amount.
  function days() {
    var W = D.weather;
    if (!W || !W.days) return '';
    var today = App.dayStart(App.now());
    return '<div class="label">7 days</div><div class="wx-days">' + W.days.slice(0, 7).map(function (d) {
      var isToday = App.sameDay(d.date, today);
      var name = isToday ? 'Today' : App.sameDay(d.date, App.addDays(today, 1)) ? 'Tomorrow' : App.fmt.day(d.date);
      return '<div class="wx-day' + (isToday ? ' is-today' : '') + (d.p >= 50 && WET[d.c] ? ' is-wet' : '') + '">' +
        '<div class="wx-day-h"><b>' + name + '</b><small>' + App.fmt.monthShort(d.date) + ' ' + d.date.getDate() + '</small></div>' +
        '<span class="wx-day-i">' + App.icon(d.c, 64) + '</span>' +
        '<div class="wx-day-t num"><b>' + d.hi + '°</b><span>' + d.lo + '°</span></div>' +
        '<div class="wx-day-p">' + App.icon('drop', 20) + '<b>' + d.p + '%</b></div>' +
        '<span class="wx-bar wx-bar--h"><i style="width:' + d.p + '%"></i></span>' +
        '<small class="wx-day-a">' + amount(d) + '</small>' +
        '</div>';
    }).join('') + '</div>';
  }

  // Sun, UV and air quality, one card each.
  function extras() {
    var sun = App.sunToday(), uv = App.uvToday(), air = App.airNow();
    function card(icon, head, big, sub, alert) {
      return '<div class="wx-x card' + (alert ? ' is-alert' : '') + '">' + App.icon(icon, 30) +
        '<div><small>' + head + '</small><b>' + big + '</b><span>' + sub + '</span></div></div>';
    }
    return '<div class="wx-extra">' +
      (sun ? card('sunset', 'Sun', App.fmt.time(sun.sunrise) + ' – ' + App.fmt.time(sun.sunset),
        sun.daylight + ' of daylight' + (sun.change ? ' · ' + sun.change : ''), false) : '') +
      (uv ? card('sun', 'UV today', uv.max + ' · ' + uv.level, uv.advice || 'No sunscreen needed', uv.alert) : '') +
      (air ? card('air', 'Air quality', air.aqi + ' · ' + air.level,
        'US AQI' + (air.pm25 != null ? ' · PM2.5 ' + air.pm25 + ' µg/m³' : '') + (air.peak != null && air.peak > air.aqi + 10 ? ' · up to ' + air.peak + ' today' : ''), air.alert) : '') +
      '</div>';
  }

  function paint() {
    if (!V.el || !V.el.firstChild) return;
    if (!D.weather) { V.el.firstChild.innerHTML = '<div class="wx-wait serif"><i>Getting the forecast…</i></div>'; return; }
    V.el.firstChild.innerHTML =
      '<div class="wx-now">' + now() + '</div>' +
      extras() +
      '<div class="wx-mid card">' + hours() + '</div>' +
      '<div class="wx-week">' + days() + '</div>';
  }

  App.register('weather', {
    show: function (el) {
      V.el = el;
      if (!el.firstChild) el.innerHTML = '<div class="wx"></div>';
      paint();
    },
    resume: paint
  });
  App.on('weather', paint);
  App.on('minute', function (n) { if (n.getMinutes() === 0) paint(); });
})();
