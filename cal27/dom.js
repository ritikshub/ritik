// Small DOM helpers shared by the pages.
import { parseDay } from './logic.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== false && c != null));
  return el;
}

export const button = (label, onclick, cls = '', title) =>
  h('button', { type: 'button', class: cls, onclick, title, 'aria-label': title }, label);

export function icon(paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths;
  return svg;
}

// A pen drawing for each kind of plan, as on a sticky note.
const DOODLES = {
  big: 'M14 8 31 6.6 32 24 14.6 25ZM19 15.4 23.6 20 37 3.6',
  adventure: 'M3 25 14 9.6 20.4 18 27 7 44 25M10.8 14.4 13.6 16 16.4 13.2M23.6 12.8 27 14.6 30.6 11.6M38.5 3.6a3 3 0 1 0 .1 0M38.4.6V0M44 6.6H45M33 6.6H32',
  trip: 'M5 12.6C3 8.6 6.6 8 9.4 10.4L38 13.4C43.4 14 44 18.4 38.6 18.4L13 17.4C8.6 17 6.4 15.6 5 12.6ZM21 17.8 15.6 26H20L29 18M23 11.8 19 5H22.6L30 12.4M35 15.6H37',
  work: 'M9 10 39 9.4 39.6 25 9.4 25.4ZM18.6 9.6V5.4L29.4 5V9.4M9 16.4 21 18M27 18 39.4 16M21.4 15.6H27V20H21.4Z',
  people: 'M16 4.4a5.4 5.4 0 1 0 .1 0M33 5.4a4.9 4.9 0 1 0 .1 0M5.6 26.4C6 19.4 11 17.6 16 17.6S25.6 19.6 26.4 26.4M28.6 18.6C35.6 16.2 42 19.6 42.6 26.4M13.8 9.4V9.8M18 9.4V9.8M13.6 12Q16 13.8 18.2 12M31.2 9.8V10.2M35 9.8V10.2M31 12.2Q33 13.8 35.2 12.2',
  national: 'M11 27V2.6M11 4.4C18 1.6 27 7.4 39 4V20C27 23.4 18 17.6 11 20.4M11 9.8C18 7 27 12.8 39 9.4M11 15C18 12.2 27 18 39 14.6M25 10.6a1.7 1.7 0 1 0 .1 0',
};
export function doodle(kind) {
  const svg = icon(`<path d="${DOODLES[kind]}"/>`);
  svg.setAttribute('viewBox', '0 0 48 28');
  svg.setAttribute('class', 'doodle');
  return svg;
}

export const CLOSE = '<path d="M7 7l10 10M17 7 7 17"/>';
export const LEFT = '<path d="M14.5 6 8.5 12l6 6"/>';
export const RIGHT = '<path d="M9.5 6l6 6-6 6"/>';

export const nice = (key, options) => parseDay(key).toLocaleDateString('en-GB', options);

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
