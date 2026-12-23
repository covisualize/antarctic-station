/** Detailed orange tracked snow tractor. Front faces +x. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { std, snowify, glow, canvasTex, box, cyl, WIND } from './materials.js';

const rbox = (w, h, d, m, x, y, z, parent, r = 0.08) => {
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
};

/** Point + tangent angle on a stadium track outline (axle distance 2a, radius r). */
function stadium(s, a, r) {
  const L = 2 * a, P = 2 * L + 2 * Math.PI * r; s = ((s % P) + P) % P;
  if (s < L) return [-a + s, -r, 0];
  s -= L;
  if (s < Math.PI * r) { const t = s / r; return [a + Math.sin(t) * r, -Math.cos(t) * r, t]; }
  s -= Math.PI * r;
  if (s < L) return [a - s, r, Math.PI];
  s -= L;
  const t = s / r; return [-a - Math.sin(t) * r, Math.cos(t) * r, Math.PI + t];
}

function makeTrack(rubber, steel) {
  const g = new THREE.Group(), a = 1.8, r = 0.65, W = 0.8;
  const sh = new THREE.Shape();
  sh.moveTo(-a, -r); sh.lineTo(a, -r); sh.absarc(a, 0, r, -Math.PI / 2, Math.PI / 2, false);
  sh.lineTo(-a, r); sh.absarc(-a, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false, curveSegments: 16 }); geo.translate(0, 0, -W / 2);
  const belt = new THREE.Mesh(geo, rubber); belt.castShadow = belt.receiveShadow = true; g.add(belt);
  // grousers
  const N = 76, inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.16, W + 0.04), rubber, N);
  const d = new THREE.Object3D(), P = 4 * a + 2 * Math.PI * r;
  for (let i = 0; i < N; i++) {
    const [x, y, ang] = stadium((i / N) * P, a, r);
    d.position.set(x, y, 0); d.rotation.set(0, 0, ang); d.translateY(-0.04); d.updateMatrix(); inst.setMatrixAt(i, d.matrix);
  }
  inst.castShadow = true; g.add(inst);
  // outer wheel discs
  for (const x of [-1.8, -0.9, 0, 0.9, 1.8]) {
    const w = cyl(x === 1.8 || x === -1.8 ? 0.5 : 0.3, 0.05, steel, x, 0, W / 2 + 0.03, g, 20); w.rotation.x = Math.PI / 2;
    const hub = cyl(0.1, 0.08, rubber, x, 0, W / 2 + 0.07, g, 10); hub.rotation.x = Math.PI / 2;
  }
  return g;
}

/**
 * Build the tractor.
 * @param {THREE.Scene} scene
 * @returns {{group:THREE.Group, update:(t:number,dt:number)=>void}}
 */
