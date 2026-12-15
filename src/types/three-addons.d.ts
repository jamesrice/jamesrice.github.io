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

declare module 'three/addons/tsl/display/DepthOfFieldNode.js' {
  import type * as THREE from 'three/webgpu';

  export function dof(
    inputNode: unknown,
    viewZNode: unknown,
    focusDistance?: unknown,
    focalLength?: unknown,
    bokehScale?: unknown
  ): THREE.Node<'vec4'>;
}
