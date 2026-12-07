/** Blowing snow: a dense deck within 4.5 m, a sparse deck out to 16 m, and a ground blizzard. */
import * as THREE from 'three';
import { WIND } from './materials.js';

const rnd = Math.random;

function streakLayer(count, box, width, len, alpha, lock) {
  const seed = new Float32Array(count * 12), corner = new Float32Array(count * 8), rand = new Float32Array(count * 4);
  const idx = new Uint16Array(count * 6);
  for (let i = 0; i < count; i++) {
    const s = [rnd(), rnd(), rnd()], r = rnd();
    for (let k = 0; k < 4; k++) {
      seed.set(s, (i * 4 + k) * 3); rand[i * 4 + k] = r;
      corner.set([k >> 1, k & 1 ? 1 : -1], (i * 4 + k) * 2);
    }
    idx.set([0, 1, 2, 1, 3, 2].map(v => v + i * 4), i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  g.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: WIND.clone() }, uGust: { value: 0 },
      uBox: { value: box }, uWidth: { value: width }, uLen: { value: len }, uAlpha: { value: alpha },
      uRes: { value: new THREE.Vector2(1280, 720) }, uAspect: { value: 16 / 9 },
      uLock: { value: lock ? 1 : 0 }, uGroundY: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; attribute vec2 aCorner; attribute float aRand;
      uniform float uT, uGust, uBox, uWidth, uLen, uAspect, uLock, uGroundY;
      uniform vec3 uCam, uWind; uniform vec2 uRes;
      varying float vA; varying vec2 vC;
      void main(){
        vec3 w = uWind * ( 1.0 + uGust * 0.9 ) * ( 0.65 + 0.7 * aRand );
        vec3 p = aSeed * uBox + w * uT;
        p = mod( p - uCam + uBox * 0.5, uBox ) - uBox * 0.5;
        if ( uLock > 0.5 ) p.y = uGroundY + aSeed.y * 0.85 - uCam.y;
        float d = length( p );
        float clump = step( 0.78, aRand );
        float streak = uLen * ( 0.35 + 0.9 * aRand ) * ( 1.0 - clump * 0.75 );
        vec3 side = normalize( cross( normalize( w ), vec3( 0.0, 1.0, 0.0 ) ) );
        vec3 tailP = p - normalize( w ) * streak * length( w ) * 0.05 + side * ( aRand - 0.5 ) * 0.04;
        vec4 ch = projectionMatrix * viewMatrix * vec4( uCam + p, 1.0 );
        vec4 ct = projectionMatrix * viewMatrix * vec4( uCam + tailP, 1.0 );
        vA = ( 1.0 - smoothstep( 0.55, 1.0, d / ( uBox * 0.5 ) ) ) * smoothstep( 0.12, 0.7, d );
        vA *= 0.45 + 0.55 * aRand;
        vC = aCorner;
        if ( ch.w < 0.05 || ct.w < 0.05 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec2 a = ch.xy / ch.w, b = ct.xy / ct.w;
        vec2 dir = ( b - a ) * vec2( uAspect, 1.0 ); float l = length( dir );
        dir = l > 1e-4 ? dir / l : vec2( 1.0, 0.0 );
        vec2 perp = vec2( -dir.y, dir.x ) / vec2( uAspect, 1.0 );
        float wid = uWidth * ( clump > 0.5 ? 2.4 : 1.0 ) * ( 0.55 + aRand );
        vec4 c = mix( ch, ct, aCorner.x );
        c.xy += perp * aCorner.y * ( wid / uRes.y ) * c.w;
        gl_Position = c;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha; varying float vA; varying vec2 vC;
      void main(){
        vec2 q = vec2( vC.x * 2.0 - 1.0, vC.y );
        float body = smoothstep( 1.05, 0.15, length( q ) );
        float a = vA * uAlpha * body;
        vec3 col = mix( vec3( 0.78, 0.82, 0.86 ), vec3( 0.98, 0.99, 1.0 ), body );
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( col, a );
      }`,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 10;
  m.userData.full = count;
  return m;
}

/** Create the snow field. `spindrift()` hangs streamers off roofs and the cab. */
export function createSnow(scene) {
  const layers = [
    streakLayer(7000, 9, 2.4, 0.55, 0.72, false),   // dense, within about 4.5 m
    streakLayer(2800, 32, 1.8, 0.9, 0.38, false),   // sparse, out to 16 m
    streakLayer(2200, 22, 3.2, 1.3, 0.55, true),    // ground blizzard, low and directional
  ];
  const boost = Number(new URLSearchParams(location.search).get('snowA') || 1);
  layers.forEach(l => (l.material.uniforms.uAlpha.value *= boost));
  layers.forEach(o => scene.add(o));

  const driftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uW: { value: new THREE.Vector2(WIND.x, WIND.z) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uT; uniform vec2 uW; varying vec2 vUv;
      float h( vec2 p ){ return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      void main(){
        vec2 flow = normalize( uW );
        float along = dot( vUv * vec2( 8.0, 1.0 ), vec2( flow.x, 1.0 ) ) - uT * 1.4;
        float n = h( vec2( floor( along * 3.0 ), floor( vUv.y * 6.0 ) ) );
        float band = smoothstep( 0.62, 0.9, n ) * smoothstep( 0.0, 0.15, vUv.y ) * smoothstep( 1.0, 0.45, vUv.y );
        float a = band * 0.45 * ( 0.4 + 0.6 * fract( sin( along ) * 90.0 ) );
        gl_FragColor = vec4( 0.95, 0.97, 1.0, a );
      }`,
  });
  const curtains = [];
  function spindrift(x, y, z, len, rotY = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.5), driftMat);
    m.position.set(x, y, z); m.rotation.y = rotY; m.renderOrder = 7; m.frustumCulled = false;
    scene.add(m); curtains.push(m);
  }

  return {
    spindrift,
    /** @param {number} q 0..1 density fraction */
    setQuality(q) {
      layers.forEach(l => l.geometry.setDrawRange(0, Math.floor(l.userData.full * q) * 6));
      curtains.forEach(c => (c.visible = q > 0.5));
    },
    update(time, cam, gust, w, h, groundY) {
      driftMat.uniforms.uT.value = time;
      for (const o of layers) {
        const u = o.material.uniforms;
        u.uT.value = time; u.uCam.value.copy(cam); u.uGust.value = gust; u.uRes.value.set(w, h);
        u.uAspect.value = w / h; u.uGroundY.value = groundY;
      }
    },
  };
}
