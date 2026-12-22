// Shared state. Starts empty; js/config.js fills it from public/family.json (or the example file)
// and the live calendar, and js/weather.js fills in `weather`. Views read it at render time.
window.DATA = (function () {
  var n = 0;
  return {
    location: { name: 'Toronto', latitude: 43.6532, longitude: -79.3832, timezone: 'America/Toronto' },
    // The one calendar's colour (family.json "calendarColor"), as the CSS variables want it.
    cal: { color: '#2D5BFF', rgb: '45 91 255', ink: '#FFFFFF' },
    events: [], // { id, title, start, end, allDay, loc, notes, travel }
    // Dinner plans (js/mealplan.js): newest week first, plus lookups by YYYY-MM-DD.
    plans: [],
    dinners: {},
    preps: {},
    weather: null, // { now, hi, lo, hours: [{ time, t, c, p, uv }], days: [{ …, sunrise, sunset, light, uv }], fetched }
    air: null, // { aqi, pm25, peak, fetched } (US AQI)
    transitStops: [], // from family.json "transit"
    commutes: [], // from family.json "commutes" (see js/commute.js)
    daysOff: [], // family.json "daysOff": extra dates with no commutes (holidays: js/holidays.js)
    holidayOptions: { civic: true }, // family.json "civicHoliday": false to work that Monday
    routines: null, // from family.json "routines" (see js/views/routines.js); null = the built-in lists
    transit: null, // { stops: [{ route, name, toward, stopTitle, times: [ms] }], fetched }
    _eid: function () { return 'e' + (++n); }
  };
})();
