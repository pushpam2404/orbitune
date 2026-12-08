/** Loading a dataset into the scene: caption, layers, demo and live (Spotify / history) loads. */
import { GALAXY_PRESETS } from '../config/presets.js';
import { buildUniverseGraph } from '../etl/graphNormalizer.js';
import { fetchUniverse } from '../api/backendClient.js';
import { loadArtistMeta, saveArtistMeta } from '../api/artistMetaCache.js';
import { yearRange } from '../ui/hud.js';
import { plural } from '../ui/detailPanel.js';
import { selectNode } from './selection.js';
import { startMorph, showTrails, describeMoves } from './morph.js';
import { enrichInBackground } from './enrichment.js';

export function updateUniverseCaption(app, dataset) {
  const { state: AppState, hud } = app;
  const hm = dataset.historyMeta;
  const totalArtists = dataset.artists?.length || AppState.rawDataset?.artists?.length || hm?.artistCount || AppState.nodes.filter(n => n.type === 'artist').length;
  const totalTracks = dataset.tracks?.length || AppState.rawDataset?.tracks?.length || hm?.trackCount || AppState.nodes.filter(n => n.type === 'track').length;
  const totalClusters = dataset.genres?.length || AppState.rawDataset?.genres?.length || AppState.nodes.filter(n => n.type === 'genre').length;

  if (hm?.validPlays && !AppState.spotifyApiOnly && AppState.layers.historySongs !== false) {
    const span = yearRange(Object.keys(hm.years || {}).sort());
    hud.setCaption(
      dataset.name || 'Your Complete Music Universe',
      `${plural(totalArtists, 'artist')} & ${plural(totalTracks, 'song')} in ${plural(totalClusters, 'cluster')} · ${hm.validPlays.toLocaleString()} plays (${hm.totalHours?.toLocaleString() || '—'} hrs${span ? `, ${span}` : ''})`
    );
  } else {
    hud.setCaption(
      dataset.name || 'Your music universe',
      `${plural(totalArtists, 'artist')} & ${plural(totalTracks, 'song')} in ${plural(totalClusters, 'cluster')}`
    );
  }
}

/**
 * @param {object} rawDataset
 * @param {{ morph?: boolean }} opts  morph: keep the camera and let suns and planets
 *   glide from their old positions (used when the map refines in the background).
 */
export function loadDataset(app, rawDataset, { morph = false } = {}) {
  const { state: AppState, scene, factory, layout, cameraController, labelProjector, hud } = app;
  const previous = new Map();
  const previousCluster = new Map();
  if (morph) {AppState.nodes.forEach(n => {
    if (n.type !== 'track' && n.position) { previous.set(n.id, n.position.clone()); }
    if (n.type === 'artist') { previousCluster.set(n.id, AppState.nodeMap.get(n.primarySunId)?.name); }
  });}
  AppState.rawDataset = rawDataset;
  AppState.nodes.forEach(n => { if (n.meshGroup?.isObject3D) {scene.remove(n.meshGroup);} });
  if (app.edgeGroup) { scene.remove(app.edgeGroup); }
  factory.solarMaterials = [];
  factory.disposeBatches();
  AppState.selectedNode = null;
  AppState.hoveredNode = null;

  const graph = buildUniverseGraph(rawDataset);
  AppState.nodes = graph.nodes;
  AppState.edges = graph.edges;
  AppState.nodeMap = graph.nodeMap;

  layout.initializeNodePositions(AppState.nodes);
  cameraController.setSceneRadius(layout.boundingRadius);
  if (morph) { startMorph(app, previous, previousCluster); }
  else {
    app.lastMoves = [];
    showTrails(app, []);
  }

  AppState.nodes.forEach(node => { if (node.type === 'genre') {factory.buildGenreSun(node);} });
  factory.buildArtistPlanets(AppState.nodes.filter(n => n.type === 'artist'));
  factory.buildTrackSatellites(AppState.nodes.filter(n => n.type === 'track'));
  const edgeData = factory.buildEdgeVisuals(AppState.edges);
  app.edgeGroup = edgeData.edgeLinesGroup;
  AppState.pulseParticles = edgeData.pulseParticles;
  if (AppState.nodeScaleMultiplier !== 1) { AppState.nodes.forEach(n => n.meshGroup?.scale.setScalar(AppState.nodeScaleMultiplier)); }

  app.suns = AppState.nodes.filter(n => n.type === 'genre');
  labelProjector.syncLabels(AppState.nodes, (node) => selectNode(app, node));
  hud.lens.renderLensBar(Boolean(!AppState.isDemo || rawDataset.historyMeta));
  hud.updateHistoryButtonBadge();
  applyLayerVisibility(app);
  hud.settings.restoreSettings();
  if (!morph) { cameraController.resetOverview(); }
}

