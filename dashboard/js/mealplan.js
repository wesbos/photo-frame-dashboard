// Weekly dinner plans, written by the meal-planning agent and served by the Worker at ./meals
// (format: worker/meal-plan.schema.json). Refreshed every 15 minutes, cached for offline boots.
// On the dev server there is no Worker, so the example plan is shown, moved to this week.
(function () {
  'use strict';
  var D = window.DATA;
  var KEY = 'hq-mealplans', EVERY = 15 * 60000, MAX_AGE = 14 * 864e5;
  var timer = null, failures = 0;

  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parseDay(s) { var a = String(s).split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }

  // plans → D.dinners (by date), D.preps (by date), D.plans (newest week first)
  function setPlans(plans, fetched, source) {
    plans = (plans || []).slice().sort(function (a, b) { return a.weekStart < b.weekStart ? -1 : 1; });
    var dinners = {}, preps = {};
    plans.forEach(function (p) {
      // A later plan wins for any date two plans both cover.
      (p.days || []).forEach(function (d) {
        if (!d.dinner) { dinners[d.date] = null; return; }
        var r = d.dinner.recipe ? p.recipes[d.dinner.recipe] || null : null;
        dinners[d.date] = {
          date: parseDay(d.date), name: d.dinner.name || (r && r.name) || d.dinner.recipe,
          recipe: r, recipeId: d.dinner.recipe || null, notes: d.dinner.notes || '', portion: d.dinner.portion || '',
          week: p.weekStart
        };
      });
      if (p.prep) {
        preps[p.prep.date] = {
          date: parseDay(p.prep.date), start: p.prep.start || null, totalMinutes: p.prep.totalMinutes || null,
          steps: (p.prep.steps || []).map(function (s) {
            return {
              text: s.text, minutes: s.minutes || null, ids: s.recipes || [],
              recipes: (s.recipes || []).map(function (id) { return p.recipes[id] ? p.recipes[id].name : id; })
            };
          }),
          week: p.weekStart
        };
      }
    });
    D.plans = plans.slice().reverse();
    D.dinners = dinners;
    D.preps = preps;
    App.mealPlan = { updated: fetched, source: source, error: null };
  }

  // ------------------------------------------------------------ lookups used by the views
  App.dinnerOn = function (day) { return D.dinners[ymd(day)] || null; };
  App.prepOn = function (day) { return D.preps[ymd(day)] || null; };
  // Is there any plan for this date (a null dinner still counts as planned)?
  App.planned = function (day) { return Object.prototype.hasOwnProperty.call(D.dinners, ymd(day)); };
  // The plan that covers `day` (newest wins), or null.
  App.planFor = function (day) {
    var k = ymd(day);
    for (var i = 0; i < D.plans.length; i++) {
      if ((D.plans[i].days || []).some(function (d) { return d.date === k; })) return D.plans[i];
    }
    return null;
  };
  // A prepped dinner eaten after its fridge life: say so, so it goes in the freezer on prep day.
  App.fridgeWarning = function (dinner) {
    if (!dinner || !dinner.recipe || !dinner.recipe.storage || dinner.recipe.storage.fridgeDays == null) return '';
    var prepDay = null;
    Object.keys(D.preps).forEach(function (k) {
      var p = D.preps[k];
      if (p.date <= dinner.date && (!prepDay || p.date > prepDay) && p.steps.some(function (s) { return s.ids.indexOf(dinner.recipeId) > -1; })) prepDay = p.date;
    });
    if (!prepDay) return '';
    var age = Math.round((dinner.date - prepDay) / 864e5), keep = dinner.recipe.storage.fridgeDays;
    if (age <= keep) return '';
    return dinner.recipe.storage.freezes
      ? 'Made ' + age + ' days earlier and keeps ' + keep + ' in the fridge: freeze it on prep day, thaw the night before.'
      : 'Made ' + age + ' days earlier but only keeps ' + keep + ' in the fridge.';
  };

  // ------------------------------------------------------------ loading
  function redraw() {
    App.emit('meals');
    if (App.current === 'meals') App.rerender();
  }
  function devExample() {
    // The example plan, with its dates moved so its first day is this week's Sunday.
    return fetch('meal-plan.example.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (p) {
      var sunday = App.dayStart(App.now()); sunday = App.addDays(sunday, -sunday.getDay());
      var shift = Math.round((sunday - parseDay(p.weekStart)) / 864e5);
      var move = function (s) { return ymd(App.addDays(parseDay(s), shift)); };
      p.weekStart = move(p.weekStart);
      p.days.forEach(function (d) { d.date = move(d.date); });
      if (p.prep) p.prep.date = move(p.prep.date);
      return { plans: [p] };
    });
  }
  function refresh() {
    clearTimeout(timer);
    fetch('meals', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        var t = Date.now();
        setPlans(data.plans, t, 'worker');
        failures = 0;
        try { localStorage.setItem(KEY, JSON.stringify({ t: t, plans: data.plans })); } catch (e) { /* ignore */ }
        redraw();
        timer = setTimeout(refresh, EVERY);
      })
      .catch(function (err) {
        if (import.meta.env.DEV && (!App.mealPlan || App.mealPlan.source === 'example')) {
          devExample().then(function (data) { setPlans(data.plans, Date.now(), 'example'); redraw(); });
          return;
        }
        if (App.mealPlan) App.mealPlan.error = String(err && err.message || err);
        failures++;
        timer = setTimeout(refresh, Math.min(EVERY, 15000 * Math.pow(2, failures - 1)));
      });
  }

  // Start empty, then show the cached plans at once (a reboot before Wi-Fi is up), then fetch.
  D.plans = []; D.dinners = {}; D.preps = {};
  try {
    var c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && Date.now() - c.t < MAX_AGE) setPlans(c.plans, c.t, 'cache');
  } catch (e) { /* ignore a bad cache */ }
  App.on('ready', refresh);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && (!App.mealPlan || Date.now() - App.mealPlan.updated > EVERY)) refresh();
  });
})();
