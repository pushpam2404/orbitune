/** Places every cluster and artist once, at build time, in all three dimensions. Nothing overlaps. */
/** Repeatable noise in 0..1, so the map is identical on every build. */
const noise = (n) => Math.abs(Math.sin(n * 127.1 + 11.7) * 43_758.5453) % 1;
const ARTIST_GAP = 1.1;
const CLUSTER_GAP = 12;
const SMALL = 3;

const gapBetween = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.r - b.r;

/** Moves a ball straight away from a point. */
function shove(ball, from, by) {
  const d = Math.hypot(ball.x - from.x, ball.y - from.y, ball.z - from.z) || 1e-6;
  ['x', 'y', 'z'].forEach((axis) => { ball[axis] += ((ball[axis] - from[axis]) / d) * by; });
}

/** Evenly random direction on a sphere, from one seed. */
function direction(seed) {
  const y = noise(seed) * 2 - 1;
  const turn = noise(seed + 0.618) * Math.PI * 2;
  const flat = Math.sqrt(1 - y * y);
  return { x: Math.cos(turn) * flat, y, z: Math.sin(turn) * flat };
}

/**
 * Packs balls into a globe around a sun, first in the list closest to it.
 * @param {number[]} radii
 * @returns {{ spots: {x: number, y: number, z: number}[], radius: number }}
 */
export function packAroundSun(radii, sunRadius) {
  // Small bodies go in a grid; the few big ones are checked one by one.
  const cell = 2 * SMALL + ARTIST_GAP;
  const grid = new Map();
  const big = [];
  const near = [-cell, 0, cell];
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const touches = (ball) => (other) => gapBetween(ball, other) < ARTIST_GAP;
  const collides = (ball) => big.some(touches(ball))
    || near.some((dx) => near.some((dy) => near.some((dz) => grid.get(key(ball.x + dx, ball.y + dy, ball.z + dz))?.some(touches(ball)))));

  // Largest footprint first, so a small body never has to make room for a big one.
  const order = radii.map((_, i) => i).sort((p, q) => Number(radii[q] > SMALL) - Number(radii[p] > SMALL));
  const spots = [];
  let radius = sunRadius;
  let found = 0;
  for (const i of order) {
    const r = radii[i];
    for (let step = Math.floor(found * 0.8); ; step++) { // the middle is full by now
      const d = sunRadius * 1.5 + 2 + r + 2.1 * Math.cbrt(step);
      const way = direction(step + i * 0.37);
      const ball = { x: way.x * d, y: way.y * d, z: way.z * d, r };
      if (collides(ball)) { continue; }
      found = step;
      if (r > SMALL) { big.push(ball); }
      else {
        const k = key(ball.x, ball.y, ball.z);
        grid.set(k, [...(grid.get(k) || []), ball]);
      }
      radius = Math.max(radius, d + r);
      spots[i] = ball;
      break;
    }
  }
  return { spots, radius };
}

/**
 * Settles the clusters into a hollow globe, so none is buried in the middle and each has open sky
 * on its outer side. They start along a closed curve that covers the globe (the seam of a tennis
 * ball), so neighbours in data/clusters.json stay neighbours.
 * @param {{ radius: number, weight: number }[]} clusters weight is 0..1
 */
export function placeClusters(clusters) {
  const widest = Math.max(...clusters.map((c) => c.radius));
  const balls = clusters.map(({ radius: r }, i) => {
    const t = (i / clusters.length) * Math.PI * 2;
    return {
      x: (0.75 * Math.cos(t) + 0.25 * Math.cos(3 * t)) * widest * 6,
      y: (0.75 * Math.sin(t) - 0.25 * Math.sin(3 * t)) * widest * 6,
      z: 0.866 * Math.sin(2 * t) * widest * 6,
      r
    };
  });
  const heart = { x: 0, y: 0, z: 0, r: widest * 0.7 };
  for (let round = 0; round < 4000; round++) {
    if (round < 3400) {
      balls.forEach((ball, i) => {
        const pull = 0.002 + 0.005 * clusters[i].weight;
        ball.x *= 1 - pull;
        ball.y *= 1 - pull * 1.5; // a little wider than tall, like the screen
        ball.z *= 1 - pull;
      });
    }
    balls.forEach((ball, i) => {
      const buried = -gapBetween(ball, heart);
      if (buried > 0) { shove(ball, heart, buried); }
      for (const other of balls.slice(i + 1)) {
        const push = (CLUSTER_GAP - gapBetween(ball, other)) / 2;
        if (push <= 0) { continue; }
        const was = { ...ball };
        shove(ball, other, push);
        shove(other, was, push);
      }
    });
  }
  return balls;
}
