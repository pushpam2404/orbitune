/** The side panel's three lists: clusters, memories, songs. */
import { count } from '../data/history.js';
import { MEMORIES, matches, playsIn } from '../data/lenses.js';
import { $, el, row } from './dom.js';

const LONGEST = 120;

export function createBrowse({ universe, state, select, setLens }) {
  const { clusters, songs } = universe;
  const byPlays = (a, b) => playsIn(b, state.lens) - playsIn(a, state.lens);
  const plays = (node) => `${playsIn(node, state.lens).toLocaleString('en')}`;

  const clusterPlays = (cluster) => (/^\d+$/.test(state.lens || '')
    ? playsIn(cluster, state.lens)
    : cluster.artists.reduce((sum, a) => sum + (matches(a, state.lens) ? a.plays : 0), 0));

  const lists = {
    clusters() {
      const ranked = clusters.map((cluster) => ({ cluster, total: clusterPlays(cluster) })).sort((a, b) => b.total - a.total);
      return [el('ol', { class: 'rows' }, ...ranked.map(({ cluster, total }) => row({
        node: cluster,
        sub: cluster.artists.filter((a) => matches(a, state.lens)).sort(byPlays).slice(0, 3).map((a) => a.name).join(', '),
        value: total.toLocaleString('en')
      }, select)))];
    },
    memories() {
      return MEMORIES.map((memory) => {
        const found = songs.filter((s) => matches(s, memory.id)).sort((a, b) => b.plays - a.plays);
        const on = state.lens === memory.id;
        return el('section', { class: 'memory' },
          el('header', {}, el('h2', {}, memory.name), el('button', { type: 'button', class: 'btn', 'aria-pressed': String(on), onclick: () => setLens(on ? null : memory.id) }, on ? 'Showing' : 'Show on map')),
          el('p', {}, `${memory.about} ${count(found.length, 'song')}.`),
          el('ul', { class: 'rows' }, ...found.slice(0, 6).map((song) => row({ node: song, sub: song.artist.name, value: song.plays }, select))));
      });
    },
    songs() {
      const found = songs.filter((s) => matches(s, state.lens)).sort(byPlays);
      return [
        el('p', { class: 'note' }, found.length > LONGEST ? `The top ${LONGEST} of ${found.length.toLocaleString('en')}. Search for the rest.` : count(found.length, 'song')),
        el('ol', { class: 'rows' }, ...found.slice(0, LONGEST).map((song) => row({ node: song, sub: song.artist.name, value: plays(song) }, select)))
      ];
    }
  };

  let tab = 'clusters';
  const render = () => $('list').replaceChildren(...lists[tab]());
  const tabs = [...document.querySelectorAll('[data-tab]')];
  const open = (button) => {
    tab = button.dataset.tab;
    tabs.forEach((t) => {
      t.setAttribute('aria-selected', String(t === button));
      t.tabIndex = t === button ? 0 : -1;
    });
    $('list').scrollTop = 0;
    render();
  };
  tabs.forEach((button, i) => {
    button.addEventListener('click', () => open(button));
    button.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) { return; }
      const next = tabs[(i + step + tabs.length) % tabs.length];
      next.focus();
      open(next);
    });
  });
  return { render };
}
