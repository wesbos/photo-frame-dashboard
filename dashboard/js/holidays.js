// Ontario's public holidays, worked out for any year (nothing to update each January), and the
// days off that skip the morning commutes.
//
// Statutory in Ontario (Employment Standards Act): New Year's Day, Family Day, Good Friday,
// Victoria Day, Canada Day, Labour Day, Thanksgiving, Christmas Day, Boxing Day.
// Also counted: the Civic Holiday (first Monday in August). It isn't statutory in Ontario, but
// most offices close; turn it off with "civicHoliday": false in family.json.
// When a fixed-date holiday falls on a weekend, the next weekday is the day off ("in lieu"):
// Christmas on a Saturday moves to Monday and Boxing Day to Tuesday.
(function () {
  'use strict';
  var App = window.App, D = window.DATA;
  var cache = {};

  function ymd(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  // The nth given weekday of a month (n = 1 for the first); weekday 0 = Sunday.
  function nth(y, m, wd, n) { var d = new Date(y, m, 1); d.setDate(1 + (wd - d.getDay() + 7) % 7 + (n - 1) * 7); return d; }
  // Easter Sunday (Gregorian, the "anonymous" algorithm).
  function easter(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31), day = (h + l - 7 * m + 114) % 31 + 1;
    return new Date(y, month - 1, day);
  }

  // { "Y-M-D": name } for one year, with the in-lieu weekdays.
  function year(y) {
    if (cache[y]) return cache[y];
    var out = {}, fixed = [];
    function add(d, name) { out[ymd(d)] = name; }
    var ny = new Date(y, 0, 1), canada = new Date(y, 6, 1), xmas = new Date(y, 11, 25), boxing = new Date(y, 11, 26);
    fixed.push([ny, 'New Year’s Day'], [canada, 'Canada Day'], [xmas, 'Christmas'], [boxing, 'Boxing Day']);
    add(nth(y, 1, 1, 3), 'Family Day');
    var gf = easter(y); gf.setDate(gf.getDate() - 2); add(gf, 'Good Friday');
    var vic = new Date(y, 4, 24); vic.setDate(24 - (vic.getDay() + 6) % 7); add(vic, 'Victoria Day');  // the Monday before May 25
    if (!D.holidayOptions || D.holidayOptions.civic !== false) add(nth(y, 7, 1, 1), 'Civic Holiday');
    add(nth(y, 8, 1, 1), 'Labour Day');
    add(nth(y, 9, 1, 2), 'Thanksgiving');
    fixed.forEach(function (f) { add(f[0], f[1]); });
    // Weekend ones: the next weekday that isn't already a holiday.
    fixed.forEach(function (f) {
      var d = new Date(f[0]);
      if (d.getDay() !== 0 && d.getDay() !== 6) return;
      do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6 || out[ymd(d)]);
      add(d, f[1] + ' (observed)');
    });
    return (cache[y] = out);
  }

  // The holiday's name on that day, or null.
  App.holiday = function (day) { var d = new Date(day); return year(d.getFullYear())[ymd(d)] || null; };

  // Why there's no commute that day: a holiday, an event with "closed" in its title that covers
  // the morning (all-day, or timed and spanning days, like a daycare's holiday closure; one that
  // starts at 2 PM leaves that morning alone), or a date in family.json "daysOff". Null otherwise.
  App.dayOff = function (day) {
    var d = App.dayStart(day), h = App.holiday(d);
    if (h) return h;
    var m0 = +d + 6 * 3600000, m1 = +d + 10 * 3600000;  // 6–10 AM
    var closed = App.events().filter(function (e) {
      return /\bclosed\b/i.test(e.title || '') && (e.allDay ? App.allDayOn(d).indexOf(e) >= 0 : e.start < m1 && e.end > m0);
    })[0];
    if (closed) return closed.title;
    var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return (D.daysOff || []).indexOf(key) >= 0 ? 'Day off' : null;
  };
})();
