/**
 * Every sun, planet and moon in two draw calls: black discs for the borders, then the faces. Lines
 * go between the two, so they run over a border and stop at the face. Each body is a flat square
 * facing the camera that the shader paints as a sphere, so they stay round at any zoom. Orbits run on the GPU; `locate`
 * repeats the same sum for labels and picking.
 */
import * as THREE from 'three';
import { onOrbit } from '../data/moons.js';

const KIND = { cluster: 0, artist: 1, song: 2 };
const EASE = 0.14;

const vertexShader = /* glsl */ `
  attribute vec3 aSun;
  attribute vec3 aOffset;
  attribute vec3 aOrbit;   // radius, phase, speed
  attribute vec2 aLean;    // how far the ring tips, and which way
  attribute vec3 aColor;
  attribute vec3 aBody;    // radius, kind, birth
  attribute vec2 aState;   // scale, light
  uniform float uTime, uSpread, uSize, uReveal, uPixel, uFocus, uDepth;
  varying vec2 vCorner;
  varying vec3 vColor;
  varying vec3 vToSun;
  varying float vKind, vLight, vSeed, vFar;

  void main() {
    vec3 sun = aSun * uSpread;
    float angle = aOrbit.y + uTime * aOrbit.z;
    float across = sin(angle) * aOrbit.x;
    float x = cos(angle) * aOrbit.x;
    float z = across * cos(aLean.x);
    vec3 moon = vec3(x * cos(aLean.y) + z * sin(aLean.y), across * sin(aLean.x), z * cos(aLean.y) - x * sin(aLean.y));
    vec3 centre = sun + aOffset + moon * uSize;
    vec4 view = viewMatrix * vec4(centre, 1.0);

    float grown = smoothstep(aBody.z, aBody.z + 0.05, uReveal) * aState.x;
    float smallest = uPixel * -view.z * (aBody.y > 1.5 ? 0.55 : 0.95);
    float radius = grown < 0.01 ? 0.0 : max(aBody.x * uSize * grown, smallest);

    vCorner = position.xy * 1.04;
    vColor = aColor;
    vKind = aBody.y;
    vLight = aState.y;
    vFar = clamp((-view.z - uFocus) / uDepth, 0.0, 1.0); // bodies fade with distance
    vSeed = aOrbit.y + aBody.x * 9.0;
    vToSun = (viewMatrix * vec4(sun, 1.0)).xyz - view.xyz;
    view.xy += vCorner * radius;
    gl_Position = projectionMatrix * view;
    // A moon sits on its ring: the face goes in front of the line and the border behind it.
    if (aBody.y > 1.5) {
      vec4 shifted = projectionMatrix * (view + vec4(0.0, 0.0, MOON_SHIFT * radius, 0.0));
      gl_Position.z = shifted.z / shifted.w * gl_Position.w;
    }
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vCorner;
  varying vec3 vColor;
  varying vec3 vToSun;
  varying float vKind, vLight, vSeed, vFar;

  void main() {
    float edge = length(vCorner);
    float soft = fwidth(edge);
    #ifdef BORDER
      float rim = 1.0;
    #else
      // The border is 1.5 to 4 pixels wide, so bodies never melt together.
      float rim = 1.0 - clamp(0.07, soft * 1.5, max(soft * 4.0, 0.012)) * (1.0 - smoothstep(0.14, 0.28, soft));
    #endif
    float cover = 1.0 - smoothstep(rim - soft, rim + soft * 0.3, edge);
    if (cover < 0.02) { discard; }
    #ifdef BORDER
      gl_FragColor = vec4(0.0, 0.0, 0.0, cover);
      return;
    #endif
    vec3 normal = vec3(vCorner, sqrt(max(0.0, 1.0 - edge * edge)));

    vec3 color;
    if (vKind < 0.5) {
      // Suns: full colour to the edge, a white-hot heart, and slow surface currents.
      vec2 flow = vCorner * 5.0 + vec2(sin(vCorner.y * 6.0 + uTime * 0.22), cos(vCorner.x * 5.0 - uTime * 0.17));
      float veins = pow(1.0 - abs(sin(flow.x + sin(flow.y * 1.7)) * cos(flow.y - sin(flow.x * 1.3))), 5.0);
      color = vColor * (0.55 + 0.75 * normal.z);
      color = mix(color, mix(vColor, vec3(1.0, 0.97, 0.88), 0.75) * 1.1, 0.34 * pow(normal.z, 4.0) + 0.6 * veins * normal.z);
    } else {
      // Planets: lit by their own sun, with deep shadows that keep the hue and a small sharp glint.
      vec3 toSun = normalize(vToSun);
      float day = smoothstep(-0.45, 0.9, dot(normal, toSun));
      float keyLight = max(0.0, dot(normal, normalize(vec3(-0.45, 0.65, 0.62))));
      float bands = vKind < 1.5 ? 0.10 * sin(vCorner.y * 8.0 + vSeed + sin(vCorner.x * 3.0 + vSeed)) : 0.0;
      vec3 shade = vColor * vColor * 0.22 + vColor * 0.10;
      color = mix(shade, vColor * (1.06 + bands), clamp(0.55 * day + 0.62 * keyLight, 0.0, 1.0));
      color += vec3(1.0, 0.97, 0.92) * 0.34 * pow(keyLight, 22.0);
    }
    color *= 1.0 - 0.6 * vFar;
    gl_FragColor = vec4(color * vLight, cover);
    #include <colorspace_fragment>
  }
`;

