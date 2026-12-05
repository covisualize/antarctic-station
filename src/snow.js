/** Blowing snow: three streak layers (screen-space quads) + low ground-blizzard puffs. */
import * as THREE from 'three';
import { WIND } from './materials.js';

const rnd = Math.random;

function streakLayer(count, box, width, len, alpha, tint = 0xffffff) {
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
      uRes: { value: new THREE.Vector2(1280, 720) }, uAspect: { value: 16 / 9 }, uTint: { value: new THREE.Color(tint) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; attribute vec2 aCorner; attribute float aRand;
      uniform float uT, uGust, uBox, uWidth, uLen, uAspect; uniform vec3 uCam, uWind; uniform vec2 uRes;
      varying float vA; varying float vSide; varying float vU;
      void main(){
        vec3 w = uWind * ( 1.0 + uGust * 0.8 ) * ( 0.7 + 0.6 * aRand );
        vec3 p = aSeed * uBox + w * uT;
        p = mod( p - uCam + uBox * 0.5, uBox ) - uBox * 0.5;
        float d = length( p );
        vec3 tailP = p - normalize( w ) * uLen * ( 0.5 + aRand ) * length( w ) * 0.06;
        vec4 ch = projectionMatrix * viewMatrix * vec4( uCam + p, 1.0 );
        vec4 ct = projectionMatrix * viewMatrix * vec4( uCam + tailP, 1.0 );
        vA = ( 1.0 - smoothstep( 0.5, 1.0, d / ( uBox * 0.5 ) ) ) * smoothstep( 0.4, 2.0, d ) * ( 0.4 + 0.6 * aRand );
        vSide = aCorner.y; vU = aCorner.x;
        if ( ch.w < 0.1 || ct.w < 0.1 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec2 a = ch.xy / ch.w, b = ct.xy / ct.w;
        vec2 dir = ( b - a ) * vec2( uAspect, 1.0 ); float l = length( dir );
        dir = l > 1e-5 ? dir / l : vec2( 1.0, 0.0 );
        vec2 perp = vec2( -dir.y, dir.x ) / vec2( uAspect, 1.0 );
        vec4 c = mix( ch, ct, aCorner.x );
        c.xy += perp * aCorner.y * 0.5 * ( uWidth * ( 0.6 + 0.8 * aRand ) * 2.0 / uRes.y ) * c.w;
        gl_Position = c;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha; uniform vec3 uTint; varying float vA, vSide, vU;
      void main(){ float a = vA * uAlpha * ( 1.0 - vSide * vSide ) * ( 1.0 - 0.75 * vU );
        gl_FragColor = vec4( uTint, a ); }`,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 10;
  m.userData.full = count;
  return m;
}

function groundSheets(count, box) {
  const seed = new Float32Array(count * 3), rand = new Float32Array(count);
  for (let i = 0; i < count; i++) { seed.set([rnd(), rnd(), rnd()], i * 3); rand[i] = rnd(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: WIND.clone() }, uGust: { value: 0 },
      uBox: { value: box }, uRes: { value: new THREE.Vector2(1280, 720) }, uGroundY: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed; attribute float aRand;
      uniform float uT, uGust, uBox; uniform vec3 uCam, uWind; uniform vec2 uRes; uniform float uGroundY;
      varying float vA;
      void main(){
        vec2 w = uWind.xz * ( 0.6 + 0.8 * aRand ) * ( 1.0 + uGust );
        vec2 p = mod( aSeed.xz * uBox + w * uT - uCam.xz + uBox * 0.5, uBox ) - uBox * 0.5;
        vec3 world = vec3( uCam.x + p.x, uGroundY + 0.1 + aSeed.y * 1.6 + sin( uT * 0.6 + aRand * 20.0 ) * 0.2, uCam.z + p.y );
        vec4 mv = viewMatrix * vec4( world, 1.0 );
        float d = -mv.z;
        gl_PointSize = clamp( ( 7.0 + aRand * 9.0 ) * uRes.y / max( d, 0.5 ) * 0.5, 2.0, 420.0 );
        vA = smoothstep( 1.5, 6.0, d ) * ( 1.0 - smoothstep( 0.5, 1.0, length( p ) / ( uBox * 0.5 ) ) ) * ( 0.3 + uGust * 0.5 );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){ float r = length( gl_PointCoord - 0.5 ) * 2.0; float a = pow( max( 1.0 - r, 0.0 ), 2.0 ) * vA * 0.16;
        gl_FragColor = vec4( 1.0, 1.0, 1.0, a ); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 9;
  pts.userData.full = count;
  return pts;
}

/** Create all snow layers and return an update/quality handle. */
export function createSnow(scene) {
  const layers = [
    streakLayer(8000, 90, 1.3, 0.8, 1.1),
    streakLayer(5000, 40, 2.2, 1.0, 1.1),
    streakLayer(500, 12, 8, 1.4, 0.3),
  ];
  const boost = Number(new URLSearchParams(location.search).get('snowA') || 1);   // debug: ?snowA=3
  layers.forEach(l => (l.material.uniforms.uAlpha.value *= boost));
  const sheets = groundSheets(150, 70);
  [...layers, sheets].forEach(o => scene.add(o));
  const all = [...layers, sheets];
  return {
    /** @param {number} q 0..1 density fraction */
    setQuality(q) {
      layers.forEach(l => l.geometry.setDrawRange(0, Math.floor(l.userData.full * q) * 6));
      sheets.geometry.setDrawRange(0, Math.floor(sheets.userData.full * q));
    },
    update(time, cam, gust, w, h, groundY) {
      for (const o of all) {
        const u = o.material.uniforms;
        u.uT.value = time; u.uCam.value.copy(cam); u.uGust.value = gust; u.uRes.value.set(w, h);
        if (u.uAspect) u.uAspect.value = w / h;
        if (u.uGroundY) u.uGroundY.value = groundY;
      }
    },
  };
}
