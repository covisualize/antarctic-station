import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// Poly Haven, Snow Field 2 (CC0). Keep the whiteout dome as the visible sky.
const panorama = new URL('../assets/snow_field_2_1k.hdr', import.meta.url);

export function createLighting(scene, renderer, hdr) {
  const fill = new THREE.HemisphereLight(0xe5efff, 0x9caec4, 1.8);
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.52);
  sun.target.position.set(0, 0, -38);
  sun.position.set(32, 75, -12);
  scene.add(fill, sun, sun.target);

  // The station and tractor are parked. Cache their soft shadows between frames.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 175 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.055;
  sun.shadow.bias = -0.00015;
  sun.shadow.autoUpdate = false;

  return {
    async loadEnvironment() {
      if (!hdr) return;
      let source, generator;
      try {
        source = await new RGBELoader().loadAsync(panorama.href);
        generator = new THREE.PMREMGenerator(renderer);
        scene.environment = generator.fromEquirectangular(source).texture;
        scene.environmentIntensity = 0.72;
        fill.intensity = 0.12;
      } catch (error) {
        console.warn('Using hemisphere lighting while HDR lighting is unavailable', error);
      } finally {
        source?.dispose();
        generator?.dispose();
      }
    },
    setLevel(level) {
      const size = Math.min(renderer.capabilities.maxTextureSize, [1024, 2048, 3072][level]);
      if (size === sun.shadow.mapSize.x) return;
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.needsUpdate = true;
    },
  };
}

// Capture nearby station geometry once for the cab's smooth glass. Exclude the
// vehicle and wind-driven effects so they don't appear frozen in the reflection.
export function bakeCabReflection(renderer, scene, tractor) {
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const camera = new THREE.CubeCamera(0.1, 160, cube);
  camera.position.copy(tractor.group.position);
  camera.position.y += 3.6;
  const hidden = [];
  const generator = new THREE.PMREMGenerator(renderer);
  const shadows = renderer.shadowMap.enabled;
  try {
    scene.traverse(object => {
      if (object.visible && (object === tractor.group || object.material?.transparent || object.userData.dynamicFlag)) {
        hidden.push(object);
        object.visible = false;
      }
    });
    // Leave the station shadow cache for the first complete scene render.
    renderer.shadowMap.enabled = false;
    camera.update(renderer, scene);
    tractor.glass.envMap = generator.fromCubemap(cube.texture).texture;
    tractor.glass.needsUpdate = true;
  } finally {
    renderer.shadowMap.enabled = shadows;
    for (const object of hidden) object.visible = true;
    cube.dispose();
    generator.dispose();
  }
}
