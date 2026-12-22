// Calendar: one day, 3-day, rolling week (default), month. One calendar, one colour.
(function () {
  'use strict';
  var PX = 72, START = 6, END = 23; // 72px per hour, 6 AM → 11 PM
  var V = { mode: 'day', date: null, el: null, scroll: null };
  var MODES = [['day', 'Day'],['3day', '3 Day'], ['week', 'Week'], ['month', 'Month']];

  function y(d) { return ((d.getHours() + d.getMinutes() / 60) - START) * PX; }
  function clampTop(e, day) {
    var s = App.dayStart(day);
    var a = e.start < s ? new Date(+s + START * 36e5) : e.start;
    var endOfDay = new Date(+s + END * 36e5);
    var b = e.end > endOfDay ? endOfDay : e.end;
    return { top: Math.max(0, y(a)), h: Math.max(24, y(b) - Math.max(0, y(a)) - 3) };
  }

  // ------------------------------------------------------------ events across days
  // All-day events, and timed ones that run into another day for 12 hours or more (a visit, a
  // closure), are drawn as one bar across their days instead of a block in each day.
  function spans(e) {
    return e.allDay || (!App.sameDay(e.start, new Date(e.end - 1)) && e.end - e.start >= 12 * 36e5);
  }
  function dayIdx(d, s0) { return Math.round((App.dayStart(d) - s0) / 864e5); }
  // The bars over n days from s0, packed into rows: [{e, a, b, row}] (columns a..b-1), and rows.
  function bars(s0, n) {
    var end = App.addDays(s0, n);
    var list = App.events().filter(function (e) { return spans(e) && e.start < end && e.end > s0; }).map(function (e) {
      return { e: e, a: Math.max(0, dayIdx(e.start, s0)), b: Math.min(n, dayIdx(new Date(e.end - 1), s0) + 1) };
    }).sort(function (x, y) { return x.a - y.a || (y.b - y.a) - (x.b - x.a); });
    var rows = [];
    list.forEach(function (it) {
      var r = rows.findIndex(function (last) { return last <= it.a; });
      if (r < 0) { r = rows.length; rows.push(0); }
      rows[r] = it.b; it.row = r;
    });
    return { list: list, rows: rows.length, end: end };
  }
  // One bar. Squared ends and arrows where it carries on past the days shown.
  function barHtml(it, s0, end, cls, noTimes) {
    var e = it.e, before = e.start < s0, after = e.end > end;
    // Times only where the bar has room for them (two days or more); the title comes first.
    var room = it.b - it.a > 1 && !noTimes;
    var until = room && !e.allDay && !after ? '<small>until ' + App.fmt.dayShort(e.end) + ' ' + App.fmt.time(e.end) + '</small>' : '';
    var from = room && !e.allDay && !before ? '<small>' + App.fmt.time(e.start) + '</small>' : '';
    return '<button class="' + cls + (before ? ' is-cont-l' : '') + (after ? ' is-cont-r' : '') + (e.end <= App.now() ? ' is-past' : '') + '" data-ev="' + e.id + '" style="grid-column:' + (it.a + 1) + ' / ' + (it.b + 1) + ';grid-row:' + (it.row + 1) + ';' + App.calStyle() + '">' +
      (before ? App.icon('left', 16) : '') + from + '<b>' + App.esc(e.title) + '</b>' + until + (after ? App.icon('right', 16) : '') + '</button>';
  }
  function timedOnly(day) { return App.timedOn(day).filter(function (e) { return !spans(e); }); }

  // Overlap layout → [{e, col, cols}] (cols capped at 2, extra returned as overflow groups)
  function layout(evs) {
    var out = [], clusters = [], cur = null, curEnd = 0;
    evs.forEach(function (e) {
      if (!cur || +e.start >= curEnd) { cur = []; clusters.push(cur); curEnd = 0; }
      cur.push(e); curEnd = Math.max(curEnd, +e.end);
    });
    clusters.forEach(function (c) {
      var cols = [], placed = [];
      c.forEach(function (e) {
        var i = cols.findIndex(function (end) { return end <= +e.start; });
        if (i < 0) { i = cols.length; cols.push(0); }
        cols[i] = +e.end;
        placed.push({ e: e, col: i });
      });
      var n = cols.length;
      if (n <= 2) placed.forEach(function (p) { out.push({ e: p.e, col: p.col, cols: n }); });
      else {
        var extra = placed.filter(function (p) { return p.col > 0; }).map(function (p) { return p.e; });
        placed.filter(function (p) { return p.col === 0; }).forEach(function (p) { out.push({ e: p.e, col: 0, cols: 2 }); });
        out.push({ more: extra, col: 1, cols: 2, start: new Date(Math.min.apply(null, extra.map(function (e) { return +e.start; }))), end: new Date(Math.max.apply(null, extra.map(function (e) { return +e.end; }))) });
      }
    });
    return out;
  }

  function evBlock(e, style, opts) {
    opts = opts || {};
    var now = App.now();
    var mins = (e.end - e.start) / 60000;
    var cls = 'ev' + (e.end <= now ? ' is-past' : '') + (e.start <= now && e.end > now ? ' is-now' : '') + (mins < 45 ? ' is-short' : '') + (opts.half ? ' is-half' : '');
    var travel = e.travel ? '<span class="ev-travel" style="height:' + (e.travel * PX / 60) + 'px"></span>' : '';
    return '<button class="' + cls + '" data-ev="' + e.id + '" style="' + App.calStyle() + ';' + style + '">' + travel +
      '<span class="ev-title">' + App.esc(e.title) + '</span>' +
      '<span class="ev-meta">' + App.fmt.range(e.start, e.end) + (App.place(e) ? ' · ' + App.esc(App.place(e)) : '') + (e.travel ? ' · <b>' + App.icon('car', 16) + 'Leave ' + App.fmt.time(App.leaveBy(e), false) + '</b>' : '') + '</span>' +
      '</button>';
  }

  function placeBlocks(list) {
    return layout(list).map(function (it) {
      var w = 100 / it.cols, left = it.col * w;
      if (it.more) {
        var t = y(it.start), h = Math.max(30, y(it.end) - t - 3);
        return '<button class="ev ev--more" data-more="' + it.more.map(function (e) { return e.id; }).join(',') + '" style="top:' + t + 'px;height:' + h + 'px;left:calc(' + left + '% + 2px);width:calc(' + w + '% - 4px)">+' + it.more.length + '<small>more</small></button>';
      }
      var b = clampTop(it.e, V.date);
      return evBlock(it.e, 'top:' + b.top + 'px;height:' + b.h + 'px;left:calc(' + left + '% + 2px);width:calc(' + w + '% - 4px)', { half: it.cols > 1 });
    }).join('');
  }

  function hoursCol() {
    var h = '';
    for (var i = START; i <= END; i++) {
      h += '<div class="hr" style="top:' + (i - START) * PX + 'px"><span>' + (i === 12 ? 'Noon' : (i % 12 || 12) + (i < 12 ? ' AM' : ' PM')) + '</span></div>';
    }
    return h;
  }
  function nowLine(days) {
    var now = App.now(), idx = -1;
    days.forEach(function (d, i) { if (App.sameDay(d, now)) idx = i; });
    if (idx < 0 || now.getHours() < START || now.getHours() >= END) return '';
    return '<div class="now-line" style="top:' + y(now) + 'px"><span class="num">' + App.fmt.time(now, false) + '</span></div>';
  }

  // ------------------------------------------------------------ one day (a single wide timeline)
  function dayView() {
    var day = V.date;
    var s = App.dayStart(day);
    var allDay = bars(s, 1).list.map(function (it) { return it.e; });
    var ad = allDay.length ? '<div class="allday"><div class="gutter label">All day</div><div class="allday-grid" style="grid-template-columns:repeat(' + Math.min(allDay.length, 3) + ',1fr)">' + allDay.map(function (e) {
      var first = App.dayStart(e.start), spanDays = dayIdx(new Date(e.end - 1), first) + 1, dayN = dayIdx(s, first) + 1;
      var note = e.allDay ? (spanDays > 1 ? 'Day ' + dayN + ' of ' + spanDays : '')
        : (App.sameDay(e.end, s) ? 'until ' + App.fmt.time(e.end) : App.sameDay(e.start, s) ? 'from ' + App.fmt.time(e.start) : 'Day ' + dayN + ' of ' + spanDays);
      return '<button class="ad' + (e.start < s ? ' ad--cont' : '') + '" data-ev="' + e.id + '" style="' + App.calStyle() + '">' +
        (e.start < s ? App.icon('left', 16) : '') + App.esc(e.title) + (note ? ' <small>' + note + '</small>' : '') + '</button>';
    }).join('') + '</div></div>' : '';
    var grid = '<div class="grid-scroll"><div class="grid" style="height:' + (END - START) * PX + 'px">' +
      '<div class="hours">' + hoursCol() + '</div>' +
      '<div class="lanes lanes--1"><div class="lane">' + placeBlocks(timedOnly(day)) + '</div></div>' +
      nowLine([day]) + '</div>' +
      '</div></div>';
    var empty = !timedOnly(day).length && !allDay.length ?'<div class="cal-empty serif">Nothing on the calendar.<br><i>A rare, quiet day.</i></div>' : '';
    return '<div class="cal-day">' + ad + grid + empty + '</div>';
  }

  // ------------------------------------------------------------ 3 day
  function threeDay() {
    var days = [0, 1, 2].map(function (i) { return App.addDays(V.date, i); });
    var now = App.now();
    var s0 = App.dayStart(days[0]), band = bars(s0, 3);
    var head ='<div class="lanes-head"><div class="gutter"></div>' + days.map(function (d) {
      var today = App.sameDay(d, now);
      return '<div class="day-head' + (today ? ' is-today' : '') + '"><span class="num">' + d.getDate() + '</span><b>' + App.fmt.rel(d) + '</b><small>' + App.fmt.monthShort(d) + '</small></div>';
    }).join('') + '</div>';
    var ad = '';
    if (band.list.length) {
      ad = '<div class="allday"><div class="gutter label">All day</div><div class="allday-grid allday-grid--3">' +
        band.list.map(function (it) { return barHtml(it, s0, band.end, 'ad bar'); }).join('') + '</div></div>';
    }
    var grid = '<div class="grid-scroll"><div class="grid" style="height:' + (END - START) * PX + 'px">' +
      '<div class="hours">' + hoursCol() + '</div>' +
      '<div class="lanes lanes--3">' + days.map(function (d) {
        var save = V.date; V.date = d;
        var html = '<div class="lane' + (App.sameDay(d, now) ? ' is-today' : '') + '">' + placeBlocks(timedOnly(d)) + '</div>';
        V.date = save;
        return html;
      }).join('') + '</div>' +
      nowLine(days).replace('now-line', 'now-line now-line--' + days.findIndex(function (d) { return App.sameDay(d, now); })) +
      '</div></div>';
    return '<div class="cal-day cal-3">' + head + ad + grid + '</div>';
  }

  // ------------------------------------------------------------ rolling week
  function weekView() {
    var now = App.now(), s0 = App.dayStart(V.date), band = bars(s0, 7);
    var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return App.addDays(s0, i); });
    // Each bar row takes about one event's room from the columns below it.
    var max = Math.max(2, 7 - band.rows);
    return '<div class="week">' +
      '<div class="wk-row">' + days.map(function (d) {
        return '<button class="wk-head' + (App.sameDay(d, now) ? ' is-today' : '') + '" data-day="' + (+d) + '"><b>' + App.fmt.dayShort(d) + '</b><span class="num">' + d.getDate() + '</span></button>';
      }).join('') + '</div>' +
      (band.list.length ? '<div class="wk-row wk-band" style="grid-template-rows:repeat(' + band.rows + ',40px)">' +
        band.list.map(function (it) { return barHtml(it, s0, band.end, 'wk-bar'); }).join('') + '</div>' : '') +
      '<div class="wk-row wk-cols">' + days.map(function (d) {
        var list = timedOnly(d), more = list.length - max;
        var covered = band.list.some(function (it) { return it.a <= dayIdx(d, s0) && it.b > dayIdx(d, s0); });
        return '<div class="wk-col" data-day="' + (+d) + '">' +
          list.slice(0, more > 0 ? max - 1 : max).map(function (e) {
            return '<button class="wk-ev' + (e.end <= now ? ' is-past' : '') + '" data-ev="' + e.id + '" style="' + App.calStyle() + '">' +
              '<span class="wk-t">' + (e.start < d ? 'Continues' : App.fmt.time(e.start, false)) + '</span><span class="wk-n">' + App.esc(e.title) + '</span></button>';
          }).join('') +
          (more > 0 ? '<button class="wk-more" data-day="' + (+d) + '">+' + (more + 1) + ' more</button>' : '') +
          (!list.length && !covered ? '<div class="wk-free serif"><i>Free</i></div>' : '') +
          '</div>';
      }).join('') + '</div></div>';
  }

  // ------------------------------------------------------------ month
  // Six week rows. Events across days are bars over the cells (up to MO_BARS rows of them per
  // week); under them, each day's other events by name, as many as fit, then "+N more"
  // (fitMonth trims them once they're on screen).
  var MO_BARS = 2;
  function monthView() {
    var now = App.now();
    var first = new Date(V.date.getFullYear(), V.date.getMonth(), 1);
    var start = App.addDays(first, -((first.getDay() + 6) % 7)); // Monday start
    var weeks = '';
    for (var w = 0; w < 6; w++) {
      var s0 = App.addDays(start, w * 7), band = bars(s0, 7);
      var shown = band.list.filter(function (it) { return it.row < MO_BARS; });
      var rows = Math.min(band.rows, MO_BARS), cells = '', lists = '';
      for (var i = 0; i < 7; i++) {
        var d = App.addDays(s0, i), out = d.getMonth() !== first.getMonth();
        // Bars that didn't fit join the day's list, by name.
        var hidden = band.list.filter(function (it) { return it.row >= MO_BARS && it.a <= i && it.b > i; }).map(function (it) { return it.e; });
        var items = hidden.map(function (e) { return '<span class="mo-ev is-span" style="' + App.calStyle() + '"><b>' + App.esc(e.title) + '</b></span>'; })
          .concat(timedOnly(d).map(function (e) {
            return '<span class="mo-ev' + (e.end <= now ? ' is-past' : '') + '" style="' + App.calStyle() + '"><i class="num">' + App.fmt.time(e.start, false) + '</i><b>' + App.esc(e.title) + '</b></span>';
          }));
        cells += '<button class="mo-cell' + (out ? ' is-out' : '') + (App.sameDay(d, now) ? ' is-today' : '') + '" data-day="' + (+d) + '" style="grid-column:' + (i + 1) + '">' +
          '<span class="num">' + d.getDate() + '</span></button>';
        // Starts right under this day's own bars, not the week's deepest.
        var depth = 0;
        shown.forEach(function (it) { if (it.a <= i && it.b > i) depth = Math.max(depth, it.row + 1); });
        if (items.length) lists += '<div class="mo-list' + (out ? ' is-out' : '') + (App.sameDay(d, now) ? ' is-today' : '') + '" style="grid-column:' + (i + 1) + ';grid-row:' + (2 + depth) + ' / -1">' + items.join('') + '</div>';
      }
      weeks += '<div class="mo-week" style="grid-template-rows:36px' + (rows ? ' repeat(' + rows + ',20px)' : '') + ' minmax(0,1fr)">' + cells + lists +
        shown.map(function (it) { var h = barHtml({ e: it.e, a: it.a, b: it.b, row: it.row + 1 }, s0, band.end, 'mo-bar', true); return h; }).join('') + '</div>';
    }
    return '<div class="month"><div class="mo-dow">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (d) { return '<span class="label">' + d + '</span>'; }).join('') + '</div>' +
      '<div class="mo-grid">' + weeks + '</div></div>';
  }

  // Each month day's list shows what fits; the rest become "+N more".
  function fitMonth() {
    App.$$('.mo-list', V.el).forEach(function (l) {
      var items = App.$$('.mo-ev', l), n = 0;
      if (l.scrollHeight <= l.clientHeight + 1) return;
      var more = document.createElement('span');
      more.className = 'mo-more';
      l.appendChild(more);
      while (items.length && l.scrollHeight > l.clientHeight + 1) { l.removeChild(items.pop()); n++; more.textContent = '+' + n + ' more'; }
    });
  }

  // ------------------------------------------------------------ header
  function title() {
    var d = V.date, now = App.now();
    if (V.mode === 'day') return { k: App.fmt.month(d) + ' ' + d.getFullYear() + (App.sameDay(d, now) ? ' · Today' : ' · ' + App.fmt.rel(d)), t: App.fmt.day(d) + ' <i>' + d.getDate() + '</i>' };
    if (V.mode === '3day') { var e = App.addDays(d, 2); return { k: App.fmt.month(d) + ' ' + d.getFullYear(), t: App.fmt.dayShort(d) + ' ' + d.getDate() + ' <i>–</i> ' + App.fmt.dayShort(e) + ' ' + e.getDate() }; }
    if (V.mode === 'week') { var w = App.addDays(d, 6); return { k: 'Next 7 days', t: App.fmt.monthShort(d) + ' ' + d.getDate() + ' <i>–</i> ' + App.fmt.monthShort(w) + ' ' + w.getDate() }; }
    return { k: d.getFullYear(), t: App.fmt.month(d) };
  }
  function header() {
    var t = title();
    var isToday = V.mode === 'month' ? (V.date.getMonth() === App.now().getMonth()) : App.sameDay(V.date, App.now());
    return '<header class="cal-head">' +
      '<button class="icon-btn" data-nav="-1" aria-label="Previous">' + App.icon('left', 24) + '</button>' +
      '<div class="cal-title"><div class="serif">' + t.t + '</div><div class="label">' + t.k + '</div></div>' +
      '<button class="icon-btn" data-nav="1" aria-label="Next">' + App.icon('right', 24) + '</button>' +
      '<button class="btn btn--ghost' + (isToday ? ' is-hidden' : '') + '" data-today>Today</button>' +
      '<div class="seg">' + MODES.map(function (m) { return '<button class="' + (V.mode === m[0] ? 'is-on' : '') + '" data-mode="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '</header>';
  }

  function render() {
    var body = { day: dayView, '3day': threeDay, week: weekView, month: monthView }[V.mode]();
    V.el.innerHTML = '<div class="cal cal--' + V.mode + '">' + header() + '<div class="cal-body">' + body + '</div></div>';
    if (V.mode === 'month') fitMonth();
    var sc = V.el.querySelector('.grid-scroll');
    if (sc) {
      var now = App.now();
      sc.scrollTop = V.scroll != null ? V.scroll : Math.max(0, y(now) - 170);
      sc.addEventListener('scroll', function () { V.scroll = sc.scrollTop; });
    }
  }

  function nav(dir) {
    if (V.mode === 'month') V.date = new Date(V.date.getFullYear(), V.date.getMonth() + dir, 1);
    else V.date = App.addDays(V.date, dir * ({ day: 1, '3day': 3, week: 7 }[V.mode]));
    V.scroll = null;
    render();
  }

  function onClick(e) {
    var t;
    if ((t = e.target.closest('[data-ev]'))) return App.eventSheet(App.findEvent(t.dataset.ev));
    if ((t = e.target.closest('[data-more]'))) return moreSheet(t.dataset.more.split(','));
    if ((t = e.target.closest('[data-nav]'))) return nav(+t.dataset.nav);
    if ((t = e.target.closest('[data-today]'))) { V.date = App.dayStart(App.now()); if (V.mode === 'month') V.date.setDate(1); V.scroll = null; return render(); }
    // button[data-mode], not [data-mode]: #stage also carries data-mode, for the display mode
    // (day / ambient / night), and is an ancestor of everything, so the bare selector matched
    // it on every click in this view. This branch then swallowed clicks meant for the ones
    // below it — month cells, week columns and the add button — and set V.mode from the
    // stage's attribute instead, which is why tapping any day in Month opened the 1st.
    if ((t = e.target.closest('button[data-mode]'))) {
      V.mode = t.dataset.mode;
      if (V.mode === 'month') V.date = new Date(V.date.getFullYear(), V.date.getMonth(), 1);
      V.scroll = null;
      return render();
    }
    if ((t = e.target.closest('[data-day]'))) { V.mode = 'day'; V.date = new Date(+t.dataset.day); V.scroll = null; return render(); }
  }

  // Swipe left/right to change day (the only swipe gesture in the app)
  function swipe(el) {
    var sx, sy, st;
    el.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; st = Date.now(); });
    el.addEventListener('pointerup', function (e) {
      if (sx == null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 90 && Math.abs(dy) < 60 && Date.now() - st < 700 && !e.target.closest('.cal-head')) nav(dx < 0 ? 1 : -1);
    });
  }

  // ------------------------------------------------------------ sheets
  App.eventSheet = function (e) {
    if (!e) return;
    App.sheet(
      '<div class="evs" style="' + App.calStyle() + '">' +
      '<div class="evs-band"><div class="label label--on">' + App.fmt.rel(e.start) + ' · ' + App.fmt.month(e.start) + ' ' + e.start.getDate() + '</div>' +
      '<h2 class="serif">' + App.esc(e.title) + '</h2>' +
      '<div class="evs-time num">' + (e.allDay ? 'All day' : App.fmt.range(e.start, e.end)) + '</div></div>' +
      '<div class="evs-body">' +
      (e.travel ? '<div class="evs-row evs-leave">' + App.icon('car', 28) + '<div><b>Leave by ' + App.fmt.time(App.leaveBy(e)) + '</b><span>' + e.travel + ' min to get there</span></div></div>' : '') +
      (e.loc ? '<div class="evs-row">' + App.icon('pin', 28) + '<div><b>' + App.esc(App.place(e)) + '</b></div></div>' : '') +
      (e.notes ? '<div class="evs-notes serif">“' + App.esc(e.notes) + '”</div>' : '') +
      '</div></div>', { cls: 'sheet--event' });
  };

  function moreSheet(ids) {
    var list = ids.map(App.findEvent).filter(Boolean);
    App.sheet('<div class="sheet-pad"><div class="label">Overlapping</div><h2 class="serif sheet-h">' + list.length + ' more events</h2>' +
      '<div class="more-list">' + list.map(function (e) {
        return '<button class="more-row" data-ev="' + e.id + '" style="' + App.calStyle() + '"><i></i><b>' + App.esc(e.title) + '</b><span>' + App.fmt.range(e.start, e.end) + '</span></button>';
      }).join('') + '</div></div>', {
      onMount: function (s) { s.addEventListener('click', function (ev) { var t = ev.target.closest('[data-ev]'); if (t) App.eventSheet(App.findEvent(t.dataset.ev)); }); }
    });
  }

  // Arriving at the calendar always means "the week from today", never wherever the last person
  // left it: this is a wall panel, so the state someone walks up to has to be predictable.
  // V outlives a visit, and both the date and the mode have to be put back on every entry --
  // V.date used to be set only when null, and V.mode never at all, so the frame opened on
  // whatever date and mode the last tap had wandered off to. It also looked intermittent:
  // views are pre-built at startup (see app.js refreshStale), which pinned V.date to the
  // dayStart at boot, so after a day of uptime the calendar opened on "Yesterday".
  // (Opens on the rolling week, which is what this family's frame is for.)
  function enter() {
    V.mode = 'week';
    V.date = App.dayStart(App.now());
    V.scroll = null;
  }

  App.register('calendar', {
    show: function (el, opts) {
      if (!V.el) {
        V.el = el;
        el.addEventListener('click', onClick);
        swipe(el);
      }
      // A rerender (demo clock, or a feed refresh landing while the view is open) is not an
      // entry, so it leaves the view on the day being read.
      // Home's "+N more" opens one day directly.
      if (opts.day != null) { V.mode = 'day'; V.date = App.dayStart(new Date(opts.day)); V.scroll = null; }
      else if (!opts.rerender) enter();
      render();
    },
    // The rail tap usually lands here, not in show(): App.go only rebuilds a view that is
    // unbuilt or stale, and the calendar is neither by the time anyone presses the button.
    resume: function () { enter(); render(); }
  });
  App.on('minute', function () {
    if (App.current !== 'calendar') return;
    var line = V.el.querySelector('.now-line');
    var now = App.now();
    if (line) { line.style.top = y(now) + 'px'; line.querySelector('span').textContent = App.fmt.time(now, false); }
  });
  App.on('time', function () { V.date = App.dayStart(App.now()); V.scroll = null; });
})();
