/** The render loop: layout step, trails, focus, hover picking, labels, render. */
import { updateTrails } from './morph.js';
import { pickNode } from './interaction.js';

export function startFrameLoop(app) {
  const { state: AppState, scene, camera, renderer, factory, layout, cameraController, labelProjector } = app;
  let lastTime = performance.now();
  let frame = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const delta = Math.min(32, now - lastTime);
    lastTime = now;

    app.viewOffset.ease();
    layout.step(AppState.nodes, delta);
    updateTrails(app, now);
    factory.updateArtistInstances(AppState.hoveredNode);
    factory.updateTrackInstances(AppState.hoveredNode);
    factory.updateEdgeGeometry(AppState.edges);
    factory.updatePulses(AppState.pulseParticles, layout.orbitMultiplier);
    factory.updateSolarShaders(now * 0.001);
    factory.updateFocus(AppState.selectedNode, AppState.nodes, AppState.edges, AppState.activeLens, AppState.hoveredNode);

    cameraController.update(AppState.selectedNode);

    if (frame++ % 3 === 0) {
      const hovered = pickNode(app, false);
      if (hovered !== AppState.hoveredNode) {
        AppState.hoveredNode = hovered;
        renderer.domElement.style.cursor = hovered ? 'pointer' : '';
      }
    }

    labelProjector.update(
      AppState.nodes,
      camera,
      AppState.selectedNode,
      AppState.nodeScaleMultiplier,
      AppState.layers.labels,
      AppState.activeLens,
      AppState.hoveredNode
    );
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}
