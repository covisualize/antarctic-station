/** Terrain (wind-carved sastrugi), whiteout sky, overcast lighting, snow drifts. */
import * as THREE from 'three';
import { FOG_COLOR, bindAir } from './fog.js';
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

  // overcast sky: L(up) = L0 (1 + 0.6 up), slightly blue overhead, no sun disc
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uH: { value: new THREE.Vector3(0.93, 0.945, 0.96) },
      uT: { value: new THREE.Vector3(0.91, 0.96, 1.08) },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uH,uT; varying vec3 vD;
      void main(){
        float up = clamp( vD.y, 0.0, 1.0 );
        vec3 c = mix( uH, uT, pow( up, 0.7 ) );
        c *= 1.0 + 0.6 * up;
        gl_FragColor = vec4( c, 1.0 );
      }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // one overcast sky, no sun. Sky tint and snow albedo from the daylight balance.
  scene.add(new THREE.HemisphereLight(0xeef6ff, 0x7c868f, 2.45));
  renderer.shadowMap.enabled = false;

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
  const groundMat = std(0xf4f7f8, { roughness: 0.92, metalness: 0, vertexColors: true, bumpMap: bump, bumpScale: 1.1 });
  const skyVis = { value: null };
  groundMat.onBeforeCompile = (sh) => {
    bindAir(sh);
    sh.uniforms.uSkyVis = skyVis;
    sh.fragmentShader = 'uniform sampler2D uSkyVis;\n' + sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec2 suv = vec2( vWPos.x, -vWPos.z ) / 700.0 + 0.5;
        float vis = texture2D( uSkyVis, suv ).r;
        diffuseColor.rgb *= mix( 0.28, 1.0, vis );
      }`
    );
  };
  const ground = new THREE.Mesh(geo, groundMat);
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
    hAt, addDrift, sky, ground,
    /** Keep the sky dome centred on the camera. */
    update(cam) { sky.position.copy(cam); },
    /**
     * Bake how much sky each ground point sees, from a top-down height map.
     * Eight directions, sampled at 0.35, 1, 2.6 and 7 m. Run once the props exist.
     */
    bakeSky(renderer) {
      const N = 512, SPAN = 700, MAXH = 16;
      const rt = new THREE.WebGLRenderTarget(N, N);
      const cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0.1, 80);
      cam.position.set(0, 40, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
      const heightMat = new THREE.ShaderMaterial({
        vertexShader: `varying float vY; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vY = w.y;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(clamp(vY / ${MAXH}.0, 0.0, 1.0), 0.0, 0.0, 1.0); }`,
      });
      const hidden = [];
      scene.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m && (m.transparent || m.depthWrite === false)) { o.visible = false; hidden.push(o); }
      });
      const bg = scene.background; scene.background = null; scene.overrideMaterial = heightMat;
      const prev = new THREE.Color(); renderer.getClearColor(prev); const prevA = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
      const buf = new Uint8Array(N * N * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, N, N, buf);
      renderer.setRenderTarget(null); renderer.setClearColor(prev, prevA);
      scene.overrideMaterial = null; scene.background = bg;
      hidden.forEach(o => (o.visible = true));
      heightMat.dispose(); rt.dispose();

      const H = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) H[i] = (buf[i * 4] / 255) * MAXH;
      const out = new Uint8Array(N * N * 4);
      const mpp = SPAN / N;
      const radii = [0.35, 1, 2.6, 7];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const h = H[y * N + x]; let block = 0;
        for (let d = 0; d < 8; d++) {
          const a = (d / 8) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
          let slope = 0;
          for (const r of radii) {
            const sx = Math.round(x + dx * r / mpp), sy = Math.round(y + dy * r / mpp);
            if (sx < 0 || sy < 0 || sx >= N || sy >= N) continue;
            slope = Math.max(slope, (H[sy * N + sx] - h) / r);
          }
          block += slope > 0 ? slope / (slope + 0.85) : 0;
        }
        const vis = Math.min(1, Math.max(0, 1 - block / 8));
        const i = (y * N + x) * 4; out[i] = out[i + 1] = out[i + 2] = vis * 255; out[i + 3] = 255;
      }
      const tex = new THREE.DataTexture(out, N, N);
      tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true; tex.flipY = false;
      skyVis.value = tex;
    },
  };
}
