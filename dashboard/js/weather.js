// Live weather from Open-Meteo (free, no API key, CORS-enabled), for the location in the family
// config. Refreshes every 30 minutes; on failure retries with backoff and keeps showing the last
// good forecast (also cached in localStorage, so a reboot without Wi-Fi still shows something).
(function () {
  'use strict';
  var D = window.DATA;
  var KEY = 'hq-weather', AIR_KEY = 'hq-air', EVERY = 30 * 60000, MAX_AGE = 6 * 36e5;
  var timer = null, failures = 0;

  // WMO weather codes → icon names in js/icons.js
  function cond(code, isDay) {
    if (code === 0 || code === 1) return isDay ? 'sun' : 'moon';
    if (code === 2) return 'partly';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    if (code >= 51 && code <= 82) return 'rain';
    return 'cloud';
  }
  // "2026-12-21T15:00" in the forecast's own time zone. The frame is set to the same zone, so
  // reading it as local time is correct there.
  function local(s) {
    var m = String(s).match(/(\d+)-(\d+)-(\d+)T(\d+):(\d+)/);
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  }

  function day(s) { var m = String(s).match(/(\d+)-(\d+)-(\d+)/); return new Date(+m[1], +m[2] - 1, +m[3]); }

  function shape(j, fetched) {
    var H = j.hourly, hours = [], Dy = j.daily, days = [];
    for (var i = 0; i < H.time.length; i++) {
      hours.push({ time: local(H.time[i]), t: Math.round(H.temperature_2m[i]), c: cond(H.weather_code[i], H.is_day[i]), p: H.precipitation_probability[i] || 0, uv: H.uv_index ? H.uv_index[i] : null });
    }
    // The forecast starts yesterday (past_days=1) so today's daylight can be compared with it.
    var today = App.dayStart(new Date()), yesterdayLight = null;
    for (var k = 0; k < Dy.time.length; k++) {
      var date = day(Dy.time[k]);
      var light = Dy.daylight_duration ? Dy.daylight_duration[k] : null;
      if (date < today) { yesterdayLight = light; continue; }
      days.push({
        date: date, c: cond(Dy.weather_code[k], 1),
        hi: Math.round(Dy.temperature_2m_max[k]), lo: Math.round(Dy.temperature_2m_min[k]),
        p: Dy.precipitation_probability_max[k] || 0,
        rain: Dy.rain_sum[k] || 0, snow: Dy.snowfall_sum[k] || 0, // mm, cm
        sunrise: Dy.sunrise ? local(Dy.sunrise[k]) : null, sunset: Dy.sunset ? local(Dy.sunset[k]) : null,
        light: light, uv: Dy.uv_index_max ? Dy.uv_index_max[k] : null
      });
    }
    if (days[0]) days[0].lightBefore = yesterdayLight;
    return {
      now: { t: Math.round(j.current.temperature_2m), feels: Math.round(j.current.apparent_temperature), c: cond(j.current.weather_code, j.current.is_day) },
      hi: days[0].hi, lo: days[0].lo,
      hours: hours, days: days, fetched: fetched
    };
  }

  // Air quality (US AQI, which tracks wildfire smoke) from Open-Meteo's air-quality service.
  function airUrl() {
    var L = D.location;
    return 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + L.latitude + '&longitude=' + L.longitude +
      '&current=us_aqi,pm2_5&hourly=us_aqi&forecast_days=1&timezone=' + encodeURIComponent(L.timezone || 'auto');
  }
  function setAir(j, fetched) {
    var peak = null;
    if (j.hourly && j.hourly.us_aqi) j.hourly.us_aqi.forEach(function (v) { if (v != null && (peak == null || v > peak)) peak = v; });
    D.air = { aqi: j.current.us_aqi, pm25: j.current.pm2_5, peak: peak, fetched: fetched };
  }
  function refreshAir() {
    return fetch(airUrl(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (raw) {
        var t = Date.now();
        setAir(raw, t);
        try { localStorage.setItem(AIR_KEY, JSON.stringify({ t: t, raw: raw })); } catch (e) { /* ignore */ }
        App.emit('weather');
      })
      .catch(function () { /* keep the last reading; tried again with the next forecast */ });
  }

  function url() {
    var L = D.location;
    return 'https://api.open-meteo.com/v1/forecast?latitude=' + L.latitude + '&longitude=' + L.longitude +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
      '&hourly=temperature_2m,precipitation_probability,weather_code,is_day,uv_index' +
      '&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,rain_sum,snowfall_sum,' +
      'sunrise,sunset,daylight_duration,uv_index_max' +
      '&timezone=' + encodeURIComponent(L.timezone || 'auto') + '&forecast_days=7&past_days=1';
  }

  function set(raw, fetched) {
    D.weather = shape(raw, fetched);
    App.emit('weather');
  }

  function refresh() {
    clearTimeout(timer);
    fetch(url(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (raw) {
        var t = Date.now();
        set(raw, t);
        failures = 0;
        try { localStorage.setItem(KEY, JSON.stringify({ t: t, raw: raw })); } catch (e) { /* full or blocked */ }
        timer = setTimeout(refresh, EVERY);
        refreshAir();
      })
      .catch(function () {
        // Wi-Fi often comes up after the page at boot: retry soon, then back off to 15 min.
        failures++;
        timer = setTimeout(refresh, Math.min(15 * 60000, 15000 * Math.pow(2, failures - 1)));
      });
  }

  App.on('ready', function () {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || 'null');
      // (A cache from an older version lacks daily sunrise; skip it.)
      if (c && Date.now() - c.t < MAX_AGE && c.raw.daily && c.raw.daily.sunrise) set(c.raw, c.t);
      var a = JSON.parse(localStorage.getItem(AIR_KEY) || 'null');
      if (a && Date.now() - a.t < MAX_AGE) setAir(a.raw, a.t);
    } catch (e) { /* ignore a bad cache */ }
    refresh();
  });
  // After a long sleep or a clock fix at boot, fetch again instead of waiting out the timer.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && D.weather && Date.now() - D.weather.fetched > EVERY) refresh();
  });
})();
