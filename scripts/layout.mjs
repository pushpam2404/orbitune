/** Places every cluster and artist once, at build time. Nothing in the plane overlaps. */
/** Repeatable noise in 0..1, so the map is identical on every build. */
export const noise = (n) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43_758.5453) % 1;
const ARTIST_GAP = 0.6;
const CLUSTER_GAP = 11;
const SMALL = 3;

/**
 * Packs circles around a sun, first in the list closest to it.
 * @param {number[]} radii
 * @returns {{ spots: {x: number, z: number}[], radius: number }}
 */
export function packAroundSun(radii, sunRadius) {
  // Small bodies go in a grid; the few big ones are checked one by one.
  const cell = 2 * SMALL + ARTIST_GAP;
  const grid = new Map();
  const big = [];
  const key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  const collides = (x, z, r) => {
    const touches = (o) => Math.hypot(o.x - x, o.z - z) < o.r + r + ARTIST_GAP;
    if (big.some(touches)) { return true; }
    for (let dx = -cell; dx <= cell; dx += cell) {
      for (let dz = -cell; dz <= cell; dz += cell) {
        if (grid.get(key(x + dx, z + dz))?.some(touches)) { return true; }
      }
    }
    return false;
  };
  // Largest footprint first, so a small body never has to make room for a big one.
  const order = radii.map((_, i) => i).sort((p, q) => Number(radii[q] > SMALL) - Number(radii[p] > SMALL));
  const spots = [];

  let radius = sunRadius;
  let found = 0;
  for (const i of order) {
    const r = radii[i];
    for (let step = Math.floor(found * 0.8); ; step++) { // the middle is full by now
      const d = sunRadius + 2.5 + r + 0.32 * Math.sqrt(step);
      const angle = noise(step + i * 0.37) * Math.PI * 2;
      const x = Math.cos(angle) * d;
      const z = Math.sin(angle) * d;
      if (collides(x, z, r)) { continue; }
      found = step;
      if (r > SMALL) { big.push({ x, z, r }); }
      else {
        const k = key(x, z);
        grid.set(k, [...(grid.get(k) || []), { x, z, r }]);
      }
      radius = Math.max(radius, d + r);
      spots[i] = { x, z };
      break;
    }
  }
  return { spots, radius };
}

/**
 * Settles the clusters into one disc. They start in order round a circle, so neighbours in
 * data/clusters.json stay neighbours; heavier ones are pulled harder toward the middle.
 * @param {{ radius: number, weight: number }[]} clusters weight is 0..1
 */
export function placeClusters(clusters) {
  const ring = Math.max(...clusters.map((c) => c.radius)) * 5;
  const spots = clusters.map((_, i) => {
    const a = (i / clusters.length) * Math.PI * 2;
    return { x: Math.cos(a) * ring, z: Math.sin(a) * ring };
  });
  for (let round = 0; round < 4000; round++) {
    const settle = round > 3400;
    if (!settle) {
      spots.forEach((p, i) => {
        const pull = 1 - 0.002 - 0.006 * clusters[i].weight;
        p.x *= pull;
        p.z *= pull;
      });
    }
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const dx = spots[j].x - spots[i].x;
        const dz = spots[j].z - spots[i].z;
        const d = Math.hypot(dx, dz) || 1e-6;
        const push = (clusters[i].radius + clusters[j].radius + CLUSTER_GAP - d) / 2;
        if (push <= 0) { continue; }
        spots[i].x -= (dx / d) * push;
        spots[i].z -= (dz / d) * push;
        spots[j].x += (dx / d) * push;
        spots[j].z += (dz / d) * push;
      }
    }
  }
  return spots;
}
