import * as THREE from 'three';

// Differentiate a periodic height field. Canvas heights use top-down rows,
// while tangent-space +Y points up. Store both maps in linear data textures.
function detailMaps(heightMap) {
  const canvas = heightMap?.image;
  const width = canvas?.width ?? 128;
  const height = canvas?.height ?? 128;
  const pixels = canvas?.getContext('2d').getImageData(0, 0, width, height).data;
  const samples = new Float32Array(width * height);
  const normals = new Uint8Array(samples.length * 4);
  const roughness = new Uint8Array(samples.length * 4);
  let seed = 123;
  for (let i = 0; i < samples.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    samples[i] = pixels ? pixels[i * 4] / 255 : seed / 4294967296;
  }
  const at = (x, y) => samples[((y + height) % height) * width + (x + width) % width];
  const normal = new THREE.Vector3();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      normal.set(at(x - 1, y) - at(x + 1, y), at(x, y + 1) - at(x, y - 1), 1).normalize();
      const i = ((height - y - 1) * width + x) * 4;
      normals[i] = 128 + 127 * normal.x;
      normals[i + 1] = 128 + 127 * normal.y;
      normals[i + 2] = 128 + 127 * normal.z;
      normals[i + 3] = 255;
      roughness[i + 1] = 195 + 60 * at(x, y);
    }
  }
  function texture(data) {
    const map = new THREE.DataTexture(data, width, height);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    if (heightMap) {
      map.repeat.copy(heightMap.repeat);
      map.center.copy(heightMap.center);
      map.rotation = heightMap.rotation;
    }
    map.needsUpdate = true;
    return map;
  }
  return { normalMap: texture(normals), roughnessMap: texture(roughness) };
}

export function finishSurfaces(scene) {
  const grain = detailMaps();
  scene.traverse(mesh => {
    const material = mesh.material;
    if (!mesh.isMesh || !material.isMeshStandardMaterial) return;
    mesh.receiveShadow = true;
    mesh.castShadow = !mesh.userData.terrain && !mesh.userData.dynamicFlag;
    if (material.normalMap) return;
    const height = material.bumpMap;
    const strength = height ? material.bumpScale * 0.55 : 0.13 * material.roughness;
    Object.assign(material, height ? detailMaps(height) : grain);
    material.normalScale.setScalar(strength);
    material.bumpMap = null;
  });
}
