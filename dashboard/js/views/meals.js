// Meals: this week's prepped meals (left) and the selected meal's recipe (right).
// Data: `meals` (weekday → [{ meal, recipe | name, notes, time }]) and `recipes` in family.json.
(function () {
  'use strict';
  var D = window.DATA;
  var DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var SLOT_HOUR = { breakfast: 8, brunch: 10, lunch: 12, snack: 15, dinner: 18, supper: 18 };
  var V = { el: null, day: null, idx: 0 };

  // ------------------------------------------------------------ helpers (also used by home.js)
  function hourOf(m) {
    if (m.time) return +String(m.time).split(':')[0];
    var h = SLOT_HOUR[String(m.meal || '').toLowerCase()];
    return h == null ? 12 : h;
  }
  function resolve(m) {
    var r = typeof m.recipe === 'string' ? D.recipes[m.recipe] : (m.recipe || null);
    return {
      slot: m.meal || 'Meal',
      name: m.name || (r && r.name) || (typeof m.recipe === 'string' ? m.recipe : 'Something good'),
      notes: m.notes || '',
      recipe: r,
      hour: hourOf(m)
    };
  }
  App.mealsOn = function (day) {
    return (D.meals[DOW[day.getDay()]] || []).map(resolve).sort(function (a, b) { return a.hour - b.hour; });
  };
  // The meal that matters right now: the first one today that isn't over yet.
  App.nextMealIndex = function (day) {
    var list = App.mealsOn(day), h = App.now().getHours();
    if (!App.sameDay(day, App.now())) return 0;
    for (var i = 0; i < list.length; i++) if (list[i].hour + 1 >= h) return i;
    return Math.max(0, list.length - 1);
  };
  function weekDays() {
    var today = App.dayStart(App.now()), start = DOW.indexOf(D.weekStart);
    var back = (today.getDay() - start + 7) % 7;
    return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return App.addDays(today, i - back); });
  }

  // ------------------------------------------------------------ render
  function week() {
    var now = App.now();
    return weekDays().map(function (d) {
      var list = App.mealsOn(d), today = App.sameDay(d, now), sel = V.day && App.sameDay(d, V.day);
      var past = d < App.dayStart(now);
      return '<div class="ml-day' + (today ? ' is-today' : '') + (past ? ' is-past' : '') + '">' +
        '<div class="ml-dh"><b>' + App.fmt.dayShort(d) + '</b><span class="num">' + d.getDate() + '</span></div>' +
        '<div class="ml-items">' + (list.length ? list.map(function (m, i) {
          return '<button class="ml-item' + (sel && i === V.idx ? ' is-on' : '') + '" data-day="' + (+d) + '" data-i="' + i + '">' +
            '<small>' + App.esc(m.slot) + '</small><span>' + App.esc(m.name) + '</span></button>';
        }).join('') : '<div class="ml-none serif"><i>Nothing planned</i></div>') + '</div>' +
        '</div>';
    }).join('');
  }

  function recipe() {
    var list = V.day ? App.mealsOn(V.day) : [], m = list[V.idx];
    if (!m) {
      return '<div class="ml-empty serif">No meals in the plan yet.<br><i>Add some to family.json.</i></div>';
    }
    var r = m.recipe;
    var kicker = App.fmt.rel(V.day) + ' · ' + App.esc(m.slot);
    var facts = r ? [
      r.serves ? '<span>' + App.icon('person', 22) + '<b>' + App.esc(r.serves) + '</b> servings</span>' : '',
      r.time ? '<span>' + App.icon('clock', 22) + '<b>' + App.esc(r.time) + '</b></span>' : ''
    ].join('') : '';
    var body = '';
    if (r) {
      body = '<div class="ml-cols">' +
        (r.ingredients && r.ingredients.length ? '<section><div class="label">Ingredients</div><ul class="ml-ing">' + r.ingredients.map(function (x) {
          return '<li><i></i>' + App.esc(x) + '</li>';
        }).join('') + '</ul></section>' : '') +
        (r.steps && r.steps.length ? '<section><div class="label">Method</div><ol class="ml-steps">' + r.steps.map(function (x, i) {
          return '<li><b class="num">' + (i + 1) + '</b><span>' + App.esc(x) + '</span></li>';
        }).join('') + '</ol></section>' : '') +
        '</div>' +
        (r.notes ? '<div class="ml-notes serif">“' + App.esc(r.notes) + '”</div>' : '');
    }
    return '<div class="label">' + kicker + '</div>' +
      '<h1 class="ml-title serif">' + App.esc(m.name) + '</h1>' +
      (facts ? '<div class="ml-facts">' + facts + '</div>' : '') +
      (r && r.reheat ? '<div class="ml-reheat">' + App.icon('bolt', 24) + '<div><b>Reheat</b><span>' + App.esc(r.reheat) + '</span></div></div>' : '') +
      (m.notes ? '<div class="ml-reheat ml-reheat--note">' + App.icon('star', 24) + '<div><b>Note</b><span>' + App.esc(m.notes) + '</span></div></div>' : '') +
      (r ? body : '<div class="ml-norecipe serif"><i>No recipe saved for this one.</i></div>');
  }

  function render() {
    V.el.innerHTML = '<div class="meals">' +
      '<div class="ml-week">' + week() + '</div>' +
      '<article class="ml-recipe card">' + recipe() + '</article>' +
      '</div>';
  }

  function enter(opts) {
    if (opts && opts.day != null) { V.day = App.dayStart(new Date(opts.day)); V.idx = opts.idx || 0; return; }
    V.day = App.dayStart(App.now());
    V.idx = App.nextMealIndex(V.day);
  }

  App.register('meals', {
    show: function (el, opts) {
      if (!V.el) {
        V.el = el;
        el.addEventListener('click', function (e) {
          var t = e.target.closest('[data-i]');
          if (!t) return;
          V.day = new Date(+t.dataset.day); V.idx = +t.dataset.i;
          render();
          var sc = V.el.querySelector('.ml-recipe'); if (sc) sc.scrollTop = 0;
        });
      }
      // Home's meal cards open a specific meal (opts.day/idx); a plain rerender keeps the selection.
      if (opts.day != null || !opts.rerender) enter(opts);
      render();
    },
    // Like the calendar: arriving at Meals always lands on today's next meal.
    resume: function () { enter(); render(); }
  });
  // A new day rolls the week forward.
  App.on('minute', function (n) {
    if (n.getHours() === 0 && n.getMinutes() === 0 && V.el) { enter(); render(); }
  });
})();
