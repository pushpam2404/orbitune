/** Pointer, touch and picking: tap to select, double-tap to zoom, hover to highlight. */
import * as THREE from 'three';
import { nodeMatchesLens } from '../renderer/celestialFactory.js';
import { selectNode, clearSelection } from './selection.js';

// ---------- Pointer & Touch: multi-touch safe tap, pinch-zoom & double-tap ----------
export function initInteraction(app) {
  const { state: AppState, renderer, cameraController, hud } = app;
  app.raycaster = new THREE.Raycaster();
  app.pointer = new THREE.Vector2(-9, -9);
  const activeTouches = new Set();
  let gestureHadMultiTouch = false;
  let downAt = null;
  let lastTap = { time: 0, x: 0, y: 0 };
  const setPointer = (e) => app.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);

  renderer.domElement.addEventListener('pointermove', (e) => {
    if (activeTouches.size <= 1) { setPointer(e); }
  });
  renderer.domElement.addEventListener('pointerleave', () => app.pointer.set(-9, -9));
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') {
      activeTouches.add(e.pointerId);
      if (activeTouches.size > 1) { gestureHadMultiTouch = true; }
    }
    if (activeTouches.size <= 1) {
      downAt = { x: e.clientX, y: e.clientY, time: performance.now() };
    }
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    const touch = e.pointerType !== 'mouse';
    if (touch) { activeTouches.delete(e.pointerId); }

    // Never treat the end of a two-finger pinch-zoom or pan gesture as a node tap
    if (touch && (gestureHadMultiTouch || activeTouches.size > 0)) {
      if (activeTouches.size === 0) { gestureHadMultiTouch = false; }
      app.pointer.set(-9, -9);
      return;
    }

    const moved = downAt ? Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) : Infinity;
    const elapsed = downAt ? performance.now() - downAt.time : Infinity;
    if (moved <= (touch ? 14 : 5) && elapsed < 550) {
      setPointer(e);
      const node = pickNode(app, touch) || pickNearest(app, e.clientX, e.clientY, touch ? 34 : 12, touch);
      const now = performance.now();
      const isDoubleTap = touch && (now - lastTap.time < 320) && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 36;
      lastTap = { time: now, x: e.clientX, y: e.clientY };

      if (node) {
        selectNode(app, node);
        if (isDoubleTap) { cameraController.zoomBy(0.65); }
        if (touch) { navigator.vibrate?.(8); }
      } else if (isDoubleTap) {
        clearSelection(app);
        cameraController.resetOverview();
      } else if (AppState.selectedNode) {
        clearSelection(app);
      } else if (touch && hud.sheetOpen) {
        hud.setSheet(false);
      }
    }
    if (touch) { app.pointer.set(-9, -9); }
  });
  renderer.domElement.addEventListener('pointercancel', (e) => {
    activeTouches.delete(e.pointerId);
    if (activeTouches.size === 0) { gestureHadMultiTouch = false; }
    app.pointer.set(-9, -9);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && AppState.selectedNode && document.activeElement?.tagName !== 'INPUT') { clearSelection(app); }
  });
}

/** Closest visible sun, artist, or song moon on screen within `radius` px. */
function pickNearest(app, x, y, radius, isTouch = false) {
  const { state: AppState, camera } = app;
  let bestFocused = null, bestFocusedD = radius;
  let bestAny = null, bestAnyD = radius;
  const v = new THREE.Vector3();
  const hasLens = AppState.activeLens && AppState.activeLens !== 'all';
  for (const n of AppState.nodes) {
    if (!n.position || n.meshGroup?.visible === false) { continue; }
    if (n.type === 'artist' && !AppState.layers.artists) { continue; }
    if (n.type === 'track') {
      if (!AppState.layers.tracks) { continue; }
      if (!AppState.selectedNode && !hasLens && !isTouch) { continue; }
      if (hasLens && !nodeMatchesLens(n, AppState.activeLens)) { continue; }
    }
    v.copy(n.position).project(camera);
    if (v.z > 1) { continue; }
    const d = Math.hypot((v.x + 1) / 2 * window.innerWidth - x, (1 - v.y) / 2 * window.innerHeight - y);
    const isFocusedNode = (n.focusTarget ?? 1) >= 0.5;
    if (isFocusedNode && d < bestFocusedD) {
      bestFocusedD = d;
      bestFocused = n;
    }
    if (d < bestAnyD) {
      bestAnyD = d;
      bestAny = n;
    }
  }
  return bestFocused || bestAny;
}

export function pickNode(app, isTouch = false, allowDimmedFallback = true) {
  const { state: AppState, camera, factory, layout } = app;
  app.raycaster.setFromCamera(app.pointer, camera);
  const interactiveMeshes = [];
  AppState.nodes.forEach(n => {
    if (n.sphereMesh && n.meshGroup?.visible) {
      interactiveMeshes.push(n.sphereMesh);
    }
  });
  if (factory.artistMesh && AppState.layers.artists) { interactiveMeshes.push(factory.artistMesh); }
  const zoomedIn = camera.position.length() < layout.boundingRadius * 0.95;
  const hasLens = AppState.activeLens && AppState.activeLens !== 'all';
  if (factory.trackMesh && AppState.layers.tracks && (AppState.selectedNode || hasLens || zoomedIn || isTouch)) {
    interactiveMeshes.push(factory.trackMesh);
  }

  const pickableTargets = interactiveMeshes.filter((m) => m.visible);
  const hits = app.raycaster.intersectObjects(pickableTargets, false);
  let fallbackDimmed = null;
  for (const hit of hits) {
    const node = factory.nodeFromHit(hit);
    if (!node || node.meshGroup?.visible === false) { continue; }
    if ((node.focusTarget ?? 1) >= 0.65) {
      return node;
    }
    if (allowDimmedFallback && !fallbackDimmed) { fallbackDimmed = node; }
  }
  return fallbackDimmed;
}
