/** Lines: a faint border round each cluster, and for a selection its orbits and collaborations. */
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const SPACE = new THREE.Color(0x07_08_0C);

/** Collects short segments, colours them, and draws them in one go. */
function createPen(scene, width) {
  const material = new LineMaterial({ vertexColors: true, linewidth: width });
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
      const ink = new THREE.Color();
      strokes.forEach(({ points, color, strength }) => {
        ink.set(color).lerp(SPACE, 1 - strength);
        for (let i = 1; i < points.length; i++) {
          positions.push(...points[i - 1], ...points[i]);
          colors.push(ink.r, ink.g, ink.b, ink.r, ink.g, ink.b);
        }
      });
      const geometry = new LineSegmentsGeometry().setPositions(positions).setColors(colors);
      lines = new LineSegments2(geometry, material);
      lines.frustumCulled = false;
      scene.add(lines);
    }
  };
}

function circle(centre, radius, steps = 96) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return [centre.x + Math.cos(a) * radius, centre.y, centre.z + Math.sin(a) * radius];
  });
}

/** An arch over the disc, from the outer moons of one artist to the surface of another. */
function arch(centre, clear, other, radius) {
  const way = other.clone().sub(centre).normalize();
  const from = centre.clone().addScaledVector(way, clear);
  const to = other.clone().addScaledVector(way, -radius);
  const top = from.clone().lerp(to, 0.5);
  top.y += Math.min(60, from.distanceTo(to) * 0.28);
  return new THREE.QuadraticBezierCurve3(from, top, to).getPoints(36).map((p) => p.toArray());
}

export function createLinks(scene, bodies, clusters) {
  const borders = createPen(scene, 1);
  const marks = createPen(scene, 1.6);
  const at = (node) => bodies.locate(node, new THREE.Vector3());

  return {
    draw({ selected, layers }) {
      const size = bodies.uniforms.uSize.value;
      const home = selected && (selected.type === 'cluster' ? selected : selected.cluster);
      borders.draw(layers.lines && layers.cluster
        ? clusters.map((c) => ({ points: circle(at(c), c.reach + 3), color: c.color, strength: !selected ? 0.2 : (c === home ? 0.5 : 0.08) }))
        : []);

      if (!selected || selected.type === 'cluster' || !layers.lines) { return marks.draw([]); }
      const artist = selected.type === 'artist' ? selected : selected.artist;
      const centre = at(artist);
      const rings = selected.type === 'song' ? [selected.orbit.radius] : [...new Set(artist.songs.map((s) => s.orbit.radius))];
      const others = selected.type === 'song' ? selected.guests : [...artist.collaborators];
      marks.draw([
        ...rings.map((r) => ({ points: circle(centre, r * size), color: artist.color, strength: 0.28 })),
        ...others.filter((other) => bodies.lightOf(other) > 0).map((other) => ({ points: arch(centre, (artist.reach + 1) * size, at(other), other.radius * size), color: other.color, strength: 0.45 }))
      ]);
    }
  };
}
