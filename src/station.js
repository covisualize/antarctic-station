/** Research station: corrugated stilted modules, stairs, walkway, radome, guyed masts. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { std, snowify, glow, canvasTex, corrugated, box, cyl, wire } from './materials.js';

/** Build the station. `hAt` gives terrain height. Returns update + obstacle circles. */
export function createStation(scene, hAt) {
  const root = new THREE.Group(), obstacles = [], beacons = [];
  const steel = snowify(std(0x7b838a, { roughness: 0.5, metalness: 0.7 }), 0.7);
  const dark = snowify(std(0x24282c, { roughness: 0.8, metalness: 0.2 }), 0.6);
  const roofMat = snowify(std(0xe6eaed, { roughness: 0.8, metalness: 0.1 }), 1);
  const winTex = canvasTex(64, 48, (g, w, h) => {
    g.fillStyle = '#6a4324'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e39a45'; g.fillRect(w * 0.08, h * 0.08, w * 0.84, h * 0.84);
    g.fillStyle = '#fff1cc'; g.fillRect(w * 0.28, h * 0.22, w * 0.44, h * 0.5);
  });
  const winMat = new THREE.MeshStandardMaterial({ map: winTex, emissive: 0xffb060, emissiveMap: winTex, emissiveIntensity: 0.85, roughness: 0.6, metalness: 0 });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x555b60 });
  const cor = corrugated();

  function module(x, z, w, d, color, rot = 0) {
    const g = new THREE.Group(), base = hAt(x, z);
    const m = snowify(std(color, { roughness: 0.55, metalness: 0.35, bumpMap: cor, bumpScale: 2 }), 0.9);
    const tex = cor.clone(); tex.repeat.set(w * 0.8, 1); tex.needsUpdate = true; m.bumpMap = tex;
    const body = new THREE.Mesh(new RoundedBoxGeometry(w, 3.2, d, 3, 0.15), m);
    body.position.y = 4.4; body.castShadow = body.receiveShadow = true; g.add(body);
    box(w + 0.4, 0.28, d + 0.4, roofMat, 0, 6.12, 0, g);
    // windows (frame + warm glass + halo)
    const n = Math.max(2, Math.floor(w / 4));
    for (let i = 0; i < n; i++) {
      const wx = -w / 2 + (i + 0.5) * (w / n);
      for (const s of [-1, 1]) {
        box(1.5, 1.0, 0.06, dark, wx, 4.6, s * (d / 2 + 0.03), g);
        box(1.3, 0.8, 0.07, winMat, wx, 4.6, s * (d / 2 + 0.035), g);
        if (i % 2 === 0) { const gl = glow(1.5, 0xffcf80, 0.16); gl.position.set(wx, 4.6, s * (d / 2 + 0.4)); g.add(gl); }
      }
    }
    // roof gear
    box(1.2, 0.7, 1.2, steel, w * 0.25, 6.6, 0, g); cyl(0.2, 1.4, steel, -w * 0.3, 6.8, d * 0.2, g, 10);
    // stilts + braces
    const legsX = [-w / 2 + 0.6, 0, w / 2 - 0.6];
    for (const lx of legsX) for (const s of [-1, 1]) {
      box(0.35, 2.9, 0.35, dark, lx, 1.45, s * (d / 2 - 0.5), g);
      box(0.7, 0.12, 0.7, steel, lx, 0.06, s * (d / 2 - 0.5), g);
    }
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) {
      const br = box(0.1, 3.6, 0.1, steel, (legsX[i] + legsX[i + 1]) / 2, 1.5, s * (d / 2 - 0.5), g); br.rotation.z = (i ? 1 : -1) * 0.75;
    }
    // stairs + door
    const st = new THREE.Group();
    for (let i = 0; i < 9; i++) box(1.1, 0.06, 0.32, steel, 0, 0.3 + i * 0.3, i * 0.32 - 1.4, st);
    for (const sx of [-0.58, 0.58]) { box(0.05, 0.05, 3.5, steel, sx, 2.2, 0, st).rotation.x = -0.72; }
    st.position.set(w / 2 - 2, 0, d / 2 + 2.2); st.rotation.y = Math.PI; g.add(st);
    box(1.2, 2.1, 0.08, dark, w / 2 - 2, 3.9, d / 2 + 0.05, g);
    box(1.6, 0.1, 0.9, steel, w / 2 - 2, 5.05, d / 2 + 0.4, g);
    g.position.set(x, base, z); g.rotation.y = rot; root.add(g);
    for (let i = 0; i <= Math.floor(w / 4); i++) {
      const lx = -w / 2 + 2 + i * 4, c = Math.cos(rot), s = Math.sin(rot);
      obstacles.push({ x: x + lx * c, z: z - lx * s, r: d / 2 + 1.2 });
    }
    return g;
  }
  module(-8, -62, 22, 7, 0xb83a22);
  module(18, -72, 16, 7, 0xd0601e, 0.3);
  module(-34, -74, 14, 7, 0xa8301f, -0.2);
  // elevated walkway tube between module 1 and 2
  const tube = new THREE.Mesh(new RoundedBoxGeometry(15, 2.2, 2.2, 3, 0.2), snowify(std(0x9aa3aa, { roughness: 0.5, metalness: 0.5, bumpMap: cor, bumpScale: 1.5 }), 0.9));
  tube.position.set(5, 4.2 + hAt(5, -67), -67); tube.rotation.y = -0.45; tube.castShadow = true; root.add(tube);

  // radome
  const dg = new THREE.Group(), by = hAt(38, -58);
  const panel = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#f3f6f8'; c.fillRect(0, 0, w, h); c.strokeStyle = '#b9c2c9'; c.lineWidth = 2;
    for (let y = 0; y <= h; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (let r = 0; r < 8; r++) for (let x = (r % 2) * 32; x < w; x += 64) { c.beginPath(); c.moveTo(x, r * 32); c.lineTo(x, r * 32 + 32); c.stroke(); }
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.5, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), snowify(std(0xffffff, { map: panel, roughness: 0.6, metalness: 0.05 }), 0.6));
  dome.position.y = 1.2; dome.castShadow = dome.receiveShadow = true; dg.add(dome);
  cyl(5.6, 1.4, dark, 0, 0.6, 0, dg, 32); dg.position.set(38, by, -58); root.add(dg);
  obstacles.push({ x: 38, z: -58, r: 6.5 });

  // guyed masts with beacons
  function mast(x, z, h) {
    const g = new THREE.Group(), y0 = hAt(x, z);
    cyl(0.3, h, steel, 0, h / 2, 0, g, 10, 0.18);
    for (const hh of [h * 0.5, h * 0.8]) { box(2.2, 0.08, 0.08, steel, 0, hh, 0, g); box(0.08, 0.08, 2.2, steel, 0, hh, 0, g); }
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), roofMat); dish.position.set(0.6, h * 0.65, 0); dish.rotation.z = -1.9; g.add(dish);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a10 })); b.position.y = h + 0.1; g.add(b);
    const bg = glow(1.2, 0xff3a1a, 0.6); bg.position.y = h + 0.1; g.add(bg); beacons.push({ b, bg, ph: x });
    g.position.set(x, y0, z); root.add(g);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4, top = new THREE.Vector3(x, y0 + h * 0.8, z);
      const gx = x + Math.cos(a) * h * 0.55, gz = z + Math.sin(a) * h * 0.55;
      root.add(wire(top, new THREE.Vector3(gx, hAt(gx, gz) + 0.1, gz), wireMat, 0.012));
      box(0.3, 0.3, 0.3, dark, gx, hAt(gx, gz) + 0.1, gz, root);
    }
    obstacles.push({ x, z, r: 1 });
  }
  mast(-22, -48, 18); mast(28, -50, 14);

  root.traverse(o => { if (o.isMesh && o.material.type !== 'ShaderMaterial') o.castShadow = o.receiveShadow = true; });
  scene.add(root);
  return {
    obstacles,
    update(t) { for (const k of beacons) { const on = Math.sin(t * 3 + k.ph) > 0.2; k.b.material.color.setHex(on ? 0xff2a10 : 0x330a05); k.bg.material.uniforms.uI.value = on ? 1 : 0.05; } },
  };
}
