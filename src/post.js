/** Post-processing: MSAA scene -> bloom -> tonemap/sRGB -> grain + vignette + cool grade. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Barrel lens. k = 0.85, zoomed so the frame corners still fill. Centre is drawn ~2.11× at 16:9. */
const LensShader = {
  uniforms: { tDiffuse: { value: null }, uK: { value: 0.85 }, uAspect: { value: 16 / 9 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uK, uAspect; varying vec2 vUv;
    void main(){
      vec2 c = vUv - 0.5;
      c.x *= uAspect;
      float r2 = dot( c, c );
      float g = 1.0 + uK * r2 + 0.25 * uK * r2 * r2;
      float corner = ( uAspect * uAspect + 1.0 ) * 0.25;
      float N = 1.0 + uK * corner + 0.25 * uK * corner * corner;
      vec2 cd = c * g / N;
      cd.x /= uAspect;
      gl_FragColor = texture2D( tDiffuse, cd + 0.5 );
    }`,
};

const FilmShader = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) }, uGrain: { value: 0.045 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uT, uGrain; uniform vec2 uRes; varying vec2 vUv;
    float h( vec2 p ){ return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
    void main(){
      vec4 c = texture2D( tDiffuse, vUv );
      float g = h( vUv * uRes + fract( uT ) * 61.0 ) - 0.5;
      float lum = dot( c.rgb, vec3( 0.299, 0.587, 0.114 ) );
      c.rgb += g * uGrain * ( 1.0 - lum * 0.5 );
      float d = length( vUv - 0.5 );
      c.rgb *= 1.0 - smoothstep( 0.4, 0.95, d ) * 0.22;
      c.rgb = mix( c.rgb, c.rgb * vec3( 0.97, 0.99, 1.03 ), 0.8 );   // slight cool grade
      gl_FragColor = c;
    }`,
};

/**
 * @param {THREE.WebGLRenderer} renderer
 * @returns {{render:Function,setSize:Function,setHigh:Function,setTime:Function}}
 */
export function createPost(renderer, scene, camera, w, h) {
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.9, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);
  return {
    render: () => composer.render(),
    setSize(nw, nh) { composer.setSize(nw, nh); film.uniforms.uRes.value.set(nw, nh); lens.uniforms.uAspect.value = nw / nh; },
    setHigh(on) { bloom.enabled = on; film.uniforms.uGrain.value = on ? 0.045 : 0.02; },
    setTime(t) { film.uniforms.uT.value = t; },
  };
}
