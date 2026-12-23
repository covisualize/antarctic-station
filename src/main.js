import './fog.js';                                   // must be first: patches fog shader chunks
import * as THREE from 'three';
import { fogTime } from './fog.js';
import { fogU } from './materials.js';
import { createWorld } from './world.js';
import { createLighting, bakeCabReflection } from './lighting.js';
import { finishSurfaces } from './surfaces.js';
import { createSnow } from './snow.js';
import { createTractor } from './tractor.js';
import { createStation } from './station.js';
import { createProps } from './props.js';
import { createPost } from './post.js';
import { createRig } from './rig.js';
import { createAudio } from './audio.js';
import { bindTouch } from './touch.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), q = new URLSearchParams(location.search), shot = q.has('shot');
const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
stage.classList.toggle('touch', touch);
stage.classList.toggle('shot', shot);
let level = touch ? 0 : 2, paused = false, time = Number(q.get('t') || 0);

/* renderer / scene / camera */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: touch ? 'default' : 'high-performance' });
} catch (err) {
  stage.classList.add('failed');
  $('status').textContent = 'This experience needs WebGL 2. Try a recent browser with graphics acceleration enabled.';
  $('status').hidden = false;
  $('explore').disabled = $('guided').disabled = true;
  throw new Error('WebGL 2 renderer unavailable', { cause: err });
}
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.32;

stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(104, 16 / 9, 0.08, 700);

const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
const lighting = createLighting(scene, renderer, hdr);
const environment = lighting.loadEnvironment();
const world = createWorld(scene);
const snow = createSnow(scene);
const tractor = createTractor(scene);
tractor.group.position.set(-5, world.hAt(-5, -8), -8); tractor.group.rotation.y = -0.6; tractor.group.userData.baseY = tractor.group.position.y;
const station = createStation(scene, world.hAt);
const props = createProps(scene, world);
snow.spindrift(-8, world.hAt(-8, -62) + 6.6, -62, 16, 0.15);
snow.spindrift(18, world.hAt(18, -72) + 6.5, -72, 12, 0.4);
snow.spindrift(-5, world.hAt(-5, -8) + 4.7, -8, 3.4, -0.6);
const obstacles = [...station.obstacles, ...props.obstacles, { x: -5, z: -8, r: 3.6 }];
finishSurfaces(scene);
const rig = createRig(camera, renderer.domElement, world.hAt, obstacles);
// Some mobile WebGL 2 devices cannot render to the half-float post buffers.
const post = createPost(renderer, scene, camera, hdr);
const audio = createAudio();

/* Letterbox desktop and screenshots; fill the layout viewport on touch. */
let W = 1280, H = 720;
function fit() {
  const iw = innerWidth, ih = innerHeight; let w = iw, h = iw * 9 / 16; if (h > ih) { h = ih; w = ih * 16 / 9; }
  const full = touch && !shot;
  if (full) { w = stage.clientWidth; h = stage.clientHeight; }
  W = Math.max(1, Math.floor(w)); H = Math.max(1, Math.floor(h));
  camera.aspect = W / H;
  camera.fov = touch && !shot && camera.aspect < 1 ? 110 : 104;
  camera.updateProjectionMatrix();
  if (!full) Object.assign(stage.style, { width: W + 'px', height: H + 'px', left: (iw - W) / 2 + 'px', top: (ih - H) / 2 + 'px' });
  const maxPixels = touch ? 900000 : [900000, 1100000, 2304000][level];
  const maxRatio = touch ? [0.85, 1, 1.5][level] : [1, 1, 2][level];
  const ratio = Math.min(devicePixelRatio, maxRatio, Math.sqrt(maxPixels / (W * H)));
  renderer.setPixelRatio(ratio);
  renderer.setSize(W, H, false);
  if (!full) Object.assign(renderer.domElement.style, { width: W + 'px', height: H + 'px' });
  post.setSize(W, H);
}
addEventListener('resize', fit);

/* UI */
const hint = $('hint'), start = $('start'), cap = $('caption'), snd = $('snd'), pause = $('pause'), qual = $('qual');
const canvas = renderer.domElement, pad = $('move'), tour = $('tour'), status = $('status');
const resetTouch = touch ? bindTouch(canvas, pad, rig) : () => {};
function setTouchFree(on) {
  resetTouch();
  rig.setFree(on);
  pad.hidden = !on;
  tour.textContent = on ? 'Tour' : 'Explore';
}
const lockError = () => {
  if (start.hidden) start.hidden = false;
  status.textContent = 'Mouse look isn’t available. You can still watch the guided tour.';
  status.hidden = false;
};
function lock() {
  if (!canvas.requestPointerLock) return lockError();
  try { canvas.requestPointerLock()?.catch(lockError); } catch { lockError(); }
}
$('explore').addEventListener('click', () => {
  if (touch) { start.hidden = true; tour.hidden = false; setTouchFree(true); }
  else lock();
});
$('guided').addEventListener('click', () => {
  start.hidden = true;
  if (touch) { tour.hidden = false; setTouchFree(false); }
});
tour.addEventListener('click', () => {
  const next = !rig.free;
  if (!next && document.pointerLockElement === canvas) document.exitPointerLock();
  setTouchFree(next);
});
addEventListener('blur', resetTouch);
document.addEventListener('visibilitychange', () => { if (document.hidden) resetTouch(); });
if (!touch) {
  canvas.addEventListener('click', () => { if (!document.pointerLockElement) lock(); });
  document.addEventListener('pointerlockerror', lockError);
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === canvas;
    rig.setFree(on);
    if (on) start.hidden = true;
    hint.style.opacity = on ? 1 : 0;
    if (on) setTimeout(() => (hint.style.opacity = 0), 4000);
  });
}
if (touch && matchMedia('(pointer: fine)').matches) {
  canvas.addEventListener('click', e => { if (e.pointerType === 'mouse' && !document.pointerLockElement) lock(); });
  document.addEventListener('pointerlockerror', lockError);
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) { start.hidden = true; tour.hidden = false; setTouchFree(true); pad.hidden = true; }
    else if (rig.free) pad.hidden = false;
  });
}
snd.addEventListener('click', e => { e.stopPropagation(); audio.setOn(!audio.on); snd.textContent = audio.on ? 'Sound on' : 'Sound off'; snd.setAttribute('aria-pressed', audio.on); });
pause.addEventListener('click', e => { e.stopPropagation(); paused = !paused; audio.setPaused(paused); pause.textContent = paused ? 'Resume' : 'Pause'; pause.setAttribute('aria-pressed', paused); });
const QNAMES = ['Low', 'Medium', 'High'];
const setQuality = n => {
  level = ((n % 3) + 3) % 3;
  lighting.setLevel(level);
  post.setLevel(level);
  if (level && scene.environment && !tractor.glass.envMap) bakeCabReflection(renderer, scene, tractor);
  snow.setQuality(level === 0 ? 0.35 : level === 1 ? 0.65 : 1);
  fit();
  qual.textContent = 'Quality: ' + QNAMES[level];
};
qual.addEventListener('click', e => { e.stopPropagation(); setQuality(level - 1); });
addEventListener('keydown', e => {
  if (e.code === 'KeyQ') setQuality(level - 1);
  if (e.key === 'Escape' && document.pointerLockElement === canvas) document.exitPointerLock();
});
if (shot) { start.hidden = true; document.querySelectorAll('#hud,#credit').forEach(n => (n.style.display = 'none')); }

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
setQuality(level);
frame();
window.__ready = true;
// Let the tour run under hemisphere lighting while the optional panorama loads.
environment.then(() => {
  if (scene.environment) setQuality(level);
});
