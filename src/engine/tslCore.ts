import * as THREE from 'three/webgpu';
import {
  Fn,
  convertToTexture,
  cross,
  dot,
  floor,
  float,
  fract,
  length,
  mix,
  pass,
  renderOutput,
  screenCoordinate,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';

/** Fast deterministic 3D lattice hash in TSL returning [-1, 1]^3. */
export const hash33 = /*@__PURE__*/ Fn(([p]: [THREE.Node<'vec3'>]) => {
  const q = vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6))
  );
  return fract(sin(q).mul(43758.5453123)).mul(2.0).sub(1.0);
});

/** Single-pass analytical 3D quintic gradient noise vector for smooth fluid curl flow. */
export const noiseGradient = /*@__PURE__*/ Fn(([x]: [THREE.Node<'vec3'>]) => {
  const i = floor(x).toVar();
  const f = fract(x).toVar();
  const u = f.mul(f).mul(f).mul(f.mul(f.mul(6.0).sub(15.0)).add(10.0)).toVar();

  const ga = hash33(i);
  const gb = hash33(i.add(vec3(1, 0, 0)));
  const gc = hash33(i.add(vec3(0, 1, 0)));
  const gd = hash33(i.add(vec3(1, 1, 0)));
  const ge = hash33(i.add(vec3(0, 0, 1)));
  const gf = hash33(i.add(vec3(1, 0, 1)));
  const gg = hash33(i.add(vec3(0, 1, 1)));
  const gh = hash33(i.add(vec3(1, 1, 1)));

  const k0 = mix(mix(ga, gb, u.x), mix(gc, gd, u.x), u.y);
  const k1 = mix(mix(ge, gf, u.x), mix(gg, gh, u.x), u.y);
  return mix(k0, k1, u.z);
});

/** Divergence-free 3D bitangent curl velocity field in TSL. */
export const curlFlow = /*@__PURE__*/ Fn(([p]: [THREE.Node<'vec3'>]) => {
  const g1 = noiseGradient(p);
  const g2 = noiseGradient(p.add(vec3(31.416, -47.853, 12.793)));
  return cross(g1, g2);
});

export interface PostPipelineHandle {
  render: () => void;
  setPostEnabled: (enabled: boolean) => void;
  setSpaceParams: (bloomStrength: number, aberration: number, grainAmount?: number) => void;
  setOpticsParams: (enabled: boolean, focusDistance: number, focalLength: number, bokehScale: number) => void;
  stepFrame: () => void;
  dispose: () => void;
}

/**
 * Tri-path WebGPU rendering pipeline:
 *  - Ghost Direct Path (`postEnabled = false`): Zero offscreen render targets or multi-pass HDR bloom —
 *    renders straight to canvas with ACES tone mapping for maximum 60fps battery/device performance.
 *  - Overclock HDR Path (`postEnabled = true`): Lazily builds selective HDR Bloom + chromatic aberration + grain.
 *  - Inspect Optics Path (`postEnabled = true, opticsActive = true`): Lazily engages 80-sample Vogel DoF.
 */