export function createTractor(scene) {
  const g = new THREE.Group();
  const orange = snowify(std(0xd8501c, { roughness: 0.5, metalness: 0.35 }), 0.8);
  const orangeDark = snowify(std(0xb53f14, { roughness: 0.6, metalness: 0.3 }), 0.8);
  const rubber = snowify(std(0x16181a, { roughness: 1, metalness: 0 }), 0.22);
  const steel = snowify(std(0x6e757b, { roughness: 0.45, metalness: 0.8 }), 0.6);
  const dark = std(0x0e1012, { roughness: 0.6 });
  const glass = std(0x1b242b, { roughness: 0.085, metalness: 0 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x3a342c, emissive: 0xfff0c4, emissiveIntensity: 4.5, roughness: 0.45 });
  const warn = std(0x381402, { emissive: 0xffb020, emissiveIntensity: 4 });

  for (const s of [-1, 1]) { const t = makeTrack(rubber, steel); t.position.set(0, 0.65, s * 1.6); g.add(t); }
  box(4.8, 0.3, 2.4, dark, 0, 1.15, 0, g);                                     // frame
  rbox(5.0, 1.05, 2.5, orange, 0, 1.8, 0, g, 0.1);                              // lower body
  for (const s of [-1, 1]) rbox(4.3, 0.18, 1.25, orangeDark, 0.1, 1.5, s * 1.55, g, 0.06); // track fenders
  rbox(1.8, 0.85, 2.3, orange, 1.8, 2.75, 0, g, 0.1);                           // hood
  rbox(2.5, 1.75, 2.45, orange, -0.5, 3.45, 0, g, 0.12);                        // cab
  rbox(2.7, 0.14, 2.65, orangeDark, -0.5, 4.38, 0, g, 0.05);                    // roof
  // grille + headlamps
  box(0.06, 0.62, 1.9, dark, 2.72, 2.7, 0, g);
  for (let i = 0; i < 7; i++) box(0.08, 0.04, 1.8, steel, 2.76, 2.5 + i * 0.09, 0, g);
  for (const s of [-1, 1]) {
    const l = cyl(0.17, 0.12, lampMat, 2.74, 2.95, s * 0.95, g, 16); l.rotation.z = Math.PI / 2;
    const gl = glow(0.7, 0xfff1c8, 0.4); gl.position.set(2.9, 2.95, s * 0.95); g.add(gl);
  }
  // number plate + side decals
  const plate = canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#f0c010'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = 'bold 64px Arial'; c.textAlign = 'center'; c.fillText('SC-07', w / 2, 68); });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.26), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.6 }));
  pl.position.set(2.77, 2.2, 0); pl.rotation.y = Math.PI / 2; g.add(pl);
  const decal = canvasTex(512, 64, (c, w, h) => { c.fillStyle = '#f2c200'; c.fillRect(0, 0, w, h); c.fillStyle = '#1a1a1a'; c.font = 'bold 34px Arial'; c.fillText('ANTARCTIC FIELD SUPPORT', 18, 44); });
  for (const s of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.28), new THREE.MeshStandardMaterial({ map: decal, roughness: 0.6 }));
    d.position.set(0.2, 1.85, s * 1.26); d.rotation.y = s > 0 ? 0 : Math.PI; g.add(d);
  }
  // cab glazing + frames
  box(0.05, 1.05, 2.1, glass, 0.77, 3.6, 0, g).rotation.z = -0.12;
  for (const s of [-1, 1]) {
    box(1.9, 0.95, 0.05, glass, -0.35, 3.6, s * 1.24, g);
    box(1.95, 0.05, 0.07, dark, -0.35, 4.1, s * 1.25, g); box(1.95, 0.05, 0.07, dark, -0.35, 3.12, s * 1.25, g);
    box(0.05, 1.0, 0.07, dark, -0.35, 3.6, s * 1.25, g);
    box(0.08, 0.04, 0.2, steel, 0.55, 3.35, s * 1.27, g);                         // door handle
    const mir = box(0.1, 0.4, 0.3, dark, 0.85, 3.7, s * 1.5, g); mir.rotation.y = s * 0.2;
    box(0.05, 0.05, 0.3, steel, 0.8, 3.7, s * 1.35, g);
  }
  box(0.05, 0.8, 1.9, glass, -1.76, 3.6, 0, g);                                  // rear window
  const wiper = box(0.02, 0.03, 0.9, dark, 0.8, 3.18, 0.4, g); wiper.rotation.x = 0.4;
  // roof light bar, rails, antenna
  box(0.3, 0.14, 2.3, dark, 0.7, 4.55, 0, g);
  for (let i = 0; i < 5; i++) {
    const z = -0.88 + i * 0.44;
    box(0.06, 0.1, 0.3, lampMat, 0.87, 4.55, z, g);
    const gl = glow(0.45, 0xfff1c8, 0.28); gl.position.set(1.0, 4.55, z); g.add(gl);
  }
  for (const s of [-1, 1]) { cyl(0.02, 2.2, steel, -0.5, 4.6, s * 1.15, g, 6).rotation.z = Math.PI / 2; for (const x of [-1.5, 0.5]) cyl(0.02, 0.2, steel, x, 4.5, s * 1.15, g, 6); }
  cyl(0.015, 2.4, steel, -1.55, 5.5, -1.0, g, 6);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), std(0x381402, { emissive: 0xff2a10, emissiveIntensity: 4 }));
  beacon.position.set(-1.55, 6.7, -1.0); g.add(beacon);
  const bg = glow(0.7, 0xff3a1a, 0.7); bg.position.copy(beacon.position); g.add(bg);
  // One broad pool of warm light from the closely spaced headlamps.
  const headlights = new THREE.SpotLight(0xffdfaa, 90, 15, 0.56, 0.75);
  headlights.position.set(2.95, 2.95, 0);
  headlights.target.position.set(10, 0, 0);
  g.add(headlights, headlights.target);

  // amber beacon on cab roof
  const amber = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 10), warn); amber.position.set(-1.5, 4.55, 0.9); g.add(amber);
  const ag = glow(0.65, 0xffa010, 0.55); ag.position.set(-1.5, 4.7, 0.9); g.add(ag);
  // exhaust, rear deck and drums
  cyl(0.1, 2.1, steel, -2.1, 3.65, 0.95, g, 10); cyl(0.14, 0.06, dark, -2.1, 4.72, 0.95, g, 10);
  box(1.5, 0.12, 2.4, dark, -2.9, 2.3, 0, g);
  for (const z of [-0.55, 0.55]) { const dr = cyl(0.33, 0.85, snowify(std(0x2b5aa8, { roughness: 0.5, metalness: 0.5 }), 0.8), -2.95, 2.8, z, g, 16); dr.castShadow = true; }
  box(0.7, 0.5, 0.6, snowify(std(0x3b4047, { roughness: 0.6, metalness: 0.4 }), 0.8), -2.3, 2.6, -0.9, g);
  // tow hitch + bumper
  box(0.15, 0.3, 2.5, steel, 2.85, 1.45, 0, g); box(0.5, 0.15, 0.15, steel, -3.1, 1.3, 0, g);

  g.traverse(o => { if (o.isMesh && o.material.type !== 'ShaderMaterial') { o.castShadow = true; } });
  scene.add(g);

  // exhaust steam puffs (world-space, wind-blown)
  const puffs = Array.from({ length: 18 }, (_, i) => {
    const m = glow(0.5, 0xffffff, 0.5, false); m.visible = false; scene.add(m);
    return { m, age: -i * 0.17, life: 3, pos: new THREE.Vector3() };
  });
  const top = new THREE.Vector3(-2.1, 4.8, 0.95);
  return {
    group: g, glass,
    update(t, dt) {
      const flick = 0.6 + 0.4 * Math.sin(t * 7);
      beacon.material.emissive.setScalar(0).add(new THREE.Color(0xff2a10).multiplyScalar(Math.sin(t * 4) > 0 ? 1 : 0.15));
      bg.material.uniforms.uI.value = Math.sin(t * 4) > 0 ? 1 : 0.1;
      ag.material.uniforms.uI.value = (Math.floor(t * 2) % 2) ? 1.0 : 0.15; amber.material.emissive.setHex((Math.floor(t * 2) % 2) ? 0xffb020 : 0x553308);
      g.position.y = (g.userData.baseY ?? 0) + Math.sin(t * 40) * 0.0015 * flick;                               // idle shudder
      for (const p of puffs) {
        const was = p.age; p.age += dt;
        if (p.age > p.life || (was < 0 && p.age >= 0)) { p.age = Math.max(0, p.age > p.life ? 0 : p.age); g.updateMatrixWorld(); p.pos.copy(g.localToWorld(top.clone())); }
        if (p.age < 0) { p.m.visible = false; continue; }
        p.pos.x += (WIND.x * 0.4) * dt; p.pos.z += (WIND.z * 0.4) * dt; p.pos.y += 0.9 * dt;
        p.m.position.copy(p.pos); p.m.visible = p.age > 0.01;
        const k = p.age / p.life;
        p.m.material.uniforms.uSize.value = 0.3 + k * 2.2; p.m.material.uniforms.uI.value = 0.5 * (1 - k) * Math.min(1, k * 8);
      }
    },
  };
}
