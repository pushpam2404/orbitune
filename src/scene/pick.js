/** What is under the pointer: the nearest body the ray hits, or the closest near miss. */
import * as THREE from 'three';

const ray = new THREE.Raycaster();
const spot = new THREE.Vector3();

/** @param {THREE.Vector2} pointer in -1..1 screen space  @param {number} slop forgiving radius in pixels */
export function pick({ camera, bodies, nodes }, pointer, slop) {
  ray.setFromCamera(pointer, camera);
  const { origin, direction } = ray.ray;
  const pixel = bodies.uniforms.uPixel.value;
  let hit = null;
  let hitDepth = Infinity;
  let miss = null;
  let missBy = slop;
  for (const node of nodes) {
    const light = bodies.lightOf(node);
    if (light < 0.15) { continue; }
    bodies.locate(node, spot).sub(origin);
    const depth = spot.dot(direction);
    if (depth <= 0) { continue; }
    const radius = node.radius * bodies.scaleOf(node) * bodies.uniforms.uSize.value;
    const pixels = (Math.sqrt(Math.max(0, spot.lengthSq() - depth * depth)) - radius) / (pixel * depth);
    // Specks can't be aimed at; leave them until you zoom in.
    if (radius / (pixel * depth) < 1.6) { continue; }
    if (pixels <= 0) {
      if (depth < hitDepth) { hit = node; hitDepth = depth; }
    } else if (pixels < missBy) {
      miss = node;
      missBy = pixels;
    }
  }
  return hit || miss;
}
