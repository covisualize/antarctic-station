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
  // Ground blizzard: several times denser below the knee, gone by about 1.8 m.
  float knee = 1.0 - smoothstep( 0.25, 1.75, vWPos.y );
  float blizzard = 1.0 + knee * knee * 5.0;
  // Hold the haze back inside ~6 m so a door close to the lens keeps its colour.
  float held = smoothstep( 1.6, 6.0, vFogDepth );
  float tau = fogDensity * bank * blizzard * vFogDepth * held;
  float fogFactor = 1.0 - exp( -tau );
  vec3 air = fogColor * 1.22;
  gl_FragColor.rgb = mix( gl_FragColor.rgb, air, fogFactor );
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
