/** Builds the detail panel and the HUD, and wires the HUD's callbacks into the app. */
import { Hud } from '../ui/hud.js';
import { loadArtistMeta, saveArtistMeta } from '../api/artistMetaCache.js';
import { saveStoredHistorySummary, saveStoredUniverseSnapshot, clearStoredHistory, parseImportedFiles, exportUniverseSnapshotJson, exportListeningHistoryCsv } from '../api/historyStorage.js';
import { DetailPanel, plural } from '../ui/detailPanel.js';
import { selectNode, clearSelection, writeUrl } from './selection.js';
import { updateUniverseCaption, loadDataset, applyLayerVisibility, loadDemo, loadLive } from './universe.js';

export function initPanels(app) {
  const AppState = app.state;
  app.detailPanel = new DetailPanel(document.getElementById('detail-content'), {
    resolve: (id) => AppState.nodeMap.get(id),
    onSelect: (node) => selectNode(app, node),
    onFly: (node) => app.cameraController.flyToNode(node),
    isDemo: () => AppState.isDemo,
    likedSongsConnected: () => !app.authStatus.missingScopes?.includes('user-library-read'),
    getActiveLens: () => AppState.activeLens,
    onSetLens: (lens) => app.hud.lens.setLens(lens)
  });
  app.hud = new Hud(app.state, createHudCallbacks(app));
  app.sheetCover = () => app.hud.sheetCover();
  app.viewOffset.update(true);
}

function createHudCallbacks(app) {
  const AppState = app.state;
  return {
    onSelectNode: (node) => selectNode(app, node),
    onBack: () => {
      clearSelection(app);
      app.cameraController.resetOverview();
    },
    onResetCamera: () => {
      clearSelection(app);
      app.cameraController.resetOverview();
    },
    onZoomStep: (factor) => {
      app.cameraController.zoomBy(factor);
    },
    onLayersChange: () => applyLayerVisibility(app),
    onToggleHistorySongs: async (includeHistory) => {
      AppState.layers.historySongs = includeHistory;
      AppState.spotifyApiOnly = !includeHistory;
      app.hud.settings.syncHistoryToggleUI();
      app.hud.updateHistoryButtonBadge();

      const hasSpotifyItemsInCurrent = AppState.nodes.some(n => n.fromSpotifyApi);
      if (app.authStatus.loggedIn) {
        await loadLive(app, {
          historySummary: includeHistory ? AppState.historySummary : null,
          useLocalHistory: includeHistory,
          spotifyApiOnly: !includeHistory,
          skipInitialEnrich: true
        });
        return;
      }

      if (hasSpotifyItemsInCurrent) {
        applyLayerVisibility(app);
        return;
      }

      if (!includeHistory) {
        loadDemo(app);
        app.hud.setNotice('History songs hidden. Connect Spotify to map your live Spotify library, or re-enable History songs in View.', {
          label: 'Restore history songs',
          run: () => app.hud.cb.onToggleHistorySongs(true)
        });
      } else if (AppState.historySummary || app.authStatus.localHistory?.available) {
        await loadLive(app, { historySummary: AppState.historySummary, useLocalHistory: true, skipInitialEnrich: true });
      }
    },
    onRemoveHistory: async () => {
      AppState.historySummary = null;
      AppState.spotifyApiOnly = true;
      AppState.layers.historySongs = false;
      await clearStoredHistory();
      app.hud.settings.syncHistoryToggleUI();
      app.hud.updateHistoryButtonBadge();
      if (app.authStatus.loggedIn) {
        await loadLive(app, { historySummary: null, useLocalHistory: false, spotifyApiOnly: true });
      } else {
        loadDemo(app);
        app.hud.setNotice('Removed streaming history. Connect Spotify to map your live library.');
      }
    },
    onLensChange: () => {
      writeUrl(app);
      app.factory.focusKey = null;
      if (AppState.selectedNode) { app.detailPanel.render(AppState.selectedNode); }
    },
    onSheetChange: () => app.viewOffset.update(),
    onReplayYear: (year) => {
      if (!year) { return updateUniverseCaption(app, AppState.rawDataset); }
      const played = AppState.nodes.filter(n => n.type === 'artist' && (n.history?.byYear?.[year] || 0) > 0).length;
      app.hud.setCaption(year, `${plural(played, 'artist')} played this year`);
    },
    onOrbitSpeed: (speed) => {
      app.layout.orbitMultiplier = speed;
      app.controls.autoRotate = speed > 0;
      app.controls.autoRotateSpeed = 0.35 * speed;
    },
    onNodeScale: (scale) => {
      AppState.nodeScaleMultiplier = scale;
      app.layout.nodeScaleMultiplier = scale;
      AppState.nodes.forEach(n => n.meshGroup?.scale.setScalar(scale));
    },
    onClusterSpread: (spread) => {
      app.layout.clusterSpreadMultiplier = spread;
      app.layout.boundingRadius = app.layout.bounds[app.layout.mode] * spread;
      app.cameraController.setSceneRadius(app.layout.boundingRadius);
    },
    onImportFiles: async (fileList, progress) => {
      const parsed = await parseImportedFiles(fileList);
      if (parsed.kind === 'history') { progress?.(`Found ${parsed.historySummary.validPlays.toLocaleString()} plays. Building your map…`); }
      AppState.spotifyApiOnly = false;
      AppState.layers.historySongs = true;
      app.hud.settings.syncHistoryToggleUI();

      if (parsed.kind === 'snapshot') {
        if (parsed.artistMeta) { saveArtistMeta(parsed.artistMeta); }
        if (parsed.historySummary) {
          AppState.historySummary = parsed.historySummary;
          await saveStoredHistorySummary(parsed.historySummary);
        }
        await saveStoredUniverseSnapshot(parsed.snapshot);
        AppState.isDemo = false;
        loadDataset(app, parsed.dataset);
        updateUniverseCaption(app, parsed.dataset);
        app.hud.setNotice(`Loaded universe snapshot (${parsed.fileNames[0]}).`);
        return;
      }

      AppState.historySummary = parsed.historySummary;
      await saveStoredHistorySummary(parsed.historySummary);
      await saveStoredUniverseSnapshot(null);
      await loadLive(app, { historySummary: parsed.historySummary });
    },
    onUseLocalHistory: async () => {
      AppState.historySummary = null;
      AppState.spotifyApiOnly = false;
      AppState.layers.historySongs = true;
      app.hud.settings.syncHistoryToggleUI();
      await saveStoredHistorySummary(null);
      await saveStoredUniverseSnapshot(null);
      await loadLive(app, { useLocalHistory: true });
    },
    onExportJson: () => {
      exportUniverseSnapshotJson(AppState.rawDataset, loadArtistMeta(), AppState.historySummary);
    },
    onExportCsv: () => {
      exportListeningHistoryCsv(AppState.rawDataset);
    },
    onDisconnected: () => {
      if ((app.authStatus.localHistory?.available || AppState.historySummary) && !AppState.spotifyApiOnly) {
        void loadLive(app, { historySummary: AppState.historySummary });
      } else {
        loadDemo(app);
      }
    }
  };
}
