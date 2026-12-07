/** Shared materials, snow-caking shader patch, glow billboards, canvas textures. */
import * as THREE from 'three';
import { bindAir } from './fog.js';

/** World-space wind vector (units/s) blowing toward -x, +z. */
export const WIND = new THREE.Vector3(-9, -1.2, 4);
export const WIND_DIR = WIND.clone().setY(0).normalize();

/** Shared fog density uniform for the glow shader (updated per frame). */
export const fogU = { value: 0.035 };

/**
 * Create a MeshStandardMaterial.
 * @param {number} color hex color
 * @param {object} o extra material params
 */
export const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1, ...o });

/**
 * Patch a standard material so snow cakes onto top faces, the windward side and
 * the lowest part of the object (using world normal + world position noise).
 * @param {THREE.MeshStandardMaterial} m material
 * @param {number} amount 0..1 strength
 */
export function snowify(m, amount = 1) {
  m.userData.snow = { value: amount };
  m.onBeforeCompile = (sh) => {
    bindAir(sh);
    sh.uniforms.uSnow = m.userData.snow;
    sh.uniforms.uWindDir = { value: WIND_DIR };
    const noise = `
      float h3( vec3 p ){ return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
      float vn3( vec3 p ){ vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( mix( h3( i ), h3( i + vec3( 1,0,0 ) ), f.x ), mix( h3( i + vec3( 0,1,0 ) ), h3( i + vec3( 1,1,0 ) ), f.x ), f.y ),
                    mix( mix( h3( i + vec3( 0,0,1 ) ), h3( i + vec3( 1,0,1 ) ), f.x ), mix( h3( i + vec3( 0,1,1 ) ), h3( i + vec3( 1,1,1 ) ), f.x ), f.y ), f.z ); }
    `;
    sh.fragmentShader = 'uniform float uSnow;\nuniform vec3 uWindDir;\n' + noise + sh.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        vec3 wn = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
        float n = vn3( vWPos * 3.0 ) * 0.6 + vn3( vWPos * 11.0 ) * 0.4;
        float grime = vn3( vWPos * 1.6 ) * 0.6 + vn3( vWPos * 6.0 + 2.0 ) * 0.4;
        float chip = smoothstep( 0.6, 0.78, vn3( vWPos * 8.0 ) );
        float drip = smoothstep( 0.55, 0.82, vn3( vec3( vWPos.x * 5.0, vWPos.y * 0.3, vWPos.z * 5.0 ) ) );
        diffuseColor.rgb *= mix( 0.42, 1.05, grime );
        diffuseColor.rgb *= mix( 1.0, 0.6, drip * clamp( 1.0 - wn.y, 0.0, 1.0 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.11, 0.1 ), chip * 0.95 );
        float rust = ( chip * 0.85 + step( 0.66, vn3( vWPos * 2.2 + 8.0 ) ) * 0.4 ) * clamp( metalnessFactor * 3.0, 0.0, 1.0 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.5, 0.22, 0.08 ), rust * 0.9 );
        float top = smoothstep( 0.25, 0.8, wn.y + ( n - 0.5 ) * 0.35 );
        float crust = smoothstep( 0.35, 0.9, dot( wn, -uWindDir ) ) * smoothstep( 0.55, 0.85, n );
        float packed = smoothstep( 0.7, 0.05, vWPos.y ) * ( 0.45 + 0.55 * n );
        vec3 lying = vec3( 0.97, 0.98, 1.0 );
        vec3 windCrust = vec3( 0.86, 0.90, 0.95 );
        vec3 packedCol = vec3( 0.80, 0.83, 0.86 );
        diffuseColor.rgb = mix( diffuseColor.rgb, lying, clamp( top * uSnow, 0.0, 1.0 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, windCrust, clamp( crust * uSnow, 0.0, 0.75 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, packedCol, clamp( packed * uSnow, 0.0, 0.8 ) );
        float s = clamp( max( top, max( crust, packed ) ) * uSnow, 0.0, 1.0 );
        roughnessFactor = mix( roughnessFactor, 0.96, s );
        metalnessFactor *= 1.0 - s;
      }`
    );
  };
  return m;
}

/**
 * Billboard glow / puff (fog-attenuated, additive or normal blending).
 * @param {number} size world size
 * @param {number} color hex
 * @param {number} intensity peak alpha multiplier
 * @param {boolean} additive additive blending if true
 * @returns {THREE.Mesh} mesh whose material has uniforms uSize/uI
 */
export function glow(size, color = 0xfff1c8, intensity = 1, additive = true) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uSize: { value: size }, uI: { value: intensity }, uC: { value: new THREE.Color(color) }, uFog: fogU },
    vertexShader: `
      uniform float uSize; varying vec2 vUv; varying float vD;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0,0.0,0.0,1.0); vD = -mv.z;
        mv.xy += position.xy * uSize; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform float uI, uFog; uniform vec3 uC; varying vec2 vUv; varying float vD;
      void main(){ float r = length( vUv - 0.5 ) * 2.0; float a = pow( max( 1.0 - r, 0.0 ), 2.2 ) * uI;
        a *= exp( - uFog * vD * 0.5 ) * smoothstep( 0.3, 1.5, vD );
        gl_FragColor = vec4( uC, a ); }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.frustumCulled = false; m.renderOrder = 5;
  return m;
}

/** Canvas helper: returns a CanvasTexture drawn by `draw(ctx,w,h)`. */
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Corrugated-metal bump/colour texture (vertical ribs). */
export const corrugated = (() => {
  let t;
  return () => t ??= canvasTex(256, 16, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const v = Math.round(128 + 127 * Math.sin((x / w) * Math.PI * 2 * 16));
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, h);
    }
  }, false);
})();

/** Add a box/cylinder mesh with shadows to a parent. */
export function box(w, h, d, m, x = 0, y = 0, z = 0, parent) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true;
  parent?.add(o); return o;
}
export function cyl(r, h, m, x = 0, y = 0, z = 0, parent, seg = 16, r2 = r) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, seg), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true;
  parent?.add(o); return o;
}

/** Thin cylinder between two points (guy wires, ropes). */
export function wire(a, b, m, r = 0.015) {
  const len = a.distanceTo(b);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 5), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}
