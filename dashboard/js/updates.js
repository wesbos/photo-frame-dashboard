// Keeps the frame on the latest deploy, and signed in to Cloudflare Access.
//
// - Every 5 minutes it asks the Worker for its version (`version`). When a new deploy is live,
//   the page reloads the next time nobody has touched the screen for 30 seconds.
// - If the Worker stops answering while the frame is online (for example the Cloudflare Access
//   sign-in has expired, so requests are sent to the sign-in page instead), it reloads through the
//   kiosk app, which signs in again with the frame's service token.
// Only on the live site (https); `npm run dev` and the kiosk's bundled copy skip it.
(function () {
  'use strict';
  var EVERY = 5 * 60 * 1000, IDLE = 30, FAILS = 3, MIN_GAP = 30 * 60 * 1000;
  var base = null, pending = false, fails = 0, lastHard = 0;

  // Through the kiosk when it's there: its reload sends the Access token; a plain reload can't.
  App.hardReload = function () {
    if (window.HomeHQ && typeof window.HomeHQ.reload === 'function') window.HomeHQ.reload();
    else location.reload();
  };

  function check() {
    fetch('version', { cache: 'no-store', redirect: 'error' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (v) {
        fails = 0;
        if (!v || !v.id) return;
        if (base === null) base = v.id;
        else if (v.id !== base) pending = true;
      })
      .catch(function () {
        fails++;
        if (fails >= FAILS && navigator.onLine && Date.now() - lastHard > MIN_GAP) {
          lastHard = Date.now();
          fails = 0;
          App.hardReload();
        }
      });
  }

  App.on('ready', function () {
    if (location.protocol !== 'https:') return;
    check();
    setInterval(check, EVERY);
    App.on('second', function () {
      if (pending && App.idleSeconds() >= IDLE) { pending = false; App.hardReload(); }
    });
  });
})();
