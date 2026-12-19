import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Loads every asset up front and reports progress.
export async function loadAssets(renderer, onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress && onProgress(loaded / total);
  const ktx2 = new KTX2Loader(manager).setTranscoderPath('./vendor/three/examples/jsm/libs/basis/').detectSupport(renderer);
  const gltf = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const tex = new THREE.TextureLoader(manager);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const T = (url, srgb) => tex.loadAsync(url).then((t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
  });
  const [head, faceRig, hand, color, normal, spec, woodC, woodB, woodR] = await Promise.all([
    gltf.loadAsync('./assets/models/LeePerrySmith.glb'),
    gltf.loadAsync('./assets/models/facecap.glb'),
    gltf.loadAsync('./assets/models/hand_right.glb'),
    T('./assets/models/Map-COL.jpg', true),
    T('./assets/models/Infinite-Level_02_Tangent_SmoothUV.jpg'),
    T('./assets/models/Map-SPEC.jpg'),
    T('./assets/textures/hardwood2_diffuse.jpg', true),
    T('./assets/textures/hardwood2_bump.jpg'),
    T('./assets/textures/hardwood2_roughness.jpg'),
  ]);
  for (const t of [woodC, woodB, woodR]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.5, 1.5); }
  return { head, faceRig, hand, headTex: { color, normal, spec }, wood: { color: woodC, bump: woodB, rough: woodR } };
}
