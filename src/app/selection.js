/** Selecting a node, clearing the selection, and keeping both in the URL. */
const LAYER_OF = { genre: 'genres', artist: 'artists', track: 'tracks' };

export function selectNode(app, node) {
  const { state: AppState, cameraController, hud, detailPanel } = app;
  if (!node) { return; }
  if (!AppState.layers[LAYER_OF[node.type]]) { hud.settings.setLayer(LAYER_OF[node.type], true); }
  AppState.selectedNode = node;
  cameraController.flyToNode(node);
  detailPanel.render(node);
  hud.showDetails();
  writeUrl(app);
}

export function clearSelection(app) {
  const { state: AppState, hud } = app;
  AppState.selectedNode = null;
  hud.showClusters();
  if (hud.isPhone()) { hud.setSheet(false); }
  writeUrl(app);
}

// The selection and lens live in the URL, so Back steps through what you looked at
// and any view can be shared as a link.
export function writeUrl(app, { replace = false } = {}) {
  const { state: AppState } = app;
  if (app.restoringUrl) { return; }
  const params = new URLSearchParams();
  if (AppState.selectedNode) { params.set('node', AppState.selectedNode.id); }
  // Time-lapse years are a playback, not a place to link to.
  if (AppState.activeLens !== 'all' && !AppState.activeLens.startsWith('year_')) { params.set('lens', AppState.activeLens); }
  const next = params.toString() ? `?${params}` : '';
  if (next !== window.location.search) { window.history[replace ? 'replaceState' : 'pushState'](null, '', next || window.location.pathname); }
}

export function applyUrl(app) {
  const { state: AppState, cameraController, hud } = app;
  const params = new URLSearchParams(window.location.search);
  app.restoringUrl = true;
  try {
    const lens = params.get('lens') || 'all';
    const knownLens = lens === 'all' || document.querySelector(`#lens-bar .lens-pill[data-lens="${CSS.escape(lens)}"]`);
    if (knownLens && lens !== AppState.activeLens) { hud.lens.setLens(lens); }
    const node = AppState.nodeMap.get(params.get('node'));
    if (node && node !== AppState.selectedNode) { selectNode(app, node); }
    else if (!node && AppState.selectedNode) {
      clearSelection(app);
      cameraController.resetOverview();
    }
  } finally {
    app.restoringUrl = false;
  }
  writeUrl(app, { replace: true }); // drop unknown ids from a shared or stale link
}

export function initSelection(app) {
  window.addEventListener('popstate', () => applyUrl(app));
}