export function applyLayerVisibility(app) {
  const { state: AppState, factory, hud } = app;
  const show = { genre: AppState.layers.genres, artist: AppState.layers.artists, track: AppState.layers.tracks };
  const includeHistoryItems = AppState.layers.historySongs !== false && !AppState.spotifyApiOnly;
  const hasSpotifyItems = AppState.nodes.some(n => n.fromSpotifyApi);

  AppState.nodes.forEach(n => {
    if (!n.meshGroup) { return; }
    let vis = Boolean(show[n.type]);
    if (vis && !includeHistoryItems && hasSpotifyItems && n.historyOnly) {
      vis = false;
    }
    n.meshGroup.visible = vis;
  });

  if (factory.trackMesh) { factory.trackMesh.visible = AppState.layers.tracks; }
  if (factory.artistMesh) { factory.artistMesh.visible = factory.artistDecor.visible = AppState.layers.artists; }
  if (app.edgeGroup) { app.edgeGroup.visible = AppState.layers.edges; }
  factory.focusKey = null;
  hud.legend.renderClusters(app.suns);
  if (AppState.rawDataset && !AppState.isDemo) { updateUniverseCaption(app, AppState.rawDataset); }
}

export function loadDemo(app) {
  const { state: AppState, hud } = app;
  AppState.isDemo = true;
  loadDataset(app, GALAXY_PRESETS.cosmic_synth);
  hud.setCaption('A demo universe', 'Connect Spotify or import your listening history to map your own music.');
  hud.updateEnrichmentStatus({ waitingCount: 0, readyOnReloadCount: 0 });
  hud.setNotice(null);
}

export async function loadLive(app, {
  historySummary = app.state.historySummary,
  useLocalHistory = true,
  skipInitialEnrich = false,
  spotifyApiOnly = app.state.spotifyApiOnly,
  refine = false
} = {}) {
  const { state: AppState, hud } = app;
  if (!refine) {
    // Say where the data is coming from; the old text always claimed Spotify.
    const fromSpotify = Boolean(app.authStatus.loggedIn) || spotifyApiOnly;
    const hasHistory = Boolean(historySummary) && !spotifyApiOnly;
    const body = fromSpotify
      ? `Merging your Spotify top charts, recent plays and Liked Songs${hasHistory ? ' with your listening history' : ''}, then grouping every artist by sound.`
      : 'Reading your listening history, then grouping every artist by sound.';
    hud.setLoading(true, 'Charting your universe', body);
  }
  try {
    const { dataset, artistMeta, diagnostics } = await fetchUniverse(loadArtistMeta(), {
      historySummary: spotifyApiOnly ? null : historySummary,
      useLocalHistory: spotifyApiOnly ? false : useLocalHistory,
      loggedIn: Boolean(app.authStatus.loggedIn),
      skipInitialEnrich,
      spotifyApiOnly
    });
    saveArtistMeta(artistMeta);
    console.info('[Orbitune] universe diagnostics:', diagnostics);
    console.info('[Orbitune] clustering:', JSON.stringify({ ...diagnostics.clusterStats, genreSource: diagnostics.genreSource, doubted: diagnostics.doubtedGenres }));
    if (!dataset) {
      loadDemo(app);
      hud.setNotice('Spotify has no listening data for this account yet.');
      return;
    }
    const morph = refine && !AppState.isDemo;
    AppState.isDemo = false;
    loadDataset(app, dataset, { morph });
    updateUniverseCaption(app, dataset);

    if (app.authStatus.loggedIn && app.authStatus.missingScopes?.includes('user-library-read')) {
      hud.setNotice('Your Liked Songs aren’t included yet.', { label: 'Reconnect Spotify', run: () => document.getElementById('spotify-btn').click() });
    } else if (!app.authStatus.loggedIn && dataset.historyMeta) {
      hud.setNotice('Mapped from your streaming history. Connect Spotify anytime to merge live top charts & Liked Songs.');
    } else if (spotifyApiOnly) {
      hud.setNotice('Showing only songs & artists from the Spotify API (history songs excluded).', {
        label: 'Include history songs',
        run: () => hud.cb.onToggleHistorySongs(true)
      });
    } else {
      hud.setNotice(null);
    }
    if (morph && app.lastMoves.length) { hud.setNotice(describeMoves(app, app.lastMoves)); }

    if (diagnostics.pendingArtists?.length) {
      void enrichInBackground(app, diagnostics.pendingArtists);
    } else {
      hud.updateEnrichmentStatus({ waitingCount: 0, readyOnReloadCount: 0 });
    }
  } catch (error) {
    console.error('Failed to load universe:', error);
    // A background refine that fails keeps the map you're looking at.
    if (refine && !AppState.isDemo) { return; }
    loadDemo(app);
    if (error.status === 401) {
      app.authStatus = { ...app.authStatus, loggedIn: false };
      hud.setAuthStatus(app.authStatus);
    }
    hud.setNotice(error.message, error.status === 401 || error.status === 429 ? null : { label: 'Try again', run: () => loadLive(app, { historySummary, useLocalHistory, spotifyApiOnly }) });
  } finally {
    hud.setLoading(false);
  }
}
