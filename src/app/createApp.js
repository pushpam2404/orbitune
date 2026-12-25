/** Builds the scene and the shared `app` object every init step receives. */
import { createUniverseScene } from '../renderer/universeScene.js';
import { CelestialFactory } from '../renderer/celestialFactory.js';
import { GalaxyLayoutEngine } from '../physics/galaxyLayout.js';
import { CameraFlightController } from '../renderer/cameraController.js';
import { LabelProjector } from '../renderer/labelProjector.js';
import { AppState } from './state.js';
import { createViewOffset } from './viewOffset.js';

export function createApp() {
  const { scene, camera, renderer, controls } = createUniverseScene(document.getElementById('webgl-canvas-container'));
  const app = {
    state: AppState,
    scene,
    camera,
    renderer,
    controls,
    factory: new CelestialFactory(scene),
    layout: new GalaxyLayoutEngine(),
    cameraController: new CameraFlightController(camera, controls),
    labelProjector: new LabelProjector(document.getElementById('hud-labels-container')),
    // Set by initPanels
    hud: null,
    detailPanel: null,
    sheetCover: () => 88,
    // Set by initInteraction
    raycaster: null,
    pointer: null,
    // Changes while the app runs
    edgeGroup: null,
    suns: [],
    authStatus: { loggedIn: false },
    restoringUrl: false,
    lastMoves: [],
    trails: null,
    morphAnimation: null,
    lastInteraction: 0,
    enrichRun: 0,
    genreGaps: new Map()
  };
  app.viewOffset = createViewOffset(camera, () => app.sheetCover());
  app.viewOffset.update(true);
  window.addEventListener('resize', () => app.viewOffset.update(true));
  return app;
}
