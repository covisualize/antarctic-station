import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

// RG = backward motion in UV, B = expected previous eye depth, A = contact shade.
const velocityShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D depth;
  uniform mat4 inverseProjection, previousFromView;
  uniform vec2 pixel;
  uniform float rotation, projectionY;
  vec3 viewAt(vec2 uv) {
    float z = texture2D(depth, uv).r;
    vec4 p = inverseProjection * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  float visibility(vec3 p) {
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    if (p.z < -24.0) return 1.0;
    // Spiral over a half-metre hemisphere, accumulating short-range occlusion.
    float radius = min(48.0, 0.25 * projectionY / (-p.z * pixel.y));
    float angle = rotation + 6.283 * fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
    vec2 dir = vec2(cos(angle), sin(angle));
    float obscured = 0.0;
    for (int i = 0; i < 10; i++) {
      vec2 offset = pixel * dir * (1.0 + radius * (float(i) + 0.5) / 10.0);
      vec3 delta = viewAt(vUv + offset) - p;
      float d = max(length(delta), 0.001);
      obscured += max(0.0, dot(n, delta) / d - 0.09) * (1.0 - smoothstep(0.08, 0.55, d));
      dir = mat2(-0.73737, 0.67549, -0.67549, -0.73737) * dir;
    }
    return 1.0 - min(0.52, obscured * 0.18) * (1.0 - smoothstep(8.0, 24.0, -p.z));
  }
  void main() {
    vec3 p = viewAt(vUv);
    vec4 old = previousFromView * vec4(p, 1.0);
    vec2 motion = old.xy / max(old.w, 0.001) * 0.5 + 0.5 - vUv;
    gl_FragColor = vec4(clamp(motion, -1.0, 1.0), old.w, visibility(p));
  }`;

const resolveShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D color, history, velocity, depth;
  uniform vec2 pixel, jitterDelta;
  uniform float blend;
  uniform mat4 inverseProjection;
  vec3 sampleColor(vec2 uv) {
    return texture2D(color, uv).rgb * texture2D(velocity, uv).a;
  }
  void main() {
    vec4 info = texture2D(velocity, vUv);
    // Accumulate into a stable pixel grid. Only the scene sample is jittered.
    vec2 uv = vUv + info.xy - jitterDelta;
    vec4 old = texture2D(history, uv);
    vec3 current = sampleColor(vUv);
    vec3 lo = current, hi = current;
    for (int i = 0; i < 4; i++) {
      vec2 axis = i < 2 ? vec2(pixel.x, 0.0) : vec2(0.0, pixel.y);
      vec3 c = sampleColor(vUv + (i % 2 == 0 ? axis : -axis));
      lo = min(lo, c);
      hi = max(hi, c);
    }
    // Reject newly uncovered surfaces and shorten trails behind translucent snow.
    float weight = blend;
    if (abs(old.a - info.b) > max(0.025, info.b * 0.018)) {
      // A subpixel silhouette can alternate between near and far at rest.
      weight *= 0.55 * (1.0 - smoothstep(0.0, 1.0, length((uv - vUv) / pixel)));
    }
    if (any(lessThan(uv, vec2(0))) || any(greaterThan(uv, vec2(1)))) weight = 0.0;
    vec3 clipped = clamp(old.rgb, lo, hi);
    float change = length(current - clipped) / (0.2 + length(current));
    weight *= 1.0 - 0.5 * smoothstep(0.18, 0.75, change);
    vec4 eye = inverseProjection * vec4(0.0, 0.0, texture2D(depth, vUv).r * 2.0 - 1.0, 1.0);
    gl_FragColor = vec4(mix(current, clipped, weight), -eye.z / eye.w);
  }`;

const blurShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D history, velocity;
  uniform vec2 pixel, jitterDelta;
  uniform float shutter;
  void main() {
    vec2 travel = (texture2D(velocity, vUv).xy - jitterDelta) * shutter;
    float speed = length(travel / pixel);
    vec4 center = texture2D(history, vUv);
    vec3 sum = center.rgb;
    float total = 1.0;
    if (speed > 0.65) {
      travel *= min(1.0, 16.0 / speed);
      for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec4 tap = texture2D(history, vUv + travel * (float(i) / 6.0));
        float weight = 1.0 - smoothstep(0.02, 0.1, abs(tap.a - center.a) / center.a);
        sum += tap.rgb * weight;
        total += weight;
      }
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }`;

// Overwrite camera velocity only at visible pixels of independently moving flags.
function movingObjects(scene, depth, pixel) {
  const proxies = new THREE.Scene();
  scene.traverse(object => {
    if (!object.userData.dynamicFlag) return;
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      uniforms: { depth, pixel, previousMVP: { value: new THREE.Matrix4() } },
      vertexShader: `
        uniform mat4 previousMVP;
        varying vec4 old;
        void main() {
          old = previousMVP * vec4(position, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D depth;
        uniform vec2 pixel;
        varying vec4 old;
        void main() {
          vec2 uv = gl_FragCoord.xy * pixel;
          if (gl_FragCoord.z > texture2D(depth, uv).r + 0.000001) discard;
          vec2 motion = old.xy / max(old.w, 0.001) * 0.5 + 0.5 - uv;
          gl_FragColor = vec4(clamp(motion, -1.0, 1.0), old.w, 1.0);
        }`,
    });
    const proxy = new THREE.Mesh(object.geometry, material);
    proxy.matrixAutoUpdate = false;
    proxy.userData.source = object;
    proxies.add(proxy);
  });
  return proxies;
}

export function createTemporal(renderer, scene, camera, input) {
  const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const velocity = target();
  let history = target(), resolved = target();
  const previousVP = new THREE.Matrix4();
  const previousJitter = new THREE.Vector2();
  const uniforms = {
    color: { value: input.texture }, depth: { value: input.depthTexture },
    history: { value: null }, velocity: { value: velocity.texture },
    inverseProjection: { value: camera.projectionMatrixInverse },
    previousFromView: { value: new THREE.Matrix4() },
    pixel: { value: new THREE.Vector2() }, jitterDelta: { value: new THREE.Vector2() },
    projectionY: { value: 1 }, rotation: { value: 0 }, blend: { value: 0 }, shutter: { value: 0 },
  };
  const objects = movingObjects(scene, uniforms.depth, uniforms.pixel);
  const pass = fragmentShader => new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false,
  }));
  const vectors = pass(velocityShader), resolve = pass(resolveShader), blur = pass(blurShader);
  let ready = false;
  return {
    resize(width, height) {
      for (const buffer of [velocity, history, resolved]) buffer.setSize(width, height);
      uniforms.pixel.value.set(1 / width, 1 / height);
      ready = false;
    },
    render(dt, jitter, frame) {
      const projection = camera.projectionMatrix;
      const valid = ready && dt > 0;
      if (!valid) previousVP.multiplyMatrices(projection, camera.matrixWorldInverse);
      uniforms.previousFromView.value.multiplyMatrices(previousVP, camera.matrixWorld);
      uniforms.projectionY.value = projection.elements[5];
      uniforms.rotation.value = frame * 2.4;
      uniforms.jitterDelta.value.subVectors(previousJitter, jitter);
      uniforms.blend.value = valid ? 0.9 : 0;
      uniforms.shutter.value = valid ? Math.min(0.5, 1 / (90 * dt)) : 0;
      renderer.setRenderTarget(velocity);
      vectors.render(renderer);
      for (const proxy of objects.children) {
        const current = proxy.userData.source.matrixWorld;
        proxy.material.uniforms.previousMVP.value.multiplyMatrices(previousVP, valid ? proxy.matrix : current);
        proxy.matrix.copy(current);
        proxy.matrixWorldNeedsUpdate = true;
      }
      renderer.autoClear = false;
      renderer.render(objects, camera);
      renderer.autoClear = true;

      uniforms.history.value = history.texture;
      renderer.setRenderTarget(resolved);
      resolve.render(renderer);
      [history, resolved] = [resolved, history];
      uniforms.history.value = history.texture;
      // The spare history target is free until the next resolve.
      renderer.setRenderTarget(resolved);
      blur.render(renderer);
      previousVP.multiplyMatrices(projection, camera.matrixWorldInverse);
      previousJitter.copy(jitter);
      ready = true;
      return resolved;
    },
  };
}
