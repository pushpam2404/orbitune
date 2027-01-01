/**
 * Where an artist's songs orbit. The most played are closest. Every ring is equally full for its
 * length, and each leans its own way, so the moons wrap round the planet.
 */
const RING_STEP = 2;
const MOON_STEP = 2.7;
const LEAN = 0.2;
const GOLDEN = 2.399;
const TAU = Math.PI * 2;

export function moonOrbits(planetRadius, count) {
  const rings = [];
  for (let room = 0; room < count; room += Math.floor((TAU * rings.at(-1)) / MOON_STEP)) {
    rings.push(planetRadius * 1.25 + 1 + rings.length * RING_STEP);
  }
  const length = rings.reduce((sum, radius) => sum + radius, 0);
  let covered = 0;
  let placed = 0;
  return rings.flatMap((radius, ring) => {
    covered += radius;
    const here = Math.round((covered / length) * count) - placed;
    placed += here;
    const shared = { radius, speed: 0.16 / (1 + ring * 0.5), lean: LEAN, turn: ring * GOLDEN };
    return Array.from({ length: here }, (_, i) => ({ ...shared, phase: (i / here) * TAU + ring * 0.9 }));
  });
}

/** Radius of the planet plus everything that orbits it. */
export const systemRadius = (planetRadius, count) =>
  (count ? moonOrbits(planetRadius, count).at(-1).radius + 0.9 : planetRadius);

/** Point on an orbit at `angle`. The shader in src/scene/bodies.js repeats this sum. */
export function onOrbit({ radius, lean, turn }, angle, out) {
  const x = Math.cos(angle) * radius;
  const flat = Math.sin(angle) * radius;
  const z = flat * Math.cos(lean);
  return out.set(x * Math.cos(turn) + z * Math.sin(turn), flat * Math.sin(lean), z * Math.cos(turn) - x * Math.sin(turn));
}
