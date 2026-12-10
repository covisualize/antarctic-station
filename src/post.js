/** Post-processing: scene -> fine shade -> lens -> bloom -> tonemap -> grain + vignette. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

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

const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }';

/** Melt beads on the dome, frozen white near the rim, and a windward frost crust. */
const DomeShader = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uAspect: { value: 16 / 9 }, uWind: { value: new THREE.Vector2(-1, 0.3) } },
  vertexShader: vert,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uT, uAspect; uniform vec2 uWind; varying vec2 vUv;
    float bead( vec2 p, vec2 c, float r ){ return smoothstep( r, r * 0.25, length( p - c ) ); }
    void main(){
      vec2 p = vUv;
      float b = bead( p, vec2( 0.16, 0.74 ), 0.045 ) + bead( p, vec2( 0.80, 0.20 ), 0.035 )
        + bead( p, vec2( 0.22, 0.28 + sin( uT * 0.15 ) * 0.01 ), 0.028 ) + bead( p, vec2( 0.70, 0.80 ), 0.03 );
      vec2 pull = vec2( 0.0 );
      pull += ( vec2( 0.16, 0.74 ) - p ) * bead( p, vec2( 0.16, 0.74 ), 0.045 );
      pull += ( vec2( 0.80, 0.20 ) - p ) * bead( p, vec2( 0.80, 0.20 ), 0.035 );
      vec3 c = texture2D( tDiffuse, p + pull * 0.35 ).rgb;
      c = mix( c, vec3( 1.0 ), b * 0.4 );
      vec2 q = ( p - 0.5 ) * vec2( uAspect, 1.0 );
      float rim = smoothstep( 0.62, 1.08, length( q ) );
      float face = dot( normalize( q + 1e-4 ), normalize( uWind ) );
      float frost = rim * smoothstep( -0.15, 0.75, face );
      float grit = fract( sin( dot( floor( p * vec2( 180.0, 100.0 ) ), vec2( 12.9, 78.2 ) ) ) * 43758.5 );
      c = mix( c, vec3( 0.94, 0.96, 0.98 ), frost * ( 0.35 + 0.4 * grit ) );
      gl_FragColor = vec4( c, 1.0 );
    }`,
};

/** Colour fringing toward the edges. */
const FringeShader = {
  uniforms: { tDiffuse: { value: null }, uFringe: { value: 0.0025 } },
  vertexShader: vert,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uFringe; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      vec2 o = d * uFringe * 2.2 * length( d );
      float r = texture2D( tDiffuse, vUv + o ).r;
      float g = texture2D( tDiffuse, vUv ).g;
      float b = texture2D( tDiffuse, vUv - o ).b;
      gl_FragColor = vec4( r, g, b, 1.0 );
    }`,
};

/** Shutter blur over 1/30 s, with the bottom of the frame a little later (rolling shutter). */
const MotionShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uInvProj: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
    uPrevVP: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uScale: { value: 1 },
  },
  vertexShader: vert,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tDepth; uniform mat4 uInvProj, uProj, uPrevVP, uCamWorld; uniform float uScale;
    varying vec2 vUv;
    vec3 viewAt( vec2 uv ){
      float d = texture2D( tDepth, uv ).r;
      vec4 clip = vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
      vec4 v = uInvProj * clip; return v.xyz / v.w;
    }
    void main(){
      vec3 view = viewAt( vUv );
      vec4 world = uCamWorld * vec4( view, 1.0 );
      vec4 now = uProj * vec4( view, 1.0 );
      vec4 was = uPrevVP * world;
      vec2 vel = ( now.xy / now.w - was.xy / was.w ) * 0.5 * uScale;
      vel *= mix( 0.72, 1.28, vUv.y );
      vec3 acc = texture2D( tDiffuse, vUv ).rgb;
      for ( int i = 1; i <= 5; i++ ){
        float t = ( float( i ) / 5.0 - 0.5 );
        acc += texture2D( tDiffuse, clamp( vUv + vel * t, 0.001, 0.999 ) ).rgb;
      }
      gl_FragColor = vec4( acc / 6.0, 1.0 );
    }`,
};

const ExposeShader = {
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 } },
  vertexShader: vert,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uExposure; varying vec2 vUv;
    void main(){ gl_FragColor = vec4( texture2D( tDiffuse, vUv ).rgb * uExposure, 1.0 ); }`,
};