/** When each node was first played, as 0..0.94 along the opening. */
function births(nodes) {
  const played = nodes.filter((n) => n.first).sort((a, b) => a.first.localeCompare(b.first));
  const at = new Map(played.map((n, i) => [n, (i / played.length) * 0.94]));
  nodes.forEach((n) => {
    if (n.type === 'cluster') { at.set(n, Math.min(...n.artists.map((a) => at.get(a) ?? 1))); }
    else if (!at.has(n)) { at.set(n, Math.min(0.94, ...(n.guestOn || []).map((s) => at.get(s) ?? 0.94))); }
  });
  return at;
}

const sunOf = (node) => (node.type === 'cluster' ? node : node.cluster);

export function createBodies(scene, nodes, edge) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = nodes.length;

  const born = births(nodes);
  const color = new THREE.Color();
  const nowhere = new THREE.Vector3();
  const moon = new THREE.Vector3();
  const fill = (name, size, read) => {
    const array = new Float32Array(nodes.length * size);
    nodes.forEach((node, i) => array.set(read(node), i * size));
    const attribute = new THREE.InstancedBufferAttribute(array, size);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const offsetOf = (node) => node.offset || node.artist?.offset || nowhere;
  fill('aSun', 3, (n) => sunOf(n).home.toArray());
  fill('aOffset', 3, (n) => offsetOf(n).toArray());
  fill('aOrbit', 3, (n) => (n.orbit ? [n.orbit.radius, n.orbit.phase, n.orbit.speed] : [0, n.radius * 40, 0]));
  fill('aLean', 2, (n) => (n.orbit ? [n.orbit.lean, n.orbit.turn] : [0, 0]));
  fill('aColor', 3, (n) => color.set(n.color).toArray());
  fill('aBody', 3, (n) => [n.radius, KIND[n.type], born.get(n)]);
  const state = fill('aState', 2, () => [1, 1]);
  state.setUsage(THREE.DynamicDrawUsage);
  const target = state.array.slice();

  const uniforms = { uTime: { value: 0 }, uSpread: { value: 1 }, uSize: { value: 1 }, uReveal: { value: 1 }, uPixel: { value: 0.001 }, uFocus: { value: 0 }, uDepth: { value: edge } };
  [{ BORDER: '', MOON_SHIFT: '-1.5' }, { MOON_SHIFT: '1.5' }].forEach((defines) => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines, alphaToCoverage: true }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 'BORDER' in defines ? -2 : 0;
    scene.add(mesh);
  });

  let settled = true;
  nodes.forEach((node, i) => { node.index = i; });

  return {
    uniforms,
    /** First date visible at each step of the opening, for the year counter. */
    yearAt: (reveal) => nodes.reduce((year, n) => (n.first && born.get(n) <= reveal && n.first > year ? n.first : year), '').slice(0, 4),
    setTarget(node, scale, light) {
      target[node.index * 2] = scale;
      target[node.index * 2 + 1] = light;
      settled = false;
    },
    lightOf: (node) => (target[node.index * 2] > 0 ? target[node.index * 2 + 1] : 0),
    /** 0 at the point you're looking at or closer, 1 at the far side of the galaxy. */
    farness: (depth) => THREE.MathUtils.clamp((depth - uniforms.uFocus.value) / uniforms.uDepth.value, 0, 1),
    scaleOf: (node) => target[node.index * 2],
    /** World position right now. */
    locate(node, out) {
      out.copy(sunOf(node).home).multiplyScalar(uniforms.uSpread.value).add(offsetOf(node));
      if (node.orbit) {
        const angle = node.orbit.phase + uniforms.uTime.value * node.orbit.speed;
        out.addScaledVector(onOrbit(node.orbit, angle, moon), uniforms.uSize.value);
      }
      return out;
    },
    step(seconds, camera, focus, height) {
      uniforms.uFocus.value = camera.position.distanceTo(focus);
      uniforms.uTime.value += seconds;
      uniforms.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
      if (settled) { return; }
      settled = true;
      const now = state.array;
      for (let i = 0; i < now.length; i++) {
        const gap = target[i] - now[i];
        if (gap === 0) { continue; }
        now[i] = Math.abs(gap) < 0.004 ? target[i] : now[i] + gap * EASE;
        settled = false;
      }
      state.needsUpdate = true;
    }
  };
}
