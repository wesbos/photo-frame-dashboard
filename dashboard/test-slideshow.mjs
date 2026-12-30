// Run with node --test dashboard/test-slideshow.mjs. No DOM or network needed.
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { DATA: {} };
globalThis.App = {};
await import('./js/slideshow.js');

function slideshow(options) {
  const slides = new App.Slideshow(null, options);
  slides.pick = () => ({ index: slides.count++ });
  slides.render = slide => { slides.current = slide; };
  slides.restart = () => {};
  return slides;
}

test('a forward-only slideshow retains no Previous entries', () => {
  const slides = slideshow({ keepHistory: false });
  for (let i = 0; i < 10000; i++) slides.next();
  assert.equal(slides.history.length, 0);
  slides.prev();
  assert.equal(slides.current.index, 9999);
});

test('Previous still retraces the exact slides by default', () => {
  const slides = slideshow();
  slides.next();
  const first = slides.current;
  slides.next();
  const second = slides.current;
  slides.next();
  slides.prev();
  assert.equal(slides.current, second);
  slides.prev();
  assert.equal(slides.current, first);
});
