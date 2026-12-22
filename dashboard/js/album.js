// Photos for the slideshow: the Google Photos shared albums, read by the Worker (worker/photos.js).
// Fetched every hour and kept in localStorage, so the frame still has photos after a reboot
// without Wi-Fi. Favourites are kept on this frame only (Google's page can't be written to).
(function () {
  'use strict';
  var D = window.DATA;
  var KEY = 'hq-photos', FAV = 'hq-photo-favs', EVERY = 60 * 60000;
  var timer = null, failures = 0;

  function favs() { try { return JSON.parse(localStorage.getItem(FAV) || '{}'); } catch (e) { return {}; } }
  App.setPhotoFav = function (p, on) {
    var f = favs();
    if (on) f[p.id] = 1; else delete f[p.id];
    try { localStorage.setItem(FAV, JSON.stringify(f)); } catch (e) { /* ignore */ }
    p.fav = on;
  };

  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  function setPhotos(list, t, source) {
    var f = favs();
    D.photos = (list || []).filter(function (p) { return p && p.url; }).map(function (p) {
      var taken = p.taken ? new Date(p.taken) : null;
      return {
        id: p.id, url: p.url, w: p.w, h: p.h,
        o: p.h > p.w * 1.05 ? 'p' : 'l',
        date: taken ? ymd(taken) : null,
        tag: taken ? ymd(taken) : null, // photos from the same day pair up
        fav: !!f[p.id]
      };
    });
    App.photoStatus = { updated: t, source: source, error: null };
  }

  function refresh() {
    clearTimeout(timer);
    fetch('photos', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        var t = Date.now();
        if (data.photos && data.photos.length) {
          setPhotos(data.photos, t, 'worker');
          try { localStorage.setItem(KEY, JSON.stringify({ t: t, photos: data.photos })); } catch (e) { /* full: keep going */ }
          App.emit('photos');
        }
        App.photoStatus = App.photoStatus || { updated: null, source: null };
        App.photoStatus.error = data.error || null;
        failures = 0;
        timer = setTimeout(refresh, EVERY);
      })
      .catch(function (err) {
        App.photoStatus = App.photoStatus || { updated: null, source: null };
        App.photoStatus.error = String(err && err.message || err);
        failures++;
        timer = setTimeout(refresh, Math.min(EVERY, 30000 * Math.pow(2, failures - 1)));
      });
  }

  D.photos = [];
  try {
    var c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && c.photos) setPhotos(c.photos, c.t, 'cache');
  } catch (e) { /* ignore a bad cache */ }
  App.on('ready', refresh);
})();
