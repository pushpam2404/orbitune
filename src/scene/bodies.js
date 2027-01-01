/**
 * Every sun, planet and moon in one draw call. Each is a flat square facing the camera that the
 * shader paints as a sphere, so they stay round at any zoom. Orbits run on the GPU; `locate`
 * repeats the same sum for labels and picking.
 */
import * as THREE from 'three';

const KIND = { cluster: 0, artist: 1, song: 2 };
const EASE = 0.14;

const vertexShader = /* glsl */ `
  attribute vec3 aSun;
  attribute vec3 aOffset;
  attribute vec3 aOrbit;   // radius, phase, speed
  attribute vec3 aColor;
  attribute vec3 aBody;    // radius, kind, birth
  attribute vec2 aState;   // scale, light
  uniform float uTime, uSpread, uSize, uReveal, uPixel;
  varying vec2 vCorner;
  varying vec3 vColor;
  varying vec3 vToSun;
  varying float vKind, vLight, vSeed;

  void main() {
    vec3 sun = aSun * uSpread;
    float angle = aOrbit.y + uTime * aOrbit.z;
    vec3 centre = sun + aOffset + vec3(cos(angle), 0.0, sin(angle)) * aOrbit.x * uSize;
    vec4 view = viewMatrix * vec4(centre, 1.0);

    float grown = smoothstep(aBody.z, aBody.z + 0.05, uReveal) * aState.x;
    float smallest = uPixel * -view.z * (aBody.y > 1.5 ? 0.55 : 0.95);
    float radius = grown < 0.01 ? 0.0 : max(aBody.x * uSize * grown, smallest);

    vCorner = position.xy * 1.04;
    vColor = aColor;
    vKind = aBody.y;
    vLight = aState.y;
    vSeed = aOrbit.y + aBody.x * 9.0;
    vToSun = (viewMatrix * vec4(sun, 1.0)).xyz - view.xyz;
    view.xy += vCorner * radius;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vCorner;
  varying vec3 vColor;
  varying vec3 vToSun;
  varying float vKind, vLight, vSeed;

  void main() {
    float edge = length(vCorner);
    float soft = fwidth(edge);
    float cover = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.3, edge);
    if (cover < 0.02) { discard; }
    vec3 normal = vec3(vCorner, sqrt(max(0.0, 1.0 - edge * edge)));

    vec3 color;
    if (vKind < 0.5) {
      float grain = sin(vCorner.x * 9.0 + sin(vCorner.y * 7.0 + uTime * 0.25) * 1.6) * sin(vCorner.y * 11.0 - uTime * 0.18);
      color = mix(vColor, vec3(1.0, 0.97, 0.9), 0.30 + 0.34 * normal.z + 0.05 * grain);
    } else {
      // Lit by its own cluster's sun, with enough fill from the viewer to read the colour.
      float day = smoothstep(-0.35, 0.75, dot(normal, normalize(vToSun)));
      float bands = vKind < 1.5 ? 0.06 * sin(vCorner.y * 8.0 + vSeed + sin(vCorner.x * 3.0 + vSeed)) : 0.0;
      color = vColor * (0.20 + 0.16 * normal.z + 0.86 * day + bands);
      float rim = smoothstep(1.0 - max(0.07, soft * 1.5), 1.0, edge) * step(soft, 0.25);
      color = mix(color, vec3(0.002, 0.002, 0.004), rim * 0.85);
    }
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

export function createBodies(scene, nodes) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = nodes.length;

  const born = births(nodes);
  const color = new THREE.Color();
  const nowhere = new THREE.Vector3();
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
  fill('aColor', 3, (n) => color.set(n.color).toArray());
  fill('aBody', 3, (n) => [n.radius, KIND[n.type], born.get(n)]);
  const state = fill('aState', 2, () => [1, 1]);
  state.setUsage(THREE.DynamicDrawUsage);
  const target = state.array.slice();

  const uniforms = { uTime: { value: 0 }, uSpread: { value: 1 }, uSize: { value: 1 }, uReveal: { value: 1 }, uPixel: { value: 0.001 } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, alphaToCoverage: true }));
  mesh.frustumCulled = false;
  scene.add(mesh);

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
    scaleOf: (node) => target[node.index * 2],
    /** World position right now. */
    locate(node, out) {
      out.copy(sunOf(node).home).multiplyScalar(uniforms.uSpread.value).add(offsetOf(node));
      if (node.orbit) {
        const angle = node.orbit.phase + uniforms.uTime.value * node.orbit.speed;
        const r = node.orbit.radius * uniforms.uSize.value;
        out.x += Math.cos(angle) * r;
        out.z += Math.sin(angle) * r;
      }
      return out;
    },
    step(seconds, camera, height) {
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
