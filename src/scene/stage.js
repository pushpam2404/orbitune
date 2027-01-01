/** Renderer, camera, controls and the star background. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const SPACE = 0x07_08_0C;
const coarse = window.matchMedia('(pointer: coarse)');

export function webglAvailable() {
  return Boolean(document.createElement('canvas').getContext('webgl2'));
}

export function createStage(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SPACE);
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 8000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  container.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 6;
  controls.maxPolarAngle = Math.PI * 0.49; // never look at the disc from underneath
  controls.zoomToCursor = !coarse.matches;
  controls.autoRotateSpeed = 0.18;

  scene.add(createStars());

  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse.matches ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  resize();
  window.addEventListener('resize', resize);

  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    document.getElementById('no-webgl').hidden = false;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => { document.getElementById('no-webgl').hidden = true; });

  return { scene, camera, renderer, controls };
}

function createStars() {
  const total = 2600;
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const spot = new THREE.Vector3();
  for (let i = 0; i < total; i++) {
    spot.randomDirection().multiplyScalar(3500).toArray(positions, i * 3);
    colors.fill(0.08 + 0.5 * Math.random() ** 4, i * 3, i * 3 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true }));
}