export function createBacklandsPostPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): PostPipelineHandle {
  const uAberration = uniform(0.008);
  const uVignette = uniform(0.32);
  const uGrain = uniform(0.022);
  const uFrame = uniform(0);

  const uFocusDistance = uniform(5.6);
  const uFocalLength = uniform(2.8);
  const uBokehScale = uniform(3.0);

  let curBloomStrength = 0.32;
  let postEnabled = false;
  let opticsActive = false;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const buildGradedChain = (
    baseTex: THREE.TextureNode,
    bloomTex: THREE.TextureNode
  ) => {
    const lensColor = Fn(() => {
      const st = uv();
      const centered = st.sub(0.5);
      const offset = centered.mul(dot(centered, centered)).mul(uAberration);
      const r = baseTex.sample(st.add(offset)).r.add(bloomTex.sample(st.add(offset)).r);
      const g = baseTex.sample(st).g.add(bloomTex.sample(st).g);
      const b = baseTex.sample(st.sub(offset)).b.add(bloomTex.sample(st.sub(offset)).b);
      return vec4(r, g, b, 1.0);
    });

    const display = renderOutput(lensColor(), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);

    return Fn(() => {
      const color = display.rgb.toVar();
      const centered = uv().sub(0.5);
      const falloff = smoothstep(float(0.36), float(1.12), length(centered.mul(vec2(1.0, 1.08))).mul(1.36));
      color.mulAssign(mix(float(1.0), float(1.0).sub(uVignette), falloff));

      const seed = screenCoordinate.xy.add(vec2(uFrame.mul(37.0), uFrame.mul(17.0)));
      const grainNoise = fract(sin(dot(seed, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
      const luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color.addAssign(grainNoise.mul(uGrain).mul(mix(float(1.0), float(0.25), luma)));
      return vec4(color, 1.0);
    })();
  };

  // 1. Lazy Overclock HDR Bloom Pipeline (built ONLY when Overclock is enabled!)
  let fastPipeline: THREE.RenderPipeline | null = null;
  let fastBloomPass: ReturnType<typeof bloom> | null = null;

  const ensureFastPipeline = () => {
    if (fastPipeline) return fastPipeline;
    const pipe = new THREE.RenderPipeline(renderer);
    const sPass = pass(scene, camera);
    const sTex = convertToTexture(sPass.getTextureNode('output'));
    const bPass = bloom(sTex, curBloomStrength, 0.68, 0.78);
    pipe.outputColorTransform = false;
    pipe.outputNode = buildGradedChain(sTex, bPass.getTextureNode());
    fastPipeline = pipe;
    fastBloomPass = bPass;
    return pipe;
  };

  // 2. Lazy Macro Bokeh Optics Pipeline (built ONLY when Overclock + Inspect Optics is ON)
  let opticsPipeline: THREE.RenderPipeline | null = null;
  let opticsBloomPass: ReturnType<typeof bloom> | null = null;

  const ensureOpticsPipeline = () => {
    if (opticsPipeline) return opticsPipeline;
    const pipe = new THREE.RenderPipeline(renderer);
    const sPass = pass(scene, camera);
    const sColor = sPass.getTextureNode('output');
    const dofNode = dof(sColor, sPass.getViewZNode(), uFocusDistance, uFocalLength, uBokehScale);
    const dofTex = convertToTexture(dofNode);
    const bPass = bloom(dofTex, curBloomStrength, 0.68, 0.78);
    pipe.outputColorTransform = false;
    pipe.outputNode = buildGradedChain(dofTex, bPass.getTextureNode());
    opticsPipeline = pipe;
    opticsBloomPass = bPass;
    return pipe;
  };

  return {
    render() {
      if (!postEnabled) {
        renderer.render(scene, camera);
      } else if (opticsActive) {
        ensureOpticsPipeline().render();
      } else {
        ensureFastPipeline().render();
      }
    },
    setPostEnabled(enabled: boolean) {
      postEnabled = enabled;
    },
    setSpaceParams(bloomStrength: number, aberration: number, grainAmount = 0.022) {
      curBloomStrength = bloomStrength;
      if (fastBloomPass) fastBloomPass.strength.value = bloomStrength;
      if (opticsBloomPass) opticsBloomPass.strength.value = bloomStrength;
      uAberration.value = aberration;
      uGrain.value = grainAmount;
    },
    setOpticsParams(enabled: boolean, focusDistance: number, focalLength: number, bokehScale: number) {
      opticsActive = enabled;
      uFocusDistance.value = focusDistance;
      uFocalLength.value = focalLength;
      uBokehScale.value = bokehScale;
    },
    stepFrame() {
      uFrame.value = (uFrame.value + 1) % 4096;
    },
    dispose() {
      fastPipeline?.dispose();
      opticsPipeline?.dispose();
    },
  };
}
