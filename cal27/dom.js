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
export const CLOSE = '<path d="M7 7l10 10M17 7 7 17"/>';
export const LEFT = '<path d="M14.5 6 8.5 12l6 6"/>';
export const RIGHT = '<path d="M9.5 6l6 6-6 6"/>';

export const nice = (key, options) => parseDay(key).toLocaleDateString('en-GB', options);

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
