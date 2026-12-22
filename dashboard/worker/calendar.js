// Turns an iCalendar (.ics) feed into the plain event list the dashboard reads.
// Repeating events are expanded (RRULE, EXDATE and moved/cancelled single occurrences) for the
// window [from, to]. Timed events come back as UTC ISO strings, which the frame converts to its
// own clock; all-day events come back as YYYY-MM-DD dates (end date exclusive, as in iCalendar).
import ICAL from 'ical.js';

const MAX_OCCURRENCES = 20000; // a daily event that started decades ago still fits
const MAX_NOTES = 600;

function dateOnly(t) {
  return t.year + '-' + String(t.month).padStart(2, '0') + '-' + String(t.day).padStart(2, '0');
}

function cancelled(component) {
  return String(component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED';
}

function shape(item, start, end) {
  const allDay = start.isDate;
  if (!end) {
    end = start.clone();
    if (allDay) end.day += 1; else end.hour += 1;
  }
  const notes = (item.description || '').trim();
  return {
    title: item.summary || 'Busy',
    allDay,
    start: allDay ? dateOnly(start) : start.toJSDate().toISOString(),
    end: allDay ? dateOnly(end) : end.toJSDate().toISOString(),
    where: item.location || undefined,
    notes: notes ? notes.slice(0, MAX_NOTES) : undefined
  };
}

export function eventsFromIcs(text, from, to) {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const masters = [];
  const exceptions = new Map();
  for (const ve of root.getAllSubcomponents('vevent')) {
    if (ve.hasProperty('recurrence-id')) {
      const uid = ve.getFirstPropertyValue('uid');
      if (!exceptions.has(uid)) exceptions.set(uid, []);
      exceptions.get(uid).push(ve);
    } else {
      masters.push(ve);
    }
  }

  const out = [];
  for (const ve of masters) {
    if (cancelled(ve)) continue;
    const ev = new ICAL.Event(ve);
    for (const ex of exceptions.get(ev.uid) || []) ev.relateException(ex);

    if (!ev.isRecurring()) {
      const s = ev.startDate, e = ev.endDate;
      if (s.toJSDate() <= to && (e || s).toJSDate() >= from) out.push(shape(ev, s, e));
      continue;
    }
    const it = ev.iterator();
    let next, n = 0;
    while ((next = it.next()) && n++ < MAX_OCCURRENCES) {
      if (next.toJSDate() > to) break;
      const o = ev.getOccurrenceDetails(next);
      if ((o.endDate || o.startDate).toJSDate() < from) continue;
      if (cancelled(o.item.component)) continue;
      out.push(shape(o.item, o.startDate, o.endDate));
    }
  }
  return out;
}
