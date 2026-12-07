/** Post-processing: scene -> fine shade -> lens -> bloom -> tonemap -> grain + vignette. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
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

/** Screen-space contact shade: 8 taps inside a 0.5 m ball. Fades out with distance so the white air stays clean. */
const ShadeShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uInvProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1280, 720) },
    uProjY: { value: 1 }, uStrength: { value: 1.15 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tDepth; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uProjY, uStrength;
    varying vec2 vUv;
    vec3 viewAt( vec2 uv ){
      float d = texture2D( tDepth, uv ).r;
      vec4 clip = vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
      vec4 v = uInvProj * clip;
      return v.xyz / v.w;
    }
    void main(){
      vec4 color = texture2D( tDiffuse, vUv );
      vec3 p = viewAt( vUv );
      vec3 n = normalize( cross( dFdx( p ), dFdy( p ) ) );
      float pix = clamp( ( 0.5 * uProjY * uRes.y ) / ( 2.0 * max( abs( p.z ), 0.3 ) ), 1.5, 40.0 );
      float occ = 0.0;
      for ( int i = 0; i < 8; i++ ){
        float a = float( i ) * 0.785398;
        vec2 uv = vUv + vec2( cos( a ), sin( a ) ) * pix / uRes;
        vec3 q = viewAt( uv );
        vec3 d = q - p;
        float dist = length( d );
        float w = smoothstep( 0.5, 0.04, dist ) * smoothstep( 0.02, 0.08, dist );
        w *= smoothstep( 0.15, 0.55, dot( normalize( d + 1e-4 ), n ) );
        occ += w;
      }
      float near = 1.0 - smoothstep( 5.0, 16.0, length( p ) );
      color.rgb *= 1.0 - clamp( occ / 8.0, 0.0, 1.0 ) * uStrength * near;
      gl_FragColor = color;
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
function attachDepth(rt) {
  rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
  rt.depthTexture.type = THREE.UnsignedIntType;
}

export function createPost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  attachDepth(composer.renderTarget1);
  attachDepth(composer.renderTarget2);
  const shade = new ShaderPass(ShadeShader);
  composer.addPass(shade);
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.35, 0.9, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);
  return {
    render() {
      renderer.setRenderTarget(composer.readBuffer);
      renderer.clear();
      renderer.render(scene, camera);
      shade.uniforms.tDepth.value = composer.readBuffer.depthTexture;
      shade.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      shade.uniforms.uProjY.value = camera.projectionMatrix.elements[5];
      shade.uniforms.uRes.value.set(composer.readBuffer.width, composer.readBuffer.height);
      composer.render();
    },
    setSize(nw, nh) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(nw, nh);
      for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
        const dt = rt.depthTexture;
        if (!dt || dt.image.width !== rt.width || dt.image.height !== rt.height) {
          rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
          rt.depthTexture.type = THREE.UnsignedIntType;
        }
      }
      film.uniforms.uRes.value.set(nw * renderer.getPixelRatio(), nh * renderer.getPixelRatio());
      lens.uniforms.uAspect.value = nw / nh;
    },
    setHigh(on) { shade.uniforms.uStrength.value = on ? 1.15 : 0; bloom.enabled = on; film.uniforms.uGrain.value = on ? 0.045 : 0.02; },
    setTime(t) { film.uniforms.uT.value = t; },
  };
}
