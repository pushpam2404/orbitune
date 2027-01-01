/** Camera moves: to a body, a zoom step, or out to the whole galaxy. Grabbing the view cancels one. */
import * as THREE from 'three';

const glide = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function createFlight(camera, controls, edge) {
  let move = null;
  controls.addEventListener('start', () => { move = null; });

  const fly = (position, target, seconds) => {
    move = { from: camera.position.clone(), fromTarget: controls.target.clone(), position, target, seconds, t: 0 };
  };

  /** Distance that fits a flat circle of `radius` seen from above at an angle. */
  const fit = (radius) => {
    const half = THREE.MathUtils.degToRad(camera.fov) / 2;
    const narrow = Math.min(Math.tan(half) / 0.8, Math.tan(half) * camera.aspect * (window.innerWidth > 900 ? 1 - 360 / window.innerWidth : 1));
    return radius / narrow;
  };
  const overviewFrom = () => {
    // A tall screen looks from higher up, so the disc fills more of it.
    const [zoom, up, back] = camera.aspect < 1 ? [0.96, 0.95, 0.31] : [1.04, 0.72, 0.69];
    const distance = fit(edge) * zoom;
    return new THREE.Vector3(0, distance * up, distance * back);
  };

  controls.maxDistance = fit(edge) * 1.8;

  return {
    overview: (seconds = 1.6) => fly(overviewFrom(), new THREE.Vector3(), seconds),
    /** Low and close to the middle: where the opening starts. */
    startClose() {
      camera.position.set(0, edge * 0.16, edge * 0.55);
      controls.target.set(0, 0, 0);
    },
    toNode(node, at) {
      const radius = node.type === 'song' ? 7 : node.reach + (node.type === 'cluster' ? 5 : 4);
      const back = camera.position.clone().sub(controls.target).normalize();
      back.y = Math.max(back.y, node.type === 'cluster' ? 0.75 : 0.95);
      fly(at.clone().addScaledVector(back.normalize(), Math.max(16, fit(radius) * 1.1)), at.clone(), 1.5);
    },
    zoom(factor) {
      fly(camera.position.clone().sub(controls.target).multiplyScalar(factor).add(controls.target), controls.target.clone(), 0.4);
    },
    /** Keeps a moving song in the middle. */
    follow(at) {
      if (move) { move.position.add(at).sub(move.target); move.target.copy(at); return; }
      camera.position.add(at).sub(controls.target);
      controls.target.copy(at);
    },
    step(seconds) {
      if (move) {
        move.t = Math.min(1, move.t + seconds / move.seconds);
        const k = glide(move.t);
        camera.position.lerpVectors(move.from, move.position, k);
        controls.target.lerpVectors(move.fromTarget, move.target, k);
        if (move.t === 1) { move = null; }
      }
      controls.update();
    }
  };
}
