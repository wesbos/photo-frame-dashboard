// Display controls: press and hold the sidebar clock. Lets you jump the clock to test how the
// screens look at other times of day, and switch between the idle and night screens.
(function () {
  'use strict';
  var $ = App.$;

  function calendarNote() {
    var c = App.calendar;
    if (!c) return 'Live calendar: <b>not connected</b>';
    var s = 'Live calendar: updated <b>' + App.fmt.time(new Date(c.updated)) + '</b>';
    if (c.error) s += '<br>Last try failed: ' + App.esc(c.error);
    return s;
  }

  function panelHTML() {
    var t = App.now();
    return '<div class="demo-panel">' +
      '<div class="demo-head"><div><div class="label label--light">Home HQ</div><h2 class="serif">Display</h2></div><button class="demo-x" data-demo-close>' + App.icon('x', 28) + '</button></div>' +
      '<div class="demo-sec"><div class="label label--light">Time of day · now ' + App.fmt.time(t) + '</div><div class="demo-grid">' +
      '<button data-time="7:10">7:10 AM</button><button data-time="12:05">12:05 PM</button><button data-time="17:30">5:30 PM</button><button data-time="23:40">11:40 PM</button><button data-time="real" class="' + (App.timeShifted ? '' : 'is-on') + '">Real time</button></div></div>' +
      '<div class="demo-sec"><div class="label label--light">Screens</div><div class="demo-grid">' +
      '<button data-mode="ambient">Idle</button><button data-mode="night">Night</button><button data-reload>Reload</button></div></div>' +
      '<p class="demo-note">' + (App.configSource ? 'Config: <b>' + App.esc(App.configSource) + '</b><br>' : '') + calendarNote() + '</p>' +
      '</div>';
  }
  App.openDemo = function () {
    var el = $('#demo');
    el.innerHTML = panelHTML();
    el.classList.add('is-open');
  };
  function close() { $('#demo').classList.remove('is-open'); }

  function onClick(e) {
    var b = e.target.closest('button');
    if (!b) { if (e.target === $('#demo')) close(); return; }
    if (b.hasAttribute('data-demo-close')) return close();
    if (b.hasAttribute('data-reload')) return location.reload();
    if (b.dataset.time) {
      App.timeShifted = b.dataset.time !== 'real';
      if (!App.timeShifted) App.setTime(null);
      else { var p = b.dataset.time.split(':'); App.setTime(+p[0], +p[1]); }
      App.openDemo();
      return;
    }
    if (b.dataset.mode) { close(); App.setMode(b.dataset.mode); }
  }

  App.on('ready', function () {
    $('#demo').addEventListener('click', onClick);
    App.hold($('#railClock'), 700, { done: App.openDemo });
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      var k = e.key.toLowerCase();
      if (k === 'd') { $('#demo').classList.contains('is-open') ? close() : App.openDemo(); }
      if (k === 'a') App.setMode('ambient');
      if (k === 'n') App.setMode('night');
      if (k === 'escape') { close(); App.closeSheet(); }
      var views = ['home', 'calendar', 'meals', 'weather', 'photos', 'routines'];
      if (k >= '1' && k <= String(views.length)) App.go(views[+k - 1]);
    });
  });
})();
