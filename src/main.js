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
import { $, isNarrow, reducedMotion } from './ui/dom.js';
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
  const bodies = createBodies(scene, nodes, edge);
  const links = createLinks(scene, bodies, clusters);
  const flight = createFlight(camera, controls, { edge, clusters });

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
    }
    panel.show(Boolean(node));
    redraw();
    if (node) {
      const others = nodes.filter((n) => n !== node && n.type !== 'song' && bodies.lightOf(n) > 0)
        .map((n) => ({ at: bodies.locate(n, new Vector3()), radius: n.radius * bodies.scaleOf(n) }));
      flight.toNode(node, bodies.locate(node, new Vector3()), others);
    }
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

  const labels = createLabels($('labels'), { camera, bodies, nodes });
  const obstacles = ['top', 'panel', 'dock'].map($);
  const avoid = () => obstacles.map((box) => {
    const { left, top, right, bottom } = box.getBoundingClientRect();
    return { x0: left, y0: top, x1: right, y1: bottom };
  });

  // Pointer: hover names a body, a click or tap that didn't drag opens it.
  const pointer = new Vector2(-9, -9);
  const aim = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
  const held = new Set();
  let pressed = null;
  let aimedAt = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') { return; }
    aim(e);
    aimedAt = performance.now();
  });
  canvas.addEventListener('pointerleave', () => pointer.set(-9, -9));
  ['pointerup', 'pointercancel'].forEach((type) => canvas.addEventListener(type, (e) => held.delete(e.pointerId)));
  canvas.addEventListener('pointerdown', (e) => held.add(e.pointerId));
  canvas.addEventListener('pointerdown', (e) => { pressed = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  canvas.addEventListener('pointerup', (e) => {
    const still = pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 8;
    pressed = null;
    if (!still) { return; }
    aim(e);
    const touch = e.pointerType !== 'mouse';
    const node = labels.under(e.clientX, e.clientY) || pick({ camera, bodies, nodes }, pointer, touch ? 22 : 6);
    if (node) { select(node); }
    if (touch) { pointer.set(-9, -9); }
  });

  // Zooming in heads for what's under the mouse, at its own depth.
  canvas.addEventListener('wheel', (e) => { if (e.deltaY < 0 && state.selected?.type !== 'song') { flight.aimAt(state.hovered && bodies.locate(state.hovered, new Vector3()), pointer); } });

  // The galaxy turns on its own, slower round a selection, and waits while you drag or aim at something.
  const turnSpeed = (now) => {
    const aiming = state.hovered && now - aimedAt < 2000;
    if (held.size || aiming || reducedMotion()) { return 0; }
    return state.selected ? motion * 0.25 : motion;
  };

  let last = performance.now();
  let frame = 0;
  const follow = new Vector3();
  renderer.setAnimationLoop((now) => {
    const seconds = Math.min(0.05, (now - last) / 1000);
    last = now;
    bodies.step(seconds * motion, camera, controls.target, window.innerHeight);
    if (state.selected?.type === 'song') { flight.follow(bodies.locate(state.selected, follow)); }
    flight.step(seconds, pointer, turnSpeed(now));
    scene.fog.near = bodies.uniforms.uFocus.value;
    scene.fog.far = scene.fog.near + edge * 1.2;
    camera.updateMatrixWorld();
    if (frame++ % 4 === 0) {
      const under = () => labels.under((pointer.x + 1) * window.innerWidth / 2, (1 - pointer.y) * window.innerHeight / 2);
      state.hovered = Math.abs(pointer.x) <= 1 ? under() || pick({ camera, bodies, nodes }, pointer, 4) : null;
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
