import { FIRST_YEAR } from '../data/universe.js';
import { el } from './dom.js';

/** Plays per year as bars. With `onPick` each year is a button. */
export function yearBars(years, { onPick = null, active = null } = {}) {
  const most = Math.max(...years, 1);
  return el('div', { class: 'bars' }, ...years.map((plays, i) => {
    const year = String(FIRST_YEAR + i);
    const inside = [
      el('span', { class: 'bar', style: `--h:${plays ? Math.max(0.04, plays / most) : 0}` }),
      el('span', { class: 'bar-year' }, year)
    ];
    const title = `${year}: ${plays.toLocaleString('en')} plays`;
    if (!onPick) { return el('div', { class: 'year', title }, el('span', { class: 'bar-plays' }, plays ? plays.toLocaleString('en') : ''), ...inside); }
    return el('button', { type: 'button', class: 'year', title, 'aria-label': title, 'aria-pressed': String(active === year), 'data-year': year, onclick: () => onPick(year) }, ...inside);
  }));
}
