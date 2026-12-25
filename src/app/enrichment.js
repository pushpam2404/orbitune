/** Background genre lookups, and refreshing the map when enough have arrived. */
import { enrichArtists } from '../api/backendClient.js';
import { saveArtistMeta } from '../api/artistMetaCache.js';
import { loadLive } from './universe.js';

const MUSICBRAINZ_BATCH = 40;
// iTunes allows ~20 lookups a minute, one artist each.
const ITUNES_BATCH = 5;
// Waits after a batch that failed or got nowhere; the lookups stop when they run out.
const RETRY_DELAYS_MS = [10_000, 60_000, 300_000];
// Auto-refine every time this many artists get new genres (and once more when the
// lookups finish), after this long without interaction.
const AUTO_REFINE_EVERY = 200;
const AUTO_REFINE_IDLE_MS = 4000;

// The map refines itself as genres arrive, but only while you aren't exploring:
// never mid-gesture, never with something selected.
export function trackInteraction(app) {
  app.lastInteraction = performance.now();
  ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach(type =>
    window.addEventListener(type, () => { app.lastInteraction = performance.now(); }, { passive: true }));
}

function isIdle(app) {
  return !app.state.selectedNode && !app.hud.lens.isReplaying() && document.visibilityState === 'visible' &&
    performance.now() - app.lastInteraction > AUTO_REFINE_IDLE_MS;
}

async function lookUp(batch, source) {
  try {
    return await enrichArtists(batch, source);
  } catch (error) {
    return { artistMeta: {}, gaps: {}, warnings: [error.message] };
  }
}

/**
 * Looks everyone up on Wikidata/MusicBrainz first, then asks iTunes about the ones they
 * have no genres for. `app.genreGaps` remembers those across refines, so a refined map
 * doesn't start them over.
 */
export async function enrichInBackground(app, pendingArtists) {
  const { hud, genreGaps } = app;
  const run = ++app.enrichRun;
  const main = pendingArtists.filter(a => !genreGaps.has(a.id));
  const leftovers = pendingArtists.filter(a => genreGaps.has(a.id));
  let readyCount = 0;
  let failures = 0;

  const applyResolvedNow = async () => {
    app.enrichRun++;
    hud.updateEnrichmentStatus({ waitingCount: 0, readyOnReloadCount: 0 });
    await loadLive(app, { skipInitialEnrich: true, refine: true });
  };
  const showStatus = (waitingCount) =>
    hud.updateEnrichmentStatus({ waitingCount, readyOnReloadCount: readyCount, onApply: applyResolvedNow });

  showStatus(pendingArtists.length);

  while (main.length || leftovers.length) {
    const useItunes = !main.length;
    const queue = useItunes ? leftovers : main;
    const batch = queue.splice(0, useItunes ? ITUNES_BATCH : MUSICBRAINZ_BATCH);
    const { artistMeta, gaps, warnings } = await lookUp(batch, useItunes ? 'itunes' : 'musicbrainz');
    if (run !== app.enrichRun) { return; }

    Object.entries(artistMeta).forEach(([id, meta]) => {
      if (!meta.c.length) { meta.c = genreGaps.get(id)?.c || []; }
      if (meta.g.length) { readyCount++; }
    });
    saveArtistMeta(artistMeta);
    Object.entries(gaps).forEach(([id, meta]) => genreGaps.set(id, meta));
    leftovers.push(...batch.filter(a => gaps[a.id]));

    // Unfinished artists are never saved as blank: they go to the back of the queue.
    const unfinished = batch.filter(a => !artistMeta[a.id] && !gaps[a.id]);
    queue.push(...unfinished);
    if (unfinished.length === batch.length) {
      console.warn('Genre lookup got nowhere:', warnings.join(' '));
      if (failures === RETRY_DELAYS_MS.length) {
        showStatus(0);
        return;
      }
      await new Promise(resolve => { setTimeout(resolve, RETRY_DELAYS_MS[failures++]); });
      if (run !== app.enrichRun) { return; }
      continue;
    }
    failures = 0;

    const waitingCount = main.length + leftovers.length;
    if (readyCount > 0 && (waitingCount === 0 || readyCount >= AUTO_REFINE_EVERY) && isIdle(app)) {
      // The refined map starts its own lookup loop for whatever is still pending.
      void applyResolvedNow();
      return;
    }
    showStatus(waitingCount);
  }
}
