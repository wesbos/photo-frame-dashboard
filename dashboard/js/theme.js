// Colour themes. Each one is a complete, hand-tuned set: page, cards, text, the strong block
// (hero card, today, selected), the calendar colour and the signal colours. The palettes are the
// published ones (the same ones Ghostty and Omarchy ship); only the roles are ours.
// The choice is kept on the frame (localStorage), so each screen can have its own.
(function () {
  'use strict';
  var App = window.App, D = window.DATA, KEY = 'hq-theme';

  App.themes = [
    { id: 'paper', name: 'Paper', mood: 'Warm newsprint and ink', dark: false,
      paper: '#F2EEE6', paper2: '#E8E2D5', card: '#FBF9F4', ink: '#111111', ink2: '#3B3934', mute: '#7A756B', line: '#D6CFC0',
      solid: '#111111', onSolid: '#F2EEE6', onSolid2: '#B8B3A9', cal: null,
      hot: '#E4007C', onHot: '#FFFFFF', soon: '#F2B100', onSoon: '#111111', rain: '#1F6FEB', rainOnSolid: '#8DB4FF',
      warnInk: '#B0006A', warnOnSolid: '#FFB3D9', alert: '#E5261E', ok: '#00A36C', amber: '#FF9500',
      sun: '#F2B100', moon: '#6B5FB5', snow: '#5FA3D9' },
    // Rosé Pine Dawn: soho vibes, the light variant.
    { id: 'rose-pine-dawn', name: 'Rosé Pine Dawn', mood: 'Soft parchment, pine and iris', dark: false,
      paper: '#FAF4ED', paper2: '#F2E9E1', card: '#FFFAF3', ink: '#575279', ink2: '#797593', mute: '#9893A5', line: '#DFDAD9',
      solid: '#286983', onSolid: '#FAF4ED', onSolid2: '#BBCACD', cal: '#907AA9',
      hot: '#B4637A', onHot: '#FAF4ED', soon: '#EA9D34', onSoon: '#575279', rain: '#56949F', rainOnSolid: '#9CCFD8',
      warnInk: '#B4637A', warnOnSolid: '#EBBCBA', alert: '#B4637A', ok: '#286983', amber: '#EA9D34',
      sun: '#EA9D34', moon: '#907AA9', snow: '#56949F' },
    // Catppuccin Latte: the light flavour.
    { id: 'catppuccin-latte', name: 'Catppuccin Latte', mood: 'Cool pastel daylight', dark: false,
      paper: '#EFF1F5', paper2: '#E6E9EF', card: '#FFFFFF', ink: '#4C4F69', ink2: '#5C5F77', mute: '#8C8FA1', line: '#CCD0DA',
      solid: '#4C4F69', onSolid: '#EFF1F5', onSolid2: '#BEC0CB', cal: '#8839EF',
      hot: '#D20F39', onHot: '#FFFFFF', soon: '#DF8E1D', onSoon: '#4C4F69', rain: '#1E66F5', rainOnSolid: '#89B4FA',
      warnInk: '#D20F39', warnOnSolid: '#F5C2E7', alert: '#D20F39', ok: '#40A02B', amber: '#FE640B',
      sun: '#DF8E1D', moon: '#7287FD', snow: '#04A5E5' },
    // Tokyo Night: Omarchy's default.
    { id: 'tokyo-night', name: 'Tokyo Night', mood: 'Neon city after dark', dark: true,
      paper: '#1A1B26', paper2: '#16161E', card: '#24283B', ink: '#C0CAF5', ink2: '#A9B1D6', mute: '#737AA2', line: '#3B4261',
      solid: '#7AA2F7', onSolid: '#1A1B26', onSolid2: '#374465', cal: '#BB9AF7',
      hot: '#F7768E', onHot: '#1A1B26', soon: '#E0AF68', onSoon: '#1A1B26', rain: '#7DCFFF', rainOnSolid: '#16161E',
      warnInk: '#F7768E', warnOnSolid: '#6B1730', alert: '#F7768E', ok: '#9ECE6A', amber: '#FF9E64',
      sun: '#E0AF68', moon: '#BB9AF7', snow: '#B4F9F8' },
    // Everforest: the medium dark background.
    { id: 'everforest', name: 'Everforest', mood: 'Forest green, easy on the eyes', dark: true,
      paper: '#2D353B', paper2: '#232A2E', card: '#343F44', ink: '#D3C6AA', ink2: '#9DA9A0', mute: '#859289', line: '#475258',
      solid: '#A7C080', onSolid: '#2D353B', onSolid2: '#525F50', cal: '#7FBBB3',
      hot: '#E67E80', onHot: '#2D353B', soon: '#DBBC7F', onSoon: '#2D353B', rain: '#7FBBB3', rainOnSolid: '#2D353B',
      warnInk: '#E67E80', warnOnSolid: '#7A2E30', alert: '#E67E80', ok: '#A7C080', amber: '#E69875',
      sun: '#DBBC7F', moon: '#D699B6', snow: '#83C092' },
    // Kanagawa (Wave): after Hokusai's Great Wave.
    { id: 'kanagawa', name: 'Kanagawa', mood: 'Hokusai ink, autumn gold', dark: true,
      paper: '#1F1F28', paper2: '#16161D', card: '#2A2A37', ink: '#DCD7BA', ink2: '#C8C093', mute: '#727169', line: '#363646',
      solid: '#DCA561', onSolid: '#1F1F28', onSolid2: '#584739', cal: '#7E9CD8',
      hot: '#E46876', onHot: '#1F1F28', soon: '#FFA066', onSoon: '#1F1F28', rain: '#7FB4CA', rainOnSolid: '#223249',
      warnInk: '#E46876', warnOnSolid: '#7A2632', alert: '#E82424', ok: '#98BB6C', amber: '#FFA066',
      sun: '#E6C384', moon: '#957FB8', snow: '#A3D4D5' }
  ];

  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function inkFor(c) { var l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; return l > 0.62 ? '#111111' : '#FFFFFF'; }
  function find(id) { return App.themes.filter(function (t) { return t.id === id; })[0] || App.themes[0]; }

  App.theme = function () { var id = null; try { id = localStorage.getItem(KEY); } catch (e) {} return find(id); };

  // Puts a theme's colours on the page. Paper keeps the calendar colour from family.json.
  App.applyTheme = function (t) {
    t = t || App.theme();
    var s = document.documentElement.style;
    var vars = {
      '--paper': t.paper, '--paper-2': t.paper2, '--card': t.card, '--ink': t.ink, '--ink-rgb': rgb(t.ink).join(' '),
      '--ink-2': t.ink2, '--mute': t.mute, '--line': t.line,
      '--solid': t.solid, '--on-solid': t.onSolid, '--on-solid-rgb': rgb(t.onSolid).join(' '), '--on-solid-2': t.onSolid2,
      '--hot': t.hot, '--hot-rgb': rgb(t.hot).join(' '), '--on-hot': t.onHot, '--soon': t.soon, '--on-soon': t.onSoon,
      '--rain': t.rain, '--rain-rgb': rgb(t.rain).join(' '), '--rain-on-solid': t.rainOnSolid,
      '--warn-ink': t.warnInk, '--warn-on-solid': t.warnOnSolid,
      '--alert': t.alert, '--alert-rgb': rgb(t.alert).join(' '), '--ok': t.ok, '--amber': t.amber, '--amber-rgb': rgb(t.amber).join(' '),
      '--wx-sun': t.sun, '--wx-moon': t.moon, '--wx-snow': t.snow
    };
    Object.keys(vars).forEach(function (k) { s.setProperty(k, vars[k]); });
    document.documentElement.setAttribute('data-theme', t.id);
    document.documentElement.classList.toggle('is-dark', !!t.dark);
    if (!D.calBase) D.calBase = D.cal;
    D.cal = t.cal ? { color: t.cal, rgb: rgb(t.cal).join(' '), ink: t.dark ? t.paper : inkFor(rgb(t.cal)) } : D.calBase;
  };

  App.setTheme = function (id) {
    try { localStorage.setItem(KEY, id); } catch (e) {}
    App.applyTheme(find(id));
    App.emit('data');  // everything repaints with the new calendar colour
  };

  App.applyTheme();  // straight away, so the first paint is already in the right colours
})();
