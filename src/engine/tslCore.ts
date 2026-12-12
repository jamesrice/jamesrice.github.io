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
  setSpaceParams: (bloomStrength: number, aberration: number, grainAmount?: number) => void;
  stepFrame: () => void;
  dispose: () => void;
}

/**
 * Unified HDR WebGPU post-processing pipeline modeled on low-cortisol's PostPipeline:
 *   HDR scenePass -> selective Bloom -> optical radial Chromatic Aberration
 *   -> ACES Filmic Tone Mapping -> optical vignette + shadow-weighted film grain.
 */
export function createBacklandsPostPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): PostPipelineHandle {
  const pipeline = new THREE.RenderPipeline(renderer);

  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');

  const combined = convertToTexture(sceneColor);
  const bloomPass = bloom(combined, 0.44, 0.68, 0.78);
  const bloomColor = bloomPass.getTextureNode();

  const uAberration = uniform(0.008);
  const uVignette = uniform(0.32);
  const uGrain = uniform(0.022);
  const uFrame = uniform(0);

  const lensColor = Fn(() => {
    const st = uv();
    const centered = st.sub(0.5);
    const offset = centered.mul(dot(centered, centered)).mul(uAberration);

    const r = combined.sample(st.add(offset)).r.add(bloomColor.sample(st.add(offset)).r);
    const g = combined.sample(st).g.add(bloomColor.sample(st).g);
    const b = combined.sample(st.sub(offset)).b.add(bloomColor.sample(st.sub(offset)).b);
    return vec4(r, g, b, 1.0);
  });

  const display = renderOutput(lensColor(), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);

  const graded = Fn(() => {
    const color = display.rgb.toVar();

    // Soft optical lens vignette
    const centered = uv().sub(0.5);
    const falloff = smoothstep(0.36, 1.12, length(centered.mul(vec2(1.0, 1.08))).mul(1.36));
    color.mulAssign(mix(float(1.0), float(1.0).sub(uVignette), falloff));

    // Shadow-weighted film grain (eliminates 8-bit dark banding)
    const seed = screenCoordinate.xy.add(vec2(uFrame.mul(37.0), uFrame.mul(17.0)));
    const grainNoise = fract(sin(dot(seed, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
    const luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color.addAssign(grainNoise.mul(uGrain).mul(mix(float(1.0), float(0.25), luma)));

    return vec4(color, 1.0);
  });

  pipeline.outputColorTransform = false;
  pipeline.outputNode = graded();

  return {
    render() {
      pipeline.render();
    },
    setSpaceParams(bloomStrength: number, aberration: number, grainAmount = 0.022) {
      bloomPass.strength.value = bloomStrength;
      uAberration.value = aberration;
      uGrain.value = grainAmount;
    },
    stepFrame() {
      uFrame.value = (uFrame.value + 1) % 4096;
    },
    dispose() {
      pipeline.dispose();
    },
  };
}
