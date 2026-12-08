/**
 * The side panel's lists: clusters (the colour legend for the map), memories and songs.
 * Reads the shared app state; clicks go back out through `cb.onSelectNode` and `setLens`.
 */
import { nodeMatchesLens } from '../renderer/celestialFactory.js';
import { itemMetaLabel } from './detailPanel.js';
import { staggerRevealItems } from './motionFx.js';

const $ = (id) => document.getElementById(id);

export function createLegend(state, cb, { setLens }) {
  let suns = [];

  /** Clusters, largest first; clicking one flies to it and opens its details. */
  function renderClusters(newSuns) {
    suns = newSuns || [];
    const list = $('cluster-list');
    const lens = state.activeLens || 'all';
    const hasLens = lens !== 'all';

    list.replaceChildren(...suns
      .filter(sun => sun.meshGroup?.visible !== false)
      .slice()
      .sort((a, b) => (b.neighbors?.size || 0) - (a.neighbors?.size || 0))
      .map(sun => {
        const visibleArtists = [...(sun.neighbors || [])].flatMap(id => {
          const n = state.nodeMap.get(id);
          return n && n.type === 'artist' && n.meshGroup?.visible !== false ? [n] : [];
        });

        const li = document.createElement('li');
        li.className = 'cluster-item';
        li.tabIndex = 0;
        const swatch = document.createElement('span');
        swatch.className = 'cluster-swatch';
        swatch.style.background = sun.color;
        const text = document.createElement('span');
        const name = document.createElement('span');
        name.className = 'cluster-name';
        name.textContent = sun.name;
        const sub = document.createElement('span');
        sub.className = 'cluster-sub';
        const topNames = (sun.topArtists || sun.subgenres || []).slice(0, 3).join(', ');
        const songCnt = sun.trackCount ? ` · ${sun.trackCount} songs` : '';
        sub.textContent = `${topNames}${songCnt}`;
        text.append(name, sub);

        const count = document.createElement('span');
        count.className = 'cluster-count';
        if (hasLens) {
          const matchingArtists = visibleArtists.filter(n => nodeMatchesLens(n, lens)).length;
          count.textContent = `${matchingArtists}/${visibleArtists.length}`;
          count.title = 'Matching artists in this lens';
        } else {
          count.textContent = visibleArtists.length;
          count.title = 'Artists';
        }
        li.append(swatch, text, count);
        const select = () => cb.onSelectNode(sun);
        li.addEventListener('click', select);
        li.addEventListener('keydown', (e) => { if (e.key === 'Enter') {select();} });
        return li;
      }));

    staggerRevealItems(list, 'li', { limit: 35, staggerDelay: 0.015 });
    renderMemoriesView();
    renderSongsBrowser();
  }

  /**
   * Renders the "Memories" tab: curated sections for Past Favorites, Dormant Gems
   * ("Haven't heard in a while"), Early 2024 / 2025 Time Capsules, and All-Time Staples.
   */
  function renderMemoriesView() {
    const container = $('memories-list');
    if (!container) { return; }

    const tracks = state.nodes.filter(n => n.type === 'track' && n.meshGroup?.visible !== false && n.history?.plays);
    const artists = state.nodes.filter(n => n.type === 'artist' && n.meshGroup?.visible !== false && n.history?.plays);

    if (!tracks.length && !artists.length) {
      container.replaceChildren();
      const empty = document.createElement('p');
      empty.className = 'empty-note';
      empty.textContent = 'Import your Spotify streaming history (History, top right) to see past favorites, songs you haven’t heard in a while, and yearly time capsules.';
      container.append(empty);
      return;
    }

    const pastFavs = tracks
      .filter(t => t.history?.tags?.includes('past_fav'))
      .sort((a, b) => b.history.plays - a.history.plays)
      .slice(0, 12);

    const dormantGems = tracks
      .filter(t => t.history?.tags?.includes('dormant') && t.history.plays >= 10)
      .sort((a, b) => (b.history.plays * Math.sqrt(b.history.daysSinceLast)) - (a.history.plays * Math.sqrt(a.history.daysSinceLast)))
      .slice(0, 12);

    // Time capsules for the two most recent years in the history.
    const years = Object.keys(state.rawDataset?.historyMeta?.years || {}).sort().reverse().slice(0, 2);
    const yearTracks = (year) => tracks
      .filter(t => t.history?.peakYear === year)
      .sort((a, b) => (b.history.byYear?.[year] || 0) - (a.history.byYear?.[year] || 0))
      .slice(0, 10);

    const buildGroup = (title, subtitle, lensId, items) => {
      if (!items.length) { return null; }
      const sec = document.createElement('section');
      sec.className = 'memory-group';
      const head = document.createElement('div');
      head.className = 'memory-group-head';
      const h3 = document.createElement('h3');
      h3.textContent = title;
      const lensBtn = document.createElement('button');
      lensBtn.type = 'button';
      lensBtn.className = 'memory-lens-link';
      lensBtn.textContent = state.activeLens === lensId ? 'Showing in 3D' : 'Light up in 3D';
      lensBtn.addEventListener('click', () => setLens(state.activeLens === lensId ? 'all' : lensId));
      head.append(h3, lensBtn);

      const sub = document.createElement('p');
      sub.className = 'memory-group-sub';
      sub.textContent = subtitle;

      const ul = document.createElement('ul');
      ul.className = 'song-list';
      items.forEach(item => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.addEventListener('click', () => cb.onSelectNode(item));

        const main = document.createElement('span');
        main.className = 'song-main';
        const tSpan = document.createElement('span');
        tSpan.className = 'song-title';
        tSpan.textContent = item.name;
        const aSpan = document.createElement('span');
        aSpan.className = 'song-sub';
        aSpan.textContent = item.connectedArtists?.[0] || item.artistName || '';
        main.append(tSpan, aSpan);

        const meta = document.createElement('span');
        meta.className = 'song-meta';
        meta.textContent = itemMetaLabel(item);

        btn.append(main, meta);
        li.append(btn);
        ul.append(li);
      });

      sec.append(head, sub, ul);
      return sec;
    };

    const groups = [
      buildGroup(
        'Past Favorites',
        'Songs you played on repeat in earlier eras that faded from recent rotation.',
        'past_fav',
        pastFavs
      ),
      buildGroup(
        'Haven’t Heard in a While',
        'High-play songs untouched for 4+ months.',
        'dormant',
        dormantGems
      ),
      ...years.map((year, i) => buildGroup(
        i === 0 ? `${year} Favorites` : `${year} Time Capsule`,
        `Songs you had on heavy rotation in ${year}.`,
        Number(year) <= 2022 ? 'era_2020_2022' : `era_${year}`,
        yearTracks(year)
      ))
    ].filter(Boolean);

    container.replaceChildren(...groups);
    staggerRevealItems(container, '.memory-group', { limit: 8, staggerDelay: 0.03 });
  }

  /**
   * Renders the "Songs" tab: lets the user browse and sort all songs in the universe
   * (automatically filtered by the active Time & Memory Lens and history toggle).
   */
  function renderSongsBrowser() {
    const container = $('songs-browser');
    if (!container) { return; }

    const lens = state.activeLens || 'all';
    const allTracks = state.nodes
      .filter(n => n.type === 'track' && n.meshGroup?.visible !== false && nodeMatchesLens(n, lens))
      .sort((a, b) => (b.history?.plays || b.plays || 0) - (a.history?.plays || a.plays || 0));

    if (!allTracks.length) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = 'No songs match the selected filter.';
      container.replaceChildren(p);
      return;
    }

    const countNote = document.createElement('p');
    countNote.className = 'memory-group-sub';
    countNote.textContent = `Showing top ${Math.min(150, allTracks.length)} of ${allTracks.length.toLocaleString()} songs${lens !== 'all' ? ' in this lens' : ''}. Tap any song to fly to its moon.`;

    const ul = document.createElement('ul');
    ul.className = 'song-list';
    allTracks.slice(0, 150).forEach(t => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.addEventListener('click', () => cb.onSelectNode(t));

      const main = document.createElement('span');
      main.className = 'song-main';
      const title = document.createElement('span');
      title.className = 'song-title';
      title.textContent = t.name;
      const sub = document.createElement('span');
      sub.className = 'song-sub';
      sub.textContent = t.connectedArtists?.[0] || t.artistName || '';
      main.append(title, sub);

      const meta = document.createElement('span');
      meta.className = 'song-meta';
      meta.textContent = itemMetaLabel(t);

      btn.append(main, meta);
      li.append(btn);
      ul.append(li);
    });

    container.replaceChildren(countNote, ul);
    staggerRevealItems(ul, 'li', { limit: 30, staggerDelay: 0.015 });
  }

  return {
    renderClusters,
    renderMemoriesView,
    renderSongsBrowser,
    /** Redraws everything for the current lens, keeping the cluster set. */
    refresh: () => renderClusters(suns)
  };
}