/** Build the frame up across 16 sub-pixel offsets. History is sampled where this world point was last frame. */
const TaaShader = {
  uniforms: {
    tDiffuse: { value: null }, tHistory: { value: null }, tDepth: { value: null },
    uBlend: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) },
    uAspect: { value: 16 / 9 }, uK: { value: 0.85 },
    uInvProj: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
  },
  vertexShader: vert,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tHistory, tDepth;
    uniform float uBlend, uAspect, uK;
    uniform vec2 uRes; uniform mat4 uInvProj, uPrevVP, uCamWorld;
    varying vec2 vUv;
    float lensN(){
      float corner = ( uAspect * uAspect + 1.0 ) * 0.25;
      return 1.0 + uK * corner + 0.25 * uK * corner * corner;
    }
    vec2 geoFromScreen( vec2 uv ){
      vec2 c = uv - 0.5; c.x *= uAspect;
      float r2 = dot( c, c );
      float g = 1.0 + uK * r2 + 0.25 * uK * r2 * r2;
      vec2 cd = c * g / lensN();
      cd.x /= uAspect;
      return cd + 0.5;
    }
    vec2 screenFromGeo( vec2 geo ){
      vec2 target = geo - 0.5; target.x *= uAspect;
      float N = lensN();
      vec2 c = target;
      for ( int i = 0; i < 4; i++ ){
        float r2 = dot( c, c );
        float g = 1.0 + uK * r2 + 0.25 * uK * r2 * r2;
        c = target * N / max( g, 0.25 );
      }
      c.x /= uAspect;
      return c + 0.5;
    }
    vec3 viewAt( vec2 uv ){
      float d = texture2D( tDepth, uv ).r;
      vec4 clip = vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
      vec4 v = uInvProj * clip;
      return v.xyz / v.w;
    }
    void main(){
      vec3 cur = texture2D( tDiffuse, vUv ).rgb;
      vec2 geo = geoFromScreen( vUv );
      vec4 was = uPrevVP * ( uCamWorld * vec4( viewAt( geo ), 1.0 ) );
      vec2 prevUv = screenFromGeo( was.xy / was.w * 0.5 + 0.5 );
      float valid = step( 0.0, prevUv.x ) * step( prevUv.x, 1.0 ) * step( 0.0, prevUv.y ) * step( prevUv.y, 1.0 ) * step( 0.0, was.w );
      vec3 hist = texture2D( tHistory, prevUv ).rgb;
      vec2 px = 1.0 / uRes;
      vec3 m = cur, M = cur;
      for ( int i = 0; i < 4; i++ ){
        vec2 o = vec2( i == 0 ? px.x : i == 1 ? -px.x : 0.0, i == 2 ? px.y : i == 3 ? -px.y : 0.0 );
        vec3 s = texture2D( tDiffuse, vUv + o ).rgb;
        m = min( m, s ); M = max( M, s );
      }
      hist = clamp( hist, m, M );
      gl_FragColor = vec4( mix( cur, hist, uBlend * valid ), 1.0 );
    }`,
};

const FilmShader = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) }, uGrain: { value: 0.05 } },
  vertexShader: vert,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uT, uGrain; uniform vec2 uRes; varying vec2 vUv;
    float h( vec2 p ){ return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
    void main(){
      vec2 px = 1.0 / uRes;
      vec3 c = texture2D( tDiffuse, vUv ).rgb;
      vec3 blur = ( texture2D( tDiffuse, vUv + vec2( px.x, 0.0 ) ).rgb + texture2D( tDiffuse, vUv - vec2( px.x, 0.0 ) ).rgb
        + texture2D( tDiffuse, vUv + vec2( 0.0, px.y ) ).rgb + texture2D( tDiffuse, vUv - vec2( 0.0, px.y ) ).rgb ) * 0.25;
      c += ( c - blur ) * 0.2;
      float g = h( vUv * uRes + fract( uT ) * 61.0 ) - 0.5;
      float lum = dot( c, vec3( 0.299, 0.587, 0.114 ) );
      c += g * uGrain * ( 1.0 - lum * 0.35 );
      vec2 block = floor( vUv * uRes * 0.5 );
      c += ( vec3( h( block + uT ), h( block + uT + 2.0 ), h( block + uT + 5.0 ) ) - 0.5 ) * uGrain * 0.45;
      c = max( c - 0.012, 0.0 ) / 0.988;
      float d = length( ( vUv - 0.5 ) * vec2( 1.15, 1.0 ) );
      c *= 1.0 - smoothstep( 0.45, 1.05, d ) * 0.28;
      float bar = 9.0 / uRes.y;
      if ( vUv.y < bar || vUv.y > 1.0 - bar ) c = vec3( 0.0 );
      gl_FragColor = vec4( c, 1.0 );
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

/** Exposure multiply, then a tiny log-luma readback so the next frames can catch up. */
class ExposePass extends ShaderPass {
  constructor() {
    super(ExposeShader);
    this.meterRT = new THREE.WebGLRenderTarget(8, 8);
    this.buf = new Uint8Array(8 * 8 * 4);
    this.meter = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){
          float l = dot( texture2D( tDiffuse, vUv ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          float e = log2( max( l, 0.001 ) ) / 8.0 + 0.5;
          gl_FragColor = vec4( clamp( e, 0.0, 1.0 ) );
        }`,
    }));
    this.exposure = 1;
    this.frame = 0;
    this.dt = 0.016;
    this.adapt = true;
  }
  render(renderer, writeBuffer, readBuffer, delta) {
    this.uniforms.uExposure.value = this.adapt ? this.exposure : 1;
    super.render(renderer, writeBuffer, readBuffer, delta);
    if (!this.adapt || (this.frame++ % 4) !== 0) return;
    const prev = renderer.getRenderTarget();
    this.meter.material.uniforms.tDiffuse.value = writeBuffer.texture;
    renderer.setRenderTarget(this.meterRT);
    this.meter.render(renderer);
    try { renderer.readRenderTargetPixels(this.meterRT, 0, 0, 8, 8, this.buf); }
    catch { renderer.setRenderTarget(prev); return; }
    renderer.setRenderTarget(prev);
    let s = 0;
    for (let i = 0; i < 64; i++) s += this.buf[i * 4];
    const avg = Math.pow(2, (s / 64 / 255 - 0.5) * 8);
    const next = THREE.MathUtils.clamp(this.exposure * (0.55 / Math.max(avg, 0.02)), 0.35, 2.4);
    const lag = 1 - Math.exp(-Math.max(this.dt, 0.016) * 4 / 0.85);
    this.exposure += (next - this.exposure) * lag;
  }
}

