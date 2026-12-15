import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  attribute,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  instanceIndex,
  instancedArray,
  length,
  max,
  min,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalLocal,
  normalView,
  normalWorld,
  normalWorldGeometry,
  normalize,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  saturate,
  sin,
  smoothstep,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { createSliceYielder, yieldToMain, type WorldBuildProgressCallback } from './asyncBuild';
import type { BioSculptureHandle, BioSculptureSoundHooks } from './BioSculptureWorld';
import { curlFlow } from './tslCore';

const _uVec3 = () => uniform(new THREE.Vector3());
const _uVec4 = () => uniform(new THREE.Vector4());
const _uFloat = () => uniform(0);
type Vec3Uniform = ReturnType<typeof _uVec3>;
type Vec4Uniform = ReturnType<typeof _uVec4>;
type FloatUniform = ReturnType<typeof _uFloat>;

function makeRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Conchoidally fractured volcanic obsidian monolith:
 * sharp obsidian ridges alternating with smooth scooped glass fracture valleys.
 */
function buildObsidianMonolithGeometry(
  rx: number,
  ry: number,
  rz: number,
  segs: number,
  seed: number
): THREE.BufferGeometry {
  // Indexed high-res SphereGeometry produces silky liquid-curved conchoidal volcanic glass normals (zero flat poly facets!)
  const geo = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.78));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const dx = v.x;
    const dy = v.y;
    const dz = v.z;

    // Asymmetric rocky volcanic taper: wider grounded base, angular chipped crown
    const taper = 1.0 - Math.max(0, dy) * 0.24 + Math.max(0, -dy) * 0.14;
    // Sharp conchoidal glass ridge waves
    const r1 = 1.0 - Math.abs(Math.sin(dx * 3.4 + dy * 2.2 - dz * 2.8 + seed));
    const r2 = 1.0 - Math.abs(Math.cos(dx * 5.8 - dy * 4.9 + dz * 4.2 + seed * 1.6));
    const r3 = Math.sin(dx * 9.5 + dy * 7.2 + dz * 8.4 + seed) * 0.025;
    // Smooth curved conchoidal scoop facets (catch long curved white studio highlights!)
    const scoop1 = -0.15 * Math.exp(-((dx - 0.35) ** 2 + (dy + 0.15) ** 2 + (dz - 0.85) ** 2) * 5.0);
    const scoop2 = -0.14 * Math.exp(-((dx + 0.42) ** 2 + (dy + 0.38) ** 2 + (dz - 0.78) ** 2) * 5.5);
    const scoop3 = -0.11 * Math.exp(-((dx - 0.12) ** 2 + (dy - 0.42) ** 2 + (dz - 0.86) ** 2) * 6.5);

    const rad = Math.max(0.56, taper * (0.94 + r1 * r1 * 0.17 + r2 * r2 * 0.07 + r3 + scoop1 + scoop2 + scoop3));
    pos.setXYZ(i, dx * rx * rad, dy * ry * rad, dz * rz * rad);
  }
  geo.computeVertexNormals();
  return geo;
}

interface VelvetRibbonSpec {
  curve: THREE.CatmullRomCurve3;
  frames: { tangents: THREE.Vector3[]; normals: THREE.Vector3[]; binormals: THREE.Vector3[] };
  rWideStart: number;
  rWideEnd: number;
  rFlatStart: number;
  rFlatEnd: number;
  seed: number;
  weight: number;
}

/**
 * Sculpted organic flattened cobalt-velvet ribbon/coral arm geometry along a CatmullRomCurve3.
 */
function buildVelvetRibbonGeometry(
  spec: VelvetRibbonSpec,
  lengthSegs: number,
  radialSegs: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const u = i / lengthSegs;
    spec.curve.getPointAt(u, pt);
    const frameIdx = Math.min(spec.frames.normals.length - 1, Math.round(u * (spec.frames.normals.length - 1)));
    const nVec = spec.frames.normals[frameIdx];
    const bVec = spec.frames.binormals[frameIdx];

    // Taper organically with slight ruffled swells along the coral ribbon
    const swell = 1.0 + 0.18 * Math.sin(u * 11.0 + spec.seed) * Math.sin(u * Math.PI);
    const endCap = Math.sin(Math.min(1, u * 9.0) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - u) * 9.0) * Math.PI * 0.5);
    const capMul = 0.25 + 0.75 * endCap;
    const rx = THREE.MathUtils.lerp(spec.rWideStart, spec.rWideEnd, u) * swell * capMul;
    const ry = THREE.MathUtils.lerp(spec.rFlatStart, spec.rFlatEnd, u) * swell * capMul;
    const twist = u * 1.35 + spec.seed * 0.4;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);

      const ruffle = 1.0 + 0.11 * Math.sin(theta * 3.0 + u * 9.0 + spec.seed);
      const lx = ca * rx * ruffle;
      const ly = sa * ry * ruffle;
      const rn = lx * ct - ly * st;
      const rb = lx * st + ly * ct;

      positions.push(
        pt.x + nVec.x * rn + bVec.x * rb,
        pt.y + nVec.y * rn + bVec.y * rb,
        pt.z + nVec.z * rn + bVec.z * rb
      );
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sample a point and exact outward normal uniformly along a sculpted velvet ribbon surface.
 */
function sampleVelvetRibbonSurface(
  spec: VelvetRibbonSpec,
  rng: () => number,
  outPos: THREE.Vector3,
  outNorm: THREE.Vector3
) {
  const u = 0.03 + rng() * 0.94;
  const theta = rng() * Math.PI * 2;
  const pt = spec.curve.getPointAt(u);
  const frameIdx = Math.min(spec.frames.normals.length - 1, Math.round(u * (spec.frames.normals.length - 1)));
  const nVec = spec.frames.normals[frameIdx];
  const bVec = spec.frames.binormals[frameIdx];

  const swell = 1.0 + 0.18 * Math.sin(u * 11.0 + spec.seed) * Math.sin(u * Math.PI);
  const endCap = Math.sin(Math.min(1, u * 9.0) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - u) * 9.0) * Math.PI * 0.5);
  const capMul = 0.25 + 0.75 * endCap;
  const rx = THREE.MathUtils.lerp(spec.rWideStart, spec.rWideEnd, u) * swell * capMul;
  const ry = THREE.MathUtils.lerp(spec.rFlatStart, spec.rFlatEnd, u) * swell * capMul;
  const twist = u * 1.35 + spec.seed * 0.4;
  const ct = Math.cos(twist);
  const st = Math.sin(twist);

  const ca = Math.cos(theta);
  const sa = Math.sin(theta);
  const ruffle = 1.0 + 0.11 * Math.sin(theta * 3.0 + u * 9.0 + spec.seed);
  const lx = ca * rx * ruffle;
  const ly = sa * ry * ruffle;
  const rn = lx * ct - ly * st;
  const rb = lx * st + ly * ct;

  outPos.set(
    pt.x + nVec.x * rn + bVec.x * rb,
    pt.y + nVec.y * rn + bVec.y * rb,
    pt.z + nVec.z * rn + bVec.z * rb
  );

  // Outward ellipse normal rotated by twist
  const nx = ca / Math.max(0.02, rx);
  const ny = sa / Math.max(0.02, ry);
  const nn = nx * ct - ny * st;
  const nb = nx * st + ny * ct;
  outNorm.set(nVec.x * nn + bVec.x * nb, nVec.y * nn + bVec.y * nb, nVec.z * nn + bVec.z * nb).normalize();
}

/**
 * Crumpled translucent iridescent cellophane / blown-glass canopy geometry (top-center of the photo!).
 * Sharp angular fold creases blended into smooth translucent blown lobes.
 */
