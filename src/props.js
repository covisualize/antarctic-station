/** Props: fuel tanks, lamp masts, marker line with flags, drums, sled and crates. */
import * as THREE from 'three';
import { std, snowify, glow, canvasTex, box, cyl, wire, WIND_DIR } from './materials.js';

/** Build all props; returns update(t,gust) and obstacle circles. */
export function createProps(scene, world) {
  const { hAt } = world, obstacles = [], flags = [];
  const steel = snowify(std(0x767d83, { roughness: 0.45, metalness: 0.8 }), 0.7);
  const dark = snowify(std(0x24282c, { roughness: 0.8, metalness: 0.2 }), 0.6);
  const yellow = snowify(std(0xe0a312, { roughness: 0.5, metalness: 0.4 }), 0.85);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x3a342c, emissive: 0xfff0c4, emissiveIntensity: 3.2, roughness: 0.5 });
  const place = (g, x, z, ry = 0) => { g.position.set(x, hAt(x, z), z); g.rotation.y = ry; scene.add(g); g.traverse(o => { if (o.isMesh && o.material.type !== 'ShaderMaterial') o.castShadow = o.receiveShadow = true; }); return g; };

  // fuel tanks
  function tank(x, z, ry) {
    const g = new THREE.Group();
    const c = cyl(1.6, 8, yellow, 0, 2.3, 0, g, 32); c.rotation.z = Math.PI / 2;
    for (const sph of [-4, 4]) { const e = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 12), yellow); e.position.set(sph, 2.3, 0); e.scale.x = 0.35; g.add(e); }
    for (const bx of [-2.8, 0, 2.8]) { const b = cyl(1.65, 0.12, steel, bx, 2.3, 0, g, 32); b.rotation.z = Math.PI / 2; }
    for (const sx of [-2.8, 2.8]) box(0.5, 0.9, 3.3, dark, sx, 0.55, 0, g);
    box(9, 0.16, 3.3, dark, 0, 0.1, 0, g);
    box(0.8, 0.2, 0.8, steel, 0.6, 3.95, 0, g); cyl(0.3, 0.15, dark, 0.6, 4.1, 0, g, 12);        // hatch
    const lad = new THREE.Group(); for (let i = 0; i < 8; i++) box(0.05, 0.04, 0.5, steel, 0, 0.5 + i * 0.4, 0, lad);
    box(0.04, 3.3, 0.04, steel, 0, 2, 0.25, lad); box(0.04, 3.3, 0.04, steel, 0, 2, -0.25, lad);
    lad.position.set(-3.6, 0, 1.2); lad.rotation.y = Math.PI / 2; g.add(lad);
    cyl(0.1, 1.2, steel, 3.4, 1.0, 1.3, g, 10).rotation.z = Math.PI / 2; box(0.25, 0.25, 0.25, snowify(std(0xb02a20), 0.6), 4.0, 1.0, 1.3, g);
    obstacles.push({ x, z, r: 4.5 }); return place(g, x, z, ry);
  }
  tank(10, -26, 0.15); tank(15, -31, 0.05);

  // lamp masts with halos
  function lamp(x, z, h) {
    const g = new THREE.Group();
    cyl(0.12, h, steel, 0, h / 2, 0, g, 10, 0.07);
    box(1.4, 0.2, 0.55, dark, 0.45, h, 0, g); box(1.2, 0.04, 0.45, lampMat, 0.45, h - 0.12, 0, g);
    for (const s of [-1, 1]) { const gl = glow(1.7, 0xfff0c0, 0.4); gl.position.set(0.45, h - 0.2, s * 0.15); g.add(gl); }
    const wide = glow(3.4, 0xfff0d0, 0.05); wide.position.set(0.45, h - 0.5, 0); g.add(wide);
    obstacles.push({ x, z, r: 0.6 }); return place(g, x, z);
  }
  lamp(3, -22, 8); lamp(-14, -40, 9); lamp(-3, -12, 6);

  // marker line: poles + red/white rope + orange flags
  const pts = [];
  for (let i = 0; i < 14; i++) pts.push(new THREE.Vector3(-4 + i * 5.2, 0, -4 - i * 2.1 + Math.sin(i) * 0.4));
  const flagTex = canvasTex(64, 32, (c, w, h) => { c.fillStyle = '#ff6a10'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.fillRect(0, 0, 8, h); });
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.9 });
  const poleMat = snowify(std(0x4a5056, { roughness: 0.6, metalness: 0.5 }), 0.8);
  for (const p of pts) {
    p.y = hAt(p.x, p.z);
    const g = new THREE.Group();
    cyl(0.035, 2.4, poleMat, 0, 1.2, 0, g, 6);
    cyl(0.036, 0.3, snowify(std(0xd23a1c), 0.5), 0, 2.2, 0, g, 6);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), flagMat); f.position.set(0.27, 2.15, 0); g.add(f);
    f.userData.dynamicFlag = true;
    flags.push({ f, ph: p.x }); place(g, p.x, p.z);
  }
  {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8; const c = cv.getContext('2d');
    c.fillStyle = '#d4301c'; c.fillRect(0, 0, 32, 8); c.fillStyle = '#f4f4f4'; c.fillRect(32, 0, 32, 8);
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(70, 1); tex.colorSpace = THREE.SRGBColorSpace;
    const curve = new THREE.CatmullRomCurve3(pts.map((p, i) => new THREE.Vector3(p.x, p.y + 1.7 - (i % 2 ? 0.12 : 0), p.z)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.022, 5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })));
  }

  // drums, sled, crates near the tractor
  const drumCols = [0x2b5aa8, 0xb02a20, 0xd8861c];
  const drums = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const d = cyl(0.3, 0.88, snowify(std(drumCols[i % 3], { roughness: 0.45, metalness: 0.55 }), 0.4), (i % 4) * 0.7, 0.44, Math.floor(i / 4) * 0.7, drums, 16);
    for (const y of [0.3, 0.6]) cyl(0.31, 0.04, steel, d.position.x, y, d.position.z, drums, 16);
  }
  place(drums, -13, -5, 0.4); obstacles.push({ x: -12, z: -5, r: 1.8 });
  const sled = new THREE.Group();
  for (const s of [-1, 1]) { box(4.5, 0.1, 0.18, dark, 0, 0.12, s * 0.9, sled); const up = box(0.2, 0.3, 0.15, dark, 2.2, 0.28, s * 0.9, sled); up.rotation.z = 0.6; }
  box(4.2, 0.1, 2, snowify(std(0x6b5a3e, { roughness: 0.9, metalness: 0 }), 0.9), 0, 0.3, 0, sled);
  const cr = snowify(std(0x3e5b3a, { roughness: 0.8, metalness: 0.1 }), 0.9), cr2 = snowify(std(0xc9a24a, { roughness: 0.8, metalness: 0.1 }), 0.9);
  box(1.2, 0.8, 0.9, cr, -1.2, 0.75, 0.4, sled); box(1.0, 0.6, 0.8, cr2, 0.2, 0.65, -0.4, sled); box(0.9, 0.5, 0.7, cr, 1.3, 0.6, 0.3, sled);
  place(sled, -10, -17, -0.3); obstacles.push({ x: -10, z: -17, r: 2.4 });

  // wind moat: a scoured hollow on the windward side, bluish where the snow is thin
  const moat = (x, z, r) => {
    const wx = x - WIND_DIR.x * r * 0.85, wz = z - WIND_DIR.z * r * 0.85;
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uW: { value: new THREE.Vector2(-WIND_DIR.x, WIND_DIR.z) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform vec2 uW;
        void main(){
          vec2 p = vUv - 0.5; float d = length(p) * 2.0;
          float ring = smoothstep(1.05, 0.45, d) * smoothstep(0.05, 0.35, d);
          float face = smoothstep(-0.15, 0.45, dot(normalize(p + 1e-4), normalize(uW)));
          float a = ring * face * 0.55;
          gl_FragColor = vec4(0.74, 0.81, 0.88, a);
        }`,
    }));
    m.rotation.x = -Math.PI / 2; m.position.set(wx, hAt(wx, wz) + 0.03, wz); m.renderOrder = 2; scene.add(m);
  };
  moat(-5, -8, 3.2); moat(10, -26, 4.2); moat(15, -31, 4.2); moat(-8, -62, 6); moat(18, -72, 5);

  // drifts: lee tails, plus a tail off each flank
  const lee = (x, z, k) => [x + WIND_DIR.x * k, z + WIND_DIR.z * k];
  const flank = (x, z, k, s) => [x - s * WIND_DIR.z * k, z + s * WIND_DIR.x * k];
  const D = (x, z, k, l, w, h) => world.addDrift(...lee(x, z, k), l, w, h);
  const F = (x, z, k, l, w, h) => { world.addDrift(...flank(x, z, k, 1), l, w, h); world.addDrift(...flank(x, z, k, -1), l, w, h); };
  D(-5, -8, 5, 5, 1.6, 0.55); F(-5, -8, 2.2, 2.4, 0.9, 0.28);
  D(10, -26, 6, 6, 2.2, 0.8); F(10, -26, 2.6, 2.8, 1.0, 0.3);
  D(15, -31, 6, 6, 2.2, 0.8); D(-8, -62, 14, 11, 3.5, 1.4); F(-8, -62, 4, 4, 1.4, 0.4);
  D(18, -72, 12, 9, 3.2, 1.2);
  D(-34, -74, 11, 8, 3, 1.1); D(38, -58, 9, 7, 3.5, 1.2); D(-10, -17, 3, 3, 1.3, 0.45); D(-12, -5, 2, 2.6, 1.1, 0.4);
  for (let i = 0; i < 36; i++) { const a = Math.random() * 6.283, r = 10 + Math.random() * 90; world.addDrift(Math.cos(a) * r, Math.sin(a) * r - 25, 2 + Math.random() * 6, 0.8 + Math.random() * 1.6, 0.2 + Math.random() * 0.35); }

  return {
    obstacles,
    update(t, gust) {
      for (const k of flags) {
        k.f.rotation.y = Math.sin(t * (9 + gust * 6) + k.ph) * 0.25;
        k.f.scale.x = 0.9 + 0.1 * Math.sin(t * 17 + k.ph * 3); k.f.rotation.z = Math.sin(t * 5 + k.ph) * 0.1;
      }
    },
  };
}
