import { Vector2, Vector3 } from 'three';
import { unpackUniverse } from './data/universe.js';
import { isLens } from './data/lenses.js';
import { playOpening } from './opening.js';
import { createBodies } from './scene/bodies.js';
import { createFlight } from './scene/flight.js';
import { applyFocus } from './scene/focus.js';
import { createLabels } from './scene/labels.js';
import { createLinks } from './scene/links.js';
import { pick } from './scene/pick.js';
import { createStage, webglAvailable } from './scene/stage.js';
import { createBrowse } from './ui/browse.js';
import { renderDetail } from './ui/detail.js';
import { createDock } from './ui/dock.js';
import { $, isNarrow } from './ui/dom.js';
import { createPanel } from './ui/panel.js';
import { createSearch } from './ui/search.js';
import { createView } from './ui/view.js';

const PANEL = 364;

async function start() {
  const response = await fetch('/universe.json');
  if (!response.ok) { throw new Error(`universe.json: ${response.status}`); }
  const universe = unpackUniverse(await response.json());
  const { nodes, clusters, byId, edge } = universe;
  const state = { selected: null, hovered: null, lens: null, layers: { cluster: true, artist: true, song: true, lines: true, names: true } };
  let motion = 1;

  const { scene, camera, renderer, controls } = createStage($('stage'));
  const canvas = renderer.domElement;
  const bodies = createBodies(scene, nodes);
  const links = createLinks(scene, bodies, clusters);
  const flight = createFlight(camera, controls, edge);

  const redraw = () => {
    applyFocus(bodies, nodes, state);
    links.draw(state);
  };

  // What you're looking at lives in the URL, so Back works and any view can be shared.
  function writeUrl() {
    const params = new URLSearchParams();
    if (state.selected) { params.set('node', state.selected.id); }
    if (state.lens) { params.set('lens', state.lens); }
    const url = params.size ? `?${params}` : window.location.pathname;
    if (params.toString() !== window.location.search.slice(1)) { window.history.pushState(null, '', url); }
  }

  function show(node) {
    state.selected = node;
    if (node) {
      if (!state.layers[node.type]) { view.reveal(node.type); }
      renderDetail(node, { lens: state.lens, select });
      flight.toNode(node, bodies.locate(node, new Vector3()));
    }
    panel.show(Boolean(node));
    redraw();
  }
  function select(node) {
    show(node);
    writeUrl();
  }
  function wholeGalaxy() {
    select(null);
    panel.setSheet(false);
    flight.overview();
  }
  function applyLens(lens) {
    state.lens = lens;
    redraw();
    browse.render();
    dock.render();
    if (state.selected) { renderDetail(state.selected, { lens, select }); }
  }
  function setLens(lens) {
    applyLens(lens);
    writeUrl();
  }
  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    const lens = params.get('lens');
    applyLens(isLens(lens) ? lens : null);
    const node = byId.get(params.get('node')) || null;
    if (!node && state.selected) { flight.overview(); }
    show(node);
    return node;
  }

  const frameView = () => {
    const { innerWidth: w, innerHeight: h } = window;
    const open = $('panel').classList.contains('is-open');
    if (isNarrow()) { camera.setViewOffset(w, h, 0, open ? h * 0.27 : 40, w, h); }
    else { camera.setViewOffset(w, h, PANEL / 2, 34, w, h); }
  };
  const panel = createPanel({ onBack: wholeGalaxy, onSheet: frameView });
  const dock = createDock({ universe, state, setLens, previewLens: applyLens });
  const browse = createBrowse({ universe, state, select, setLens });
  const view = createView({
    layers: state.layers,
    onLayers: redraw,
    onSlider(name, value) {
      if (name === 'motion') {
        motion = value;
        controls.autoRotate = value > 0;
        controls.autoRotateSpeed = 0.18 * value;
        return;
      }
      bodies.uniforms[name === 'size' ? 'uSize' : 'uSpread'].value = value;
      links.draw(state);
    }
  });
  createSearch(nodes, select);
  $('whole').addEventListener('click', wholeGalaxy);
  window.addEventListener('resize', frameView);
  window.addEventListener('popstate', readUrl);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.selected && e.target.tagName !== 'INPUT') { wholeGalaxy(); } });

  const labels = createLabels($('labels'), { camera, bodies, nodes, onSelect: select });
  const obstacles = ['top', 'panel', 'dock'].map($);
  const avoid = () => obstacles.map((box) => {
    const { left, top, right, bottom } = box.getBoundingClientRect();
    return { x0: left, y0: top, x1: right, y1: bottom };
  });

  // Pointer: hover names a body, a click or tap that didn't drag opens it.
  const pointer = new Vector2(-9, -9);
  const aim = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
  let pressed = null;
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { aim(e); } });
  canvas.addEventListener('pointerleave', () => pointer.set(-9, -9));
  canvas.addEventListener('pointerdown', (e) => { pressed = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  canvas.addEventListener('pointerup', (e) => {
    const still = pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 8;
    pressed = null;
    if (!still) { return; }
    aim(e);
    const touch = e.pointerType !== 'mouse';
    const node = pick({ camera, bodies, nodes }, pointer, touch ? 22 : 6);
    if (node) { select(node); }
    if (touch) { pointer.set(-9, -9); }
  });

  let last = performance.now();
  let frame = 0;
  const follow = new Vector3();
  renderer.setAnimationLoop((now) => {
    const seconds = Math.min(0.05, (now - last) / 1000);
    last = now;
    bodies.step(seconds * motion, camera, window.innerHeight);
    if (state.selected?.type === 'song') { flight.follow(bodies.locate(state.selected, follow)); }
    flight.step(seconds);
    camera.updateMatrixWorld();
    if (frame++ % 4 === 0) {
      state.hovered = Math.abs(pointer.x) <= 1 ? pick({ camera, bodies, nodes }, pointer, 4) : null;
      canvas.style.cursor = state.hovered ? 'pointer' : '';
    }
    labels.update(state, avoid);
    renderer.render(scene, camera);
  });

  frameView();
  $('loading').hidden = true;
  if (readUrl()) { flight.startClose(); show(state.selected); }
  else { playOpening({ bodies, flight, dock, canvas }); }
}

if (webglAvailable()) { await start(); }
else {
  $('loading').hidden = true;
  $('no-webgl').hidden = false;
}
