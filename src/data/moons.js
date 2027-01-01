/** Where an artist's songs orbit: even rings, so moons in a ring share one speed and never meet. */
const RING_STEP = 1.45;
const MOON_STEP = 1.7;
const TAU = Math.PI * 2;

export function moonOrbits(planetRadius, count) {
  const orbits = [];
  for (let ring = 0; orbits.length < count; ring++) {
    const radius = planetRadius * 1.22 + 0.6 + ring * RING_STEP;
    const room = Math.max(1, Math.floor((TAU * radius) / MOON_STEP));
    const here = Math.min(room, count - orbits.length);
    for (let i = 0; i < here; i++) {
      orbits.push({ radius, phase: (i / here) * TAU + ring * 0.9, speed: 0.16 / (1 + ring * 0.5) });
    }
  }
  return orbits;
}

/** Radius of the planet plus everything that orbits it. */
export const systemRadius = (planetRadius, count) =>
  (count ? moonOrbits(planetRadius, count).at(-1).radius + 0.5 : planetRadius);
