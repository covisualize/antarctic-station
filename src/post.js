/** Scene-linear HDR -> temporal resolve -> shutter -> bloom -> lens and display transform. */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createTemporal } from './temporal.js';

// Share the original centre magnification between the projection and a milder
// barrel warp so more of the rendered pixels contribute to the final image.
function createLens() {
  return new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: {
      image: { value: null }, aspect: { value: 1 }, time: { value: 0 },
      detail: { value: false }, pixel: { value: new THREE.Vector2() },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D image;
      uniform float aspect, time;
      uniform bool detail;
      uniform vec2 pixel;
      float barrel(float r2) { return 1.0 + 0.28 * r2 * (1.0 + 0.25 * r2); }
      void main() {
        vec2 p = vUv - 0.5;
        vec2 q = p * vec2(aspect, 1.0);
        float radius = dot(q, q);
        float corner = (aspect * aspect + 1.0) * 0.25;
        vec2 uv = 0.5 + p * barrel(radius) / barrel(corner);
        vec3 c = texture2D(image, uv).rgb;
        if (detail) {
          // Small contrast-limited unsharp mask compensates for temporal filtering.
          vec3 mean = (texture2D(image, uv + vec2(pixel.x, 0.0)).rgb
                     + texture2D(image, uv - vec2(pixel.x, 0.0)).rgb
                     + texture2D(image, uv + vec2(0.0, pixel.y)).rgb
                     + texture2D(image, uv - vec2(0.0, pixel.y)).rgb) * 0.25;
          c += clamp((c - mean) * 0.28, -0.035, 0.035);
        }
        float edge = smoothstep(0.18, 1.0, radius / corner);
        c *= mix(vec3(1.0), vec3(0.81, 0.85, 0.9), edge);
        gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)) + time));
        gl_FragColor.rgb += (noise - 0.5) * 0.012;
      }`,
  }));
}

function halton(index, base) {
  let scale = 1, value = 0;
  while (index > 0) {
    scale /= base;
    value += scale * (index % base);
    index = Math.floor(index / base);
  }
  return value;
}

export function createPost(renderer, scene, camera, hdr) {
  const input = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthTexture: hdr ? new THREE.DepthTexture(1, 1) : null,
  });
  const lens = createLens();
  const uniforms = lens.material.uniforms;
  const jitter = new THREE.Vector2();
  let temporal, bloom, frame = 0, level = 2;
  return {
    render(dt) {
      camera.clearViewOffset();
      if (level && dt > 0) {
        const sample = frame % 16 + 1;
        camera.setViewOffset(input.width, input.height, halton(sample, 2) - 0.5, halton(sample, 3) - 0.5,
          input.width, input.height);
        frame++;
      }
      renderer.setRenderTarget(input);
      renderer.render(scene, camera);
      let output = input;
      if (level) {
        // The projection offset enters clip space multiplied by negative eye Z.
        jitter.set(-camera.projectionMatrix.elements[8] / 2, -camera.projectionMatrix.elements[9] / 2);
        output = temporal.render(dt, jitter, frame);
        bloom.render(renderer, null, output);
      }
      uniforms.image.value = output.texture;
      renderer.setRenderTarget(null);
      lens.render(renderer);
    },
    setSize(width, height) {
      const w = Math.max(1, Math.floor(width * renderer.getPixelRatio()));
      const h = Math.max(1, Math.floor(height * renderer.getPixelRatio()));
      input.setSize(w, h);
      uniforms.pixel.value.set(1 / w, 1 / h);
      uniforms.aspect.value = width / height;
      const corner = (uniforms.aspect.value ** 2 + 1) / 4;
      const distortion = corner * (1 + 0.25 * corner);
      camera.zoom = (1 + 0.85 * distortion) / (1 + 0.28 * distortion);
      camera.updateProjectionMatrix();
      temporal?.resize(level ? w : 1, level ? h : 1);
      bloom?.setSize(level ? w : 32, level ? h : 32);
    },
    setLevel(n) {
      level = hdr ? n : 0;
      uniforms.detail.value = level > 0;
      if (level) {
        temporal ??= createTemporal(renderer, scene, camera, input);
        bloom ??= new UnrealBloomPass(new THREE.Vector2(32, 32), 0.14, 0.36, 1.45);
        bloom.strength = level === 2 ? 0.14 : 0.09;
      }
    },
    setTime(t) { uniforms.time.value = t; },
  };
}
