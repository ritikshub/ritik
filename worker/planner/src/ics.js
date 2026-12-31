import ICAL from 'ical.js';

const pad = (n) => String(n).padStart(2, '0');
const day = (t) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;

function shape(item, start, end) {
  const title = item.summary || '(no title)';
  return start.isDate
    ? { title, allDay: true, day: day(start), endDay: day(end) }
    : {
        title, allDay: false,
        start: start.toJSDate().toISOString(), end: end.toJSDate().toISOString(),
      };
}

const cancelled = (item) =>
  item.component.getFirstPropertyValue('status') === 'CANCELLED';

// Every event between two instants, with repeats written out one by one.
export function expand(text, from, to) {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const zone of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(zone);

  const masters = new Map();
  const changed = [];
  for (const component of root.getAllSubcomponents('vevent')) {
    // An empty list stops ical.js rescanning the whole calendar for every event.
    const event = new ICAL.Event(component, { exceptions: [] });
    if (event.isRecurrenceException()) changed.push(event);
    else masters.set(event.uid, event);
  }
  for (const event of changed) masters.get(event.uid)?.relateException(event);

  const out = [];
  const keep = (item, start, end) => {
    if (cancelled(item)) return;
    const a = start.toJSDate();
    const b = end.toJSDate();
    if (a < to && (b > from || a >= from)) out.push(shape(item, start, end));
  };

  for (const event of masters.values()) {
    if (!event.isRecurring()) {
      keep(event, event.startDate, event.endDate);
      continue;
    }
    const it = event.iterator();
    for (let i = 0, next; i < 20000 && (next = it.next()); i++) {
      if (next.toJSDate() >= to) break;
      const found = event.getOccurrenceDetails(next);
      // Moved or cancelled occurrences are handled from `changed` below.
      if (found.item === event) keep(event, found.startDate, found.endDate);
    }
  }
  for (const event of changed) keep(event, event.startDate, event.endDate);

  return out.sort((a, b) => (a.start || a.day).localeCompare(b.start || b.day));
}
