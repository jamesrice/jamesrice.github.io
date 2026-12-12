declare module 'three/addons/tsl/display/BloomNode.js' {
  import type * as THREE from 'three/webgpu';

  export interface BloomPassNode {
    strength: { value: number };
    radius: { value: number };
    threshold: { value: number };
    getTextureNode: () => THREE.TextureNode;
  }

  export function bloom(
    inputNode: unknown,
    strength?: number,
    radius?: number,
    threshold?: number
  ): BloomPassNode;
}
