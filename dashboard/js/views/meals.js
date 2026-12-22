// Meals: this week's dinners (left; plus the prep session when the plan has one, and next week
// once it's uploaded) and the selected dinner's recipe or the prep steps (right).
// Data: weekly plans from the meal-planning agent, via js/mealplan.js.
(function () {
  'use strict';
  var D = window.DATA;
  var V = { el: null, sel: null }; // sel: { type: 'dinner' | 'prep', day: Date }

  // ------------------------------------------------------------ formatting
  var FRACTIONS = { '0.25': '¼', '0.5': '½', '0.75': '¾', '0.33': '⅓', '0.67': '⅔' };
  function qty(n) {
    var whole = Math.floor(n), frac = (Math.round((n - whole) * 100) / 100).toFixed(2).replace(/0$/, '');
    if (frac === '0.0') return String(whole);
    if (FRACTIONS[frac]) return (whole ? whole : '') + FRACTIONS[frac];
    return String(Math.round(n * 100) / 100);
  }
  function ingredient(x) {
    if (x.text) return App.esc(x.text);
    var amount = x.qty != null ? qty(x.qty) + (x.unit ? ' ' + x.unit : '') : '';
    return (amount ? '<b>' + App.esc(amount) + '</b> ' : '') + App.esc(x.item) + (x.note ? '<small>, ' + App.esc(x.note) + '</small>' : '');
  }
  function mins(n) { return n >= 60 ? Math.floor(n / 60) + ' h' + (n % 60 ? ' ' + (n % 60) + ' min' : '') : n + ' min'; }
  function at(day, hhmm, plusMin) {
    var p = hhmm.split(':'), d = new Date(day); d.setHours(+p[0], +p[1] + (plusMin || 0), 0, 0); return d;
  }

  // ------------------------------------------------------------ which days to list
  // This week = the plan that covers today (or the next one coming). Next week = a later plan.
  function weeks() {
    var today = App.dayStart(App.now()), plans = D.plans.slice().reverse(); // oldest first
    var cur = App.planFor(today) || plans.filter(function (p) { return App.dayStart(new Date(p.weekStart + 'T00:00')) > today; })[0] || null;
    var out = [];
    if (cur) out.push({ label: 'This week', plan: cur });
    else out.push({ label: 'This week', plan: null, days: [0, 1, 2, 3, 4, 5, 6].map(function (i) { return App.addDays(today, i); }) });
    var next = cur && plans.filter(function (p) { return p.weekStart > cur.weekStart; })[0];
    if (next) out.push({ label: 'Next week', plan: next });
    out.forEach(function (w) {
      if (w.plan) w.days = w.plan.days.map(function (d) { var a = d.date.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }).sort(function (a, b) { return a - b; });
    });
    return out;
  }

  // ------------------------------------------------------------ left column
  function row(d) {
    var now = App.now(), dn = App.dinnerOn(d), prep = App.prepOn(d), html = '';
    var past = d < App.dayStart(now), isToday = App.sameDay(d, now);
    var on = function (type) { return V.sel && V.sel.type === type && App.sameDay(V.sel.day, d) ? ' is-on' : ''; };
    if (prep) {
      html += '<button class="ml-prep' + on('prep') + (past ? ' is-past' : '') + '" data-type="prep" data-day="' + (+d) + '">' +
        App.icon('clock', 20) + '<span><b>Prep session</b><small>' + App.fmt.dayShort(d) + (prep.start ? ' · ' + App.fmt.time(at(d, prep.start)) : '') +
        (prep.totalMinutes ? ' · ' + mins(prep.totalMinutes) : '') + '</small></span></button>';
    }
    var sub = dn ? (dn.notes || dn.portion || (dn.recipe && dn.recipe.reheat) || '') : '';
    html += '<div class="ml-day' + (isToday ? ' is-today' : '') + (past ? ' is-past' : '') + '">' +
      '<div class="ml-dh"><b>' + App.fmt.dayShort(d) + '</b><span class="num">' + d.getDate() + '</span></div>' +
      (dn ? '<button class="ml-item' + on('dinner') + '" data-type="dinner" data-day="' + (+d) + '"><span>' + App.esc(dn.name) + '</span>' +
        (sub ? '<small>' + App.esc(sub) + '</small>' : '') + '</button>'
        : '<div class="ml-none serif"><i>' + (App.planned(d) ? 'No dinner planned' : 'Not planned yet') + '</i></div>') +
      '</div>';
    return html;
  }
  function list() {
    var ws = weeks(), status = App.mealPlan;
    var head = '';
    if (!D.plans.length) head = '<div class="ml-wait">' + (status ? 'No meal plan uploaded yet.' : 'Getting the meal plan…') + '</div>';
    return head + ws.map(function (w, i) {
      return '<div class="ml-wk"><div class="label">' + w.label + (w.plan ? ' · from ' + App.fmt.monthShort(w.days[0]) + ' ' + w.days[0].getDate() : '') + '</div>' +
        (w.plan && w.plan.summary && i === 0 ? '<p class="ml-sum serif">' + App.esc(w.plan.summary) + '</p>' : '') +
        w.days.map(row).join('') + '</div>';
    }).join('');
  }

  // ------------------------------------------------------------ right column
  function box(icon, title, text, cls) {
    return '<div class="ml-reheat' + (cls ? ' ' + cls : '') + '">' + App.icon(icon, 24) + '<div><b>' + title + '</b><span>' + App.esc(text) + '</span></div></div>';
  }
  function dinnerCard(d) {
    var dn = App.dinnerOn(d);
    if (!dn) return '<div class="ml-empty serif"><div>' + (App.planned(d) ? 'No dinner planned' : 'Nothing planned') + '<br><i>for ' + App.fmt.rel(d).toLowerCase() + '.</i></div></div>';
    var r = dn.recipe, warn = App.fridgeWarning(dn);
    var facts = r ? [
      r.serves ? '<span>' + App.icon('person', 22) + '<b>' + r.serves + '</b> servings</span>' : '',
      r.totalMinutes ? '<span>' + App.icon('clock', 22) + '<b>' + mins(r.totalMinutes) + '</b>' + (r.activeMinutes != null ? ' · ' + mins(r.activeMinutes) + ' hands-on' : '') + '</span>' : '',
      r.storage && r.storage.fridgeDays != null ? '<span>' + App.icon('box', 22) + 'Keeps <b>' + r.storage.fridgeDays + ' days</b>' + (r.storage.freezes ? ' · freezes' : '') + '</span>' : ''
    ].join('') : '';
    return '<div class="label">' + App.fmt.rel(d) + ' · Dinner</div>' +
      '<h1 class="ml-title serif">' + App.esc(dn.name) + '</h1>' +
      (facts ? '<div class="ml-facts">' + facts + '</div>' : '') +
      (warn ? box('bell', 'Storage', warn, 'ml-reheat--warn') : '') +
      (r && r.reheat ? box('bolt', 'Reheat', r.reheat) : '') +
      (dn.notes || dn.portion ? box('star', 'Note', [dn.notes, dn.portion].filter(Boolean).join(' · '), 'ml-reheat--note') : '') +
      (r ? '<div class="ml-cols">' +
        '<section><div class="label">Ingredients</div><ul class="ml-ing">' + r.ingredients.map(function (x) { return '<li><i></i><span>' + ingredient(x) + '</span></li>'; }).join('') + '</ul></section>' +
        '<section><div class="label">Method</div><ol class="ml-steps">' + r.steps.map(function (x, i) {
          return '<li><b class="num">' + (i + 1) + '</b><span>' + App.esc(x) + '</span></li>';
        }).join('') + '</ol></section></div>' +
        (r.notes ? '<div class="ml-notes serif">“' + App.esc(r.notes) + '”</div>' : '')
        : '<div class="ml-norecipe serif"><i>No recipe for this one.</i></div>');
  }
  function prepCard(d) {
    var p = App.prepOn(d);
    if (!p) return dinnerCard(d);
    var names = {};
    p.steps.forEach(function (s) { s.recipes.forEach(function (n) { names[n] = 1; }); });
    var t = 0;
    return '<div class="label">' + App.fmt.rel(d) + (p.start ? ' · ' + App.fmt.time(at(d, p.start)) : '') + '</div>' +
      '<h1 class="ml-title serif">Prep session</h1>' +
      '<div class="ml-facts">' +
      (p.totalMinutes ? '<span>' + App.icon('clock', 22) + '<b>' + mins(p.totalMinutes) + '</b></span>' : '') +
      (Object.keys(names).length ? '<span>' + App.icon('utensils', 22) + App.esc(Object.keys(names).join(', ')) + '</span>' : '') +
      '</div>' +
      '<ol class="ml-steps ml-prep-steps">' + p.steps.map(function (s, i) {
        var when = p.start ? App.fmt.time(at(d, p.start, t), false) : '';
        t += s.minutes || 0;
        return '<li><b class="num">' + (i + 1) + '</b><span>' + App.esc(s.text) +
          '<small>' + [when, s.minutes ? s.minutes + ' min' : '', s.recipes.join(', ')].filter(Boolean).map(App.esc).join(' · ') + '</small></span></li>';
      }).join('') + '</ol>';
  }

  function render() {
    if (!V.sel) enter();
    V.el.innerHTML = '<div class="meals">' +
      '<div class="ml-week">' + list() + '</div>' +
      '<article class="ml-recipe card">' + (V.sel.type === 'prep' ? prepCard(V.sel.day) : dinnerCard(V.sel.day)) + '</article>' +
      '</div>';
    var on = V.el.querySelector('.ml-week .is-on');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }

  // Arriving: today's prep session if there's one and it's before 4 PM, otherwise tonight's dinner.
  function enter(opts) {
    if (opts && opts.day != null) { V.sel = { type: opts.type || 'dinner', day: App.dayStart(new Date(opts.day)) }; return; }
    var today = App.dayStart(App.now());
    V.sel = { type: App.prepOn(today) && App.now().getHours() < 16 ? 'prep' : 'dinner', day: today };
  }

  App.register('meals', {
    show: function (el, opts) {
      if (!V.el) {
        V.el = el;
        el.addEventListener('click', function (e) {
          var t = e.target.closest('[data-type]');
          if (!t) return;
          V.sel = { type: t.dataset.type, day: new Date(+t.dataset.day) };
          render();
          var sc = V.el.querySelector('.ml-recipe'); if (sc) sc.scrollTop = 0;
        });
      }
      // Home's cards open a specific day (opts.day/type); a plain rerender keeps the selection.
      if (opts.day != null || !opts.rerender) enter(opts);
      render();
    },
    resume: function () { enter(); render(); }
  });
  App.on('minute', function (n) {
    if (n.getHours() === 0 && n.getMinutes() === 0 && V.el) { enter(); render(); }
  });
})();
