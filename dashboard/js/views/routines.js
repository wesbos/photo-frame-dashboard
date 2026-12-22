// Routines: a child's morning and bedtime checklists, with big tiles to tap. Ticks are kept on
// the frame (localStorage), one set per day, so each day starts fresh. A finished routine earns
// a star; the week's stars (Monday to Sunday) run along the top.
// Settings in family.json "routines": { "name": "", "morning": [...], "evening": [...] },
// each step { "label": "Brush teeth", "icon": "tooth" } (icons from js/icons.js).
(function () {
  'use strict';
  var D = window.DATA, V = {};
  var KEY = 'hq-routines', KEEP_DAYS = 21;
  var DEFAULTS = {
    name: '',
    morning: [
      { label: 'Clothes on', icon: 'shirt' }, { label: 'Breakfast', icon: 'bowl' },
      { label: 'Brush teeth', icon: 'tooth' }, { label: 'Backpack ready', icon: 'backpack' }
    ],
    evening: [
      { label: 'Dinner done', icon: 'plate' }, { label: 'Bath', icon: 'bath' },
      { label: 'Cream', icon: 'cream' }, { label: 'Pajamas', icon: 'pajamas' },
      { label: 'Snack', icon: 'apple' }, { label: 'Brush teeth', icon: 'tooth' }
    ]
  };
  var PARTS = [
    { id: 'morning', title: 'Morning', icon: 'sun', colors: ['#FF5A5F', '#FFB400', '#00B8D9', '#7B61FF'] },
    { id: 'evening', title: 'Bedtime', icon: 'moon', colors: ['#FF7AB6', '#2DCB8E', '#00B8D9', '#B15CFF', '#FF9F1C', '#4D7CFE'] }
  ];
  var CONFETTI = ['#FF5A5F', '#FFB400', '#2DCB8E', '#00B8D9', '#7B61FF', '#FF7AB6'];

  function cfg() { return D.routines || DEFAULTS; }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  // ------------------------------------------------------------ ticks, kept per day
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function save(all) {
    var cut = ymd(App.addDays(App.now(), -KEEP_DAYS));
    Object.keys(all).forEach(function (k) { if (k < cut) delete all[k]; });
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* full or blocked */ }
  }
  function ticks(day, part) {
    var d = load()[ymd(day)] || {};
    return (d[part] || []).slice(0, cfg()[part].length);
  }
  function done(day, part) {
    var n = cfg()[part].length, t = ticks(day, part), c = 0;
    for (var i = 0; i < n; i++) if (t[i]) c++;
    return c;
  }
  function earned(day, part) { var n = cfg()[part].length; return n > 0 && done(day, part) === n; }
  function toggle(part, i) {
    var all = load(), k = ymd(App.now());
    var d = all[k] = all[k] || {};
    var t = d[part] = d[part] || [];
    t[i] = t[i] ? 0 : 1;
    save(all);
    return !!t[i];
  }

  // Morning until 2 PM, then bedtime: that one is marked "Now".
  function current() { return App.now().getHours() < 14 ? 'morning' : 'evening'; }

  // ------------------------------------------------------------ drawing
  function week() {
    var today = App.dayStart(App.now()), mon = App.addDays(today, -((today.getDay() + 6) % 7)), total = 0;
    var cols = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      var d = App.addDays(mon, i), isToday = App.sameDay(d, today), future = d > today;
      var stars = PARTS.map(function (p) {
        var on = !future && earned(d, p.id);
        if (on) total++;
        return '<i class="rt-ws' + (on ? ' is-on' : '') + '">' + App.icon('star', 18) + '</i>';
      }).join('');
      return '<div class="rt-wd' + (isToday ? ' is-today' : '') + (future ? ' is-future' : '') + '"><b>' + App.fmt.day(d).slice(0, 3) + '</b><span>' + stars + '</span></div>';
    }).join('');
    return '<div class="rt-week">' + cols + '<div class="rt-total"><b class="num">' + total + '</b>' + App.icon('star', 34) + '<small>this week</small></div></div>';
  }

  function panel(p) {
    var items = cfg()[p.id], now = App.now(), t = ticks(now, p.id), n = done(now, p.id), all = n === items.length && n > 0;
    return '<section class="rt-panel rt-panel--' + p.id + (current() === p.id ? ' is-current' : '') + (all ? ' is-done' : '') + '" data-part="' + p.id + '">' +
      '<header class="rt-ph">' + App.icon(p.icon, 40) + '<b>' + p.title + '</b>' +
      (current() === p.id ? '<em>Now</em>' : '') +
      '<span class="rt-count num">' + n + ' / ' + items.length + '</span></header>' +
      '<div class="rt-tiles' + (items.length > 4 ? ' rt-tiles--many' : '') + '">' + items.map(function (it, i) {
        var on = !!t[i];
        return '<button class="rt-tile' + (on ? ' is-on' : '') + '" data-i="' + i + '" style="--k:' + p.colors[i % p.colors.length] + '">' +
          '<span class="rt-ic">' + App.icon(it.icon || 'star', 64) + '</span>' +
          '<b>' + App.esc(it.label) + '</b>' +
          '<span class="rt-check">' + App.icon('check', 30) + '</span>' +
          '</button>';
      }).join('') + '</div>' +
      '<div class="rt-yay">' + App.icon('star', 54) + '<b>All done!</b><span>Star earned</span></div>' +
      '</section>';
  }

  function paint() {
    if (!V.el || !V.el.firstChild) return;
    var c = cfg();
    V.el.firstChild.innerHTML =
      '<div class="rt-top"><h1>' + (c.name ? App.esc(c.name) + '’s routines' : 'Routines') + '</h1>' + week() + '</div>' +
      '<div class="rt-panels">' + PARTS.map(panel).join('') + '</div>';
  }

  // ------------------------------------------------------------ fun
  // A burst of confetti from the middle of an element (transform/opacity only: cheap on the frame).
  function burst(el, count, big) {
    var host = V.el.firstChild, r = el.getBoundingClientRect(), h = host.getBoundingClientRect();
    var scale = h.width / host.offsetWidth || 1;
    var x = (r.left + r.width / 2 - h.left) / scale, y = (r.top + r.height / 2 - h.top) / scale;
    for (var i = 0; i < count; i++) {
      var s = document.createElement('i');
      var a = Math.random() * Math.PI * 2, dist = (big ? 180 : 90) + Math.random() * (big ? 220 : 110);
      s.className = 'rt-bit' + (i % 3 === 0 ? ' rt-bit--round' : '');
      s.style.left = x + 'px'; s.style.top = y + 'px';
      s.style.background = CONFETTI[i % CONFETTI.length];
      s.style.setProperty('--dx', Math.round(Math.cos(a) * dist) + 'px');
      s.style.setProperty('--dy', Math.round(Math.sin(a) * dist - (big ? 80 : 40)) + 'px');
      s.style.setProperty('--rot', Math.round(Math.random() * 720 - 360) + 'deg');
      host.appendChild(s);
      setTimeout(function (n) { return function () { if (n.parentNode) n.parentNode.removeChild(n); }; }(s), 1100);
    }
  }

  function onTap(e) {
    var tile = e.target.closest('.rt-tile');
    if (!tile) return;
    var panelEl = tile.closest('.rt-panel'), part = panelEl.dataset.part, i = +tile.dataset.i;
    var on = toggle(part, i);
    var finished = on && earned(App.now(), part);
    paint();
    if (!on) return;
    var fresh = V.el.querySelector('.rt-panel[data-part="' + part + '"] .rt-tile[data-i="' + i + '"]');
    fresh.classList.add('is-pop');
    burst(fresh, 14, false);
    if (finished) {
      var p = V.el.querySelector('.rt-panel[data-part="' + part + '"]');
      p.classList.add('is-cheer');
      setTimeout(function () { burst(p.querySelector('.rt-yay'), 36, true); }, 250);
    }
  }

  App.register('routines', {
    show: function (el) {
      V.el = el;
      if (!el.firstChild) {
        el.innerHTML = '<div class="rt"></div>';
        el.addEventListener('click', onTap);
      }
      paint();
    },
    resume: paint
  });
  // A new day starts fresh; the "Now" routine switches at 2 PM.
  App.on('minute', function (n) { if ((n.getHours() === 0 || n.getHours() === 14) && n.getMinutes() === 0) paint(); });
})();
