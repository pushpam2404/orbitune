/** Gliding to a refined map, and the trails left by artists that changed cluster. */
import * as THREE from 'three';
import { animate as motionAnimate } from 'motion';
import { plural } from '../ui/detailPanel.js';

const MORPH_SECONDS = 2.4;
const TRAIL_FADE_MS = 2500;
const MAX_TRAILS = 400;

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// One spring drives every glide (Motion: a single interruptible animation, no
// per-node tweens). Cluster ids change between maps, so a new sun starts from
// where its artists were.
export function startMorph(app, previous, previousCluster) {
  const { state: AppState, layout } = app;
  const v = new THREE.Vector3();
  AppState.nodes.forEach(n => {
    if (n.type === 'artist') { n.morphFrom = previous.get(n.id) || null; }
  });
  AppState.nodes.forEach(n => {
    if (n.type !== 'genre') { return; }
    if (previous.has(n.id)) { n.morphFrom = previous.get(n.id); return; }
    let count = 0;
    v.set(0, 0, 0);
    AppState.nodes.forEach(a => {
      if (a.type === 'artist' && a.genres?.[0] === n.id && a.morphFrom) { v.add(a.morphFrom); count++; }
    });
    n.morphFrom = count ? v.clone().divideScalar(count) : null;
  });
  // Artists that left their group get a trail and a mention in the notice. Clusters get
  // renamed between maps, so each old cluster's successor is the new cluster most of
  // its artists landed in; only artists that went somewhere else count as moved.
  const clusterName = (n) => AppState.nodeMap.get(n.primarySunId)?.name;
  const landed = new Map();
  AppState.nodes.forEach(n => {
    const from = n.type === 'artist' && previousCluster.get(n.id);
    if (!from) { return; }
    const counts = landed.get(from) || new Map();
    counts.set(clusterName(n), (counts.get(clusterName(n)) || 0) + 1);
    landed.set(from, counts);
  });
  const successor = new Map([...landed].map(([from, counts]) => [from, [...counts].sort((a, b) => b[1] - a[1])[0][0]]));
  app.lastMoves = AppState.nodes
    .filter(n => n.type === 'artist' && n.morphFrom && previousCluster.get(n.id) && successor.get(previousCluster.get(n.id)) !== clusterName(n))
    .sort((a, b) => (b.history?.plays || b.basePlays || 0) - (a.history?.plays || a.basePlays || 0));
  app.morphAnimation?.stop();
  if (reduceMotion.matches) { layout.morphT = 1; return; }
  showTrails(app, app.lastMoves.slice(0, MAX_TRAILS));
  layout.morphT = 0;
  app.morphAnimation = motionAnimate(0, 1, {
    type: 'spring', visualDuration: MORPH_SECONDS, bounce: 0,
    onUpdate: (t) => { layout.morphT = t; }
  });
}

export function describeMoves(app, moves) {
  const top = moves[0];
  return `${plural(moves.length, 'artist')} moved to a new cluster, like ${top.name} → ${app.state.nodeMap.get(top.primarySunId)?.name}.`;
}

// One line per moving artist, from where it was to where it is now: bright at the
// artist, dim at the old spot. Fades once the glide settles.
export function showTrails(app, movers) {
  const { state: AppState, scene } = app;
  if (app.trails) {
    scene.remove(app.trails);
    app.trails.geometry.dispose();
    app.trails.material.dispose();
    app.trails = null;
  }
  if (!movers.length) { return; }
  const positions = new Float32Array(movers.length * 6);
  const colors = new Float32Array(movers.length * 6);
  const color = new THREE.Color();
  movers.forEach((n, i) => {
    n.morphFrom.toArray(positions, i * 6);
    n.morphFrom.toArray(positions, i * 6 + 3);
    color.set(AppState.nodeMap.get(n.primarySunId)?.color || n.color);
    color.toArray(colors, i * 6 + 3);
    color.multiplyScalar(0.15).toArray(colors, i * 6);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  app.trails = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
  app.trails.userData = { movers, fadeStart: null };
  scene.add(app.trails);
}

export function updateTrails(app, now) {
  const { layout } = app;
  if (!app.trails) { return; }
  const { movers } = app.trails.userData;
  const pos = app.trails.geometry.attributes.position;
  movers.forEach((n, i) => pos.setXYZ(i * 2 + 1, n.position.x, n.position.y, n.position.z));
  pos.needsUpdate = true;
  if (layout.morphT < 1) { return; }
  app.trails.userData.fadeStart ??= now;
  const left = 1 - (now - app.trails.userData.fadeStart) / TRAIL_FADE_MS;
  if (left <= 0) { showTrails(app, []); }
  else { app.trails.material.opacity = 0.9 * left; }
}
