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
  varying float vFogDepth;
  varying vec3 vWPos;
#endif`;

THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  float fogH = exp( - max( vWPos.y, 0.0 ) * 0.1 );
  float fogD = fogDensity * ( 0.78 + 0.6 * fogH );
  float fogFactor = 1.0 - exp( - fogD * fogD * vFogDepth * vFogDepth );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

export const FOG_COLOR = new THREE.Color(0xdfe3e6);
