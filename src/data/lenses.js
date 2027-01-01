/** Ways to filter the map: one memory, or one calendar year ("2024"). `null` is everything. */
import { TAG } from './history.js';
import { FIRST_YEAR } from './universe.js';

export const MEMORIES = [
  { id: 'past-favourites', tag: TAG.pastFavourite, name: 'Used to be on repeat', about: 'Played a lot, then dropped.' },
  { id: 'dormant', tag: TAG.dormant, name: 'Haven’t heard in a while', about: 'Nothing for at least four months.' },
  { id: 'staples', tag: TAG.staple, name: 'Never got old', about: 'Three or more years, still playing.' },
  { id: 'rotation', tag: TAG.rotation, name: 'In rotation', about: 'The last 60 days of the history.' }
];

const isYear = (lens) => /^20\d\d$/.test(lens);

export const isLens = (lens) => isYear(lens) || MEMORIES.some((m) => m.id === lens);

/** Plays of `node` in a year lens; all its plays otherwise. */
export const playsIn = (node, lens) => (lens && isYear(lens) ? node.years[lens - FIRST_YEAR] || 0 : node.plays);

export function matches(node, lens) {
  if (!lens) { return true; }
  if (isYear(lens)) { return playsIn(node, lens) > 0; }
  return Boolean(node.tags & MEMORIES.find((m) => m.id === lens).tag);
}
