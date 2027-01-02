/** Camera moves: to a body, a zoom step, or out to the whole galaxy. Grabbing the view cancels one, except the opening. */
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const DRIFT = 0.07; // radians a second: the galaxy turns once in 90 seconds
const SIDESTEPS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4];
const HEIGHTS = [0.5, -0.5, 0.85, -0.85, 0.25];
const glide = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Keeps a viewing direction between two heights, so the horizon stays level. */
function tip(way, lowest, highest) {
  const flat = Math.hypot(way.x, way.z) || 1e-6;
  const height = THREE.MathUtils.clamp(Math.atan2(way.y, flat), lowest, highest);
  const along = Math.cos(height) / flat;
  return way.set(way.x * along, Math.sin(height), way.z * along);
}

/** Where to look from first: out through a gap between clusters, on the side where I've played the most. */
function frontDoor(clusters) {
  const plays = clusters.reduce((sum, c) => sum + c.plays, 0);
  let best = null;
  let most = -Infinity;
  for (let i = 0; i < 60; i++) {
    const turn = (i / 60) * Math.PI * 2;
    for (const height of [-0.3, -0.15, 0, 0.15, 0.3]) {
      const way = tip(new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn)), height, height);
      const room = Math.min(...clusters.map(({ home, reach }) => {
        const along = home.dot(way);
        return along < 0 ? Infinity : Math.sqrt(home.lengthSq() - along * along) - reach;
      }));
      const facing = clusters.reduce((sum, c) => sum + c.home.dot(way) * c.plays, 0) / plays;
      const score = Math.min(room, 6) + facing * 0.5;
      if (score > most) { best = way; most = score; }
    }
  }
  return best;
}

export function createFlight(camera, controls, { edge, clusters }) {
  const spin = new THREE.Quaternion();
  const eye = new THREE.Vector3();
  const under = new THREE.Vector3();
  let move = null;
  let turning = 0;
  controls.addEventListener('start', () => { move = null; });

  const fly = (position, target, seconds, canGrab = true) => {
    controls.enabled = canGrab;
    const from = camera.position.clone();
    move = {
      from, fromTarget: controls.target.clone(), fromUp: camera.up.clone(), position, target, seconds, t: 0,
      turn: new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), position.clone().normalize())
    };
  };

  /** Distance that fits a ball of `radius` in the part of the screen the panel leaves free. */
  const fit = (radius) => {
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const free = window.innerWidth > 900 ? 1 - 360 / window.innerWidth : 1;
    return radius / Math.sin(Math.atan(Math.min(half, half * camera.aspect * free)));
  };
  const wholeGalaxy = () => tip(camera.position.clone().normalize(), -0.5, 0.5).multiplyScalar(fit(edge) * 0.88);

  controls.maxDistance = fit(edge) * 1.8;
  camera.position.copy(frontDoor(clusters)).setLength(fit(edge));

  /** Goes round the galaxy's middle instead of through it. */
  function advance(seconds) {
    move.t = Math.min(1, move.t + seconds / move.seconds);
    const k = glide(move.t);
    const reach = THREE.MathUtils.lerp(move.from.length(), move.position.length(), k);
    if (move.t === 1) { camera.position.copy(move.position); }
    else { camera.position.copy(move.from).normalize().applyQuaternion(spin.identity().slerp(move.turn, k)).multiplyScalar(reach); }
    controls.target.lerpVectors(move.fromTarget, move.target, k);
    camera.up.lerpVectors(move.fromUp, UP, k).normalize();
    if (move.t === 1) { move = null; controls.enabled = true; }
  }

  /** Looks in from the open sky outside the cluster, or as near to that as gives a clear view. */
  function clearestWay(outward, at, distance, radius, others) {
    let best = null;
    let fewest = Infinity;
    for (const turn of SIDESTEPS) {
      for (const height of HEIGHTS) {
        const way = tip(outward.clone().applyAxisAngle(UP, turn), height, height);
        const blocked = others.reduce((sum, other) => {
          eye.subVectors(other.at, at);
          const along = eye.dot(way);
          if (along <= 0 || along > distance) { return sum; }
          const clear = Math.sqrt(Math.max(0, eye.lengthSq() - along * along)) - other.radius;
          return sum + Math.max(0, 1 - clear / (radius * (1 - along / distance) + 0.5)) * other.radius;
        }, 0);
        if (blocked < fewest - 0.01) { best = way; fewest = blocked; }
      }
    }
    return best;
  }

  return {
    overview: (seconds = 1.6) => fly(wholeGalaxy(), new THREE.Vector3(), seconds),
    /** Pulls back to the whole galaxy and ignores drags and scrolls until it gets there. */
    open: (seconds) => fly(wholeGalaxy(), new THREE.Vector3(), seconds, false),
    /** In the hollow middle, with the clusters all around: where the opening starts. */
    startClose() {
      camera.position.setLength(edge * 0.12);
      controls.target.set(0, 0, 0);
    },
    /** @param {{ at: THREE.Vector3, radius: number }[]} others visible bodies that could be in the way */
    toNode(node, at, others) {
      const radius = node.type === 'song' ? 7 : node.reach + (node.type === 'cluster' ? 2 : 3);
      const distance = Math.max(16, fit(radius) * 1.12);
      const way = clearestWay((node.cluster || node).home, at, distance, node.radius, others);
      fly(at.clone().addScaledVector(way, distance), at.clone(), 1.6);
    },
    /** Before zooming in: puts the turning point level with `at`, or with the cluster the mouse is over. The view itself doesn't move. */
    aimAt(at, pointer) {
      if (move) { return; }
      under.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize();
      const hit = (c) => {
        eye.subVectors(c.home, camera.position);
        const along = eye.dot(under);
        return along > 0 && eye.lengthSq() - along * along < c.reach * c.reach ? along : Infinity;
      };
      const spot = at || clusters.map((c) => ({ c, depth: hit(c) })).filter((x) => x.depth < Infinity).sort((a, b) => a.depth - b.depth)[0]?.c.home;
      if (!spot) { return; }
      const ahead = controls.target.clone().sub(camera.position).normalize();
      const depth = eye.subVectors(spot, camera.position).dot(ahead);
      if (depth > controls.minDistance) { controls.target.copy(camera.position).addScaledVector(ahead, depth); }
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
    /**
     * @param {THREE.Vector2} pointer where the mouse is, so zooming heads for it
     * @param {number} drift how fast to turn on its own, 0 to stand still; it eases there
     */
    step(seconds, pointer, drift) {
      if (move) {
        turning = 0;
        advance(seconds);
      } else {
        turning += (drift - turning) * Math.min(1, seconds * 2);
        eye.subVectors(camera.position, controls.target).applyAxisAngle(camera.up, DRIFT * turning * seconds);
        camera.position.addVectors(controls.target, eye);
      }
      const before = camera.position.distanceTo(controls.target);
      controls.update();
      const zoomed = camera.position.distanceTo(controls.target) / before;
      if (move || Math.abs(pointer.x) > 1 || Math.abs(zoomed - 1) < 1e-5) { return; }
      camera.updateMatrixWorld();
      const ahead = eye.subVectors(controls.target, camera.position).normalize();
      under.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize();
      under.multiplyScalar((before * zoomed) / under.dot(ahead)).add(camera.position).sub(controls.target);
      under.multiplyScalar(1 / zoomed - 1);
      camera.position.add(under);
      controls.target.add(under);
    }
  };
}
