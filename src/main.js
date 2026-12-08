import { getAuthStatus } from './api/backendClient.js';
import { loadStoredHistorySummary, loadStoredUniverseSnapshot, migrateLegacyLocalStorage } from './api/historyStorage.js';
import { webglAvailable } from './renderer/universeScene.js';
import { createApp } from './app/createApp.js';
import { initSelection, applyUrl } from './app/selection.js';
import { initPanels } from './app/panels.js';
import { initInteraction } from './app/interaction.js';
import { trackInteraction } from './app/enrichment.js';
import { startFrameLoop } from './app/frameLoop.js';
import { loadDataset, loadDemo, loadLive, updateUniverseCaption } from './app/universe.js';

async function initApp() {
  if (!webglAvailable()) {
    document.getElementById('webgl-fallback').hidden = false;
    return;
  }
  const app = createApp();
  initSelection(app);
  initPanels(app);
  initInteraction(app);
  trackInteraction(app);
  await startUniverse(app);
}

/** Reads the session and any saved history, starts rendering, then shows the first universe. */
async function startUniverse(app) {
  const AppState = app.state;
  const authError = new URLSearchParams(window.location.search).get('auth_error');
  if (authError) { window.history.replaceState({}, document.title, window.location.pathname); }

  const [status, storedHistory, storedSnapshot] = await Promise.all([
    getAuthStatus(),
    loadStoredHistorySummary(),
    loadStoredUniverseSnapshot()
  ]);
  app.authStatus = status;
  AppState.historySummary = storedHistory;
  app.hud.setAuthStatus(app.authStatus);

  startFrameLoop(app);

  if (storedSnapshot?.dataset && !app.authStatus.loggedIn && !app.authStatus.localHistory?.available) {
    AppState.isDemo = false;
    loadDataset(app, storedSnapshot.dataset);
    updateUniverseCaption(app, storedSnapshot.dataset);
  } else if ((app.authStatus.loggedIn && !authError) || app.authStatus.localHistory?.available || storedHistory) {
    await loadLive(app, { historySummary: storedHistory, useLocalHistory: true });
  } else {
    loadDemo(app);
    if (authError) { app.hud.setNotice(`Spotify login didn’t complete: ${authError}`); }
  }
  applyUrl(app);

  if (import.meta.env.DEV) { window.__orbitune = { loadDataset: (dataset, opts) => loadDataset(app, dataset, opts), AppState }; }
}

async function startApp() {
  try {
    await initApp();
  } catch (error) {
    console.error('Orbitune failed to start:', error);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  migrateLegacyLocalStorage();
  void startApp();
});
