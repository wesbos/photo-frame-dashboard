// Settings: the gear under the sidebar clock. For now: the colour theme, and a way into the
// display controls (which also open by holding the clock).
(function () {
  'use strict';

  // A small picture of the theme: the page, a card, the strong block, the calendar colour and
  // the signal colours, drawn in its own colours.
  function preview(t) {
    var cal = t.cal || (window.DATA.calBase || window.DATA.cal).color;
    return '<span class="st-pv" style="background:' + t.paper + ';color:' + t.ink + '">' +
      '<span class="st-pv-rail" style="border-color:' + t.line + '"><i style="background:' + t.solid + '"></i><i style="background:' + t.line + '"></i><i style="background:' + t.line + '"></i></span>' +
      '<span class="st-pv-main">' +
      '<span class="st-pv-hero" style="background:' + t.solid + ';color:' + t.onSolid + '"><b>Aa</b><em style="background:' + t.onSolid2 + '"></em></span>' +
      '<span class="st-pv-card" style="background:' + t.card + '"><i style="background:' + cal + '"></i><i style="background:' + cal + ';opacity:.45"></i></span>' +
      '<span class="st-pv-dots"><i style="background:' + t.hot + '"></i><i style="background:' + t.soon + '"></i><i style="background:' + t.rain + '"></i><i style="background:' + t.ok + '"></i></span>' +
      '</span></span>';
  }

  function html() {
    var cur = App.theme().id;
    function group(dark) {
      return App.themes.filter(function (t) { return !!t.dark === dark; }).map(function (t) {
        return '<button class="st-theme' + (t.id === cur ? ' is-on' : '') + '" data-theme="' + t.id + '">' + preview(t) +
          '<span class="st-name"><b>' + App.esc(t.name) + '</b><small>' + App.esc(t.mood) + '</small></span>' +
          (t.id === cur ? '<span class="st-check">' + App.icon('check', 18) + '</span>' : '') + '</button>';
      }).join('');
    }
    return '<div class="sheet-pad st">' +
      '<div class="label">Settings</div><h2 class="serif sheet-h">Theme</h2>' +
      '<div class="st-sec label">Light</div><div class="st-grid">' + group(false) + '</div>' +
      '<div class="st-sec label">Dark</div><div class="st-grid">' + group(true) + '</div>' +
      '<div class="st-foot"><button class="btn btn--ghost" data-display>' + App.icon('clock', 20) + 'Display controls</button>' +
      '<small>Saved on this screen. Photos, the idle and night screens and Routines keep their own colours.</small></div>' +
      '</div>';
  }

  App.openSettings = function () {
    App.sheet(html(), {
      cls: 'sheet--settings',
      onMount: function (s, close) {
        s.addEventListener('click', function (e) {
          var t = e.target.closest('[data-theme]');
          if (t) {
            App.setTheme(t.dataset.theme);
            s.querySelector('.st').outerHTML = html();  // redraw the ticks, keep the sheet open
            return;
          }
          if (e.target.closest('[data-display]')) { close(); App.openDemo(); }
        });
      }
    });
  };

  App.on('ready', function () {
    document.getElementById('railSettings').addEventListener('click', App.openSettings);
  });
})();
