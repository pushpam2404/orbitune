/** Bottom of the screen: what you're looking at, and the years to filter by or play through. */
import { count } from '../data/history.js';
import { MEMORIES, matches } from '../data/lenses.js';
import { $, el } from './dom.js';
import { yearBars } from './yearBars.js';

const YEAR_MS = 2400;

export function setCaption(title, text) {
  $('caption-title').textContent = title;
  $('caption-text').textContent = text;
}

export function createDock({ universe, state, setLens, previewLens }) {
  const { totals, clusters, artists, songs } = universe;
  let playing = null;

  function pick(year) {
    stop();
    setLens(state.lens === year ? null : year);
  }

  function stop() {
    clearTimeout(playing);
    playing = null;
    render();
  }

  function play(i = 0) {
    if (i === totals.years.length) {
      stop();
      previewLens(null);
      return;
    }
    playing = setTimeout(() => play(i + 1), YEAR_MS);
    previewLens(String(2020 + i));
  }

  const playButton = el('button', { type: 'button', class: 'btn', onclick: () => (playing ? stop() : play()) });
  const everything = el('button', { type: 'button', class: 'btn', onclick: () => pick(null) }, 'All years');
  const bars = yearBars(totals.years, { onPick: pick });
  $('years').append(bars, el('div', { class: 'years-buttons' }, playButton, everything));

  function render() {
    const { lens } = state;
    playButton.textContent = playing ? 'Stop' : 'Play the years';
    everything.hidden = !lens;
    bars.querySelectorAll('.year').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.year === lens)));
    bars.classList.toggle('has-pick', Boolean(lens && !MEMORIES.some((m) => m.id === lens)));
    if (!lens) {
      setCaption('Everything I’ve pressed play on since 2020', `${count(totals.plays, 'play')} and ${totals.hours.toLocaleString('en')} hours. ${count(artists.length, 'artist')} and ${count(songs.length, 'song')} in ${clusters.length} clusters.`);
      return;
    }
    const here = artists.filter((a) => matches(a, lens)).length;
    const memory = MEMORIES.find((m) => m.id === lens);
    if (memory) { setCaption(memory.name, `${memory.about} ${count(here, 'artist')}, ${count(songs.filter((s) => matches(s, lens)).length, 'song')}.`); }
    else { setCaption(lens, `${count(totals.years[lens - 2020], 'play')}, ${count(here, 'artist')}. Planets are as big as that year made them.`); }
  }

  return { render };
}
