/**
 * Names on the map. Each label claims its space in order of importance; one that would touch
 * another label or a panel stays hidden.
 */
import * as THREE from 'three';

const PAD = 5;
const CHOOSE_EVERY = 8; // frames between deciding which names fit; the shown ones move every frame
const FAVOURITES = 14;
const BLOCKS = 22; // pixels across the radius before a body hides the names behind it

const spot = new THREE.Vector3();
const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** True when a big nearer body stands in front of this one. */
const isBehind = (at, big) => big.some((b) => b.depth < at.depth && Math.hypot(b.x - at.x, b.y + b.size - at.y - at.size) < b.size);

export function createLabels(container, { camera, bodies, nodes }) {
  const made = new Map();
  let shown = new Set();
  let frame = 0;

  function labelFor(node) {
    if (made.has(node)) { return made.get(node); }
    const el = document.createElement('span'); // the panel lists the same things as buttons
    el.className = `label label-${node.type}`;
    el.textContent = node.name;
    el.style.setProperty('--tint', node.color);
    if (node.type === 'cluster') { el.style.fontSize = `${Math.round(11 + Math.min(7, node.plays / 1300))}px`; }
    container.append(el);
    const text = document.createRange();
    text.selectNodeContents(el);
    const { width, height } = text.getBoundingClientRect(); // tighter than the box when a name wraps
    const label = { el, w: Math.min(width, el.offsetWidth), h: height };
    made.set(node, label);
    return label;
  }

  /** Screen position above a body, plus its radius in pixels; null when behind the camera. */
  function project(node) {
    bodies.locate(node, spot).applyMatrix4(camera.matrixWorldInverse);
    if (spot.z > -1) { return null; }
    const depth = -spot.z;
    const size = (node.radius * bodies.scaleOf(node) * bodies.uniforms.uSize.value) / (bodies.uniforms.uPixel.value * depth);
    spot.applyMatrix4(camera.projectionMatrix);
    return { x: (spot.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - spot.y * 0.5) * window.innerHeight - size - 3, size, depth };
  }

  /** Lower comes first; null means no label. */
  function importance(node, size, { selected, hovered }) {
    if (node === hovered || node === selected) { return 0; }
    if (node.type === 'cluster') { return selected && selected !== node ? null : 1 - node.plays / 1e5; }
    if (bodies.lightOf(node) < 0.6 || bodies.uniforms.uReveal.value < 1) { return null; }
    if (node.type === 'song') { return selected?.type === 'artist' || size > 7 ? 1e5 - node.plays : null; }
    const wanted = selected ? size > 2.5 || selected.type !== 'cluster' : size > 9 || node.rank < FAVOURITES;
    return wanted ? 2 + node.rank : null;
  }

  function choose(state, avoid) {
    const seen = nodes.filter((node) => bodies.lightOf(node) >= 0.2).map((node) => ({ node, at: project(node) })).filter(({ at }) => at);
    const big = seen.filter(({ at }) => at.size > BLOCKS).map(({ at }) => at);
    const wanted = [];
    for (const { node, at } of seen) {
      if (at.x < 0 || at.x > window.innerWidth || at.y < 0 || at.y > window.innerHeight) { continue; }
      const rank = importance(node, at.size, state);
      if (rank === null || isBehind(at, big)) { continue; }
      wanted.push({ node, at, rank: shown.has(node) ? rank * 0.8 : rank });
    }
    wanted.sort((a, b) => a.rank - b.rank);

    const taken = [...avoid];
    const next = new Set();
    for (const { node, at } of wanted.slice(0, 260)) {
      const label = labelFor(node);
      const { w, h } = label;
      const boxAt = (y) => ({ x0: at.x - w / 2 - PAD, x1: at.x + w / 2 + PAD, y0: y - h - PAD, y1: y + PAD });
      const isFree = (spotBox) => spotBox.x0 > 0 && spotBox.x1 < window.innerWidth && !taken.some((t) => overlaps(spotBox, t));
      label.below = false;
      let box = boxAt(at.y);
      if (node.type === 'cluster' && !isFree(box)) {
        label.below = true;
        box = boxAt(at.y + at.size * 2 + h + 6);
      }
      if (!isFree(box)) { continue; }
      taken.push(box);
      if (node.type === 'cluster') { taken.push({ x0: at.x - at.size, x1: at.x + at.size, y0: at.y, y1: at.y + at.size * 2 }); }
      next.add(node);
    }
    shown.forEach((node) => { if (!next.has(node)) { made.get(node).el.classList.remove('is-shown'); } });
    shown = next;
  }

  return {
    /** The node whose name is at this point on the page. Names never catch the mouse themselves, so the map can always be dragged and scrolled. */
    under(x, y) {
      for (const node of shown) {
        const { w, h, at } = made.get(node);
        if (at && Math.abs(x - at.x) < w / 2 + 3 && y < at.y + 3 && y > at.y - h - 3) { return node; }
      }
      return null;
    },
    update(state, avoid) {
      container.hidden = !state.layers.names;
      if (container.hidden) { return; }
      if (frame++ % CHOOSE_EVERY === 0) { choose(state, avoid()); }
      shown.forEach((node) => {
        const at = project(node);
        const label = made.get(node);
        const { el, h, below } = label;
        if (at && below) { at.y += at.size * 2 + h + 6; }
        label.at = at;
        el.classList.toggle('is-shown', Boolean(at));
        el.classList.toggle('is-selected', node === state.selected);
        if (!at) { return; }
        el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
        el.style.setProperty('--clear', 1 - 0.65 * bodies.farness(at.depth));
      });
    }
  };
}
