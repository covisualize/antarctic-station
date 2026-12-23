/**
 * Height-aware exponential fog. Patches three.js fog shader chunks globally,
 * so this module MUST be imported before any material is first rendered.
 * Also exposes the world position as `vWPos` to every fogged material.
 */
import * as THREE from 'three';

THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vWPos;
#endif`;

THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 wpF = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    wpF = instanceMatrix * wpF;
  #endif
  vWPos = ( modelMatrix * wpF ).xyz;
#endif`;

THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  uniform float uFogTime;
  uniform vec3 uFogWind;
  varying float vFogDepth;
  varying vec3 vWPos;
  float fogHash( vec3 p ){
    p = fract( p * 0.1031 );
    p += dot( p, p.yxz + 33.33 );
    return fract( ( p.x + p.y ) * p.z );
  }
  float fogNoise( vec3 p ){
    vec3 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix(
      mix( mix( fogHash( i ), fogHash( i + vec3( 1, 0, 0 ) ), f.x ),
           mix( fogHash( i + vec3( 0, 1, 0 ) ), fogHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
      mix( mix( fogHash( i + vec3( 0, 0, 1 ) ), fogHash( i + vec3( 1, 0, 1 ) ), f.x ),
           mix( fogHash( i + vec3( 0, 1, 1 ) ), fogHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
  }
#endif`;

THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  // Gust banks drift with the wind. 0.72..1.75 maps a calm ~35 m view to under 20 m in a gust.
  vec3 fq = vWPos * 0.045 + uFogWind * uFogTime * 0.012;
  float gustN = fogNoise( fq ) * 0.65 + fogNoise( fq * 2.4 + 5.2 ) * 0.35;
  float bank = mix( 0.72, 1.75, gustN );
  // Integrate the shallow drifting layer along the sight line (Simpson rule).
  vec3 ray = vWPos - cameraPosition;
  float distanceToEye = length( ray );
  vec3 heights = vec3( cameraPosition.y, cameraPosition.y + ray.y * 0.5, vWPos.y );
  vec3 drift = 1.0 - smoothstep( vec3( 0.15 ), vec3( 1.55 ), heights );
  float ground = dot( drift * drift, vec3( 1.0, 4.0, 1.0 ) ) / 6.0;
  float tau = fogDensity * bank * ( 0.62 + 2.25 * ground ) * max( distanceToEye - 2.0, 0.0 ) * smoothstep( 0.0, 12.0, distanceToEye );
  vec3 direction = ray / max( distanceToEye, 0.001 );
  float forwardScatter = pow( max( dot( direction, normalize( vec3(32,75,26) ) ), 0.0 ), 8.0 );
  vec3 air = fogColor * vec3( 1.02, 1.06, 1.10 ) + vec3(0.24,0.20,0.15) * forwardScatter;
  gl_FragColor.rgb = mix( air, gl_FragColor.rgb, exp( -tau ) );
#endif`;

/** Near-white air. Brightened again in the fog shader so it stays white after the filmic curve. */
export const FOG_COLOR = new THREE.Color(0xeceff1);
/** Shared clock for the drifting gust field. */
export const fogTime = { value: 0 };
export const fogWind = { value: new THREE.Vector3(-9, -1.2, 4) };

const _origBeforeCompile = THREE.Material.prototype.onBeforeCompile;
THREE.Material.prototype.onBeforeCompile = function (shader, renderer) {
  _origBeforeCompile.call(this, shader, renderer);
  if (this.fog !== false) {
    shader.uniforms.uFogTime = fogTime;
    shader.uniforms.uFogWind = fogWind;
  }
};

/** snowify() replaces onBeforeCompile, so it must call this itself. */
export function bindAir(shader) {
  shader.uniforms.uFogTime = fogTime;
  shader.uniforms.uFogWind = fogWind;
}
