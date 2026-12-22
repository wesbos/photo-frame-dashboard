// Checks an uploaded dinner plan against meal-plan.schema.json (same rules, written out by hand:
// Workers can't run schema compilers that use eval). Returns { errors, warnings }, each a list
// of "path: problem" strings the uploading agent can act on.
export const FORMAT = 'home-hq/meal-plan@1';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const realDate = (s) => {
  if (typeof s !== 'string' || !DATE.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  return isNaN(d) || d.toISOString().slice(0, 10) !== s ? null : d;
};

export function checkPlan(p) {
  const errors = [], warnings = [];
  const err = (path, msg) => errors.push(path + ': ' + msg);

  function only(obj, path, allowed) {
    for (const k of Object.keys(obj)) if (!allowed.includes(k)) err(path + '.' + k, 'unknown field (allowed: ' + allowed.join(', ') + ')');
  }
  function str(v, path, { required = false, min = 0, max = Infinity } = {}) {
    if (v === undefined) { if (required) err(path, 'required'); return; }
    if (typeof v !== 'string') return err(path, 'must be a string');
    if (v.length < Math.max(min, required ? 1 : 0)) return err(path, 'must not be empty');
    if (v.length > max) err(path, 'longer than ' + max + ' characters');
  }
  function int(v, path, lo, hi) {
    if (v === undefined) return;
    if (!Number.isInteger(v)) return err(path, 'must be a whole number');
    if (v < lo || v > hi) err(path, 'must be between ' + lo + ' and ' + hi);
  }
  function date(v, path) {
    if (v === undefined) return err(path, 'required');
    if (!realDate(v)) err(path, 'must be a real date as YYYY-MM-DD');
  }
  function id(v, path) {
    if (typeof v !== 'string' || !ID.test(v)) err(path, 'must be an id of lowercase letters, digits and hyphens, e.g. "turkey-chili"');
  }

  if (!isObj(p)) return { errors: ['plan: must be a JSON object'], warnings };
  only(p, 'plan', ['format', 'weekStart', 'generatedAt', 'summary', 'days', 'recipes', 'prep']);
  if (p.format !== FORMAT) err('plan.format', 'must be "' + FORMAT + '"');
  date(p.weekStart, 'plan.weekStart');
  if (p.generatedAt !== undefined && (typeof p.generatedAt !== 'string' || isNaN(Date.parse(p.generatedAt)))) err('plan.generatedAt', 'must be an ISO 8601 date-time');
  str(p.summary, 'plan.summary', { max: 300 });

  // recipes
  const recipes = isObj(p.recipes) ? p.recipes : null;
  if (!recipes) err('plan.recipes', 'required, an object of recipes by id');
  for (const [rid, r] of Object.entries(recipes || {})) {
    const rp = 'plan.recipes["' + rid + '"]';
    id(rid, rp + ' (id)');
    if (!isObj(r)) { err(rp, 'must be an object'); continue; }
    only(r, rp, ['name', 'serves', 'activeMinutes', 'totalMinutes', 'ingredients', 'steps', 'storage', 'reheat', 'notes', 'tags']);
    str(r.name, rp + '.name', { required: true, max: 80 });
    int(r.serves, rp + '.serves', 1, 50);
    int(r.activeMinutes, rp + '.activeMinutes', 0, 720);
    int(r.totalMinutes, rp + '.totalMinutes', 1, 1440);
    if (!Array.isArray(r.ingredients) || !r.ingredients.length) err(rp + '.ingredients', 'required, a non-empty list');
    else {
      if (r.ingredients.length > 60) err(rp + '.ingredients', 'more than 60 items');
      r.ingredients.forEach((x, i) => {
        const ip = rp + '.ingredients[' + i + ']';
        if (!isObj(x)) return err(ip, 'must be an object: {"text": ...} or {"item": ..., "qty": ..., "unit": ...}');
        if ('text' in x) { only(x, ip, ['text']); str(x.text, ip + '.text', { required: true, max: 160 }); return; }
        only(x, ip, ['item', 'qty', 'unit', 'note']);
        str(x.item, ip + '.item', { required: true, max: 100 });
        if (x.qty !== undefined && !(typeof x.qty === 'number' && x.qty > 0 && isFinite(x.qty))) err(ip + '.qty', 'must be a number above 0');
        str(x.unit, ip + '.unit', { max: 20 });
        str(x.note, ip + '.note', { max: 100 });
      });
    }
    if (!Array.isArray(r.steps) || !r.steps.length) err(rp + '.steps', 'required, a non-empty list of strings');
    else {
      if (r.steps.length > 30) err(rp + '.steps', 'more than 30 steps');
      r.steps.forEach((s, i) => str(s, rp + '.steps[' + i + ']', { required: true, max: 500 }));
    }
    if (r.storage !== undefined) {
      if (!isObj(r.storage)) err(rp + '.storage', 'must be an object');
      else {
        only(r.storage, rp + '.storage', ['fridgeDays', 'freezes']);
        int(r.storage.fridgeDays, rp + '.storage.fridgeDays', 0, 14);
        if (r.storage.freezes !== undefined && typeof r.storage.freezes !== 'boolean') err(rp + '.storage.freezes', 'must be true or false');
      }
    }
    str(r.reheat, rp + '.reheat', { max: 200 });
    str(r.notes, rp + '.notes', { max: 300 });
    if (r.tags !== undefined) {
      if (!Array.isArray(r.tags) || r.tags.length > 10) err(rp + '.tags', 'must be a list of up to 10 strings');
      else r.tags.forEach((t, i) => str(t, rp + '.tags[' + i + ']', { max: 30 }));
    }
  }
  const known = (rid) => !!(recipes && Object.prototype.hasOwnProperty.call(recipes, rid));
  const used = new Set();

  // days
  const start = realDate(p.weekStart);
  if (!Array.isArray(p.days) || !p.days.length) err('plan.days', 'required, a non-empty list');
  else {
    if (p.days.length > 14) err('plan.days', 'more than 14 days');
    const seen = new Set();
    p.days.forEach((d, i) => {
      const dp = 'plan.days[' + i + ']';
      if (!isObj(d)) return err(dp, 'must be an object with date and dinner');
      only(d, dp, ['date', 'dinner']);
      date(d.date, dp + '.date');
      const dd = realDate(d.date);
      if (dd) {
        if (seen.has(d.date)) err(dp + '.date', d.date + ' appears twice');
        seen.add(d.date);
        if (start) {
          const off = Math.round((dd - start) / 864e5);
          if (off < 0 || off > 13) err(dp + '.date', 'must be within 14 days from weekStart (' + p.weekStart + ')');
        }
      }
      if (!('dinner' in d)) return err(dp + '.dinner', 'required (use null for no planned dinner)');
      if (d.dinner === null) return;
      const m = d.dinner, mp = dp + '.dinner';
      if (!isObj(m)) return err(mp, 'must be an object or null');
      only(m, mp, ['recipe', 'name', 'notes', 'portion']);
      if (m.recipe === undefined && m.name === undefined) err(mp, 'needs "recipe" (a recipe id) or "name"');
      if (m.recipe !== undefined) {
        id(m.recipe, mp + '.recipe');
        if (typeof m.recipe === 'string' && !known(m.recipe)) err(mp + '.recipe', '"' + m.recipe + '" is not in plan.recipes');
        used.add(m.recipe);
      }
      str(m.name, mp + '.name', { max: 80, required: m.name !== undefined });
      str(m.notes, mp + '.notes', { max: 300 });
      str(m.portion, mp + '.portion', { max: 60 });
    });
  }

  // prep (optional)
  if (p.prep !== undefined) {
    const pp = 'plan.prep', x = p.prep;
    if (!isObj(x)) err(pp, 'must be an object, or left out when there is no prep session');
    else {
      only(x, pp, ['date', 'start', 'totalMinutes', 'steps']);
      date(x.date, pp + '.date');
      if (x.start !== undefined && (typeof x.start !== 'string' || !HHMM.test(x.start))) err(pp + '.start', 'must be 24-hour HH:MM');
      int(x.totalMinutes, pp + '.totalMinutes', 1, 720);
      if (!Array.isArray(x.steps) || !x.steps.length) err(pp + '.steps', 'required, a non-empty list');
      else {
        if (x.steps.length > 40) err(pp + '.steps', 'more than 40 steps');
        x.steps.forEach((s, i) => {
          const sp = pp + '.steps[' + i + ']';
          if (!isObj(s)) return err(sp, 'must be an object with text');
          only(s, sp, ['text', 'minutes', 'recipes']);
          str(s.text, sp + '.text', { required: true, max: 300 });
          int(s.minutes, sp + '.minutes', 1, 300);
          if (s.recipes !== undefined) {
            if (!Array.isArray(s.recipes)) err(sp + '.recipes', 'must be a list of recipe ids');
            else s.recipes.forEach((rid, j) => {
              id(rid, sp + '.recipes[' + j + ']');
              if (typeof rid === 'string' && !known(rid)) err(sp + '.recipes[' + j + ']', '"' + rid + '" is not in plan.recipes');
            });
          }
        });
      }
    }
  }

  for (const rid of Object.keys(recipes || {})) if (!used.has(rid)) warnings.push('plan.recipes["' + rid + '"]: not used by any dinner');
  return { errors, warnings };
}
