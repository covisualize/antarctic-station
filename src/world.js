/** Terrain (wind-carved sastrugi), whiteout sky, overcast lighting, snow drifts. */
import * as THREE from 'three';
import { FOG_COLOR } from './fog.js';
import { std, canvasTex, WIND_DIR } from './materials.js';

const lerp = (a, b, t) => a + (a === b ? 0 : (b - a) * t);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth 2D value noise in [0,1]. */
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}

/**
 * Terrain height at world (x,z). Ridges are stretched along the wind direction.
 * @returns {number} height in metres
 */
export function hAt(x, z) {
  const a = x * WIND_DIR.x + z * WIND_DIR.z;      // along wind
  const c = -x * WIND_DIR.z + z * WIND_DIR.x;     // across wind
  return (vnoise(a * 0.05, c * 0.35) - 0.5) * 0.55 +
         (vnoise(a * 0.12, c * 1.1) - 0.5) * 0.2 +
         (vnoise(x * 0.02, z * 0.02) - 0.5) * 1.6;
}

/** Build sky, lights, terrain. Returns handles used by the main loop. */
export function createWorld(scene, renderer) {
  scene.background = FOG_COLOR;
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.035);

  // sky dome (follows camera)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uH: { value: FOG_COLOR }, uT: { value: new THREE.Color(0xc5ced6) }, uSun: { value: new THREE.Vector3(-0.5, 0.7, 0.35).normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uH,uT,uSun; varying vec3 vD;
      void main(){ float g = pow(clamp(vD.y,0.0,1.0),0.45); vec3 c = mix(uH,uT,g);
        c += vec3(1.0)*pow(max(dot(normalize(vD),uSun),0.0),10.0)*0.12; gl_FragColor = vec4(c,1.0); }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // overcast lighting
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c3cc, 1.75));
  const sun = new THREE.DirectionalLight(0xfff6ea, 0.9);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  renderer.shadowMap.type = THREE.VSMShadowMap;

  // terrain
  const bump = canvasTex(512, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = vnoise(x * 0.04, y * 0.25) * 0.55 + vnoise(x * 0.12, y * 0.9) * 0.3 + hash(x, y) * 0.15;
      const i = (y * w + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
  bump.repeat.set(80, 80); bump.rotation = Math.atan2(WIND_DIR.z, WIND_DIR.x); bump.center.set(0.5, 0.5);
  const geo = new THREE.PlaneGeometry(700, 700, 260, 260).rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c0 = new THREE.Color(0xffffff), c1 = new THREE.Color(0xd5e0ea);
  for (let i = 0; i < p.count; i++) {
    const h = hAt(p.getX(i), p.getZ(i)); p.setY(i, h);
    const t = THREE.MathUtils.smoothstep(h, 0.35, -0.5); const c = c0.clone().lerp(c1, t * 0.8); col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, std(0xf6f9fb, { roughness: 0.9, metalness: 0, vertexColors: true, bumpMap: bump, bumpScale: 1.4 }));
  ground.receiveShadow = true; scene.add(ground);

  const snowMat = std(0xf7fafc, { roughness: 1, metalness: 0 });
  /** Add an elongated drift aligned with the wind. */
  const addDrift = (x, z, len, wid, hgt) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), snowMat);
    d.scale.set(len, hgt * 1.4, wid);
    d.position.set(x, hAt(x, z) - hgt * 0.55, z);
    d.rotation.y = Math.atan2(-WIND_DIR.z, WIND_DIR.x);
    d.receiveShadow = d.castShadow = true; scene.add(d); return d;
  };

  return {
    hAt, addDrift, sun, sky, ground,
    /** Keep sky and shadow frustum centred on the camera. */
    update(cam) {
      sky.position.copy(cam);
      sun.target.position.set(cam.x, 0, cam.z);
      sun.position.set(cam.x - 25, 55, cam.z + 18);
    },
  };
}
