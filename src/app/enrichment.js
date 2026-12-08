/** Background genre lookups, and refreshing the map when enough have arrived. */
import { enrichArtists } from '../api/backendClient.js';
import { saveArtistMeta } from '../api/artistMetaCache.js';
import { loadLive } from './universe.js';

const ENRICH_BATCH = 40;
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

export async function enrichInBackground(app, unenrichedArtists) {
  const { hud } = app;
  const run = ++app.enrichRun;
  let waitingToFetchCount = unenrichedArtists.length;
  let newlyResolvedForReloadCount = 0;

  const applyResolvedNow = async () => {
    app.enrichRun++;
    hud.updateEnrichmentStatus({ waitingCount: 0, readyOnReloadCount: 0 });
    await loadLive(app, { skipInitialEnrich: true, refine: true });
  };

  hud.updateEnrichmentStatus({
    waitingCount: waitingToFetchCount,
    readyOnReloadCount: newlyResolvedForReloadCount,
    onApply: applyResolvedNow
  });

  for (let i = 0; i < unenrichedArtists.length && run === app.enrichRun; i += ENRICH_BATCH) {
    const batch = unenrichedArtists.slice(i, i + ENRICH_BATCH);
    try {
      // Calls Wikidata/Last.fm/MusicBrainz ONLY (never Spotify)
      const { artistMeta } = await enrichArtists(batch);
      if (run !== app.enrichRun) { return; }

      const toSave = {};
      for (const item of batch) {
        const id = item.id || item;
        // An artist missing from the reply ran out of time (or Last.fm still owes a lookup):
        // leave it unsaved so the next load tries again instead of caching a blank.
        const meta = artistMeta?.[id];
        if (!meta) { continue; }
        toSave[id] = meta;
        const genres = meta.g || meta.genres;
        if (Array.isArray(genres) && genres.length > 0) {
          newlyResolvedForReloadCount++;
        }
      }
      saveArtistMeta(toSave);

      // Artists the server ran out of time for go to the back of the queue, as long as this
      // batch made progress (so a lookup that never succeeds cannot loop forever).
      const unresolved = batch.filter(item => !artistMeta?.[item.id || item]);
      if (unresolved.length && unresolved.length < batch.length) { unenrichedArtists.push(...unresolved); }

      waitingToFetchCount = Math.max(0, unenrichedArtists.length - (i + batch.length));
      const finished = waitingToFetchCount === 0;
      if (newlyResolvedForReloadCount > 0 && (finished || newlyResolvedForReloadCount >= AUTO_REFINE_EVERY) && isIdle(app)) {
        // The refined map starts its own lookup loop for whatever is still pending.
        void applyResolvedNow();
        return;
      }
      hud.updateEnrichmentStatus({
        waitingCount: waitingToFetchCount,
        readyOnReloadCount: newlyResolvedForReloadCount,
        onApply: applyResolvedNow
      });
    } catch (error) {
      console.warn('Background genre lookup stopped:', error);
      break;
    }
  }
}