class TaaPass extends ShaderPass {
  constructor() {
    super(TaaShader);
    this.history = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: vert,
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }',
    }));
    this.ready = false;
  }
  render(renderer, writeBuffer, readBuffer, delta) {
    this.uniforms.uBlend.value = this.ready ? 0.92 : 0;
    this.uniforms.tHistory.value = this.history.texture;
    super.render(renderer, writeBuffer, readBuffer, delta);
    const prev = renderer.getRenderTarget();
    this.copy.material.uniforms.tDiffuse.value = writeBuffer.texture;
    renderer.setRenderTarget(this.history);
    this.copy.render(renderer);
    renderer.setRenderTarget(prev);
    this.ready = true;
  }
  setSize(w, h) {
    super.setSize(w, h);
    this.history.setSize(w, h);
    this.ready = false;
    this.uniforms.uRes.value.set(w, h);
  }
}

function halton(index, base) {
  let f = 1, r = 0, n = index + 1;
  while (n > 0) { f /= base; r += f * (n % base); n = Math.floor(n / base); }
  return r;
}

export function createPost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  attachDepth(composer.renderTarget1);
  attachDepth(composer.renderTarget2);
  const shade = new ShaderPass(ShadeShader);
  const motion = new ShaderPass(MotionShader);
  const lens = new ShaderPass(LensShader);
  const dome = new ShaderPass(DomeShader);
  const fringe = new ShaderPass(FringeShader);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.2, 0.55, 0.94);
  const expose = new ExposePass();
  const taa = new TaaPass();
  const film = new ShaderPass(FilmShader);
  for (const p of [shade, motion, lens, dome, fringe, bloom, expose, taa, new OutputPass(), film]) composer.addPass(p);
  const blit = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: vert,
    fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }',
  }));
  let sceneRT = null;
  function sceneTarget(w, h) {
    if (!sceneRT || sceneRT.width !== w || sceneRT.height !== h) {
      if (sceneRT) sceneRT.dispose();
      sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
      sceneRT.depthTexture = new THREE.DepthTexture(w, h);
      sceneRT.depthTexture.type = THREE.UnsignedIntType;
    }
    return sceneRT;
  }
  const prevVP = new THREE.Matrix4();
  const currVP = new THREE.Matrix4();
  let frame = 0, level = 2;
  const wind = new THREE.Vector3();
  return {
    render(dt = 0.016) {
      frame++;
      expose.dt = dt;
      const buf = composer.readBuffer;
      const w = buf.width, h = buf.height;
      camera.clearViewOffset();
      if (level > 0) {
        camera.setViewOffset(w, h, halton(frame % 16, 2) - 0.5, halton(frame % 16, 3) - 0.5, w, h);
      }
      const rt = sceneTarget(w, h);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      blit.material.uniforms.tDiffuse.value = rt.texture;
      renderer.setRenderTarget(buf);
      blit.render(renderer);
      currVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      shade.uniforms.tDepth.value = rt.depthTexture;
      shade.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      shade.uniforms.uProjY.value = camera.projectionMatrix.elements[5];
      shade.uniforms.uRes.value.set(w, h);
      const mu = motion.uniforms;
      mu.tDepth.value = rt.depthTexture;
      mu.uInvProj.value.copy(camera.projectionMatrixInverse);
      mu.uProj.value.copy(camera.projectionMatrix);
      mu.uCamWorld.value.copy(camera.matrixWorld);
      mu.uPrevVP.value.copy(frame < 2 ? currVP : prevVP);
      mu.uScale.value = (1 / 30) / Math.max(dt, 1 / 120);
      const tu = taa.uniforms;
      tu.tDepth.value = rt.depthTexture;
      tu.uInvProj.value.copy(camera.projectionMatrixInverse);
      tu.uCamWorld.value.copy(camera.matrixWorld);
      tu.uPrevVP.value.copy(frame < 2 ? currVP : prevVP);
      tu.uAspect.value = w / Math.max(h, 1);
      wind.set(-9, -1.2, 4).transformDirection(camera.matrixWorldInverse);
      dome.uniforms.uWind.value.set(wind.x, wind.y);
      composer.render();
      prevVP.copy(currVP);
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
      const pw = nw * renderer.getPixelRatio(), ph = nh * renderer.getPixelRatio();
      film.uniforms.uRes.value.set(pw, ph);
      lens.uniforms.uAspect.value = nw / nh;
      dome.uniforms.uAspect.value = nw / nh;
      taa.uniforms.uAspect.value = nw / nh;
    },
    /** 0 low, 1 medium, 2 high. */
    setLevel(n) {
      level = n;
      expose.adapt = n > 0;
      shade.enabled = n > 0;
      motion.enabled = n > 0;
      dome.enabled = n > 0;
      fringe.enabled = n > 0;
      taa.enabled = n > 0;
      bloom.enabled = n > 0;
      bloom.strength = n === 2 ? 0.22 : 0.12;
      film.uniforms.uGrain.value = n === 0 ? 0.015 : n === 1 ? 0.03 : 0.05;
    },
    setTime(t) { film.uniforms.uT.value = t; dome.uniforms.uT.value = t; },
  };
}
