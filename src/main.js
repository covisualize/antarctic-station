import './fog.js';                                   // must be first: patches fog shader chunks
import * as THREE from 'three';
import { fogTime } from './fog.js';
import { fogU } from './materials.js';
import { createWorld } from './world.js';
import { createSnow } from './snow.js';
import { createTractor } from './tractor.js';
import { createStation } from './station.js';
import { createProps } from './props.js';
import { createPost } from './post.js';
import { createRig } from './rig.js';
import { createAudio } from './audio.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), q = new URLSearchParams(location.search), shot = q.has('shot');
let level = 2, paused = false, time = Number(q.get('t') || 0);

/* renderer / scene / camera */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = false;
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(104, 16 / 9, 0.08, 700);

const world = createWorld(scene, renderer);
const snow = createSnow(scene);
const tractor = createTractor(scene);
tractor.group.position.set(-5, world.hAt(-5, -8), -8); tractor.group.rotation.y = -0.6; tractor.group.userData.baseY = tractor.group.position.y;
const station = createStation(scene, world.hAt);
const props = createProps(scene, world);
snow.spindrift(-8, world.hAt(-8, -62) + 6.6, -62, 16, 0.15);
snow.spindrift(18, world.hAt(18, -72) + 6.5, -72, 12, 0.4);
snow.spindrift(-5, world.hAt(-5, -8) + 4.7, -8, 3.4, -0.6);
const obstacles = [...station.obstacles, ...props.obstacles, { x: -5, z: -8, r: 3.6 }];
world.bakeSky(renderer);
const rig = createRig(camera, renderer.domElement, world.hAt, obstacles);
const post = createPost(renderer, scene, camera, 1280, 720);
const audio = createAudio();

/* 16:9 letterboxed stage */
let W = 1280, H = 720;
function fit() {
  const iw = innerWidth, ih = innerHeight; let w = iw, h = iw * 9 / 16; if (h > ih) { h = ih; w = ih * 16 / 9; }
  W = Math.floor(w); H = Math.floor(h);
  Object.assign(stage.style, { width: W + 'px', height: H + 'px', left: (iw - W) / 2 + 'px', top: (ih - H) / 2 + 'px' });
  renderer.setPixelRatio(level === 2 ? Math.min(devicePixelRatio, 2) : 1);
  renderer.setSize(W, H); post.setSize(W, H);
}
addEventListener('resize', fit); fit();

/* UI */
const hint = $('hint'), start = $('start'), cap = $('caption'), snd = $('snd'), pause = $('pause'), qual = $('qual');
const lock = () => { renderer.domElement.requestPointerLock(); start.style.display = 'none'; };
start.addEventListener('click', lock);
renderer.domElement.addEventListener('click', () => { if (!document.pointerLockElement) lock(); });
document.addEventListener('pointerlockchange', () => {
  const on = document.pointerLockElement === renderer.domElement; rig.setFree(on);
  hint.style.opacity = on ? 1 : 0; if (on) setTimeout(() => (hint.style.opacity = 0), 4000);
});
snd.addEventListener('click', e => { e.stopPropagation(); audio.setOn(!audio.on); snd.textContent = audio.on ? 'Sound on' : 'Sound off'; snd.setAttribute('aria-pressed', audio.on); });
pause.addEventListener('click', e => { e.stopPropagation(); paused = !paused; audio.setPaused(paused); pause.textContent = paused ? 'Resume' : 'Pause'; pause.setAttribute('aria-pressed', paused); });
const QNAMES = ['Low', 'Medium', 'High'];
const setQuality = n => {
  level = ((n % 3) + 3) % 3;
  post.setLevel(level);
  snow.setQuality(level === 0 ? 0.35 : level === 1 ? 0.65 : 1);
  fit();
  qual.textContent = 'Quality: ' + QNAMES[level];
};
qual.addEventListener('click', e => { e.stopPropagation(); setQuality(level - 1); });
addEventListener('keydown', e => { if (e.code === 'KeyQ') setQuality(level - 1); });
if (shot) { start.style.display = 'none'; document.querySelectorAll('#hud,#credit').forEach(n => (n.style.display = 'none')); }

/* narration */
const lines = [
  'Station log. Wind gusting past sixty knots. All field teams remain inside.',
  'The tracked tractor is parked at the flag line. Follow the markers back to the main module.',
  'Visibility is under ten metres. Do not leave the rope line.',
  'Fuel tanks secured. Mast lights on.',
  'Radome intact. Power nominal. Hold position until the storm passes.',
];
let li = 0, nextLine = 6;
function narrate() {
  const text = lines[li++ % lines.length]; cap.textContent = text; cap.style.opacity = 1;
  setTimeout(() => (cap.style.opacity = 0), 6000); audio.speak(text);
}

/* loop */
const clock = new THREE.Clock(), gp = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const dt = paused ? 0 : Math.min(clock.getDelta(), 0.05); if (paused) clock.getDelta();
  time += dt;
  const gust = Math.max(0, 0.45 + 0.35 * Math.sin(time * 0.45) + 0.25 * Math.sin(time * 1.2 + 2) + 0.12 * Math.sin(time * 3.1));
  scene.fog.density = fogU.value = 0.032 + gust * 0.012;
  fogTime.value = time;
  rig.update(dt, time);
  const cam = camera.position;
  world.update(cam); snow.update(time, cam, gust, W * renderer.getPixelRatio(), H * renderer.getPixelRatio(), world.hAt(cam.x, cam.z));
  tractor.update(time, dt); station.update(time); props.update(time, gust);
  audio.update(gust, cam.distanceTo(tractor.group.getWorldPosition(gp)));
  if (!shot && time > nextLine) { nextLine = time + 14; narrate(); }
  post.setTime(time); post.render(dt);
}
frame();
window.__ready = true;