function buildCrumpledCellophaneGeometry(segs = 64): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.75));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x;
    const ny = v.y;
    const nz = v.z;

    // Dramatic angled cellophane fold ridges & crumpled translucent pockets matching the photo!
    const crease1 = Math.abs(Math.sin(nx * 2.8 + ny * 1.9 - nz * 1.4 + 0.6)) * 0.22;
    const crease2 = Math.abs(Math.cos(nx * 4.5 - ny * 3.1 + nz * 2.7)) * 0.11;
    const tuck = -0.26 * Math.exp(-((nx + 0.25) ** 2 * 4.0 + (ny + 0.45) ** 2 * 3.2));
    const wingFlare = 0.24 * Math.exp(-((nx + 0.75) ** 2 * 2.8 + (ny - 0.35) ** 2 * 3.5));

    // Crisp sculpted folded cellophane canopy proportions matching the photo
    const r = 0.64 + crease1 + crease2 + tuck + wingFlare;
    const px = nx * r * 1.12;
    const py = (ny * 0.74 + 0.16 * Math.sin(nx * 2.1 + 0.5)) * r;
    const pz = nz * r * 0.72;
    pos.setXYZ(i, px, py, pz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Organic squashed irregular holographic liquid-glass jewel pocket embedded in the obsidian/velvet.
 */
function buildHolographicJewelGeometry(rx: number, ry: number, rz: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 44, 34);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const facet =
      1.0 +
      0.16 * Math.abs(Math.sin(v.x * 3.6 + v.y * 2.9 + seed)) +
      0.09 * Math.cos(v.y * 5.2 - v.z * 4.4 + seed * 1.4);
    pos.setXYZ(i, v.x * rx * facet, v.y * ry * facet, v.z * rz * facet);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slender whippy tapered silicone-gloss neon-lime tendril tube along a curve.
 */
function buildLimeTendrilGeometry(
  localPts: THREE.Vector3[],
  rBase: number,
  rTip: number,
  segs = 38
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(localPts);
  const frames = curve.computeFrenetFrames(segs, false);
  const sides = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, pt);
    // Slight bulbous ooze collar right at root (u < 0.14), tapering cleanly to a needle-fine whip tip
    const rootFlare = u < 0.14 ? 1.0 + 1.15 * Math.pow(1.0 - u / 0.14, 2.0) : 1.0;
    const r = THREE.MathUtils.lerp(rBase, rTip, Math.pow(u, 0.7)) * rootFlare;
    const nVec = frames.normals[i];
    const bVec = frames.binormals[i];

    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(
        pt.x + (nVec.x * ca + bVec.x * sa) * r,
        pt.y + (nVec.y * ca + bVec.y * sa) * r,
        pt.z + (nVec.z * ca + bVec.z * sa) * r
      );
      uvs.push(s / sides, u);
    }
  }

  const stride = sides + 1;
  for (let i = 0; i < segs; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D star-rosette velvet flocking tuft (low-cortisol/moss.js).
 */
function buildVelvetTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  for (let b = 0; b < 3; b++) {
    const angle = (b / 3) * Math.PI * 2 + 0.35;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const px = -sa;
    const pz = ca;
    const rings = [
      { y: 0.0, reach: 0.015, halfW: 0.16, uvY: 0.0 },
      { y: 0.42, reach: 0.08, halfW: 0.18, uvY: 0.42 },
      { y: 0.78, reach: 0.17, halfW: 0.11, uvY: 0.78 },
    ];
    for (const r of rings) {
      const cx = ca * r.reach;
      const cz = sa * r.reach;
      positions.push(cx - px * r.halfW, r.y, cz - pz * r.halfW);
      normals.push(ca * 0.55 - px * 0.35, 0.72, sa * 0.55 - pz * 0.35);
      uvs.push(0.85, r.uvY);

      positions.push(cx + px * r.halfW, r.y, cz + pz * r.halfW);
      normals.push(ca * 0.55 + px * 0.35, 0.72, sa * 0.55 + pz * 0.35);
      uvs.push(0.85, r.uvY);
    }
    positions.push(ca * 0.24, 1.0, sa * 0.24);
    normals.push(ca * 0.45, 0.88, sa * 0.45);
    uvs.push(0.2, 1.0);

    indices.push(
      vOffset + 0,
      vOffset + 1,
      vOffset + 2,
      vOffset + 1,
      vOffset + 3,
      vOffset + 2,
      vOffset + 2,
      vOffset + 3,
      vOffset + 4,
      vOffset + 3,
      vOffset + 5,
      vOffset + 4,
      vOffset + 4,
      vOffset + 5,
      vOffset + 6
    );
    vOffset += 7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Silky 3D drifting pappus parachute (low-cortisol/dandelion.js).
 */
function buildDriftingPappusGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const addRevolved = (
    rings: Array<{ y: number; r: number; ny: number; uvY: number }>,
    sides: number,
    uvX: number
  ) => {
    const base = vOffset;
    for (const ring of rings) {
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        positions.push(Math.cos(a) * ring.r, ring.y, Math.sin(a) * ring.r);
        normals.push(Math.cos(a), ring.ny, Math.sin(a));
        uvs.push(uvX, ring.uvY);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = base + i * sides;
      const r1 = base + (i + 1) * sides;
      for (let s = 0; s < sides; s++) {
        const s1 = (s + 1) % sides;
        indices.push(r0 + s, r0 + s1, r1 + s, r0 + s1, r1 + s1, r1 + s);
      }
    }
    vOffset += rings.length * sides;
  };

  addRevolved(
    [
      { y: -0.36, r: 0.004, ny: -0.9, uvY: 0 },
      { y: -0.25, r: 0.02, ny: 0.1, uvY: 0.2 },
      { y: -0.17, r: 0.008, ny: 0.5, uvY: 0.26 },
    ],
    5,
    0.08
  );
  addRevolved(
    [
      { y: -0.17, r: 0.007, ny: 0, uvY: 0.3 },
      { y: 0.1, r: 0.007, ny: 0, uvY: 0.54 },
    ],
    4,
    0.42
  );

  const hubY = 0.1;
  for (let i = 0; i < 16; i++) {
    const az = (i / 16) * Math.PI * 2 + (i % 2) * 0.05;
    const ca = Math.cos(az);
    const sa = Math.sin(az);
    const tx = -sa;
    const tz = ca;
    const maxR = 0.34 + 0.04 * Math.sin(i * 3.3);
    const riseY = 0.22 + 0.04 * Math.cos(i * 2.7);
    const base = vOffset;
    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      const rad = 0.012 + maxR * t;
      const y = hubY + riseY * Math.pow(t, 0.82) - 0.04 * t * (1 - t);
      const w = 0.008 * (1 - t) + 0.0028 * t;
      const tw = i * 0.7 + t * 0.9;
      const wx = tx * Math.cos(tw);
      const wy = Math.sin(tw);
      const wz = tz * Math.cos(tw);
      positions.push(ca * rad - wx * w, y - wy * w, sa * rad - wz * w);
      normals.push(ca * 0.55, 0.78, sa * 0.55);
      uvs.push(0.92, 0.58 + 0.42 * t);
      positions.push(ca * rad + wx * w, y + wy * w, sa * rad + wz * w);
      normals.push(ca * 0.55, 0.78, sa * 0.55);
      uvs.push(0.96, 0.58 + 0.42 * t);
    }
    for (let s = 0; s < 3; s++) {
      const r0 = base + s * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
    vOffset += 8;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

interface ElasticVeilState {
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  uPull: Vec3Uniform;
  uIndent: Vec3Uniform;
  uWobble: Vec4Uniform;
  uTension: FloatUniform;
  pullPos: THREE.Vector3;
  pullTarget: THREE.Vector3;
  pullVel: THREE.Vector3;
  indentPos: THREE.Vector3;
  wobbleAmp: number;
  wobblePhase: number;
  rippleAge: number;
  grabAnchorLocal: THREE.Vector3;
}

interface WhipTendrilState {
  pivot: THREE.Group;
  restTip: THREE.Vector3;
  pitch: number;
  roll: number;
  pitchVel: number;
  rollVel: number;
  chimeCooldown: number;
}

/**
 * 01 IDENTITY — "Cobalt Obsidian"
 * Avant-garde tactile sculpture recreated faithfully from James's reference photograph:
 *   1. Conchoidally fractured jet-black obsidian glass monolith + right volcanic outcrop with micro-diamond glints
 *   2. 6 sculpted royal-cobalt coral-velvet ribbons coated in 38,000 WebGPU-simulated crushed-velvet shoots (low-cortisol physics!)
 *   3. Crumpled translucent iridescent cellophane / blown-glass canopy (grab-to-stretch & reshape, never pops!)
 *   4. 11 whippy electric chartreuse-lime (#aaf714) silicone tendrils + bulbous lime drops & prism beads (elastic whip springs!)
 *   5. 5 embedded holographic crushed-crystal liquid-glass pockets (stretchable rainbow fire!)
 *   6. 260 popping & mitosis-replicating prismatic cobalt-lime micro-dew pearls nestled in the obsidian seams
 *   7. 42 drifting silky cobalt-silver & lime pappus parachutes + 340 glittering micro-sparks
 */
export async function createIdentityRelicWorld(
  isMobile: boolean,
  isWebGPU: boolean,
  soundHooks?: BioSculptureSoundHooks,
  onProgress?: WorldBuildProgressCallback,
  isCancelled?: () => boolean
): Promise<BioSculptureHandle> {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = makeRng(0xc0ba1701);
  const maybeYield = createSliceYielder(5);

  const uTime = uniform(0);
  const uDt = uniform(0.016);
  const uOverclock = uniform(0.0);
  let targetOverclock = 0.0;
  const uPointerCurr = uniform(new THREE.Vector3(10, 10, 10));
  const uPointerPrev = uniform(new THREE.Vector3(10, 10, 10));
  const uPointerVel = uniform(new THREE.Vector3(0, 0, 0));
  const uPointerActive = uniform(0.0);
  const uPulsePos = uniform(new THREE.Vector3(0, 0, 10));
  const uPulseRadius = uniform(0.01);
  const uPulseStrength = uniform(0.0);

  // =========================================================================
  // 1. JET-BLACK MIRROR-GLOSS FRACTURED OBSIDIAN MONOLITH & OUTCROP
  // =========================================================================
  const obsidianMat = new THREE.MeshPhysicalNodeMaterial({
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.5,
  });
  {
    const p = positionWorld;
    const strata = mx_fractal_noise_float(vec3(p.x.mul(4.5), p.y.mul(6.2), p.z.mul(4.5)), 4, 2.2, 0.56).toVar();
    const micro = mx_noise_float(p.mul(36.0)).toVar();
    const sparkleNoise = mx_noise_float(p.mul(68.0).add(vec3(uTime.mul(0.06), 0, 0)));

    // Crisp conchoidal fracture bump detail
    const eps = float(0.01);
    const h0 = mx_noise_float(p.mul(7.2));
    const hx = mx_noise_float(p.mul(7.2).add(vec3(eps.mul(7.2), 0, 0)));
    const hy = mx_noise_float(p.mul(7.2).add(vec3(0, eps.mul(7.2), 0)));
    const hz = mx_noise_float(p.mul(7.2).add(vec3(0, 0, eps.mul(7.2))));
    const bump = vec3(hx.sub(h0), hy.sub(h0), hz.sub(h0)).mul(0.85);
    obsidianMat.normalNode = normalize(normalWorldGeometry.sub(bump)).transformDirection(cameraViewMatrix);

    // Cursor holographic oil-slick mineral sheen sliding across the jet-black glass!
    const dCur = length(positionLocal.sub(uPointerCurr));
    const curSheen = smoothstep(float(1.15), float(0.12), dCur).mul(uPointerActive);

    obsidianMat.colorNode = Fn(() => {
      const pitchGlass = vec3(0.008, 0.01, 0.014);
      const smokySlate = vec3(0.042, 0.048, 0.06);
      const base = mix(pitchGlass, smokySlate, smoothstep(-0.2, 0.55, strata));
      return vec4(base, 1.0);
    })();

    // Alternating mirror-smooth conchoidal valleys (roughness 0.04) & fractured micro-glint ridges (0.34)
    obsidianMat.roughnessNode = mix(float(0.035), float(0.36), smoothstep(0.12, 0.65, strata.add(micro.mul(0.35)))).clamp(
      0.03,
      0.42
    );

    obsidianMat.emissiveNode = Fn(() => {
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const fres = pow(viewDot.oneMinus(), float(2.8));
      // Star-like specular obsidian micro-crystal glints matching the photo!
      const starGlint = pow(smoothstep(float(0.78), float(0.96), sparkleNoise), float(4.0))
        .mul(smoothstep(float(0.1), float(0.8), dot(normalWorld, normalize(vec3(0.4, 0.65, 0.65)))));
      // Long crisp white curved studio softbox reflections on the wet black glass
      const ribbonSpec = pow(saturate(dot(normalWorld, normalize(vec3(0.55, 0.45, 0.7)))), float(64.0));
      const indigoRim = vec3(0.16, 0.34, 0.88).mul(fres.mul(0.28).add(curSheen.mul(0.35)));
      const limeEcho = vec3(0.58, 0.96, 0.12).mul(curSheen.mul(fres.mul(0.45)));
      // Inspect Overclock — Holographic Refraction Surge: chartreuse plasma fracture veins & iridescent oil-slick sheen!
      const veinPulse = pow(smoothstep(float(0.58), float(0.88), abs(sin(strata.mul(9.0).sub(uTime.mul(1.8))))), float(3.0));
      const ocPlasma = mix(vec3(0.67, 0.97, 0.08), vec3(0.22, 0.68, 1.0), fres)
        .mul(veinPulse.mul(0.85).add(fres.mul(0.55)))
        .mul(uOverclock);
      return indigoRim
        .add(limeEcho)
        .add(ocPlasma)
        .add(vec3(1.0, 0.99, 0.98).mul(ribbonSpec.mul(1.8).add(starGlint.mul(2.4))));
    })();

    disposables.push(obsidianMat);
  }

  // Primary towering jet-black obsidian monolith rising from bottom-center
  const mainObsGeo = buildObsidianMonolithGeometry(0.84, 1.18, 0.72, isMobile ? 48 : 88, 2.15);
  const mainObs = new THREE.Mesh(mainObsGeo, obsidianMat);
  mainObs.position.set(0.08, -0.96, -0.06);
  mainObs.rotation.set(0.12, -0.22, 0.16);
  root.add(mainObs);
  disposables.push(mainObsGeo);

  // Secondary fractured obsidian shoulder outcrop at lower-right
  const flankObsGeo = buildObsidianMonolithGeometry(0.58, 0.44, 0.48, isMobile ? 36 : 64, 6.4);
  const flankObs = new THREE.Mesh(flankObsGeo, obsidianMat);
  flankObs.position.set(1.38, -1.36, 0.08);
  flankObs.rotation.set(-0.18, 0.42, -0.28);
  root.add(flankObs);
  disposables.push(flankObsGeo);

  // =========================================================================
  // 2. 6 SCULPTED ROYAL-COBALT CRUSHED-VELVET RIBBONS + 38K WEBGPU FUR!
  // =========================================================================
  const makeRibbonSpec = (
    pts: THREE.Vector3[],
    rWideStart: number,
    rWideEnd: number,
    rFlatStart: number,
    rFlatEnd: number,
    seed: number,
    weight: number
  ): VelvetRibbonSpec => {
    const curve = new THREE.CatmullRomCurve3(pts);
    return {
      curve,
      frames: curve.computeFrenetFrames(48, false),
      rWideStart,
      rWideEnd,
      rFlatStart,
      rFlatEnd,
      seed,
      weight,
    };
  };

  const velvetRibbons: VelvetRibbonSpec[] = [
    // 1. Upper-left bold reaching cobalt velvet coral arm sweeping up-left from the monolith!
    makeRibbonSpec(
      [
        new THREE.Vector3(-0.28, -0.44, 0.34),
        new THREE.Vector3(-0.34, 0.05, 0.28),
        new THREE.Vector3(-0.42, 0.44, 0.22),
        new THREE.Vector3(-0.92, 0.72, 0.16),
        new THREE.Vector3(-1.38, 0.92, 0.14),
        new THREE.Vector3(-1.82, 0.92, 0.06),
      ],
      0.24,
      0.13,
      0.11,
      0.065,
      1.2,
      0.24
    ),
    // 2. Articulated upper-left cobalt coral hand/finger lobes curling above the reaching arm!
    makeRibbonSpec(
      [
        new THREE.Vector3(-0.92, 0.74, 0.18),
        new THREE.Vector3(-1.12, 1.02, 0.2),
        new THREE.Vector3(-1.36, 1.24, 0.18),
        new THREE.Vector3(-1.54, 1.18, 0.14),
      ],
      0.22,
      0.14,
      0.11,
      0.08,
      2.7,
      0.11
    ),
    // 3. Second curling cobalt claw branch jutting left-horizontal from the upper-left wrist
    makeRibbonSpec(
      [
        new THREE.Vector3(-1.02, 0.76, 0.14),
        new THREE.Vector3(-1.42, 0.74, 0.18),
        new THREE.Vector3(-1.92, 0.94, 0.12),
      ],
      0.14,
      0.08,
      0.075,
      0.048,
      3.9,
      0.08
    ),
    // 4. Mid-left flared cobalt velvet ribbon wrapping down across the front of the obsidian!
    makeRibbonSpec(
      [
        new THREE.Vector3(-1.68, -0.46, 0.18),
        new THREE.Vector3(-1.16, -0.18, 0.26),
        new THREE.Vector3(-0.64, -0.26, 0.42),
        new THREE.Vector3(-0.22, -0.54, 0.56),
        new THREE.Vector3(0.32, -0.62, 0.54),
        new THREE.Vector3(0.68, -0.78, 0.36),
      ],
      0.11,
      0.19,
      0.06,
      0.095,
      5.1,
      0.24
    ),
    // 5. Left flared cobalt palm fan branching up from the mid-left ribbon
    makeRibbonSpec(
      [
        new THREE.Vector3(-1.14, -0.16, 0.24),
        new THREE.Vector3(-1.38, 0.08, 0.2),
        new THREE.Vector3(-1.46, 0.26, 0.14),
      ],
      0.16,
      0.19,
      0.08,
      0.075,
      6.4,
      0.08
    ),
    // 6. Iconic sweeping right-hand cobalt velvet loop arcing out & back under the obsidian!
    makeRibbonSpec(
      [
        new THREE.Vector3(-0.08, 0.34, 0.22),
        new THREE.Vector3(0.34, 0.56, 0.16),
        new THREE.Vector3(0.96, 0.38, 0.12),
        new THREE.Vector3(1.54, -0.02, 0.08),
        new THREE.Vector3(1.58, -0.52, 0.14),
        new THREE.Vector3(1.06, -0.82, 0.24),
        new THREE.Vector3(0.64, -0.76, 0.26),
      ],
      0.11,
      0.14,
      0.06,
      0.075,
      8.3,
      0.25
    ),
  ];

  // Plush royal-cobalt velvet undercoat core meshes so brushing fur reveals rich midnight-indigo depth
  const cobaltCoreMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#0c225c'),
    roughness: 0.92,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#4d82f0'),
  });
  disposables.push(cobaltCoreMat);

  for (const spec of velvetRibbons) {
    const geo = buildVelvetRibbonGeometry(spec, isMobile ? 34 : 52, isMobile ? 12 : 18);
    const m = new THREE.Mesh(geo, cobaltCoreMat);
    root.add(m);
    disposables.push(geo);
  }

  // 34,000 (desktop) / 14,000 (mobile) max velvet micro-flocking shoots (Ghost default renders 42%, Overclock unlocks 100%!)
  const furCount = isMobile ? 14000 : 34000;
  const furHomeArr = new Float32Array(furCount * 4);
  const furNormArr = new Float32Array(furCount * 4);
  const furDataArr = new Float32Array(furCount * 4);

  const cumW: number[] = [];
  let accW = 0;
  for (const r of velvetRibbons) {
    accW += r.weight;
    cumW.push(accW);
  }

  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  for (let i = 0; i < furCount; i++) {
    const o = i * 4;
    const pick = rng() * accW;
    let ribbon = velvetRibbons[0];
    for (let k = 0; k < velvetRibbons.length; k++) {
      if (pick <= cumW[k]) {
        ribbon = velvetRibbons[k];
        break;
      }
    }
    sampleVelvetRibbonSurface(ribbon, rng, tmpP, tmpN);
    tmpN.x += (rng() - 0.5) * 0.28;
    tmpN.y += (rng() - 0.5) * 0.28;
    tmpN.z += (rng() - 0.5) * 0.28;
    tmpN.normalize();

    const height = 0.026 + rng() * 0.026;
    const width = 0.026 + rng() * 0.022;

    furHomeArr[o] = tmpP.x - tmpN.x * 0.008;
    furHomeArr[o + 1] = tmpP.y - tmpN.y * 0.008;
    furHomeArr[o + 2] = tmpP.z - tmpN.z * 0.008;
    furHomeArr[o + 3] = height;

    furNormArr[o] = tmpN.x;
    furNormArr[o + 1] = tmpN.y;
    furNormArr[o + 2] = tmpN.z;
    furNormArr[o + 3] = rng();

    furDataArr[o] = width;
    furDataArr[o + 1] = 1.05 + rng() * 0.5;
    furDataArr[o + 2] = rng();
    furDataArr[o + 3] = rng() * Math.PI * 2;

    if ((i & 3071) === 3071) {
      onProgress?.({
        percent: Math.min(72, Math.round(14 + ((i + 1) / furCount) * 58)),
        current: i + 1,
        total: furCount,
        phase: 'geometry',
      });
      await maybeYield();
      if (isCancelled?.()) {
        disposables.forEach((d) => d.dispose());
        return {
          root,
          elementCount: 0,
          disposables: [],
          tryGrabBubble: () => false,
          releaseBubble: () => {},
          triggerClick: () => {},
          update: () => {},
        };
      }
    }
  }
  await yieldToMain();

  const tuftGeo = buildVelvetTuftGeometry();
  disposables.push(tuftGeo);

  let furComputeNode: THREE.ComputeNode | null = null;
  let webgpuFurMesh: THREE.Mesh | null = null;
  let fallbackFurGeo: THREE.InstancedBufferGeometry | null = null;
  const fallbackTrails = Array.from({ length: 6 }, () => ({
    pos: new THREE.Vector3(10, 10, 10),
    vel: new THREE.Vector3(0, 0, 0),
    energy: 0,
  }));
  const uTrailPos = fallbackTrails.map(() => uniform(new THREE.Vector3(10, 10, 10)));
  const uTrailVel = fallbackTrails.map(() => uniform(new THREE.Vector4(0, 0, 0, 0)));
  let trailIdx = 0;
  let trailAccum = 0;

  if (isWebGPU) {
    const posBuf = instancedArray(new Float32Array(furCount * 4), 'vec4');
    const velBuf = instancedArray(new Float32Array(furCount * 4), 'vec4');
    const homeBuf = instancedArray(furHomeArr, 'vec4');
    const normBuf = instancedArray(furNormArr, 'vec4');
    const dataBuf = instancedArray(furDataArr, 'vec4');

    const furComputeFn = Fn(() => {
      const P = posBuf.element(instanceIndex);
      const V = velBuf.element(instanceIndex);
      const H = homeBuf.element(instanceIndex);
      const RN = normBuf.element(instanceIndex);
      const D = dataBuf.element(instanceIndex);

      const dt = uDt;
      const offset = P.xyz.toVar();
      const activation = P.w.toVar();
      const vel = V.xyz.toVar();

      const anchor = H.xyz;
      const height = H.w;
      const restN = RN.xyz;
      const k = D.y.mul(48.0);
      const seed = D.z;

      const tipPos = anchor.add(restN.mul(height)).add(offset).toVar();
      const breeze = curlFlow(
        tipPos.mul(1.3).add(vec3(uTime.mul(0.28), uTime.mul(0.18), uTime.mul(-0.22)))
      ).mul(0.18);
      const acc = breeze.mul(3.0).toVar();
      acc.subAssign(offset.mul(k));

      const sweep = uPointerCurr.sub(uPointerPrev);
      const sweepLenSq = max(dot(sweep, sweep), float(1e-6));
      const along = dot(tipPos.sub(uPointerPrev), sweep).div(sweepLenSq).clamp(0.0, 1.0);
      const closest = uPointerPrev.add(sweep.mul(along)).toVar();

      const rel = tipPos.sub(closest).toVar();
      const dist = max(length(rel), float(1e-4)).toVar();
      const n2 = rel.div(dist).toVar();

      const proximity = smoothstep(float(0.68), float(0.04), dist).mul(uPointerActive).toVar();
      const cursorSpeed = length(uPointerVel).toVar();

      If(proximity.greaterThan(0.001), () => {
        const radialPush = n2.mul(14.5).mul(float(0.6).add(min(cursorSpeed.mul(0.22), float(1.4))));
        const sweepDrag = uPointerVel.mul(5.8);
        const swirl = cross(restN, n2).mul(5.5).mul(float(0.35).add(min(cursorSpeed.mul(0.2), float(1.2))));
        const force = radialPush.add(sweepDrag).add(swirl).mul(proximity);
        acc.addAssign(force.sub(restN.mul(dot(force, restN).mul(0.68))));
      });

      const pDist = length(tipPos.sub(uPulsePos));
      const ringBand = exp(pow(pDist.sub(uPulseRadius).div(0.26), float(2.0)).negate()).mul(uPulseStrength);
      const ringDir = normalize(tipPos.sub(uPulsePos).add(vec3(1e-4)));
      acc.addAssign(ringDir.sub(restN.mul(dot(ringDir, restN).mul(0.65))).mul(ringBand).mul(26.0));

      vel.addAssign(acc.mul(dt));
      vel.mulAssign(exp(dt.mul(-6.8)));
      offset.addAssign(vel.mul(dt));

      const maxExcursion = height.mul(0.95);
      const offLen = length(offset);
      If(offLen.greaterThan(maxExcursion), () => {
        offset.mulAssign(maxExcursion.div(max(offLen, float(1e-4))));
        vel.mulAssign(0.68);
      });

      const motionBoost = min(cursorSpeed.mul(0.45).add(0.45), float(2.2));
      const hitEnergy = proximity.mul(motionBoost).mul(1.3).add(ringBand.mul(1.8));
      const nextActivation = max(activation.mul(exp(dt.mul(-0.62))), min(hitEnergy, float(1.0)));
      const phase = V.w.add(dt.mul(float(2.2).add(nextActivation.mul(3.6)).add(seed)));
      P.assign(vec4(offset, nextActivation));
      V.assign(vec4(vel, phase));
    });

    furComputeNode = furComputeFn().compute(furCount);

    const furMat = new THREE.MeshStandardNodeMaterial({ metalness: 0.0, side: THREE.DoubleSide });
    const aPos = posBuf.element(instanceIndex);
    const aHome = homeBuf.element(instanceIndex);
    const aNorm = normBuf.element(instanceIndex);
    const aData = dataBuf.element(instanceIndex);

    furMat.positionNode = Fn(() => {
      const N = aNorm.xyz.toVar();
      const upRef = abs(N.y).greaterThan(0.92).select(vec3(1, 0, 0), vec3(0, 1, 0));
      const T0 = normalize(cross(upRef, N));
      const B0 = cross(N, T0);
      const ca = cos(aData.w);
      const sa = sin(aData.w);
      const T = T0.mul(ca).add(B0.mul(sa));
      const B = B0.mul(ca).sub(T0.mul(sa));
      const act = aPos.w;
      const tY = uv().y;
      const hS = aHome.w.mul(float(1.0).add(act.mul(0.38)));
      const wS = aData.x.mul(float(1.0).add(act.mul(0.24).mul(tY)));
      const localW = T.mul(positionLocal.x.mul(wS))
        .add(N.mul(positionLocal.y.mul(hS)))
        .add(B.mul(positionLocal.z.mul(wS)));
      const baseNormal = T.mul(normalLocal.x).add(N.mul(normalLocal.y)).add(B.mul(normalLocal.z));
      normalLocal.assign(normalize(baseNormal.add(aPos.xyz.mul(tY.mul(5.2)))));
      return aHome.xyz.add(localW).add(aPos.xyz.mul(tY.mul(tY)));
    })();

    const vActivation = varying(aPos.w);
    const vTint = varying(aNorm.w);
    const vSeed = varying(aData.z);

    // Rich crushed royal-cobalt / ultramarine velvet nap shifting to luminous periwinkle-sapphire on touch!
    furMat.colorNode = Fn(() => {
      const tip = uv().y;
      const deepIndigo = vec3(0.015, 0.04, 0.14);
      const royalBlue = mix(vec3(0.06, 0.16, 0.46), vec3(0.11, 0.25, 0.62), vTint);
      const velvetTip = mix(vec3(0.16, 0.34, 0.74), vec3(0.28, 0.48, 0.88), vTint);
      const brushedTip = mix(vec3(0.34, 0.62, 1.0), vec3(0.58, 0.82, 1.0), vTint);

      const base = mix(
        mix(deepIndigo, royalBlue, smoothstep(0.0, 0.48, tip)),
        mix(velvetTip, brushedTip, vActivation),
        smoothstep(0.42, 1.0, tip)
      );
      const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 2.1).mul(tip);
      return vec4(base.add(vec3(0.42, 0.68, 1.0).mul(rim.mul(0.38))), 1.0);
    })();

    furMat.roughnessNode = mix(float(0.9), float(0.52), uv().y.mul(float(0.45).add(vActivation.mul(0.5)))).clamp(
      0.42,
      0.94
    );

    furMat.emissiveNode = Fn(() => {
      const tipMask = smoothstep(0.45, 1.0, uv().y);
      const sparkle = pow(sin(uTime.mul(3.4).add(vSeed.mul(31.4))).mul(0.5).add(0.5), float(3.2));
      const ocPulse = pow(sin(positionWorld.x.mul(3.8).sub(uTime.mul(2.2)).add(positionWorld.y.mul(2.4))).mul(0.5).add(0.5), float(4.0));
      const baseGlow = vec3(0.32, 0.64, 1.0)
        .mul(pow(vActivation, float(1.4)).mul(0.52))
        .mul(tipMask)
        .mul(float(0.45).add(sparkle.mul(0.55)));
      const ocGlow = mix(vec3(0.28, 0.62, 1.0), vec3(0.67, 0.97, 0.08), ocPulse)
        .mul(tipMask)
        .mul(ocPulse.mul(0.52).add(sparkle.mul(0.3)))
        .mul(uOverclock);
      return baseGlow.add(ocGlow);
    })();

    const furMesh = new THREE.Mesh(tuftGeo, furMat);
    furMesh.count = Math.round(furCount * 0.42); // Ghost default!
    furMesh.frustumCulled = false;
    webgpuFurMesh = furMesh;
    root.add(furMesh);
    disposables.push(furMat);
  } else {
    const instGeo = new THREE.InstancedBufferGeometry();
    fallbackFurGeo = instGeo;
    instGeo.index = tuftGeo.index;
    instGeo.attributes.position = tuftGeo.attributes.position;
    instGeo.attributes.normal = tuftGeo.attributes.normal;
    instGeo.attributes.uv = tuftGeo.attributes.uv;
    instGeo.instanceCount = Math.round(furCount * 0.42); // Ghost default!
    instGeo.setAttribute('aHome', new THREE.InstancedBufferAttribute(furHomeArr, 4));
    instGeo.setAttribute('aNorm', new THREE.InstancedBufferAttribute(furNormArr, 4));
    instGeo.setAttribute('aData', new THREE.InstancedBufferAttribute(furDataArr, 4));

    const aHome = attribute('aHome', 'vec4');
    const aNorm = attribute('aNorm', 'vec4');
    const aData = attribute('aData', 'vec4');
    const furMat = new THREE.MeshStandardNodeMaterial({ metalness: 0.0, side: THREE.DoubleSide });

    const brushState = Fn(() => {
      const N = aNorm.xyz;
      const tipPos = aHome.xyz.add(N.mul(aHome.w));
      const totalBend = vec3(0, 0, 0).toVar();
      const act = float(0).toVar();
      for (let t = 0; t < 6; t++) {
        const rel = tipPos.sub(uTrailPos[t]);
        const d = max(length(rel), float(0.01));
        const prox = smoothstep(float(0.68), float(0.05), d).mul(uTrailVel[t].w);
        const push = rel.div(d).mul(0.055).add(uTrailVel[t].xyz.mul(0.02));
        totalBend.addAssign(push.sub(N.mul(dot(push, N).mul(0.7))).mul(prox));
        act.assign(max(act, prox));
      }
      return vec4(totalBend, clamp(act, float(0), float(1)));
    })();

    const vAct = varying(brushState.w);
    furMat.positionNode = Fn(() => {
      const N = aNorm.xyz;
      const upRef = abs(N.y).greaterThan(0.92).select(vec3(1, 0, 0), vec3(0, 1, 0));
      const T0 = normalize(cross(upRef, N));
      const B0 = cross(N, T0);
      const ca = cos(aData.w);
      const sa = sin(aData.w);
      const T = T0.mul(ca).add(B0.mul(sa));
      const B = B0.mul(ca).sub(T0.mul(sa));
      const tY = uv().y;
      return aHome.xyz
        .add(T.mul(positionLocal.x.mul(aData.x)))
        .add(N.mul(positionLocal.y.mul(aHome.w.mul(float(1).add(brushState.w.mul(0.32))))))
        .add(B.mul(positionLocal.z.mul(aData.x)))
        .add(brushState.xyz.mul(tY.mul(tY)));
    })();

    furMat.colorNode = vec4(
      mix(vec3(0.02, 0.05, 0.16), mix(vec3(0.18, 0.36, 0.78), vec3(0.46, 0.74, 1.0), vAct), uv().y),
      1.0
    );
    furMat.roughnessNode = float(0.76);
    const furMesh = new THREE.Mesh(instGeo, furMat);
    furMesh.frustumCulled = false;
    root.add(furMesh);
    disposables.push(instGeo, furMat);
  }

  // =========================================================================
  // 3. CRUMPLED IRIDESCENT CELLOPHANE CANOPY + 5 HOLOGRAPHIC GLASS JEWELS (STRETCH!)
  // =========================================================================
  const elasticVeils: ElasticVeilState[] = [];

  const createElasticHolographicBody = (opts: {
    geo: THREE.BufferGeometry;
    pos: THREE.Vector3;
    rot?: THREE.Euler;
    hitRadius: number;
    hueOffset: number;
    baseTint: THREE.Color;
    baseOpacity: number;
    fireIntensity: number;
    renderOrder: number;
  }) => {
    const uPull = uniform(new THREE.Vector3(0, 0, 0));
    const uIndent = uniform(new THREE.Vector3(0, 0, 0));
    const uWobble = uniform(new THREE.Vector4(0, 0, 0, 10));
    const uTension = uniform(0.0);
    const hueOff = float(opts.hueOffset);
    const bTint = vec3(opts.baseTint.r, opts.baseTint.g, opts.baseTint.b);

    const mat = new THREE.MeshPhysicalNodeMaterial({
      transparent: true,
      depthWrite: false,
      roughness: 0.02,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      side: THREE.DoubleSide,
    });

    mat.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const n = normalize(p).toVar();

      const pullLen = length(uPull);
      const safePullDir = uPull.div(max(pullLen, float(1e-4)));
      const align = dot(n, safePullDir);
      const lobe = pow(max(align, float(0.0)), float(2.0)).mul(pullLen);
      const backSquash = pow(max(align.negate(), float(0.0)), float(1.8)).mul(pullLen.mul(0.18));
      const waistPinch = float(1.0).sub(align.mul(align)).mul(pullLen.mul(0.26));
      const stretchDisp = safePullDir.mul(lobe.sub(backSquash)).sub(n.mul(waistPinch));

      const indLen = length(uIndent);
      const safeIndDir = uIndent.div(max(indLen, float(1e-4)));
      const indAlign = dot(n, safeIndDir);
      const dimple = exp(pow(float(1.0).sub(max(indAlign, float(0.0))).mul(3.2), float(2.0)).negate())
        .mul(indLen)
        .negate();
      const collar = exp(pow(indAlign.sub(0.58).mul(4.5), float(2.0)).negate()).mul(indLen.mul(0.32));

      const wAmp = uWobble.x;
      const wPhase = uWobble.y;
      const quadMode = sin(n.y.mul(3.14159).add(wPhase))
        .mul(cos(n.x.mul(2.8).sub(wPhase.mul(0.7))))
        .mul(wAmp);
      const rippleWave = sin(indAlign.mul(14.0).sub(uWobble.w.mul(14.0)))
        .mul(exp(uWobble.w.mul(-3.2)))
        .mul(0.032);
      const breath = sin(uTime.mul(1.25).add(n.x.mul(2.6)).add(n.y.mul(2.1)).add(hueOff.mul(6.28))).mul(0.014);

      const finalP = p.add(stretchDisp).add(n.mul(dimple.add(collar).add(quadMode).add(rippleWave).add(breath)));
      normalLocal.assign(
        normalize(normalLocal.add(stretchDisp.mul(0.5)).add(vec3(quadMode, rippleWave, quadMode.negate()).mul(1.6)))
      );
      return finalP;
    })();

    const iri = Fn(() => {
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const fresnel = pow(viewDot.oneMinus(), float(2.0));
      const swirl = mx_fractal_noise_float(
        positionLocal.mul(2.4).add(vec3(uTime.mul(0.14), uTime.mul(-0.1), hueOff.mul(3.5))),
        3,
        2.0,
        0.5
      );
      const thickness = float(1.15)
        .add(swirl.mul(0.65))
        .add(viewDot.mul(1.15))
        .add(uTension.mul(1.35))
        .add(hueOff);
      const phase = thickness.mul(6.28318);
      const rainbow = vec3(
        cos(phase).mul(0.5).add(0.5),
        cos(phase.add(2.094)).mul(0.5).add(0.5),
        cos(phase.add(4.188)).mul(0.5).add(0.5)
      );
      return vec4(mix(bTint, rainbow, float(opts.fireIntensity).add(uTension.mul(0.28)).clamp(0, 1)), fresnel);
    })();

    const sharpF = pow(iri.a, float(1.25));
    mat.colorNode = vec4(iri.rgb, float(1.0));
    mat.opacityNode = clamp(
      float(opts.baseOpacity).add(sharpF.mul(0.84)).add(uTension.mul(0.18)),
      float(opts.baseOpacity),
      float(0.95)
    );
    mat.emissiveNode = Fn(() => {
      const specKey = pow(saturate(dot(normalWorld, normalize(vec3(-0.38, 0.72, 0.58)))), float(56.0));
      const specRim = pow(saturate(dot(normalWorld, normalize(vec3(0.62, 0.48, 0.62)))), float(28.0));
      return iri.rgb
        .mul(sharpF.mul(0.95).add(uTension.mul(0.55)).add(float(opts.fireIntensity * 0.32)))
        .add(vec3(1.0, 0.99, 0.96).mul(specKey.mul(2.1)))
        .add(iri.rgb.mul(specRim.mul(0.95)));
    })();

    const mesh = new THREE.Mesh(opts.geo, mat);
    mesh.position.copy(opts.pos);
    if (opts.rot) mesh.rotation.copy(opts.rot);
    mesh.renderOrder = opts.renderOrder;
    root.add(mesh);
    disposables.push(opts.geo, mat);

    elasticVeils.push({
      mesh,
      center: opts.pos.clone(),
      radius: opts.hitRadius,
      uPull,
      uIndent,
      uWobble,
      uTension,
      pullPos: new THREE.Vector3(),
      pullTarget: new THREE.Vector3(),
      pullVel: new THREE.Vector3(),
      indentPos: new THREE.Vector3(),
      wobbleAmp: 0,
      wobblePhase: rng() * Math.PI * 2,
      rippleAge: 10,
      grabAnchorLocal: new THREE.Vector3(),
    });
  };

  // Hero Crumpled Translucent Iridescent Cellophane Canopy (top-center!)
  createElasticHolographicBody({
    geo: buildCrumpledCellophaneGeometry(isMobile ? 44 : 68),
    pos: new THREE.Vector3(-0.34, 0.82, -0.18),
    rot: new THREE.Euler(0.16, -0.22, -0.24),
    hitRadius: 0.72,
    hueOffset: 0.14,
    baseTint: new THREE.Color('#ffe0a8'),
    baseOpacity: 0.032,
    fireIntensity: 0.52,
    renderOrder: 12,
  });

  // 5 Embedded Holographic Crushed-Crystal Liquid-Glass Jewels (on the obsidian & cobalt ribbons!)
  const jewelSpecs = [
    // Elongated rainbow-fire holographic pillow nestled on the front cobalt/obsidian seam!
    { pos: new THREE.Vector3(-0.02, -0.38, 0.62), rx: 0.34, ry: 0.14, rz: 0.16, rot: new THREE.Euler(0.1, 0.08, 0.06), hue: 0.42 },
    // Cupped iridescent glass prism embedded lower down in the jet-black obsidian face!
    { pos: new THREE.Vector3(-0.14, -0.88, 0.62), rx: 0.21, ry: 0.2, rz: 0.16, rot: new THREE.Euler(0.2, -0.15, 0.24), hue: 0.72 },
    // Hot-magenta & gold folded dichroic jewel clinging beneath the upper-right cobalt arch
    { pos: new THREE.Vector3(0.22, 0.44, 0.26), rx: 0.15, ry: 0.09, rz: 0.11, rot: new THREE.Euler(-0.12, 0.2, 0.28), hue: 0.88 },
    // Emerald-gold iridescent shard tucked inside the upper-left cobalt coral claw
    { pos: new THREE.Vector3(-1.14, 0.64, 0.28), rx: 0.13, ry: 0.09, rz: 0.1, rot: new THREE.Euler(0.15, -0.25, -0.22), hue: 0.26 },
    // Iridescent ruby-cyan dew pocket clinging to the mid-left cobalt ribbon
    { pos: new THREE.Vector3(-1.16, -0.28, 0.34), rx: 0.1, ry: 0.11, rz: 0.09, rot: new THREE.Euler(0, 0.2, 0.15), hue: 0.58 },
  ];

  for (let i = 0; i < jewelSpecs.length; i++) {
    const j = jewelSpecs[i];
    createElasticHolographicBody({
      geo: buildHolographicJewelGeometry(j.rx, j.ry, j.rz, i * 2.4 + 0.9),
      pos: j.pos,
      rot: j.rot,
      hitRadius: Math.max(j.rx, j.ry, j.rz) * 1.25,
      hueOffset: j.hue,
      baseTint: new THREE.Color('#d8f4ff'),
      baseOpacity: 0.22,
      fireIntensity: 0.86,
      renderOrder: 13,
    });
  }

  // =========================================================================
  // 4. 11 WHIPPING ELECTRIC CHARTREUSE-LIME TENDRILS + BULBOUS BIO-DROPS!
  // =========================================================================
  const limeMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#9af514'),
    roughness: 0.12,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    sheen: 0.35,
    sheenColor: new THREE.Color('#e2ff74'),
  });
  limeMat.emissiveNode = Fn(() => {
    const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 2.2);
    return vec3(0.46, 0.88, 0.06).mul(float(0.18).add(rim.mul(0.38)));
  })();
  disposables.push(limeMat);

  // Bulbous glossy neon-lime silicone bio-drops oozing out of the obsidian core (matching photo!)
  const dropGeo = new THREE.SphereGeometry(1, 24, 20);
  const dropSpecs = [
    { pos: new THREE.Vector3(-0.02, -0.02, 0.44), scale: new THREE.Vector3(0.17, 0.26, 0.15), rot: new THREE.Euler(0.12, 0.1, -0.26) },
    { pos: new THREE.Vector3(1.06, -0.96, 0.24), scale: new THREE.Vector3(0.11, 0.2, 0.11), rot: new THREE.Euler(0.1, 0.2, -0.34) },
    { pos: new THREE.Vector3(-0.46, -1.08, 0.34), scale: new THREE.Vector3(0.09, 0.14, 0.09), rot: new THREE.Euler(0.18, -0.1, 0.35) },
    { pos: new THREE.Vector3(0.84, 0.14, 0.24), scale: new THREE.Vector3(0.09, 0.16, 0.09), rot: new THREE.Euler(-0.1, 0.15, -0.18) },
  ];
  for (const ds of dropSpecs) {
    const m = new THREE.Mesh(dropGeo, limeMat);
    m.position.copy(ds.pos);
    m.scale.copy(ds.scale);
    m.rotation.copy(ds.rot);
    root.add(m);
  }
  disposables.push(dropGeo);

  // Glittering iridescent gold/prism bead material tipping the whippy lime tendrils
  const tipBeadMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#ffd868'),
    roughness: 0.04,
    metalness: 0.85,
    clearcoat: 1.0,
    emissive: new THREE.Color('#ff8c28'),
    emissiveIntensity: 0.55,
  });
  const tipBeadGeo = new THREE.SphereGeometry(0.024, 10, 8);
  disposables.push(tipBeadMat, tipBeadGeo);

  // 11 sinuous arching acid-lime tendrils sweeping gracefully in all directions (just like the photo!)
  const tendrilWorldPaths: THREE.Vector3[][] = [
    // Sweeping tall upper-right hero pair soaring up past the cobalt arch!
    [
      new THREE.Vector3(0.56, 0.12, 0.22),
      new THREE.Vector3(0.46, 0.72, 0.2),
      new THREE.Vector3(0.32, 1.18, 0.12),
      new THREE.Vector3(-0.08, 1.48, 0.04),
    ],
    [
      new THREE.Vector3(0.82, -0.12, 0.22),
      new THREE.Vector3(0.52, 0.58, 0.24),
      new THREE.Vector3(0.38, 1.12, 0.18),
      new THREE.Vector3(0.68, 1.56, 0.1),
    ],
    [
      new THREE.Vector3(0.96, -0.34, 0.24),
      new THREE.Vector3(0.76, 0.42, 0.28),
      new THREE.Vector3(0.56, 0.96, 0.22),
      new THREE.Vector3(0.34, 1.54, 0.14),
    ],
    // Arching right-hand curving loop tendril rising from lower-right lime bulb
    [
      new THREE.Vector3(1.06, -0.96, 0.24),
      new THREE.Vector3(1.32, -0.38, 0.26),
      new THREE.Vector3(1.06, 0.42, 0.24),
      new THREE.Vector3(0.74, 0.96, 0.18),
      new THREE.Vector3(0.48, 0.68, 0.16),
    ],
    // Far-right slender arcing filament
    [
      new THREE.Vector3(1.08, -0.92, 0.24),
      new THREE.Vector3(1.52, -0.44, 0.22),
      new THREE.Vector3(1.62, 0.36, 0.16),
      new THREE.Vector3(1.36, 0.92, 0.12),
    ],
    // Lower-left sweeping downward-and-out whip tendril
    [
      new THREE.Vector3(-0.46, -1.08, 0.34),
      new THREE.Vector3(-0.68, -0.68, 0.38),
      new THREE.Vector3(-0.56, -0.12, 0.4),
      new THREE.Vector3(-0.96, -0.42, 0.38),
      new THREE.Vector3(-1.14, -0.82, 0.32),
    ],
    // Mid-left graceful diagonal left-reaching whip sweeping across the cobalt ribbon
    [
      new THREE.Vector3(-0.32, -0.66, 0.46),
      new THREE.Vector3(-0.68, -0.14, 0.42),
      new THREE.Vector3(-1.26, 0.06, 0.32),
      new THREE.Vector3(-1.92, 0.32, 0.2),
    ],
    // Upper-left slender filament arcing up through the cobalt claw
    [
      new THREE.Vector3(-0.58, 0.02, 0.34),
      new THREE.Vector3(-0.92, 0.36, 0.3),
      new THREE.Vector3(-1.24, 0.68, 0.24),
      new THREE.Vector3(-1.58, 0.72, 0.16),
    ],
    // Delicate thin lime tendril rising behind the iridescent canopy
    [
      new THREE.Vector3(-0.22, 0.22, 0.08),
      new THREE.Vector3(-0.52, 0.62, 0.02),
      new THREE.Vector3(-0.62, 1.06, -0.02),
      new THREE.Vector3(-0.46, 1.38, -0.04),
    ],
    // Mid-left trailing lower filament
    [
      new THREE.Vector3(-0.48, -0.22, 0.42),
      new THREE.Vector3(-0.96, -0.32, 0.38),
      new THREE.Vector3(-1.46, -0.68, 0.28),
    ],
    // Slender inner-right tendril curving near the obsidian crown
    [
      new THREE.Vector3(0.18, 0.08, 0.32),
      new THREE.Vector3(0.68, 0.28, 0.28),
      new THREE.Vector3(1.18, 0.56, 0.22),
      new THREE.Vector3(1.38, 0.88, 0.16),
    ],
  ];

  const whipTendrils: WhipTendrilState[] = [];

  for (let i = 0; i < tendrilWorldPaths.length; i++) {
    const pts = tendrilWorldPaths[i];
    const anchor = pts[0];
    const localPts = pts.map((p) => p.clone().sub(anchor));
    const geo = buildLimeTendrilGeometry(localPts, 0.026, 0.0055, isMobile ? 24 : 38);

    const pivot = new THREE.Group();
    pivot.position.copy(anchor);
    const mesh = new THREE.Mesh(geo, limeMat);
    pivot.add(mesh);

    // Tiny glittering iridescent gold-prism bead tipping every whippy lime tendril!
    const tipLocal = localPts[localPts.length - 1];
    const bead = new THREE.Mesh(tipBeadGeo, tipBeadMat);
    bead.position.copy(tipLocal);
    pivot.add(bead);

    root.add(pivot);
    disposables.push(geo);

    whipTendrils.push({
      pivot,
      restTip: pts[pts.length - 1].clone(),
      pitch: 0,
      roll: 0,
      pitchVel: 0,
      rollVel: 0,
      chimeCooldown: 0,
    });
  }

  // =========================================================================
  // 5. 260 POPPING & MITOSIS-REPLICATING PRISMATIC COBALT-LIME DEW PEARLS
  // =========================================================================
  const pearlCount = isMobile ? 160 : 260;
  const pearlGeo = new THREE.SphereGeometry(1, 14, 12);
  const pearlMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#a4dcff'),
    roughness: 0.06,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.9,
  });
  pearlMat.emissiveNode = Fn(() => {
    const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 1.9);
    return vec3(0.28, 0.56, 0.85).mul(float(0.18).add(rim.mul(0.68)));
  })();

  const pearlMesh = new THREE.InstancedMesh(pearlGeo, pearlMat, pearlCount);
  pearlMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pearlMesh.frustumCulled = false;
  root.add(pearlMesh);
  disposables.push(pearlGeo, pearlMat);

  // Nested along the obsidian crevices & cobalt-velvet underside seams
  const pearlClusters = [
    { center: new THREE.Vector3(-0.34, -0.58, 0.54), rx: 0.28, ry: 0.2, rz: 0.18, share: 0.45 },
    { center: new THREE.Vector3(0.58, -0.68, 0.42), rx: 0.24, ry: 0.18, rz: 0.18, share: 0.35 },
    { center: new THREE.Vector3(-0.82, 0.52, 0.26), rx: 0.2, ry: 0.16, rz: 0.16, share: 0.2 },
  ];

  const pHomeX = new Float32Array(pearlCount);
  const pHomeY = new Float32Array(pearlCount);
  const pHomeZ = new Float32Array(pearlCount);
  const pBaseR = new Float32Array(pearlCount);
  const pCurX = new Float32Array(pearlCount);
  const pCurY = new Float32Array(pearlCount);
  const pCurZ = new Float32Array(pearlCount);
  const pState = new Uint8Array(pearlCount);
  const pTimer = new Float32Array(pearlCount);
  const pParent = new Int32Array(pearlCount);
  const pPhase = new Float32Array(pearlCount);
  const pColor = new THREE.Color();

  for (let i = 0; i < pearlCount; i++) {
    const pick = rng();
    const cl =
      pick < pearlClusters[0].share
        ? pearlClusters[0]
        : pick < pearlClusters[0].share + pearlClusters[1].share
          ? pearlClusters[1]
          : pearlClusters[2];

    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.52);
    const s = Math.sqrt(Math.max(0, 1 - u * u)) * rad;

    pHomeX[i] = cl.center.x + s * Math.cos(phi) * cl.rx;
    pHomeY[i] = cl.center.y + u * rad * cl.ry;
    pHomeZ[i] = cl.center.z + s * Math.sin(phi) * cl.rz;
    pCurX[i] = pHomeX[i];
    pCurY[i] = pHomeY[i];
    pCurZ[i] = pHomeZ[i];
    pBaseR[i] = 0.018 + Math.pow(rng(), 1.4) * 0.028;
    pPhase[i] = rng() * Math.PI * 2;
    pParent[i] = -1;

    // Dreamy iridescent palette: opal cyan, neon chartreuse-lime, & holographic violet-rose!
    const roll = rng();
    if (roll < 0.42) pColor.setHSL(0.58 + (rng() - 0.5) * 0.08, 0.85, 0.68);
    else if (roll < 0.76) pColor.setHSL(0.24 + (rng() - 0.5) * 0.05, 0.92, 0.6);
    else pColor.setHSL(0.84 + (rng() - 0.5) * 0.08, 0.82, 0.68);
    pearlMesh.setColorAt(i, pColor);
  }
  if (pearlMesh.instanceColor) pearlMesh.instanceColor.needsUpdate = true;

  const sprayCount = 180;
  const sprayGeo = new THREE.SphereGeometry(0.016, 8, 6);
  const sprayMat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color('#a4f4ff'),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
  sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sprayMesh.frustumCulled = false;
  root.add(sprayMesh);
  disposables.push(sprayGeo, sprayMat);

  const spPos = new Float32Array(sprayCount * 3);
  const spVel = new Float32Array(sprayCount * 3);
  const spLife = new Float32Array(sprayCount);
  let sprayWriteIdx = 0;

  const emitPopSpray = (x: number, y: number, z: number) => {
    for (let k = 0; k < 6; k++) {
      const idx = sprayWriteIdx;
      sprayWriteIdx = (sprayWriteIdx + 1) % sprayCount;
      const o = idx * 3;
      const a = (k / 6) * Math.PI * 2 + rng() * 0.5;
      const elev = (rng() - 0.3) * 1.4;
      const spd = 0.75 + rng() * 1.1;
      spPos[o] = x;
      spPos[o + 1] = y;
      spPos[o + 2] = z;
      spVel[o] = Math.cos(a) * spd;
      spVel[o + 1] = Math.sin(elev) * spd + 0.35;
      spVel[o + 2] = Math.sin(a) * spd;
      spLife[idx] = 0.42 + rng() * 0.25;
    }
    sprayActive = true;
  };
  let sprayActive = true;

  const writeTRS = (arr: Float32Array, i: number, x: number, y: number, z: number, s: number) => {
    const b = i * 16;
    arr[b] = s;
    arr[b + 1] = 0;
    arr[b + 2] = 0;
    arr[b + 3] = 0;
    arr[b + 4] = 0;
    arr[b + 5] = s;
    arr[b + 6] = 0;
    arr[b + 7] = 0;
    arr[b + 8] = 0;
    arr[b + 9] = 0;
    arr[b + 10] = s;
    arr[b + 11] = 0;
    arr[b + 12] = x;
    arr[b + 13] = y;
    arr[b + 14] = z;
    arr[b + 15] = 1;
  };

  let lastPopAudioTime = -1;
  const popPearl = (idx: number, nowTime: number) => {
    if (pState[idx] !== 0) return;
    pState[idx] = 1;
    pTimer[idx] = 0;
    if (nowTime - lastPopAudioTime > 0.055) {
      lastPopAudioTime = nowTime;
      soundHooks?.onPop?.(1.0 - (pBaseR[idx] - 0.018) / 0.028);
    }
  };

  const findAliveNeighbor = (idx: number): number => {
    const hx = pHomeX[idx];
    const hy = pHomeY[idx];
    const hz = pHomeZ[idx];
    let best = -1;
    let bestD2 = Infinity;
    for (let step = 0; step < 30; step++) {
      const cand = (idx + 7 + step * 11) % pearlCount;
      if (cand === idx || pState[cand] !== 0) continue;
      const dx = pCurX[cand] - hx;
      const dy = pCurY[cand] - hy;
      const dz = pCurZ[cand] - hz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = cand;
      }
    }
    return best;
  };

  // =========================================================================
  // 6. 42 DRIFTING SILKY COBALT-SILVER PAPPUS & 320 GLITTERING MICRO-SPARKS
  // =========================================================================
  const pappusCount = isMobile ? 22 : 42;
  const pappusGeo = buildDriftingPappusGeometry();
  const pappusMat = new THREE.MeshStandardNodeMaterial({
    metalness: 0.0,
    roughness: 0.42,
    side: THREE.DoubleSide,
  });
  const pPart = uv().x;
  const pIsSilk = smoothstep(0.62, 0.82, pPart);
  const pTip = smoothstep(0.56, 1.0, uv().y);
  pappusMat.colorNode = vec4(
    mix(vec3(0.45, 0.78, 0.14), mix(vec3(0.76, 0.88, 1.0), vec3(0.98, 0.99, 1.0), pTip), pIsSilk),
    1.0
  );
  pappusMat.emissiveNode = Fn(() => {
    const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 1.45);
    return vec3(0.78, 0.92, 1.0).mul(float(0.24).add(rim.mul(0.48))).mul(pIsSilk);
  })();

  const pappusMesh = new THREE.InstancedMesh(pappusGeo, pappusMat, pappusCount);
  pappusMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pappusMesh.frustumCulled = false;
  root.add(pappusMesh);
  disposables.push(pappusGeo, pappusMat);

  const pappusBodies = Array.from({ length: pappusCount }, () => {
    const home = new THREE.Vector3((rng() * 2 - 1) * 2.45, (rng() * 2 - 1) * 1.65, -0.7 + rng() * 1.85);
    return {
      pos: home.clone(),
      home,
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4)
      ),
      angVel: new THREE.Vector3(),
      scale: 0.12 + Math.pow(rng(), 1.3) * 0.12,
      seed: rng(),
      spinRate: (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.9),
    };
  });

  // Rising prismatic & lime micro-sparks around the velvet ribbons
  const sporeCount = isMobile ? 160 : 320;
  const sporeGeo = new THREE.SphereGeometry(0.011, 6, 5);
  const sporeMat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color('#c8f4ff'),
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sporeMesh = new THREE.InstancedMesh(sporeGeo, sporeMat, sporeCount);
  sporeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sporeMesh.frustumCulled = false;
  root.add(sporeMesh);
  disposables.push(sporeGeo, sporeMat);

  const spHome = new Float32Array(sporeCount * 3);
  const spCur = new Float32Array(sporeCount * 3);
  const spV = new Float32Array(sporeCount * 3);
  const spScl = new Float32Array(sporeCount);
  const spCol = new THREE.Color();
  for (let i = 0; i < sporeCount; i++) {
    const o = i * 3;
    const rib = velvetRibbons[i % velvetRibbons.length];
    sampleVelvetRibbonSurface(rib, rng, tmpP, tmpN);
    const lift = 0.08 + rng() * 0.55;
    spHome[o] = tmpP.x + tmpN.x * lift;
    spHome[o + 1] = tmpP.y + tmpN.y * lift;
    spHome[o + 2] = tmpP.z + tmpN.z * lift;
    spCur[o] = spHome[o];
    spCur[o + 1] = spHome[o + 1];
    spCur[o + 2] = spHome[o + 2];
    spScl[i] = 0.45 + rng() * 1.1;
    spCol.set(i % 3 === 0 ? '#aaf714' : i % 3 === 1 ? '#80beff' : '#ffd0ff');
    sporeMesh.setColorAt(i, spCol);
  }
  if (sporeMesh.instanceColor) sporeMesh.instanceColor.needsUpdate = true;

  // =========================================================================
  // INTERACTION STATE & LOCAL-SPACE RAYCASTING
  // =========================================================================
  const invWorldMat = new THREE.Matrix4();
  const localRay = new THREE.Ray();
  const prevPtrLocal = new THREE.Vector3(10, 10, 10);
  const currPtrLocal = new THREE.Vector3(10, 10, 10);
  const ptrVelLocal = new THREE.Vector3();
  const hitSphere = new THREE.Sphere();
  const hitPoint = new THREE.Vector3();
  const dragPlaneLocal = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const tmpPlaneNormal = new THREE.Vector3();
  const tmpClosest = new THREE.Vector3();
  const tmpRel = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpDesiredUp = new THREE.Vector3();
  const tmpTorque = new THREE.Vector3();
  const tmpDeltaQ = new THREE.Quaternion();
  const tmpAxis = new THREE.Vector3();
  const dummyMat = new THREE.Matrix4();
  const dummyScale = new THREE.Vector3();

  let grabbedVeilIdx = -1;
  let pulseAge = 10.0;

  const updateLocalRay = (worldRay: THREE.Ray) => {
    root.updateMatrixWorld();
    invWorldMat.copy(root.matrixWorld).invert();
    localRay.copy(worldRay).applyMatrix4(invWorldMat);
  };

  const resolvePointerOnSculpture = (ray: THREE.Ray, out: THREE.Vector3) => {
    let bestT = Infinity;
    let found = false;

    for (const v of elasticVeils) {
      hitSphere.center.copy(v.center);
      hitSphere.radius = v.radius + 0.08;
      if (ray.intersectSphere(hitSphere, hitPoint)) {
        const t = hitPoint.distanceTo(ray.origin);
        if (t < bestT) {
          bestT = t;
          out.copy(hitPoint);
          found = true;
        }
      }
    }
    if (!found) {
      hitSphere.center.set(0.0, -0.1, 0.16);
      hitSphere.radius = 1.45;
      if (ray.intersectSphere(hitSphere, hitPoint)) {
        out.copy(hitPoint);
        found = true;
      }
    }
    if (!found) {
      tmpPlaneNormal.copy(ray.direction).negate().normalize();
      dragPlaneLocal.setFromNormalAndCoplanarPoint(tmpPlaneNormal, tmpClosest.set(0, 0, 0.2));
      if (!ray.intersectPlane(dragPlaneLocal, out)) out.set(0, 0, 0.2);
    }
  };

  const tryGrabBubble = (worldRay: THREE.Ray): boolean => {
    updateLocalRay(worldRay);
    let bestIdx = -1;
    let bestT = Infinity;
    let bestHit = new THREE.Vector3();

    for (let i = 0; i < elasticVeils.length; i++) {
      const b = elasticVeils[i];
      hitSphere.center.copy(b.center);
      hitSphere.radius = b.radius * 1.12;
      if (localRay.intersectSphere(hitSphere, hitPoint)) {
        const t = hitPoint.distanceTo(localRay.origin);
        if (t < bestT) {
          bestT = t;
          bestIdx = i;
          bestHit.copy(hitPoint);
        }
      }
    }

    if (bestIdx >= 0) {
      grabbedVeilIdx = bestIdx;
      const b = elasticVeils[bestIdx];
      b.grabAnchorLocal.copy(bestHit);
      b.rippleAge = 0;
      soundHooks?.onBubbleStretch?.(0.55, false);
      return true;
    }
    return false;
  };

  const releaseBubble = () => {
    if (grabbedVeilIdx >= 0) {
      const b = elasticVeils[grabbedVeilIdx];
      const mag = b.pullPos.length();
      b.pullTarget.set(0, 0, 0);
      b.wobbleAmp = Math.min(0.24, b.wobbleAmp + 0.08 + mag * 0.22);
      b.rippleAge = 0;
      soundHooks?.onBubbleStretch?.(Math.min(1, mag * 1.4), true);
      grabbedVeilIdx = -1;
    }
  };

  const triggerClick = (worldRay: THREE.Ray) => {
    updateLocalRay(worldRay);
    resolvePointerOnSculpture(localRay, currPtrLocal);

    // 1. Cobalt velvet brush shockwave
    uPulsePos.value.copy(currPtrLocal);
    pulseAge = 0;

    // 2. Domino-pop nearby prismatic dew pearls
    let poppedCount = 0;
    for (let i = 0; i < pearlCount; i++) {
      if (pState[i] !== 0) continue;
      tmpClosest.set(pCurX[i], pCurY[i], pCurZ[i]);
      const rDist = localRay.distanceToPoint(tmpClosest);
      if (rDist < 0.36 && poppedCount < 14) {
        pState[i] = 1;
        pTimer[i] = -rDist * 0.42;
        poppedCount++;
      }
    }
    if (poppedCount > 0) soundHooks?.onPop?.(0.75);

    // 3. Elastic ripple on tapped canopy or holographic glass jewels!
    for (const b of elasticVeils) {
      hitSphere.center.copy(b.center);
      hitSphere.radius = b.radius * 1.22;
      if (localRay.intersectSphere(hitSphere, hitPoint)) {
        const pushDir = hitPoint.clone().sub(b.center).normalize();
        b.pullVel.addScaledVector(pushDir, -4.4);
        b.wobbleAmp = Math.min(0.22, b.wobbleAmp + 0.15);
        b.rippleAge = 0;
        soundHooks?.onBubbleStretch?.(0.7, true);
      }
    }

    // 4. Whip nearby neon-lime tendrils + ring glass-harp chime!
    for (let i = 0; i < whipTendrils.length; i++) {
      const td = whipTendrils[i];
      if (localRay.distanceToPoint(td.restTip) < 0.85) {
        td.pitchVel += (rng() - 0.5) * 8.5;
        td.rollVel += (rng() - 0.5) * 8.5;
        soundHooks?.onOrbChime?.(i);
      }
    }
  };

  // =========================================================================
  // MAIN FRAME UPDATE LOOP
  // =========================================================================
  const update = (
    renderer: THREE.WebGPURenderer,
    useWebGPUCompute: boolean,
    time: number,
    dt: number,
    worldRay: THREE.Ray,
    pointerActive: boolean,
    isDraggingBubble: boolean
  ) => {
    const safeDt = Math.min(0.033, Math.max(0.004, dt));
    uTime.value = time;
    uDt.value = safeDt;

    updateLocalRay(worldRay);
    prevPtrLocal.copy(currPtrLocal);

    if (pointerActive) {
      resolvePointerOnSculpture(localRay, currPtrLocal);
      ptrVelLocal.subVectors(currPtrLocal, prevPtrLocal).divideScalar(safeDt);
      if (ptrVelLocal.lengthSq() > 144) ptrVelLocal.setLength(12);
    } else {
      ptrVelLocal.multiplyScalar(Math.exp(-safeDt * 8));
    }

    uPointerPrev.value.copy(prevPtrLocal);
    uPointerCurr.value.copy(currPtrLocal);
    uPointerVel.value.copy(ptrVelLocal);
    uPointerActive.value += ((pointerActive ? 1.0 : 0.0) - uPointerActive.value) * (1 - Math.exp(-safeDt * 10));

    pulseAge += safeDt;
    if (pulseAge < 1.35) {
      uPulseRadius.value = 0.08 + pulseAge * 2.4;
      uPulseStrength.value = Math.exp(-pulseAge * 3.1);
    } else {
      uPulseStrength.value = 0;
    }

    // 1. Step royal-cobalt velvet fur cushions
    if (useWebGPUCompute && furComputeNode) {
      renderer.compute(furComputeNode);
    } else {
      trailAccum += safeDt;
      if (pointerActive && trailAccum > 0.035) {
        trailAccum = 0;
        const slot = fallbackTrails[trailIdx];
        slot.pos.copy(currPtrLocal);
        slot.vel.copy(ptrVelLocal);
        slot.energy = 1.0;
        trailIdx = (trailIdx + 1) % fallbackTrails.length;
      }
      for (let t = 0; t < fallbackTrails.length; t++) {
        const slot = fallbackTrails[t];
        slot.energy *= Math.exp(-safeDt * 1.4);
        uTrailPos[t].value.copy(slot.pos);
        uTrailVel[t].value.set(slot.vel.x, slot.vel.y, slot.vel.z, slot.energy);
      }
    }

    const pointerSpeed = ptrVelLocal.length();

    // 2. Step Crumpled Iridescent Canopy & 5 Holographic Glass Jewels (STRETCH, NEVER POP!)
    for (let i = 0; i < elasticVeils.length; i++) {
      const b = elasticVeils[i];
      const isGrabbed = grabbedVeilIdx === i;

      if (isGrabbed) {
        tmpPlaneNormal.copy(localRay.direction).negate().normalize();
        dragPlaneLocal.setFromNormalAndCoplanarPoint(tmpPlaneNormal, b.grabAnchorLocal);
        if (localRay.intersectPlane(dragPlaneLocal, hitPoint)) {
          const delta = hitPoint.sub(b.grabAnchorLocal).divideScalar(b.radius);
          if (delta.length() > 1.05) delta.setLength(1.05);
          b.pullTarget.copy(delta);
          b.wobbleAmp = Math.min(0.16, 0.04 + delta.length() * 0.08);
          b.rippleAge = Math.min(b.rippleAge + safeDt * 0.5, 0.25);
        }
      } else {
        b.pullTarget.set(0, 0, 0);
      }

      if (!isGrabbed && pointerActive) {
        hitSphere.center.copy(b.center);
        hitSphere.radius = b.radius * 1.18;
        if (localRay.intersectSphere(hitSphere, hitPoint)) {
          const dirToHit = hitPoint.sub(b.center).normalize();
          b.indentPos.lerp(
            dirToHit.multiplyScalar(0.22 + Math.min(0.16, pointerSpeed * 0.035)),
            1 - Math.exp(-safeDt * 14)
          );
          b.pullVel.addScaledVector(ptrVelLocal, (0.36 / b.radius) * safeDt);
          b.wobbleAmp = Math.max(b.wobbleAmp, Math.min(0.12, 0.03 + pointerSpeed * 0.014));
          if (pointerSpeed > 1.2 && b.rippleAge > 0.28) b.rippleAge = 0;
        } else {
          b.indentPos.multiplyScalar(Math.exp(-safeDt * 7.5));
        }
      } else {
        b.indentPos.multiplyScalar(Math.exp(-safeDt * 9.0));
      }

      const springK = isGrabbed ? 140.0 : 68.0;
      const damp = isGrabbed ? 14.0 : 3.9;
      tmpRel.subVectors(b.pullTarget, b.pullPos).multiplyScalar(springK);
      b.pullVel.addScaledVector(tmpRel, safeDt);
      b.pullVel.multiplyScalar(Math.exp(-damp * safeDt));
      b.pullPos.addScaledVector(b.pullVel, safeDt);
      if (b.pullPos.lengthSq() > 1.44) b.pullPos.setLength(1.2);

      b.wobbleAmp *= Math.exp(-safeDt * 1.9);
      b.wobblePhase += safeDt * (9.5 + b.wobbleAmp * 16.0);
      b.rippleAge = Math.min(8.0, b.rippleAge + safeDt);

      b.uPull.value.copy(b.pullPos);
      b.uIndent.value.copy(b.indentPos);
      b.uWobble.value.set(b.wobbleAmp, b.wobblePhase, 0, b.rippleAge);
      b.uTension.value = Math.min(1.0, b.pullPos.length() * 1.15 + b.wobbleAmp * 2.2);
    }

    // 3. Step 11 Whipping Electric-Lime Tendrils (spring pendulum whip + chimes!)
    for (let i = 0; i < whipTendrils.length; i++) {
      const td = whipTendrils[i];
      td.chimeCooldown = Math.max(0, td.chimeCooldown - safeDt);

      if (pointerActive && !isDraggingBubble && pointerSpeed > 0.2) {
        const d = localRay.distanceToPoint(td.restTip);
        if (d < 0.65) {
          const prox = 1.0 - d / 0.65;
          td.rollVel -= ptrVelLocal.x * prox * 1.55 * safeDt * 12;
          td.pitchVel += ptrVelLocal.y * prox * 1.55 * safeDt * 12;
          if (td.chimeCooldown <= 0 && pointerSpeed > 1.6) {
            td.chimeCooldown = 0.52;
            soundHooks?.onOrbChime?.(i);
          }
        }
      }

      const breezeP = Math.sin(time * 1.25 + i * 1.6) * 0.032;
      const breezeR = Math.cos(time * 1.05 + i * 2.1) * 0.032;
      td.pitchVel += (breezeP - td.pitch) * 38.0 * safeDt;
      td.rollVel += (breezeR - td.roll) * 38.0 * safeDt;
      const damp = Math.exp(-safeDt * 3.1);
      td.pitchVel *= damp;
      td.rollVel *= damp;
      td.pitch = THREE.MathUtils.clamp(td.pitch + td.pitchVel * safeDt, -0.45, 0.45);
      td.roll = THREE.MathUtils.clamp(td.roll + td.rollVel * safeDt, -0.45, 0.45);
      td.pivot.rotation.set(td.pitch, 0, td.roll);
    }

    // 4. Step 260 Popping & Mitosis-Replicating Prismatic Dew Pearls
    let popsThisFrame = 0;
    for (let i = 0; i < pearlCount; i++) {
      let sc = pBaseR[i];
      const st = pState[i];

      if (st === 0) {
        if (pointerActive && !isDraggingBubble && pointerSpeed > 0.25 && popsThisFrame < 3) {
          tmpClosest.set(pCurX[i], pCurY[i], pCurZ[i]);
          if (localRay.distanceToPoint(tmpClosest) < pBaseR[i] * 2.4 + 0.09) {
            popPearl(i, time);
            popsThisFrame++;
          }
        }
        sc *= 1.0 + 0.05 * Math.sin(time * 2.6 + pPhase[i]);
      } else if (st === 1) {
        pTimer[i] += safeDt;
        const t = pTimer[i];
        if (t < 0) {
          sc *= 1.0 + 0.14 * Math.sin(time * 26.0 + pPhase[i]);
        } else if (t < 0.065) {
          sc *= 1.0 + 0.48 * Math.sin((t / 0.065) * Math.PI * 0.5);
        } else {
          emitPopSpray(pCurX[i], pCurY[i], pCurZ[i]);
          pState[i] = 2;
          pTimer[i] = 0.28 + rng() * 0.55;
          pParent[i] = findAliveNeighbor(i);
          sc = 0.0001;
        }
      } else if (st === 2) {
        pTimer[i] -= safeDt;
        sc = 0.0001;
        if (pTimer[i] <= 0) {
          pState[i] = 3;
          pTimer[i] = 0;
          const par = pParent[i];
          if (par >= 0 && pState[par] === 0) {
            pCurX[i] = pCurX[par];
            pCurY[i] = pCurY[par];
            pCurZ[i] = pCurZ[par];
          } else {
            pCurX[i] = pHomeX[i];
            pCurY[i] = pHomeY[i];
            pCurZ[i] = pHomeZ[i];
          }
        }
      } else {
        pTimer[i] += safeDt;
        const u = Math.min(1, pTimer[i] / 0.58);
        const easePos = 1 - Math.pow(1 - u, 3);
        const overshoot = 1.0 + 0.24 * Math.sin(u * Math.PI * 2.2) * Math.exp(-u * 3.0);
        const par = pParent[i];
        const sx = par >= 0 ? pHomeX[par] : pHomeX[i];
        const sy = par >= 0 ? pHomeY[par] : pHomeY[i];
        const sz = par >= 0 ? pHomeZ[par] : pHomeZ[i];
        pCurX[i] = THREE.MathUtils.lerp(sx, pHomeX[i], easePos);
        pCurY[i] = THREE.MathUtils.lerp(sy, pHomeY[i], easePos);
        pCurZ[i] = THREE.MathUtils.lerp(sz, pHomeZ[i], easePos);
        sc *= Math.max(0.05, Math.min(1.25, u * 1.12) * overshoot);
        if (u >= 1) {
          pState[i] = 0;
          pCurX[i] = pHomeX[i];
          pCurY[i] = pHomeY[i];
          pCurZ[i] = pHomeZ[i];
        }
      }

      writeTRS(pearlMesh.instanceMatrix.array as Float32Array, i, pCurX[i], pCurY[i], pCurZ[i], sc);
    }
    pearlMesh.instanceMatrix.needsUpdate = true;

    if (sprayActive) {
      const sprayArr = sprayMesh.instanceMatrix.array as Float32Array;
      const sprayDrag = Math.exp(-safeDt * 3.2);
      let anyAlive = false;
      for (let i = 0; i < sprayCount; i++) {
        if (spLife[i] <= 0) {
          writeTRS(sprayArr, i, 0, -99, 0, 0.0001);
        } else {
          anyAlive = true;
          spLife[i] -= safeDt;
          const o = i * 3;
          spVel[o + 1] -= 1.6 * safeDt;
          spVel[o] *= sprayDrag;
          spVel[o + 1] *= sprayDrag;
          spVel[o + 2] *= sprayDrag;
          spPos[o] += spVel[o] * safeDt;
          spPos[o + 1] += spVel[o + 1] * safeDt;
          spPos[o + 2] += spVel[o + 2] * safeDt;
          writeTRS(sprayArr, i, spPos[o], spPos[o + 1], spPos[o + 2], Math.max(0.0001, spLife[i] * 1.85));
        }
      }
      sprayMesh.instanceMatrix.needsUpdate = true;
      sprayActive = anyAlive;
    }

    // 5. Step 42 Drifting Silky Pappus Parachutes
    for (let i = 0; i < pappusCount; i++) {
      const p = pappusBodies[i];
      const fx = Math.sin(time * 0.42 + p.pos.y * 1.2 + p.seed * 6.28) * 0.13 + 0.04;
      const fy = Math.cos(time * 0.35 + p.pos.x * 1.1 + p.seed * 9.4) * 0.09;
      const fz = Math.sin(time * 0.3 + p.pos.z * 1.1 + p.seed * 4.1) * 0.07;

      const hx = p.home.x + Math.sin(time * 0.22 + p.seed * 19.3) * 0.38;
      const hy = p.home.y + Math.cos(time * 0.17 + p.seed * 11.7) * 0.26;
      const hz = p.home.z + Math.sin(time * 0.15 + p.seed * 7.9) * 0.18;

      p.vel.x += ((fx - p.vel.x) * 2.1 + (hx - p.pos.x) * 0.42) * safeDt;
      p.vel.y += ((fy - p.vel.y) * 2.1 + (hy - p.pos.y) * 0.42) * safeDt;
      p.vel.z += ((fz - p.vel.z) * 2.1 + (hz - p.pos.z) * 0.42) * safeDt;

      if (pointerActive) {
        tmpRel.subVectors(p.pos, currPtrLocal);
        const dist = Math.max(0.08, tmpRel.length());
        if (dist < 1.15) {
          const w = Math.pow(1 - dist / 1.15, 2);
          tmpRel.divideScalar(dist);
          p.vel.addScaledVector(tmpRel, w * (1.8 + pointerSpeed * 0.45) * safeDt * 6.5);
          p.vel.addScaledVector(ptrVelLocal, w * 0.55 * safeDt * 6.0);
          p.angVel.x += tmpRel.z * w * 4.0 * safeDt;
          p.angVel.z -= tmpRel.x * w * 4.0 * safeDt;
        }
      }

      if (p.vel.lengthSq() > 16) p.vel.setLength(4);
      p.pos.addScaledVector(p.vel, safeDt);

      tmpUp.set(0, 1, 0).applyQuaternion(p.quat);
      tmpDesiredUp.set(-p.vel.x * 0.35, 1.0, -p.vel.z * 0.35).normalize();
      tmpTorque.crossVectors(tmpUp, tmpDesiredUp).multiplyScalar(7.5);
      p.angVel.addScaledVector(tmpTorque, safeDt);
      p.angVel.lerp(tmpUp.multiplyScalar(p.spinRate), 1 - Math.exp(-safeDt * 2.4));

      const angLen = p.angVel.length();
      if (angLen > 1e-4) {
        tmpAxis.copy(p.angVel).divideScalar(angLen);
        tmpDeltaQ.setFromAxisAngle(tmpAxis, Math.min(angLen, 10) * safeDt);
        p.quat.premultiply(tmpDeltaQ).normalize();
      }

      dummyScale.setScalar(p.scale);
      dummyMat.compose(p.pos, p.quat, dummyScale);
      pappusMesh.setMatrixAt(i, dummyMat);
    }
    pappusMesh.instanceMatrix.needsUpdate = true;

    // 6. Step Rising Prismatic & Lime Micro-Sparks (hoisted damping + direct TRS instanceMatrix write)
    const sporeArr = sporeMesh.instanceMatrix.array as Float32Array;
    const sporeDmp = Math.exp(-safeDt * 2.2);
    for (let i = 0; i < sporeCount; i++) {
      const o = i * 3;
      const sx = spCur[o];
      const sy = spCur[o + 1];
      const sz = spCur[o + 2];
      let vx = spV[o];
      let vy = spV[o + 1];
      let vz = spV[o + 2];

      vx += (spHome[o] - sx) * 0.55 * safeDt + Math.sin(time * 0.9 + i) * 0.08 * safeDt;
      vy += (spHome[o + 1] - sy) * 0.55 * safeDt + Math.cos(time * 0.7 + i * 1.3) * 0.08 * safeDt;
      vz += (spHome[o + 2] - sz) * 0.55 * safeDt;

      if (pointerActive) {
        const dx = sx - currPtrLocal.x;
        const dy = sy - currPtrLocal.y;
        const dz = sz - currPtrLocal.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.85) {
          const w = 1 - Math.sqrt(d2) / 0.92;
          vx += (dx * 2.6 + ptrVelLocal.x * 0.45) * w * safeDt * 4;
          vy += (dy * 2.6 + 1.4 + ptrVelLocal.y * 0.45) * w * safeDt * 4;
          vz += (dz * 2.6 + ptrVelLocal.z * 0.45) * w * safeDt * 4;
        }
      }

      vx *= sporeDmp;
      vy *= sporeDmp;
      vz *= sporeDmp;
      spV[o] = vx;
      spV[o + 1] = vy;
      spV[o + 2] = vz;
      const nx = sx + vx * safeDt;
      const ny = sy + vy * safeDt;
      const nz = sz + vz * safeDt;
      spCur[o] = nx;
      spCur[o + 1] = ny;
      spCur[o + 2] = nz;

      const twinkle = 0.65 + 0.35 * Math.sin(time * 3.1 + i * 2.1);
      writeTRS(sporeArr, i, nx, ny, nz, spScl[i] * twinkle);
    }
    sporeMesh.instanceMatrix.needsUpdate = true;
    uOverclock.value += (targetOverclock - uOverclock.value) * (1 - Math.exp(-safeDt * 4.0));
  };

  const setQuality = (overclock: boolean) => {
    targetOverclock = overclock ? 1.0 : 0.0;
    const targetFur = overclock ? furCount : Math.round(furCount * 0.42);
    if (webgpuFurMesh) {
      webgpuFurMesh.count = targetFur;
    } else if (fallbackFurGeo) {
      fallbackFurGeo.instanceCount = targetFur;
    }
  };

  return {
    root,
    elementCount: furCount + pearlCount + pappusCount + sporeCount + whipTendrils.length + elasticVeils.length,
    disposables,
    setQuality,
    tryGrabBubble,
    releaseBubble,
    triggerClick,
    update,
  };
}
