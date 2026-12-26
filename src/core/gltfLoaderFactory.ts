import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * Shared GLTFLoader factory wired with Three.js r187's built-in WASM `MeshoptDecoder`
 * (zero extra npm dependencies!). Required for `codepawl` `objects/*.glb` assets using
 * `EXT_meshopt_compression`. Note: `DRACOLoader` and `KTX2Loader` are not bundled;
 * prefer `engine/` (uncompressed) or `objects/` (meshopt+WebP) tiers over `objects_ktx2/`.
 */
export function createGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}
