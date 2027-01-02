/** Lines: threads from a cluster's sun to its artists, and for a selection its orbits and collaborations. */
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { onOrbit } from '../data/moons.js';

const SPACE = new THREE.Color(0x04_04_08);
const UNDER_FACE = 0.85; // lines end a little inside a planet, hidden by its face

/**
 * Collects short segments and draws them in one go. `ink(k, out)` colours a stroke along its length, 0..1.
 * With `behind`, lines go over the borders in bodies.js and under the faces, so they meet a planet at its edge.
 */
function createPen(scene, width, behind) {
  const material = new LineMaterial({ vertexColors: true, linewidth: width, fog: true, depthTest: !behind, depthWrite: !behind });
  let lines = null;
  return {
    draw(strokes) {
      if (lines) {
        scene.remove(lines);
        lines.geometry.dispose();
        lines = null;
      }
      if (!strokes.length) { return; }
      const positions = [];
      const colors = [];
      const color = new THREE.Color();
      strokes.forEach(({ points, ink }) => {
        for (let i = 1; i < points.length; i++) {
          positions.push(...points[i - 1], ...points[i]);
          [i - 1, i].forEach((end) => colors.push(...ink(end / (points.length - 1), color).toArray()));
        }
      });
      const geometry = new LineSegmentsGeometry().setPositions(positions).setColors(colors);
      lines = new LineSegments2(geometry, material);
      lines.frustumCulled = false;
      lines.renderOrder = behind ? -1 : 0;
      scene.add(lines);
    }
  };
}

const plain = (hex, strength) => {
  const mixed = new THREE.Color(hex).lerp(SPACE, 1 - strength);
  return () => mixed;
};

/** From one body's colour to the other's, bright where it touches them and quiet in between. */
function blend(from, to) {
  const a = new THREE.Color(from);
  const b = new THREE.Color(to);
  return (k, out) => out.copy(a).lerp(b, k).lerp(SPACE, 0.25 + 0.5 * Math.sin(k * Math.PI));
}

const ring = (centre, orbit, size, steps = 120) => {
  const spot = new THREE.Vector3();
  return Array.from({ length: steps + 1 }, (_, i) => onOrbit(orbit, (i / steps) * Math.PI * 2, spot).multiplyScalar(size).add(centre).toArray());
};

/** A straight line from one planet to another. */
function between(from, fromRadius, to, toRadius) {
  const way = to.clone().sub(from).normalize();
  return [from.clone().addScaledVector(way, fromRadius).toArray(), to.clone().addScaledVector(way, -toRadius).toArray()];
}

/** A curve between two planets that swings wide of the sun they circle. */
function bridge(from, fromRadius, to, toRadius, sun) {
  const middle = from.clone().lerp(to, 0.5);
  const bend = middle.clone().add(middle.clone().sub(sun).setLength(from.distanceTo(to) * 0.22));
  const start = from.clone().add(bend.clone().sub(from).setLength(fromRadius));
  const end = to.clone().add(bend.clone().sub(to).setLength(toRadius));
  return new THREE.QuadraticBezierCurve3(start, bend, end).getPoints(40).map((p) => p.toArray());
}

export function createLinks(scene, bodies, clusters) {
  const threads = createPen(scene, 1, true);
  const bridges = createPen(scene, 1.8, true);
  const rings = createPen(scene, 1.5, false);
  const at = (node) => bodies.locate(node, new THREE.Vector3());

  return {
    draw({ selected, layers }) {
      const size = bodies.uniforms.uSize.value;
      const endRadius = (node) => node.radius * size * bodies.scaleOf(node) * UNDER_FACE;
      const threaded = selected ? [selected].filter((node) => node.type === 'cluster') : clusters;
      threads.draw(layers.lines && layers.cluster ? threaded.flatMap((c) => {
        const sun = at(c);
        const ink = plain(c.color, selected ? 0.3 : 0.16);
        return c.artists.filter((a) => bodies.lightOf(a) > 0).map((a) => ({ points: between(sun, endRadius(c), at(a), endRadius(a)), ink }));
      }) : []);

      if (!selected || selected.type === 'cluster' || !layers.lines) {
        rings.draw([]);
        bridges.draw([]);
        return;
      }
      const artist = selected.type === 'artist' ? selected : selected.artist;
      const centre = at(artist);
      const orbits = selected.type === 'song' ? [selected.orbit] : [...new Map(artist.songs.map((s) => [s.orbit.radius, s.orbit])).values()];
      const others = selected.type === 'song' ? selected.guests : [...artist.collaborators];
      const sun = at(artist.cluster);
      rings.draw(orbits.map((orbit) => ({ points: ring(centre, orbit, size), ink: plain(artist.color, 0.32) })));
      bridges.draw(others.filter((other) => bodies.lightOf(other) > 0)
        .map((other) => ({ points: bridge(centre, endRadius(artist), at(other), endRadius(other), sun), ink: blend(artist.color, other.color) })));
    }
  };
}
