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
  fract,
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
import { curlFlow } from './tslCore';

export interface BioSculptureSoundHooks {
  onPop?: (pitchNorm: number) => void;
  onBubbleStretch?: (intensity: number, isRelease: boolean) => void;
  onOrbChime?: (orbIndex: number) => void;
}

export interface BioSculptureHandle {
  root: THREE.Group;
  elementCount: number;
  disposables: Array<{ dispose: () => void }>;
  setQuality?: (overclock: boolean) => void;
  tryGrabBubble: (worldRay: THREE.Ray) => boolean;
  releaseBubble: () => void;
  triggerClick: (worldRay: THREE.Ray) => void;
  update: (
    renderer: THREE.WebGPURenderer,
    isWebGPU: boolean,
    time: number,
    dt: number,
    worldRay: THREE.Ray,
    pointerActive: boolean,
    isDraggingBubble: boolean
  ) => void;
}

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
 * Build a gnarled bark branch tube along a CatmullRomCurve3 with organic radius taper,
 * longitudinal bark ridges, knots, and smooth caps.
 */
function buildGnarledBranchGeometry(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  lengthSegs: number,
  radialSegs: number,
  seed: number,
  hollowTip = false
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(lengthSegs, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const u = i / lengthSegs;
    curve.getPointAt(u, pt);
    nVec.copy(frames.normals[i]);
    bVec.copy(frames.binormals[i]);

    // Taper with subtle organic knots & slight end flare if hollow stump
    let baseR = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(u, 0.85));
    baseR += 0.022 * Math.sin(u * 13.0 + seed) * Math.sin(u * Math.PI);
    baseR += 0.018 * Math.exp(-Math.pow((u - 0.38) * 9.0, 2));
    baseR += 0.016 * Math.exp(-Math.pow((u - 0.72) * 11.0, 2));
    if (hollowTip && u > 0.86) {
      baseR *= 1.0 + 0.16 * ((u - 0.86) / 0.14);
    }

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);

      const ridge =
        0.013 * Math.sin(theta * 7.0 + u * 8.0 + seed) +
        0.008 * Math.cos(theta * 13.0 - u * 15.0 + seed * 1.7) +
        0.005 * Math.sin(theta * 21.0 + u * 23.0);

      // Splintered rim profile at broken stump tip
      let endJagged = 0;
      if (hollowTip && u > 0.92) {
        endJagged = 0.032 * Math.sin(theta * 4.0 + seed) * ((u - 0.92) / 0.08);
      }

      const r = Math.max(0.012, baseR + ridge);
      const vx = pt.x + (nVec.x * ca + bVec.x * sa) * r + frames.tangents[i].x * endJagged;
      const vy = pt.y + (nVec.y * ca + bVec.y * sa) * r + frames.tangents[i].y * endJagged;
      const vz = pt.z + (nVec.z * ca + bVec.z * sa) * r + frames.tangents[i].z * endJagged;

      positions.push(vx, vy, vz);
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

  // Cap both ends (or recess hollow tip inward for mossy broken stump)
  const addCap = (ringStart: number, centerPos: THREE.Vector3, flip: boolean) => {
    const centerIdx = positions.length / 3;
    positions.push(centerPos.x, centerPos.y, centerPos.z);
    uvs.push(flip ? 0 : 1, 0.5);
    for (let j = 0; j < radialSegs; j++) {
      const a = ringStart + j;
      const b = ringStart + j + 1;
      if (flip) {
        indices.push(centerIdx, b, a);
      } else {
        indices.push(centerIdx, a, b);
      }
    }
  };

  addCap(0, curve.getPointAt(0), true);
  const tipPos = curve.getPointAt(1);
  if (hollowTip) {
    const tipTan = frames.tangents[lengthSegs];
    tipPos.addScaledVector(tipTan, -0.09);
  }
  addCap(lengthSegs * stride, tipPos, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded beveled cube geometry (superellipsoid power ~4.6) for the two plush velvet moss cubes.
 */
function buildRoundedCubeGeometry(
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  segs = 26
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segs, segs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = 0.44; // superellipsoid exponent -> lush chamfered pillowy cube!
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const sx = Math.sign(x) * Math.pow(Math.abs(x), p) * sizeX * 0.5;
    const sy = Math.sign(y) * Math.pow(Math.abs(y), p) * sizeY * 0.5;
    const sz = Math.sign(z) * Math.pow(Math.abs(z), p) * sizeZ * 0.5;
    pos.setXYZ(i, sx, sy, sz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sample a point & outward unit normal uniformly across all 6 faces of a rounded cube
 * (or uniformly on an ellipsoidal pillow) so velvet fur has zero bald patches on flat faces.
 */
function sampleFurryHostSurface(
  host: FurryHostDef,
  rng: () => number,
  outPos: THREE.Vector3,
  outNorm: THREE.Vector3
) {
  let lx: number;
  let ly: number;
  let lz: number;
  let nx: number;
  let ny: number;
  let nz: number;

  if (host.shape === 'cube') {
    // Pick one of 6 faces uniformly, then round edges onto a smooth beveled cube (corner radius ~0.24)
    const face = Math.floor(rng() * 6);
    const u = rng() * 2 - 1;
    const v = rng() * 2 - 1;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    if (face === 0) {
      cx = 1;
      cy = u;
      cz = v;
    } else if (face === 1) {
      cx = -1;
      cy = u;
      cz = v;
    } else if (face === 2) {
      cx = u;
      cy = 1;
      cz = v;
    } else if (face === 3) {
      cx = u;
      cy = -1;
      cz = v;
    } else if (face === 4) {
      cx = u;
      cy = v;
      cz = 1;
    } else {
      cx = u;
      cy = v;
      cz = -1;
    }
    // Rounded-box projection: clamp inner core box [-inner, inner] and push outward by bevel radius
    const bevel = 0.24;
    const inner = 1.0 - bevel;
    const ix = THREE.MathUtils.clamp(cx, -inner, inner);
    const iy = THREE.MathUtils.clamp(cy, -inner, inner);
    const iz = THREE.MathUtils.clamp(cz, -inner, inner);
    const dx = cx - ix;
    const dy = cy - iy;
    const dz = cz - iz;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    nx = dx / dLen;
    ny = dy / dLen;
    nz = dz / dLen;
    lx = (ix + nx * bevel) * host.halfSize.x;
    ly = (iy + ny * bevel) * host.halfSize.y;
    lz = (iz + nz * bevel) * host.halfSize.z;
  } else {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dx = s * Math.cos(phi);
    const dy = u;
    const dz = s * Math.sin(phi);
    lx = dx * host.halfSize.x;
    ly = dy * host.halfSize.y;
    lz = dz * host.halfSize.z;
    nx = dx / host.halfSize.x;
    ny = dy / host.halfSize.y;
    nz = dz / host.halfSize.z;
  }

  outPos.set(lx, ly, lz).applyQuaternion(host.quat).add(host.center);
  outNorm.set(nx, ny, nz).normalize().applyQuaternion(host.quat).normalize();
}

/**
 * 3D star-rosette moss/velvet gametophyte shoot directly adapted from low-cortisol/moss.js:
 * 3 arched botanical leaflets at 120° around local +Y axis (15 triangles per shoot).
 */
function buildMossTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const blades = 3;
  let vOffset = 0;

  for (let b = 0; b < blades; b++) {
    const angle = (b / blades) * Math.PI * 2 + 0.35;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const px = -sa;
    const pz = ca;

    const rings = [
      { y: 0.0, reach: 0.02, halfW: 0.145, uvY: 0.0 },
      { y: 0.38, reach: 0.1, halfW: 0.175, uvY: 0.38 },
      { y: 0.74, reach: 0.22, halfW: 0.115, uvY: 0.74 },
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

    positions.push(ca * 0.32, 1.0, sa * 0.32);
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
 * 3D botanical dandelion pappus parachute directly adapted from low-cortisol/dandelion.js:
 * tapered seed + slender rostrum stem + 28 silky radiating crown filaments.
 */
function buildDandelionPappusGeometry(): THREE.BufferGeometry {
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
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        positions.push(ca * ring.r, ring.y, sa * ring.r);
        normals.push(ca, ring.ny, sa);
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
      { y: -0.42, r: 0.004, ny: -0.9, uvY: 0.0 },
      { y: -0.35, r: 0.024, ny: -0.2, uvY: 0.1 },
      { y: -0.26, r: 0.026, ny: 0.15, uvY: 0.2 },
      { y: -0.2, r: 0.011, ny: 0.5, uvY: 0.26 },
    ],
    5,
    0.08
  );

  addRevolved(
    [
      { y: -0.2, r: 0.009, ny: 0, uvY: 0.28 },
      { y: -0.04, r: 0.007, ny: 0, uvY: 0.42 },
      { y: 0.1, r: 0.0085, ny: 0, uvY: 0.54 },
    ],
    4,
    0.42
  );

  const hubY = 0.11;
  const addFilament = (
    azimuth: number,
    maxR: number,
    riseY: number,
    sag: number,
    halfWBase: number,
    halfWTip: number,
    twistRad: number
  ) => {
    const ca = Math.cos(azimuth);
    const sa = Math.sin(azimuth);
    const tanX = -sa;
    const tanZ = ca;
    const segs = 3;
    const base = vOffset;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const rad = 0.014 + maxR * t;
      const y = hubY + riseY * Math.pow(t, 0.82) + sag * t * (1 - t);
      const cx = ca * rad;
      const cz = sa * rad;
      const w = halfWBase * (1 - t) + halfWTip * t;
      const tw = twistRad + t * 0.9;
      const wx = tanX * Math.cos(tw);
      const wy = Math.sin(tw);
      const wz = tanZ * Math.cos(tw);
      const nx = ca * 0.55 + tanX * 0.25;
      const ny = 0.78;
      const nz = sa * 0.55 + tanZ * 0.25;
      positions.push(cx - wx * w, y - wy * w, cz - wz * w);
      normals.push(nx, ny, nz);
      uvs.push(0.92, 0.58 + 0.42 * t);
      positions.push(cx + wx * w, y + wy * w, cz + wz * w);
      normals.push(nx, ny, nz);
      uvs.push(0.96, 0.58 + 0.42 * t);
    }
    for (let i = 0; i < segs; i++) {
      const r0 = base + i * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
    vOffset += (segs + 1) * 2;
  };

  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (i % 2) * 0.04;
    addFilament(
      a,
      0.38 + 0.05 * Math.sin(i * 3.7),
      0.22 + 0.04 * Math.cos(i * 2.9),
      -0.05,
      0.009,
      0.0035,
      i * 0.7
    );
  }
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    addFilament(
      a,
      0.23 + 0.04 * Math.cos(i * 4.1),
      0.33 + 0.04 * Math.sin(i * 2.3),
      0.03,
      0.008,
      0.003,
      i * 1.1 + 0.5
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Sculpted liquid-mercury droplet spike: flared glossy liquid base tapering to a beading sphere tip.
 */
function buildMercurySpikeGeometry(): THREE.BufferGeometry {
  const rings = [
    { y: 0.0, r: 0.085 },
    { y: 0.08, r: 0.048 },
    { y: 0.24, r: 0.025 },
    { y: 0.55, r: 0.015 },
    { y: 0.78, r: 0.012 },
    { y: 0.88, r: 0.028 },
    { y: 0.96, r: 0.032 },
    { y: 1.0, r: 0.003 },
  ];
  const sides = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rings.length; i++) {
    const { y, r } = rings[i];
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push(s / sides, y);
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < rings.length - 1; i++) {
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
 * Branched airy silver-green reindeer lichen clump (crowns the broken left branch & lower moss cushion).
 */
function buildReindeerLichenGeometry(
  origin: THREE.Vector3,
  upAxis: THREE.Vector3,
  radius: number,
  seed: number
): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const up = upAxis.clone().normalize();
  const ref = Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(ref, up).normalize();
  const fwd = new THREE.Vector3().crossVectors(up, right).normalize();

  const addTwig = (start: THREE.Vector3, dir: THREE.Vector3, len: number, width: number, depth: number) => {
    const end = start.clone().addScaledVector(dir, len);
    const mid = start
      .clone()
      .lerp(end, 0.5)
      .addScaledVector(right, (rng() - 0.5) * len * 0.25)
      .addScaledVector(fwd, (rng() - 0.5) * len * 0.25);

    const perp = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1));
    if (perp.lengthSq() < 1e-4) perp.set(1, 0, 0);
    perp.normalize();
    const perp2 = new THREE.Vector3().crossVectors(dir, perp).normalize();

    const addRibbon = (axis: THREE.Vector3) => {
      const base = vOffset;
      const w0 = width;
      const w1 = width * 0.72;
      const w2 = width * 0.35;
      positions.push(
        start.x - axis.x * w0,
        start.y - axis.y * w0,
        start.z - axis.z * w0,
        start.x + axis.x * w0,
        start.y + axis.y * w0,
        start.z + axis.z * w0,
        mid.x - axis.x * w1,
        mid.y - axis.y * w1,
        mid.z - axis.z * w1,
        mid.x + axis.x * w1,
        mid.y + axis.y * w1,
        mid.z + axis.z * w1,
        end.x - axis.x * w2,
        end.y - axis.y * w2,
        end.z - axis.z * w2,
        end.x + axis.x * w2,
        end.y + axis.y * w2,
        end.z + axis.z * w2
      );
      uvs.push(0, 0, 1, 0, 0, 0.5, 1, 0.5, 0, 1, 1, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      indices.push(base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
      vOffset += 6;
    };

    addRibbon(perp);
    addRibbon(perp2);

    if (depth > 0) {
      const branches = depth === 2 ? 2 : rng() < 0.75 ? 2 : 1;
      for (let b = 0; b < branches; b++) {
        const nextDir = dir
          .clone()
          .addScaledVector(right, (rng() - 0.5) * 1.1)
          .addScaledVector(fwd, (rng() - 0.5) * 1.1)
          .addScaledVector(up, 0.28 + rng() * 0.35)
          .normalize();
        addTwig(end, nextDir, len * (0.64 + rng() * 0.24), width * 0.72, depth - 1);
      }
    }
  };

  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const rad = rng() * radius * 0.85;
    const start = origin
      .clone()
      .addScaledVector(right, Math.cos(ang) * rad)
      .addScaledVector(fwd, Math.sin(ang) * rad);
    const dir = up
      .clone()
      .addScaledVector(right, Math.cos(ang) * (0.45 + rng() * 0.65))
      .addScaledVector(fwd, Math.sin(ang) * (0.45 + rng() * 0.65))
      .normalize();
    addTwig(start, dir, radius * (0.55 + rng() * 0.48), 0.006, 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface FurryHostDef {
  id: string;
  shape: 'cube' | 'pillow';
  center: THREE.Vector3;
  halfSize: THREE.Vector3;
  quat: THREE.Quaternion;
  species: 0 | 1; // 0 = lush lime/emerald moss, 1 = deep ocean teal velvet
  weight: number;
}

const _uVec3 = () => uniform(new THREE.Vector3());
const _uVec4 = () => uniform(new THREE.Vector4());
const _uFloat = () => uniform(0);
type Vec3Uniform = ReturnType<typeof _uVec3>;
type Vec4Uniform = ReturnType<typeof _uVec4>;
type FloatUniform = ReturnType<typeof _uFloat>;

interface HeroBubbleState {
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
  grabDepthZ: number;
}

interface LollipopOrbState {
  pivot: THREE.Group;
  anchor: THREE.Vector3;
  restTip: THREE.Vector3;
  radius: number;
  pitch: number;
  roll: number;
  pitchVel: number;
  rollVel: number;
  chimeCooldown: number;
}

/**
 * Ventures Hero World — "Symbiotic Flora"
 * Faithful interactive WebGPU + Three.js r187 + TSL recreation of the bio-botanical sculpture:
 *   1. Gnarled weathered bark branch armature with procedural TSL micro-grain + lichen tufts
 *   2. 28k GPU-simulated furry moss cubes & teal velvet cushions (low-cortisol Hooke spring brush physics)
 *   3. 520 glossy pink pearl micro-bubbles that POP with spray bursts & replicate via mitosis!
 *   4. 6 large translucent rainbow thin-film soap/jelly bubbles that STRETCH, dimple & wobble (never pop!)
 *   5. 7 glossy marbled-glass lollipop stamen orbs on spring-pendulum stalks
 *   6. Liquid-chrome mercury spikes, splash claws & micro-beads with subtle ferrofluid attraction
 *   7. Drifting 3D dandelion pappus parachutes & bioluminescent spores (low-cortisol dipole wake physics)
 */
export async function createBioSculptureWorld(
  isMobile: boolean,
  isWebGPU: boolean,
  soundHooks?: BioSculptureSoundHooks,
  onProgress?: WorldBuildProgressCallback,
  isCancelled?: () => boolean
): Promise<BioSculptureHandle> {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = makeRng(0x51a07b29);
  const maybeYield = createSliceYielder(5);

  // Local shared TSL uniforms updated each frame in root's local space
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
  // 1. GNARLED WEATHERED BARK BRANCH ARMATURE (4 organic interwoven limbs)
  // =========================================================================
  const barkMat = new THREE.MeshStandardNodeMaterial({ metalness: 0.04 });
  {
    const p = positionWorld;
    const grainCoord = vec3(p.x.mul(5.8), p.y.mul(8.6), p.z.mul(8.6));
    const macroBark = mx_fractal_noise_float(grainCoord, 4, 2.25, 0.56).toVar();
    const microBark = mx_fractal_noise_float(p.mul(22.0), 3, 2.1, 0.54).toVar();
    const mossPatch = mx_fractal_noise_float(p.mul(2.4).add(vec3(1.8, -0.5, 0.9)), 3, 2.0, 0.5).toVar();

    // Procedural bump perturbation so raking studio key lights carve crisp bark fissures
    const eps = float(0.011);
    const h0 = mx_noise_float(grainCoord);
    const hx = mx_noise_float(grainCoord.add(vec3(eps.mul(5.8), 0, 0)));
    const hy = mx_noise_float(grainCoord.add(vec3(0, eps.mul(8.6), 0)));
    const hz = mx_noise_float(grainCoord.add(vec3(0, 0, eps.mul(8.6))));
    const bumpGrad = vec3(hx.sub(h0), hy.sub(h0), hz.sub(h0)).mul(0.9);
    const perturbedWorldNormal = normalize(normalWorldGeometry.sub(bumpGrad));
    barkMat.normalNode = perturbedWorldNormal.transformDirection(cameraViewMatrix);

    barkMat.colorNode = Fn(() => {
      const crevice = smoothstep(-0.35, 0.44, macroBark);
      // Warm weathered gray-brown + reddish russet upper limb tones matching the photo
      const darkBark = vec3(0.045, 0.028, 0.02);
      const warmWood = mix(
        vec3(0.24, 0.16, 0.11),
        vec3(0.32, 0.14, 0.075),
        smoothstep(-0.2, 0.65, positionLocal.y.sub(positionLocal.x.mul(0.45)))
      );
      const paleLichen = vec3(0.36, 0.34, 0.28);
      const wood = mix(darkBark, warmWood, crevice).mul(microBark.mul(0.28).add(0.9));
      const lichenMask = smoothstep(0.38, 0.72, macroBark.add(microBark.mul(0.3))).mul(0.42);
      const withLichen = mix(wood, paleLichen, lichenMask);

      const mossMask = smoothstep(0.16, 0.56, mossPatch).mul(saturate(normalWorldGeometry.y.mul(0.5).add(0.45)));
      const mossCoat = vec3(0.08, 0.19, 0.035);
      return vec4(mix(withLichen, mossCoat, mossMask.mul(0.62)), 1.0);
    })();

    barkMat.roughnessNode = mix(float(0.88), float(0.58), smoothstep(-0.15, 0.45, mossPatch)).clamp(0.48, 0.94);
    disposables.push(barkMat);
  }

  const branchSpecs: Array<{
    pts: THREE.Vector3[];
    r0: number;
    r1: number;
    hollow?: boolean;
  }> = [
    // Lower sweeping gnarled main limb (bottom-left -> bottom-right)
    {
      pts: [
        new THREE.Vector3(-1.95, -1.32, 0.02),
        new THREE.Vector3(-1.05, -0.96, 0.16),
        new THREE.Vector3(-0.12, -0.78, 0.26),
        new THREE.Vector3(0.95, -0.94, 0.14),
        new THREE.Vector3(1.88, -0.88, 0.08),
        new THREE.Vector3(2.38, -1.04, -0.04),
      ],
      r0: 0.16,
      r1: 0.21,
    },
    // Mid-left horizontal gnarled twig sweeping into the center fork & right cradle
    {
      pts: [
        new THREE.Vector3(-2.12, -0.18, 0.22),
        new THREE.Vector3(-1.42, -0.26, 0.16),
        new THREE.Vector3(-0.75, -0.24, 0.12),
        new THREE.Vector3(0.18, -0.32, 0.04),
        new THREE.Vector3(0.95, -0.68, 0.06),
        new THREE.Vector3(1.52, -0.9, 0.08),
      ],
      r0: 0.075,
      r1: 0.115,
    },
    // Upper-left russet forked broken stump (crowned with feathery lichen!)
    {
      pts: [
        new THREE.Vector3(-0.88, -0.22, 0.12),
        new THREE.Vector3(-1.14, 0.12, 0.14),
        new THREE.Vector3(-1.42, 0.46, 0.18),
        new THREE.Vector3(-1.68, 0.78, 0.22),
      ],
      r0: 0.125,
      r1: 0.105,
      hollow: true,
    },
    // Upper-right diagonal climbing branch cradling the giant bubble & upper-right moss cube
    {
      pts: [
        new THREE.Vector3(0.04, -0.22, 0.04),
        new THREE.Vector3(0.45, 0.26, -0.02),
        new THREE.Vector3(0.96, 0.78, -0.08),
        new THREE.Vector3(1.48, 1.38, -0.18),
      ],
      r0: 0.11,
      r1: 0.065,
    },
    // Short upper-right side spur peeking out beside the upper moss cube
    {
      pts: [
        new THREE.Vector3(0.92, 0.74, -0.08),
        new THREE.Vector3(1.36, 0.88, -0.06),
        new THREE.Vector3(1.74, 1.06, -0.04),
      ],
      r0: 0.075,
      r1: 0.055,
    },
  ];

  for (let i = 0; i < branchSpecs.length; i++) {
    const spec = branchSpecs[i];
    const geo = buildGnarledBranchGeometry(
      spec.pts,
      spec.r0,
      spec.r1,
      isMobile ? 28 : 44,
      isMobile ? 14 : 20,
      i * 3.17 + 1.1,
      Boolean(spec.hollow)
    );
    const mesh = new THREE.Mesh(geo, barkMat);
    root.add(mesh);
    disposables.push(geo);
  }

  // =========================================================================
  // 2. FURRY VELVET MOSS CUBES & TEAL CUSHIONS (low-cortisol GPU/TSL Fur!)
  // =========================================================================
  const furryHosts: FurryHostDef[] = [
    // Upper-right vibrant green velvet moss cube
    {
      id: 'moss-cube-top',
      shape: 'cube',
      center: new THREE.Vector3(0.96, 0.92, 0.08),
      halfSize: new THREE.Vector3(0.39, 0.39, 0.37),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, -0.36, 0.18)),
      species: 0,
      weight: 0.29,
    },
    // Lower-right rich emerald moss cube
    {
      id: 'moss-cube-bottom',
      shape: 'cube',
      center: new THREE.Vector3(1.04, -0.44, 0.34),
      halfSize: new THREE.Vector3(0.37, 0.35, 0.35),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.24, -0.07)),
      species: 0,
      weight: 0.27,
    },
    // Lower-center lush green moss cushion under the main branch
    {
      id: 'moss-pillow-low',
      shape: 'pillow',
      center: new THREE.Vector3(-0.48, -1.04, 0.12),
      halfSize: new THREE.Vector3(0.45, 0.38, 0.34),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, 0.1, 0.12)),
      species: 0,
      weight: 0.17,
    },
    // Upper-left deep teal-blue velvet cushion on the russet fork
    {
      id: 'teal-dome-left',
      shape: 'pillow',
      center: new THREE.Vector3(-0.98, 0.34, 0.08),
      halfSize: new THREE.Vector3(0.28, 0.33, 0.25),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.15, 0.52)),
      species: 1,
      weight: 0.11,
    },
    // Center teal velvet dome tucked behind/between the two pink clusters
    {
      id: 'teal-dome-center',
      shape: 'pillow',
      center: new THREE.Vector3(-0.04, -0.06, -0.04),
      halfSize: new THREE.Vector3(0.25, 0.19, 0.22),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.1)),
      species: 1,
      weight: 0.08,
    },
    // Lower-left teal velvet cushion nestled under the left pink cluster
    {
      id: 'teal-dome-low',
      shape: 'pillow',
      center: new THREE.Vector3(-0.46, -0.48, 0.26),
      halfSize: new THREE.Vector3(0.22, 0.22, 0.22),
      quat: new THREE.Quaternion(),
      species: 1,
      weight: 0.08,
    },
  ];

  // Solid velvet undercoat cores so parting fur reveals lush velvety moss depth, never dark gaps
  const greenCoreMat = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color('#27540d'),
    roughness: 0.92,
    metalness: 0.0,
  });
  const tealCoreMat = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color('#134f5c'),
    roughness: 0.9,
    metalness: 0.0,
  });
  disposables.push(greenCoreMat, tealCoreMat);

  for (const h of furryHosts) {
    const geo =
      h.shape === 'cube'
        ? buildRoundedCubeGeometry(h.halfSize.x * 1.98, h.halfSize.y * 1.98, h.halfSize.z * 1.98, 24)
        : new THREE.SphereGeometry(1, 22, 18);
    if (h.shape === 'pillow') {
      geo.scale(h.halfSize.x * 0.98, h.halfSize.y * 0.98, h.halfSize.z * 0.98);
    }
    const mesh = new THREE.Mesh(geo, h.species === 0 ? greenCoreMat : tealCoreMat);
    mesh.position.copy(h.center);
    mesh.quaternion.copy(h.quat);
    root.add(mesh);
    disposables.push(geo);
  }

  // Seed 36,000 (desktop) / 14,000 (mobile) max 3D moss & velvet fur fronds (Ghost default renders 42%, Overclock unlocks 100% + bloom resonance!)
  const furCount = isMobile ? 14000 : 36000;
  const furHomeArr = new Float32Array(furCount * 4); // xyz = root anchor, w = rest height
  const furNormArr = new Float32Array(furCount * 4); // xyz = unit growth normal, w = tint (0..0.48 green, 0.52..1.0 teal)
  const furDataArr = new Float32Array(furCount * 4); // x = width, y = stiffness, z = seed, w = twist

  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  // Build cumulative host sampling weights
  const cumWeights: number[] = [];
  let accW = 0;
  for (const h of furryHosts) {
    accW += h.weight;
    cumWeights.push(accW);
  }

  for (let i = 0; i < furCount; i++) {
    const o = i * 4;
    const pick = rng() * accW;
    let host = furryHosts[0];
    for (let k = 0; k < furryHosts.length; k++) {
      if (pick <= cumWeights[k]) {
        host = furryHosts[k];
        break;
      }
    }

    sampleFurryHostSurface(host, rng, tmpP, tmpN);

    // Slight organic velvet splay away from rigid normal
    tmpN.x += (rng() - 0.5) * 0.3;
    tmpN.y += (rng() - 0.5) * 0.3 + 0.08;
    tmpN.z += (rng() - 0.5) * 0.25;
    tmpN.normalize();

    const isTeal = host.species === 1;
    const height = isTeal ? 0.036 + rng() * 0.028 : 0.044 + rng() * 0.038;
    const width = isTeal ? 0.034 + rng() * 0.024 : 0.042 + rng() * 0.032;
    const stiffness = isTeal ? 1.15 + rng() * 0.45 : 0.92 + rng() * 0.45;

    furHomeArr[o] = tmpP.x - tmpN.x * 0.012;
    furHomeArr[o + 1] = tmpP.y - tmpN.y * 0.012;
    furHomeArr[o + 2] = tmpP.z - tmpN.z * 0.012;
    furHomeArr[o + 3] = height;

    furNormArr[o] = tmpN.x;
    furNormArr[o + 1] = tmpN.y;
    furNormArr[o + 2] = tmpN.z;
    furNormArr[o + 3] = isTeal ? 0.55 + rng() * 0.45 : rng() * 0.45;

    furDataArr[o] = width;
    furDataArr[o + 1] = stiffness;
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

  const tuftGeo = buildMossTuftGeometry();
  disposables.push(tuftGeo);

  let furComputeNode: THREE.ComputeNode | null = null;
  let furMesh: THREE.Mesh;
  let fallbackInstGeo: THREE.InstancedBufferGeometry | null = null;

  // WebGL2 fallback trail ring uniforms (6 lingering brush points when compute shaders aren't available)
  const fallbackTrails = Array.from({ length: 6 }, () => ({
    pos: new THREE.Vector3(10, 10, 10),
    vel: new THREE.Vector3(0, 0, 0),
    energy: 0,
  }));
  const uTrailPos = fallbackTrails.map(() => uniform(new THREE.Vector3(10, 10, 10)));
  const uTrailVel = fallbackTrails.map(() => uniform(new THREE.Vector4(0, 0, 0, 0))); // xyz=vel, w=energy
  let trailCursorIdx = 0;
  let trailAccum = 0;

  if (isWebGPU) {
    // True low-cortisol WebGPU storage-buffer compute simulation!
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
      const k = D.y.mul(46.0);
      const seed = D.z;

      const tipPos = anchor.add(restN.mul(height)).add(offset).toVar();

      // Gentle ambient botanical micro-breeze
      const breeze = curlFlow(
        tipPos.mul(1.25).add(vec3(uTime.mul(0.32), uTime.mul(0.2), uTime.mul(-0.25)))
      ).mul(0.24);
      const acc = breeze.mul(3.5).toVar();

      // Hooke elastic spring pulling bent velvet shoot back to rest pose
      acc.subAssign(offset.mul(k));

      // Swept-segment continuous brush interaction [uPointerPrev -> uPointerCurr]
      const sweep = uPointerCurr.sub(uPointerPrev);
      const sweepLenSq = max(dot(sweep, sweep), float(1e-6));
      const along = dot(tipPos.sub(uPointerPrev), sweep).div(sweepLenSq).clamp(0.0, 1.0);
      const closest = uPointerPrev.add(sweep.mul(along)).toVar();

      const rel = tipPos.sub(closest).toVar();
      const dist = max(length(rel), float(1e-4)).toVar();
      const n2 = rel.div(dist).toVar();

      const reachR = float(0.68);
      const proximity = smoothstep(reachR, float(0.04), dist).mul(uPointerActive).toVar();
      const cursorSpeed = length(uPointerVel).toVar();

      If(proximity.greaterThan(0.001), () => {
        const radialPush = n2.mul(14.5).mul(float(0.6).add(min(cursorSpeed.mul(0.22), float(1.4))));
        const sweepDrag = uPointerVel.mul(5.8);
        const swirl = cross(restN, n2).mul(5.5).mul(float(0.35).add(min(cursorSpeed.mul(0.2), float(1.2))));
        const force = radialPush.add(sweepDrag).add(swirl).mul(proximity);
        // Project mostly tangential so shoots part smoothly across cube & cushion surfaces
        const tangential = force.sub(restN.mul(dot(force, restN).mul(0.68)));
        acc.addAssign(tangential);
      });

      // Expanding click shockwave ripple across the moss cushions
      const pDist = length(tipPos.sub(uPulsePos));
      const ringBand = exp(pow(pDist.sub(uPulseRadius).div(0.24), float(2.0)).negate()).mul(uPulseStrength);
      const ringDir = normalize(tipPos.sub(uPulsePos).add(vec3(1e-4)));
      acc.addAssign(ringDir.sub(restN.mul(dot(ringDir, restN).mul(0.65))).mul(ringBand).mul(26.0));

      // Symplectic elastic integration + velvety damping
      vel.addAssign(acc.mul(dt));
      vel.mulAssign(exp(dt.mul(-6.8)));
      offset.addAssign(vel.mul(dt));

      // Clamp tip excursion so roots stay anchored cleanly
      const maxExcursion = height.mul(0.92);
      const offLen = length(offset);
      If(offLen.greaterThan(maxExcursion), () => {
        offset.mulAssign(maxExcursion.div(max(offLen, float(1e-4))));
        vel.mulAssign(0.68);
      });

      // Botanical activation energy: unfurls taller & glows with bioluminescent dew tips when stroked
      const motionBoost = min(cursorSpeed.mul(0.45).add(0.42), float(2.2));
      const hitEnergy = proximity.mul(motionBoost).mul(1.25).add(ringBand.mul(1.8));
      const nextActivation = max(
        activation.mul(exp(dt.mul(-0.65))),
        min(hitEnergy, float(1.0))
      );

      const phase = V.w.add(dt.mul(float(2.2).add(nextActivation.mul(3.6)).add(seed)));
      P.assign(vec4(offset, nextActivation));
      V.assign(vec4(vel, phase));
    });

    furComputeNode = furComputeFn().compute(furCount);

    const furMat = new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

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
      const bendW = tY.mul(tY);

      const heightScale = aHome.w.mul(float(1.0).add(act.mul(0.32)));
      const widthScale = aData.x.mul(float(1.0).add(act.mul(0.24).mul(tY)));

      const localWorld = T.mul(positionLocal.x.mul(widthScale))
        .add(N.mul(positionLocal.y.mul(heightScale)))
        .add(B.mul(positionLocal.z.mul(widthScale)));

      const bentOffset = aPos.xyz.mul(bendW);
      const worldPos = aHome.xyz.add(localWorld).add(bentOffset);

      const baseNormal = T.mul(normalLocal.x).add(N.mul(normalLocal.y)).add(B.mul(normalLocal.z));
      normalLocal.assign(normalize(baseNormal.add(aPos.xyz.mul(tY.mul(5.2)))));

      return worldPos;
    })();

    const vActivation = varying(aPos.w);
    const vSpeciesTint = varying(aNorm.w);
    const vSeed = varying(aData.z);

    furMat.colorNode = Fn(() => {
      const tip = uv().y;
      const isTeal = smoothstep(0.46, 0.54, vSpeciesTint);
      const subTint = fract(vSpeciesTint.mul(2.1));

      // Species 0: Lush moss cubes (deep forest root -> sunlit vibrant lime-chartreuse velvet tips)
      const gRoot = vec3(0.015, 0.042, 0.008);
      const gMid = mix(vec3(0.08, 0.25, 0.024), vec3(0.16, 0.36, 0.032), subTint);
      const gTip = mix(vec3(0.24, 0.54, 0.045), vec3(0.48, 0.76, 0.09), subTint);
      const gTipActive = mix(vec3(0.45, 0.82, 0.08), vec3(0.76, 0.96, 0.16), subTint);
      const greenCol = mix(
        mix(gRoot, gMid, smoothstep(0.0, 0.48, tip)),
        mix(gTip, gTipActive, vActivation),
        smoothstep(0.42, 1.0, tip)
      );

      // Species 1: Deep ocean cerulean/teal-blue velvet domes (from the photo!)
      const tRoot = vec3(0.008, 0.055, 0.075);
      const tMid = mix(vec3(0.035, 0.19, 0.24), vec3(0.055, 0.26, 0.31), subTint);
      const tTip = mix(vec3(0.09, 0.38, 0.44), vec3(0.16, 0.50, 0.56), subTint);
      const tTipActive = mix(vec3(0.18, 0.68, 0.74), vec3(0.36, 0.86, 0.88), subTint);
      const tealCol = mix(
        mix(tRoot, tMid, smoothstep(0.0, 0.48, tip)),
        mix(tTip, tTipActive, vActivation),
        smoothstep(0.42, 1.0, tip)
      );

      const baseCol = mix(greenCol, tealCol, isTeal);

      // Velvety grazing Fresnel sheen across microscopic fur tips
      const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 2.4).mul(tip);
      const sheenCol = mix(vec3(0.46, 0.76, 0.12), vec3(0.24, 0.72, 0.78), isTeal);

      return vec4(baseCol.add(sheenCol.mul(rim.mul(0.28))), 1.0);
    })();

    furMat.roughnessNode = mix(float(0.86), float(0.46), uv().y.mul(float(0.42).add(vActivation.mul(0.5)))).clamp(
      0.38,
      0.92
    );

    furMat.emissiveNode = Fn(() => {
      const tipMask = smoothstep(0.5, 1.0, uv().y);
      const isTeal = smoothstep(0.46, 0.54, vSpeciesTint);
      const sparkle = pow(sin(uTime.mul(3.4).add(vSeed.mul(31.4))).mul(0.5).add(0.5), float(3.2));
      // Inspect Overclock — Symbiotic Bloom Overdrive: living bio-resonance wave sweeping across moss & teal velvet!
      const bioWave = pow(sin(positionWorld.y.mul(4.5).sub(uTime.mul(2.4)).add(positionWorld.x.mul(2.2))).mul(0.5).add(0.5), float(4.0));
      const glowCol = mix(vec3(0.45, 0.84, 0.10), vec3(0.16, 0.76, 0.86), isTeal);
      const ocCol = mix(vec3(0.67, 0.97, 0.08), vec3(1.0, 0.34, 0.78), bioWave);
      const baseGlow = glowCol.mul(pow(vActivation, float(1.45))).mul(tipMask).mul(float(0.24).add(sparkle.mul(0.32)));
      const ocGlow = ocCol.mul(tipMask).mul(bioWave.mul(0.55).add(sparkle.mul(0.28))).mul(uOverclock);
      return baseGlow.add(ocGlow);
    })();

    furMesh = new THREE.Mesh(tuftGeo, furMat);
    furMesh.count = Math.round(furCount * 0.42); // Ghost default!
    furMesh.frustumCulled = false;
    root.add(furMesh);
    disposables.push(furMat);
  } else {
    // WebGL2 fallback: 6 vertex buffers (<= 8 limit) + 6-point elastic brush trail wake!
    const instGeo = new THREE.InstancedBufferGeometry();
    fallbackInstGeo = instGeo;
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

    const furMat = new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    const evalBrush = Fn(() => {
      const N = aNorm.xyz;
      const tipPos = aHome.xyz.add(N.mul(aHome.w));
      const totalBend = vec3(0.0, 0.0, 0.0).toVar();
      const act = float(0.0).toVar();

      for (let t = 0; t < 6; t++) {
        const rel = tipPos.sub(uTrailPos[t]);
        const d = max(length(rel), float(0.01));
        const prox = smoothstep(float(0.68), float(0.05), d).mul(uTrailVel[t].w);
        const push = rel.div(d).mul(0.065).add(uTrailVel[t].xyz.mul(0.025));
        const tang = push.sub(N.mul(dot(push, N).mul(0.7)));
        totalBend.addAssign(tang.mul(prox));
        act.assign(max(act, prox));
      }

      const breeze = curlFlow(
        tipPos.mul(1.4).add(vec3(uTime.mul(0.32), uTime.mul(0.2), uTime.mul(-0.25)))
      ).mul(0.008);
      return vec4(totalBend.add(breeze), clamp(act, float(0.0), float(1.0)));
    });

    const brushState = evalBrush();
    const vAct = varying(brushState.w);
    const vSpeciesTint = varying(aNorm.w);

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
      const hS = aHome.w.mul(float(1.0).add(brushState.w.mul(0.28)));
      const wS = aData.x;
      const localW = T.mul(positionLocal.x.mul(wS))
        .add(N.mul(positionLocal.y.mul(hS)))
        .add(B.mul(positionLocal.z.mul(wS)));
      return aHome.xyz.add(localW).add(brushState.xyz.mul(tY.mul(tY)));
    })();

    furMat.colorNode = Fn(() => {
      const tip = uv().y;
      const isTeal = smoothstep(0.46, 0.54, vSpeciesTint);
      const green = mix(vec3(0.03, 0.08, 0.01), mix(vec3(0.32, 0.64, 0.06), vec3(0.68, 0.92, 0.14), vAct), tip);
      const teal = mix(vec3(0.01, 0.07, 0.09), mix(vec3(0.12, 0.44, 0.50), vec3(0.28, 0.80, 0.86), vAct), tip);
      return vec4(mix(green, teal, isTeal), 1.0);
    })();
    furMat.roughnessNode = float(0.72);
    furMat.emissiveNode = mix(vec3(0.42, 0.8, 0.08), vec3(0.16, 0.72, 0.82), smoothstep(0.46, 0.54, vSpeciesTint))
      .mul(vAct)
      .mul(smoothstep(0.5, 1.0, uv().y))
      .mul(0.32);

    furMesh = new THREE.Mesh(instGeo, furMat);
    furMesh.frustumCulled = false;
    root.add(furMesh);
    disposables.push(instGeo, furMat);
  }

  // =========================================================================
  // 3. REINDEER LICHEN TUFTS (broken upper-left branch & lower moss pillow)
  // =========================================================================
  const lichenMat = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color('#9db384'),
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  lichenMat.positionNode = Fn(() => {
    const sway = sin(uTime.mul(1.8).add(positionLocal.x.mul(4.0)).add(positionLocal.y.mul(3.0))).mul(0.018);
    const rel = positionLocal.sub(uPointerCurr);
    const d = max(length(rel), float(0.02));
    const push = rel.div(d).mul(smoothstep(float(0.6), float(0.05), d).mul(0.08).mul(uPointerActive));
    return positionLocal.add(vec3(sway, 0.0, sway.mul(0.6)).add(push).mul(uv().y));
  })();
  disposables.push(lichenMat);

  const lichenGeoTop = buildReindeerLichenGeometry(
    new THREE.Vector3(-1.68, 0.8, 0.22),
    new THREE.Vector3(-0.14, 0.97, 0.14),
    0.17,
    0x11c401
  );
  const lichenGeoLow = buildReindeerLichenGeometry(
    new THREE.Vector3(-0.28, -0.78, 0.36),
    new THREE.Vector3(0.12, 0.82, 0.56),
    0.18,
    0x11c402
  );
  root.add(new THREE.Mesh(lichenGeoTop, lichenMat));
  root.add(new THREE.Mesh(lichenGeoLow, lichenMat));
  disposables.push(lichenGeoTop, lichenGeoLow);

  // =========================================================================
  // 4. 660 TINY PINK PEARL BUBBLES (POP + SPRAY BURST + MITOSIS REPLICATION!)
  // =========================================================================
  const pearlCount = isMobile ? 420 : 660;
  const pearlGeo = new THREE.SphereGeometry(1, 14, 12);
  const pearlMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#ff7ec2'),
    roughness: 0.09,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    sheen: 0.72,
    sheenColor: new THREE.Color('#ffe0f4'),
    transparent: true,
    opacity: 0.9,
  });
  // Translucent rosy bubblegum subsurface Fresnel glow
  pearlMat.emissiveNode = Fn(() => {
    const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 2.1);
    return vec3(0.52, 0.12, 0.32).mul(float(0.24).add(rim.mul(0.62)));
  })();

  const pearlMesh = new THREE.InstancedMesh(pearlGeo, pearlMat, pearlCount);
  pearlMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pearlMesh.frustumCulled = false;
  root.add(pearlMesh);
  disposables.push(pearlGeo, pearlMat);

  // Cluster anchor volumes matching the photo's 3 lush pink pearl beds
  const pearlClusters = [
    { center: new THREE.Vector3(-0.62, -0.1, 0.32), rx: 0.38, ry: 0.3, rz: 0.24, share: 0.43 },
    { center: new THREE.Vector3(0.26, -0.26, 0.28), rx: 0.36, ry: 0.34, rz: 0.24, share: 0.42 },
    { center: new THREE.Vector3(1.02, -0.78, 0.18), rx: 0.42, ry: 0.14, rz: 0.18, share: 0.15 },
  ];

  const pHomeX = new Float32Array(pearlCount);
  const pHomeY = new Float32Array(pearlCount);
  const pHomeZ = new Float32Array(pearlCount);
  const pBaseR = new Float32Array(pearlCount);
  const pCurX = new Float32Array(pearlCount);
  const pCurY = new Float32Array(pearlCount);
  const pCurZ = new Float32Array(pearlCount);
  const pState = new Uint8Array(pearlCount); // 0=alive, 1=popping, 2=waiting_mitosis, 3=replicating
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

    // Clustered grape-like spherical packing (tighter core, bumpy organic silhouette)
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.48);
    const s = Math.sqrt(Math.max(0, 1 - u * u)) * rad;

    const hx = cl.center.x + s * Math.cos(phi) * cl.rx;
    const hy = cl.center.y + u * rad * cl.ry;
    const hz = cl.center.z + s * Math.sin(phi) * cl.rz;

    pHomeX[i] = hx;
    pHomeY[i] = hy;
    pHomeZ[i] = hz;
    pCurX[i] = hx;
    pCurY[i] = hy;
    pCurZ[i] = hz;
    pBaseR[i] = 0.024 + Math.pow(rng(), 1.35) * 0.036;
    pState[i] = 0;
    pTimer[i] = 0;
    pParent[i] = -1;
    pPhase[i] = rng() * Math.PI * 2;

    // Subtle glossy pearl-pink hue variation (soft rose -> bubblegum -> coral-blush)
    pColor.setHSL(0.915 + (rng() - 0.5) * 0.05, 0.78 + rng() * 0.18, 0.68 + rng() * 0.16);
    pearlMesh.setColorAt(i, pColor);
  }
  if (pearlMesh.instanceColor) pearlMesh.instanceColor.needsUpdate = true;

  // Pop-spray burst droplets (sparkling pink mist ring whenever a pearl pops!)
  const sprayCount = 220;
  const sprayGeo = new THREE.SphereGeometry(0.018, 8, 6);
  const sprayMat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color('#ff9cd2'),
    transparent: true,
    opacity: 0.9,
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
  const spLife = new Float32Array(sprayCount); // <=0 inactive
  let sprayWriteIdx = 0;

  const emitPopSpray = (x: number, y: number, z: number) => {
    const droplets = 6;
    for (let k = 0; k < droplets; k++) {
      const idx = sprayWriteIdx;
      sprayWriteIdx = (sprayWriteIdx + 1) % sprayCount;
      const o = idx * 3;
      const a = (k / droplets) * Math.PI * 2 + rng() * 0.5;
      const elev = (rng() - 0.3) * 1.4;
      const spd = 0.7 + rng() * 1.1;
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
    pState[idx] = 1; // POPPING
    pTimer[idx] = 0;
    if (nowTime - lastPopAudioTime > 0.055) {
      lastPopAudioTime = nowTime;
      soundHooks?.onPop?.(1.0 - (pBaseR[idx] - 0.03) / 0.044);
    }
  };

  const findAliveNeighbor = (idx: number): number => {
    const hx = pHomeX[idx];
    const hy = pHomeY[idx];
    const hz = pHomeZ[idx];
    let best = -1;
    let bestD2 = Infinity;
    // Strided scan finds a close living parent in O(1) fast hops
    for (let step = 0; step < 36; step++) {
      const cand = (idx + 7 + step * 13) % pearlCount;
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
  // 5. 6 LARGE TRANSLUCENT IRIDESCENT SOAP/JELLY BUBBLES (STRETCH, NEVER POP!)
  // =========================================================================
  const bubbleGeo = new THREE.SphereGeometry(1, 56, 42);
  disposables.push(bubbleGeo);

  const bubbleSpecs: Array<{ pos: THREE.Vector3; radius: number; hueOffset: number }> = [
    // Giant rainbow soap bubble tucked behind the upper-right moss cube & diagonal branch!
    { pos: new THREE.Vector3(0.46, 0.52, -0.34), radius: 0.78, hueOffset: 0.0 },
    // Secondary clear-iridescent bubble peeking past the far-right edge of upper moss cube
    { pos: new THREE.Vector3(1.38, 0.58, -0.18), radius: 0.34, hueOffset: 0.28 },
    // Lower-center twin oil-slick iridescent bubble A clinging beneath the main branch
    { pos: new THREE.Vector3(0.24, -1.02, 0.28), radius: 0.31, hueOffset: 0.55 },
    // Lower-center twin oil-slick iridescent bubble B right beside it
    { pos: new THREE.Vector3(0.76, -1.04, 0.2), radius: 0.25, hueOffset: 0.82 },
    // Mid-left translucent dew bubble tucked behind the left chartreuse pod
    { pos: new THREE.Vector3(-0.96, -0.1, -0.02), radius: 0.27, hueOffset: 0.16 },
    // Small dark-glossy iridescent orb perched beside the upper-left teal dome
    { pos: new THREE.Vector3(-0.82, 0.62, 0.14), radius: 0.125, hueOffset: 0.64 },
  ];

  const heroBubbles: HeroBubbleState[] = [];

  for (const spec of bubbleSpecs) {
    const uPull = uniform(new THREE.Vector3(0, 0, 0));
    const uIndent = uniform(new THREE.Vector3(0, 0, 0));
    const uWobble = uniform(new THREE.Vector4(0, 0, 0, 10)); // x=amp, y=phase, z=quad, w=rippleAge
    const uTension = uniform(0.0);
    const hueOff = float(spec.hueOffset);

    const bMat = new THREE.MeshPhysicalNodeMaterial({
      transparent: true,
      depthWrite: false,
      roughness: 0.03,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      side: THREE.FrontSide,
    });

    // Volume-preserving elastic jelly deformation + dimpling + capillary surface-tension ripples!
    bMat.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const n = normalize(p).toVar();

      // 1. Primary elastic drag-stretch lobe (stretches smoothly toward pull vector while narrowing waist!)
      const pullLen = length(uPull);
      const safePullDir = uPull.div(max(pullLen, float(1e-4)));
      const align = dot(n, safePullDir);
      const lobe = pow(max(align, float(0.0)), float(2.1)).mul(pullLen);
      const backSquash = pow(max(align.negate(), float(0.0)), float(1.8)).mul(pullLen.mul(0.18));
      const waistPinch = float(1.0).sub(align.mul(align)).mul(pullLen.mul(0.28));
      const stretchDisp = safePullDir.mul(lobe.sub(backSquash)).sub(n.mul(waistPinch));

      // 2. Hover/brush inward soft-membrane dimple + surrounding collar bulge
      const indLen = length(uIndent);
      const safeIndDir = uIndent.div(max(indLen, float(1e-4)));
      const indAlign = dot(n, safeIndDir);
      const dimple = exp(pow(float(1.0).sub(max(indAlign, float(0.0))).mul(3.2), float(2.0)).negate())
        .mul(indLen)
        .negate();
      const collar = exp(pow(indAlign.sub(0.58).mul(4.5), float(2.0)).negate()).mul(indLen.mul(0.32));

      // 3. Harmonic spherical jelly wobble + traveling capillary membrane ripples
      const wAmp = uWobble.x;
      const wPhase = uWobble.y;
      const quadMode = sin(n.y.mul(3.14159).add(wPhase))
        .mul(cos(n.x.mul(2.8).sub(wPhase.mul(0.7))))
        .mul(wAmp);
      const rippleWave = sin(indAlign.mul(14.0).sub(uWobble.w.mul(14.0)))
        .mul(exp(uWobble.w.mul(-3.2)))
        .mul(0.035);

      // Gentle alive soap-film breathing micro-undulation
      const breath = sin(uTime.mul(1.4).add(n.x.mul(2.4)).add(n.y.mul(2.1)).add(hueOff.mul(6.28))).mul(0.018);

      const finalP = p.add(stretchDisp).add(n.mul(dimple.add(collar).add(quadMode).add(rippleWave).add(breath)));

      // Perturb normal slightly for vivid shifting thin-film highlights during wobble/stretch
      normalLocal.assign(normalize(n.add(stretchDisp.mul(0.55)).add(vec3(quadMode, rippleWave, quadMode.negate()).mul(1.8))));
      return finalP;
    })();

    // Thin-film soap interference rainbow iridescence (shifts dynamically as the bubble stretches!)
    const filmIridescence = Fn(() => {
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const fresnel = pow(viewDot.oneMinus(), float(2.2));
      const swirl = mx_fractal_noise_float(
        positionLocal.mul(2.2).add(vec3(uTime.mul(0.14), uTime.mul(-0.11), hueOff.mul(4.0))),
        3,
        2.0,
        0.5
      );
      // Thin-film optical path length shifts with viewing angle + swirl + live stretch tension!
      const filmThickness = float(1.35)
        .add(swirl.mul(0.58))
        .add(viewDot.mul(0.95))
        .add(uTension.mul(1.15))
        .add(hueOff);

      const phase = filmThickness.mul(6.28318);
      const rainbow = vec3(
        cos(phase.add(0.0)).mul(0.5).add(0.5),
        cos(phase.add(2.094)).mul(0.5).add(0.5),
        cos(phase.add(4.188)).mul(0.5).add(0.5)
      );

      // Vivid magenta-cyan-chartreuse soap-film accent matching the photo!
      const tinted = mix(vec3(0.75, 0.92, 1.0), rainbow, float(0.78).add(uTension.mul(0.2)));
      return vec4(tinted, fresnel);
    });

    const iri = filmIridescence();
    bMat.colorNode = vec4(iri.rgb, float(1.0));
    // Crystal glass-clear soap-film center ramping sharply to luminous rainbow rim!
    const sharpFresnel = pow(iri.a, float(1.35));
    bMat.opacityNode = clamp(
      float(0.038).add(sharpFresnel.mul(0.84)).add(uTension.mul(0.16)),
      float(0.035),
      float(0.92)
    );
    bMat.emissiveNode = Fn(() => {
      // Crisp studio window softbox specular reflections + luminous rainbow thin-film rim
      const specKey = pow(saturate(dot(normalWorld, normalize(vec3(-0.46, 0.56, 0.68)))), float(58.0));
      const specFill = pow(saturate(dot(normalWorld, normalize(vec3(0.55, 0.65, 0.52)))), float(34.0));
      const specRim = pow(saturate(dot(normalWorld, normalize(vec3(-0.72, 0.18, 0.66)))), float(18.0));
      const rimGlow = iri.rgb.mul(sharpFresnel.mul(0.95).add(uTension.mul(0.48)));
      return rimGlow
        .add(vec3(1.0, 0.98, 0.97).mul(specKey.mul(2.1)))
        .add(vec3(0.95, 0.98, 1.0).mul(specFill.mul(1.1)))
        .add(iri.rgb.mul(specRim.mul(0.85)));
    })();

    const mesh = new THREE.Mesh(bubbleGeo, bMat);
    mesh.position.copy(spec.pos);
    mesh.scale.setScalar(spec.radius);
    mesh.renderOrder = 14;
    root.add(mesh);
    disposables.push(bMat);

    heroBubbles.push({
      mesh,
      center: spec.pos.clone(),
      radius: spec.radius,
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
      grabDepthZ: spec.pos.z,
    });
  }

  // =========================================================================
  // 6. 7 GLOSSY MARBLED-GLASS LOLLIPOP STAMEN ORBS ON SLENDER STALKS (SWAY!)
  // =========================================================================
  const stalkMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#dbe9ee'),
    roughness: 0.08,
    metalness: 0.45,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });
  disposables.push(stalkMat);

  const orbGeo = new THREE.SphereGeometry(1, 28, 22);
  const stalkGeo = new THREE.CylinderGeometry(0.0085, 0.013, 1, 10);
  stalkGeo.translate(0, 0.5, 0); // Base at y=0, tip at y=1
  disposables.push(orbGeo, stalkGeo);

  const lollipopSpecs: Array<{
    anchor: THREE.Vector3;
    tip: THREE.Vector3;
    radius: number;
    colA: THREE.Color;
    colB: THREE.Color;
    colC: THREE.Color;
    emissiveBoost?: number;
  }> = [
    // Tall hero upper-left acid-lime + hot-pink swirled marble orb
    {
      anchor: new THREE.Vector3(-0.34, -0.02, 0.28),
      tip: new THREE.Vector3(-0.32, 0.94, 0.34),
      radius: 0.215,
      colA: new THREE.Color('#92ef28'),
      colB: new THREE.Color('#ff3e9a'),
      colC: new THREE.Color('#ffd045'),
    },
    // Tall back-left companion swirled lime/coral orb
    {
      anchor: new THREE.Vector3(-0.62, 0.04, 0.14),
      tip: new THREE.Vector3(-0.6, 1.12, 0.1),
      radius: 0.135,
      colA: new THREE.Color('#7ee834'),
      colB: new THREE.Color('#ff5ea8'),
      colC: new THREE.Color('#ffb84d'),
    },
    // Mid-left glowing neon-pink stamen pearl rising out of the pink cluster
    {
      anchor: new THREE.Vector3(-0.56, -0.04, 0.36),
      tip: new THREE.Vector3(-0.54, 0.34, 0.42),
      radius: 0.115,
      colA: new THREE.Color('#ff4eb8'),
      colB: new THREE.Color('#ff9ce0'),
      colC: new THREE.Color('#ff2b8a'),
      emissiveBoost: 0.48,
    },
    // Foreground hero bright chartreuse-lime glossy sphere
    {
      anchor: new THREE.Vector3(0.05, -0.84, 0.32),
      tip: new THREE.Vector3(-0.12, -0.34, 0.84),
      radius: 0.225,
      colA: new THREE.Color('#9cf222'),
      colB: new THREE.Color('#58c414'),
      colC: new THREE.Color('#e6ff68'),
    },
    // Mid-right swirled olive-lime & warm amber marble orb rising from lower-right moss cube
    {
      anchor: new THREE.Vector3(1.12, -0.44, 0.44),
      tip: new THREE.Vector3(1.62, 0.08, 0.48),
      radius: 0.215,
      colA: new THREE.Color('#8cd826'),
      colB: new THREE.Color('#f28b30'),
      colC: new THREE.Color('#569e1e'),
    },
    // Far-right delicate bud pin
    {
      anchor: new THREE.Vector3(1.52, -0.78, 0.18),
      tip: new THREE.Vector3(1.94, -0.22, 0.24),
      radius: 0.085,
      colA: new THREE.Color('#9be842'),
      colB: new THREE.Color('#ff84b8'),
      colC: new THREE.Color('#d8ff72'),
    },
    // Left nestled glossy chartreuse pod on the horizontal twig
    {
      anchor: new THREE.Vector3(-1.38, -0.24, 0.18),
      tip: new THREE.Vector3(-1.38, -0.02, 0.28),
      radius: 0.23,
      colA: new THREE.Color('#a6f428'),
      colB: new THREE.Color('#64cc16'),
      colC: new THREE.Color('#e2ff66'),
    },
  ];

  const lollipopOrbs: LollipopOrbState[] = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < lollipopSpecs.length; i++) {
    const spec = lollipopSpecs[i];
    const pivot = new THREE.Group();
    pivot.position.copy(spec.anchor);

    const delta = spec.tip.clone().sub(spec.anchor);
    const len = delta.length();
    const dir = delta.clone().normalize();

    const stalkHolder = new THREE.Group();
    stalkHolder.quaternion.setFromUnitVectors(upVec, dir);
    pivot.add(stalkHolder);

    if (len > 0.26) {
      const stalkMesh = new THREE.Mesh(stalkGeo, stalkMat);
      stalkMesh.scale.set(1, len - spec.radius * 0.72, 1);
      stalkHolder.add(stalkMesh);
    }

    const orbMat = new THREE.MeshPhysicalNodeMaterial({
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const cA = vec3(spec.colA.r, spec.colA.g, spec.colA.b);
    const cB = vec3(spec.colB.r, spec.colB.g, spec.colB.b);
    const cC = vec3(spec.colC.r, spec.colC.g, spec.colC.b);
    const seedF = float(i * 2.31);

    orbMat.colorNode = Fn(() => {
      const p = positionLocal;
      const swirl1 = mx_fractal_noise_float(p.mul(1.15).add(vec3(seedF, uTime.mul(0.06), 0.0)), 2, 2.0, 0.5);
      const swirl2 = sin(p.x.mul(1.9).add(p.y.mul(1.7)).add(swirl1.mul(2.4))).mul(0.5).add(0.5);
      const m1 = mix(cA, cB, smoothstep(0.32, 0.74, swirl2));
      const m2 = mix(m1, cC, smoothstep(0.58, 0.94, swirl1.mul(0.5).add(0.5)));
      return vec4(m2, 1.0);
    })();

    const emBoost = float(spec.emissiveBoost ?? 0.14);
    orbMat.emissiveNode = Fn(() => {
      const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 2.2);
      return mix(cA, cB, float(0.45)).mul(emBoost.add(rim.mul(0.28)));
    })();

    const orbMesh = new THREE.Mesh(orbGeo, orbMat);
    orbMesh.position.set(0, len, 0);
    orbMesh.scale.setScalar(spec.radius);
    stalkHolder.add(orbMesh);

    root.add(pivot);
    disposables.push(orbMat);

    lollipopOrbs.push({
      pivot,
      anchor: spec.anchor.clone(),
      restTip: spec.tip.clone(),
      radius: spec.radius,
      pitch: 0,
      roll: 0,
      pitchVel: 0,
      rollVel: 0,
      chimeCooldown: 0,
    });
  }

  // =========================================================================
  // 7. LIQUID-CHROME / MERCURY SPIKES, CLAWS & MICRO-BEADS (FERROFLUID!)
  // =========================================================================
  const chromeMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#eef6ff'),
    metalness: 1.0,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.2,
  });
  // Subtle ferrofluid tremor & elongation toward the cursor when hovering nearby
  chromeMat.positionNode = Fn(() => {
    const wp = positionLocal;
    const rel = uPointerCurr.sub(wp);
    const d = max(length(rel), float(0.05));
    const pull = smoothstep(float(0.85), float(0.1), d).mul(uPointerActive);
    const tremor = sin(uTime.mul(12.0).add(wp.x.mul(18.0))).mul(0.008).mul(pull);
    return wp.add(vec3(0.0, uv().y.mul(pull.mul(0.06).add(tremor)), 0.0));
  })();
  disposables.push(chromeMat);

  const spikeGeo = buildMercurySpikeGeometry();
  disposables.push(spikeGeo);

  const spikeSpecs: Array<{ base: THREE.Vector3; dir: THREE.Vector3; len: number; thick: number }> = [
    // Surreal liquid-chrome antler spikes erupting prominently around the upper-right moss cube!
    { base: new THREE.Vector3(0.72, 1.18, 0.36), dir: new THREE.Vector3(-0.32, 0.75, 0.58), len: 0.34, thick: 1.15 },
    { base: new THREE.Vector3(0.84, 1.22, 0.32), dir: new THREE.Vector3(-0.08, 0.85, 0.52), len: 0.32, thick: 1.0 },
    { base: new THREE.Vector3(0.56, 0.76, 0.28), dir: new THREE.Vector3(-0.88, -0.32, 0.35), len: 0.44, thick: 1.05 },
    { base: new THREE.Vector3(0.72, 0.56, 0.26), dir: new THREE.Vector3(-0.55, -0.8, 0.26), len: 0.42, thick: 1.05 },
    { base: new THREE.Vector3(1.32, 0.88, 0.28), dir: new THREE.Vector3(0.86, -0.18, 0.46), len: 0.48, thick: 1.15 },
    { base: new THREE.Vector3(1.36, 0.7, 0.22), dir: new THREE.Vector3(0.84, -0.46, 0.3), len: 0.46, thick: 1.1 },
    { base: new THREE.Vector3(1.22, 0.56, 0.32), dir: new THREE.Vector3(0.45, -0.82, 0.35), len: 0.38, thick: 1.0 },
    // Curved chrome splash claws hanging beneath the mid-left branch
    { base: new THREE.Vector3(-1.18, -0.3, 0.22), dir: new THREE.Vector3(-0.58, -0.78, 0.24), len: 0.36, thick: 1.05 },
    { base: new THREE.Vector3(-1.14, -0.32, 0.24), dir: new THREE.Vector3(0.16, -0.94, 0.3), len: 0.34, thick: 1.0 },
    // Chrome pin rising from the lower-center moss pillow
    { base: new THREE.Vector3(-0.78, -0.82, 0.28), dir: new THREE.Vector3(-0.18, 0.96, 0.22), len: 0.42, thick: 1.15 },
    // Far-right chrome collar spike at the base of the far-right pin
    { base: new THREE.Vector3(1.52, -0.78, 0.22), dir: new THREE.Vector3(0.08, 0.95, 0.28), len: 0.32, thick: 1.1 },
  ];

  for (const sp of spikeSpecs) {
    const m = new THREE.Mesh(spikeGeo, chromeMat);
    m.position.copy(sp.base);
    m.quaternion.setFromUnitVectors(upVec, sp.dir.clone().normalize());
    m.scale.set(sp.thick, sp.len, sp.thick);
    root.add(m);
  }

  // Glistening chrome micro-bead droplets clustered on the lower-right & upper-right moss cubes
  const beadGeo = new THREE.SphereGeometry(0.024, 10, 8);
  const beadCount = 46;
  const beadMesh = new THREE.InstancedMesh(beadGeo, chromeMat, beadCount);
  const dummyMat = new THREE.Matrix4();
  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3();

  for (let i = 0; i < beadCount; i++) {
    const onLowerCube = i < 30;
    if (onLowerCube) {
      // Twin glittering droplet clusters on the front corners of the lower-right moss cube
      const leftCorner = i < 14;
      dummyPos.set(
        (leftCorner ? 0.84 : 1.18) + (rng() - 0.5) * 0.2,
        (leftCorner ? -0.18 : -0.44) + (rng() - 0.5) * 0.22,
        0.68 + rng() * 0.05
      );
    } else {
      dummyPos.set(0.96 + (rng() - 0.5) * 0.55, 0.92 + (rng() - 0.5) * 0.45, 0.44 + rng() * 0.05);
    }
    const sc = 0.45 + rng() * 1.15;
    dummyScale.setScalar(sc);
    dummyMat.compose(dummyPos, dummyQuat, dummyScale);
    beadMesh.setMatrixAt(i, dummyMat);
  }
  beadMesh.instanceMatrix.needsUpdate = true;
  root.add(beadMesh);
  disposables.push(beadGeo);

  // =========================================================================
  // 8. FLOATING 3D PAPPUS PARACHUTES & RISING SPORES (low-cortisol physics!)
  // =========================================================================
  const pappusCount = isMobile ? 34 : 64;
  const pappusGeo = buildDandelionPappusGeometry();
  const pappusMat = new THREE.MeshStandardNodeMaterial({
    metalness: 0.0,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });

  const pPart = uv().x;
  const pIsStem = smoothstep(0.22, 0.34, pPart);
  const pIsSilk = smoothstep(0.62, 0.82, pPart);
  const pTipFade = smoothstep(0.56, 1.0, uv().y);
  pappusMat.colorNode = Fn(() => {
    const seedCol = vec3(0.32, 0.2, 0.09);
    const stemCol = vec3(0.72, 0.66, 0.52);
    const silkCol = mix(vec3(0.88, 0.9, 0.86), vec3(1.0, 0.99, 0.95), pTipFade);
    return vec4(mix(mix(seedCol, stemCol, pIsStem), silkCol, pIsSilk), 1.0);
  })();
  pappusMat.emissiveNode = Fn(() => {
    const rim = pow(saturate(abs(dot(normalView, positionViewDirection)).oneMinus()), 1.45);
    return vec3(0.94, 0.96, 0.84)
      .mul(float(0.24).add(rim.mul(0.42)))
      .mul(pIsSilk)
      .mul(float(0.45).add(pTipFade.mul(0.55)));
  })();

  const pappusMesh = new THREE.InstancedMesh(pappusGeo, pappusMat, pappusCount);
  pappusMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pappusMesh.frustumCulled = false;
  root.add(pappusMesh);
  disposables.push(pappusGeo, pappusMat);

  interface PappusBody {
    pos: THREE.Vector3;
    home: THREE.Vector3;
    vel: THREE.Vector3;
    quat: THREE.Quaternion;
    angVel: THREE.Vector3;
    scale: number;
    seed: number;
    spinRate: number;
  }

  const pappusBodies: PappusBody[] = [];
  for (let i = 0; i < pappusCount; i++) {
    const x = (rng() * 2 - 1) * 2.55;
    const y = (rng() * 2 - 1) * 1.65;
    const z = -0.9 + rng() * 2.1;
    const home = new THREE.Vector3(x, y, z);
    const quat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4)
    );
    pappusBodies.push({
      pos: home.clone(),
      home,
      vel: new THREE.Vector3((rng() - 0.5) * 0.08, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.05),
      quat,
      angVel: new THREE.Vector3(),
      scale: 0.14 + Math.pow(rng(), 1.3) * 0.15,
      seed: rng(),
      spinRate: (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.95),
    });
  }

  // Rising golden-emerald micro-spores shimmering around the moss cushions
  const sporeCount = isMobile ? 220 : 420;
  const sporeGeo = new THREE.SphereGeometry(0.011, 6, 5);
  const sporeMat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color('#c8ff52'),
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
  for (let i = 0; i < sporeCount; i++) {
    const o = i * 3;
    const host = furryHosts[i % furryHosts.length];
    sampleFurryHostSurface(host, rng, tmpP, tmpN);
    const lift = 0.06 + rng() * 0.45;
    spHome[o] = tmpP.x + tmpN.x * lift;
    spHome[o + 1] = tmpP.y + tmpN.y * lift;
    spHome[o + 2] = tmpP.z + tmpN.z * lift;
    spCur[o] = spHome[o];
    spCur[o + 1] = spHome[o + 1];
    spCur[o + 2] = spHome[o + 2];
    spScl[i] = 0.5 + rng() * 1.1;
  }

  // =========================================================================
  // INTERACTION STATE & RAYCASTING HELPERS (ALL IN ROOT LOCAL SPACE!)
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

  let grabbedBubbleIdx = -1;
  let pulseAge = 10.0;

  const updateLocalRay = (worldRay: THREE.Ray) => {
    root.updateMatrixWorld();
    invWorldMat.copy(root.matrixWorld).invert();
    localRay.copy(worldRay).applyMatrix4(invWorldMat);
  };

  /** Find exact 3D interaction focus along the local camera ray against the sculpture's cushions/clusters. */
  const resolvePointerOnSculpture = (ray: THREE.Ray, out: THREE.Vector3) => {
    let bestT = Infinity;
    let found = false;

    for (const h of furryHosts) {
      hitSphere.center.copy(h.center);
      hitSphere.radius = Math.max(h.halfSize.x, h.halfSize.y, h.halfSize.z) + 0.14;
      if (ray.intersectSphere(hitSphere, hitPoint)) {
        const t = hitPoint.distanceTo(ray.origin);
        if (t < bestT) {
          bestT = t;
          out.copy(hitPoint);
          found = true;
        }
      }
    }
    for (const b of heroBubbles) {
      hitSphere.center.copy(b.center);
      hitSphere.radius = b.radius + 0.08;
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
      tmpPlaneNormal.copy(ray.direction).negate().normalize();
      dragPlaneLocal.setFromNormalAndCoplanarPoint(tmpPlaneNormal, tmpClosest.set(0, 0, 0.16));
      if (!ray.intersectPlane(dragPlaneLocal, out)) {
        out.set(0, 0, 0.2);
      }
    }
  };

  const tryGrabBubble = (worldRay: THREE.Ray): boolean => {
    updateLocalRay(worldRay);
    let bestIdx = -1;
    let bestT = Infinity;
    let bestHit = new THREE.Vector3();

    for (let i = 0; i < heroBubbles.length; i++) {
      const b = heroBubbles[i];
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
      grabbedBubbleIdx = bestIdx;
      const b = heroBubbles[bestIdx];
      b.grabAnchorLocal.copy(bestHit);
      b.grabDepthZ = bestHit.z;
      b.rippleAge = 0;
      soundHooks?.onBubbleStretch?.(0.55, false);
      return true;
    }
    return false;
  };

  const releaseBubble = () => {
    if (grabbedBubbleIdx >= 0) {
      const b = heroBubbles[grabbedBubbleIdx];
      const stretchMag = b.pullPos.length();
      b.pullTarget.set(0, 0, 0);
      // Kick luscious multi-mode jelly oscillation on snap-back!
      b.wobbleAmp = Math.min(0.24, b.wobbleAmp + 0.08 + stretchMag * 0.22);
      b.rippleAge = 0;
      soundHooks?.onBubbleStretch?.(Math.min(1, stretchMag * 1.4), true);
      grabbedBubbleIdx = -1;
    }
  };

  const triggerClick = (worldRay: THREE.Ray) => {
    updateLocalRay(worldRay);
    resolvePointerOnSculpture(localRay, currPtrLocal);

    // 1. Trigger expanding fur shockwave ring!
    uPulsePos.value.copy(currPtrLocal);
    pulseAge = 0;

    // 2. Cascade pop nearby pink pearls around the tap ray!
    let poppedCount = 0;
    for (let i = 0; i < pearlCount; i++) {
      if (pState[i] !== 0) continue;
      tmpClosest.set(pCurX[i], pCurY[i], pCurZ[i]);
      const rayDist = localRay.distanceToPoint(tmpClosest);
      if (rayDist < 0.34 && poppedCount < 16) {
        pState[i] = 1;
        pTimer[i] = -rayDist * 0.45; // staggered domino ripple pop!
        poppedCount++;
      }
    }
    if (poppedCount > 0) {
      soundHooks?.onPop?.(0.75);
    }

    // 3. Bounce any large translucent bubble tapped (squashes & jelly-wobbles, NEVER pops!)
    for (const b of heroBubbles) {
      hitSphere.center.copy(b.center);
      hitSphere.radius = b.radius * 1.2;
      if (localRay.intersectSphere(hitSphere, hitPoint)) {
        const pushDir = hitPoint.clone().sub(b.center).normalize();
        b.pullVel.addScaledVector(pushDir, -4.6);
        b.wobbleAmp = Math.min(0.22, b.wobbleAmp + 0.14);
        b.rippleAge = 0;
        soundHooks?.onBubbleStretch?.(0.7, true);
      }
    }

    // 4. Flick any lollipop orb near tap!
    for (let i = 0; i < lollipopOrbs.length; i++) {
      const orb = lollipopOrbs[i];
      if (localRay.distanceToPoint(orb.restTip) < orb.radius * 2.2) {
        orb.pitchVel += (rng() - 0.5) * 9.5;
        orb.rollVel += (rng() - 0.5) * 9.5;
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
      if (ptrVelLocal.lengthSq() > 144) {
        ptrVelLocal.setLength(12);
      }
    } else {
      ptrVelLocal.multiplyScalar(Math.exp(-safeDt * 8));
    }

    uPointerPrev.value.copy(prevPtrLocal);
    uPointerCurr.value.copy(currPtrLocal);
    uPointerVel.value.copy(ptrVelLocal);
    uPointerActive.value += ((pointerActive ? 1.0 : 0.0) - uPointerActive.value) * (1 - Math.exp(-safeDt * 10));

    // Shockwave ring expansion
    pulseAge += safeDt;
    if (pulseAge < 1.35) {
      uPulseRadius.value = 0.08 + pulseAge * 2.4;
      uPulseStrength.value = Math.exp(-pulseAge * 3.1);
    } else {
      uPulseStrength.value = 0;
    }

    // 1. Step furry moss & teal velvet cushions (WebGPU compute OR WebGL2 6-trail wake)
    if (useWebGPUCompute && furComputeNode) {
      renderer.compute(furComputeNode);
    } else {
      trailAccum += safeDt;
      if (pointerActive && trailAccum > 0.035) {
        trailAccum = 0;
        const slot = fallbackTrails[trailCursorIdx];
        slot.pos.copy(currPtrLocal);
        slot.vel.copy(ptrVelLocal);
        slot.energy = 1.0;
        trailCursorIdx = (trailCursorIdx + 1) % fallbackTrails.length;
      }
      for (let t = 0; t < fallbackTrails.length; t++) {
        const slot = fallbackTrails[t];
        slot.energy *= Math.exp(-safeDt * 1.4);
        uTrailPos[t].value.copy(slot.pos);
        uTrailVel[t].value.set(slot.vel.x, slot.vel.y, slot.vel.z, slot.energy);
      }
    }

    // 2. Step 520 Pink Pearl Bubbles (hover/brush pop -> spray burst -> mitosis replication!)
    const pointerSpeed = ptrVelLocal.length();
    let popsThisFrame = 0;

    for (let i = 0; i < pearlCount; i++) {
      let sc = pBaseR[i];
      const st = pState[i];

      if (st === 0) {
        // Check ray proximity to pop pearls under moving cursor/touch
        if (pointerActive && !isDraggingBubble && pointerSpeed > 0.25 && popsThisFrame < 3) {
          tmpClosest.set(pCurX[i], pCurY[i], pCurZ[i]);
          const rDist = localRay.distanceToPoint(tmpClosest);
          if (rDist < pBaseR[i] * 2.2 + 0.09) {
            popPearl(i, time);
            popsThisFrame++;
          }
        }
        // Gentle organic breathing
        sc *= 1.0 + 0.045 * Math.sin(time * 2.4 + pPhase[i]);
      } else if (st === 1) {
        // POPPING: quick elastic swell then burst!
        pTimer[i] += safeDt;
        const t = pTimer[i];
        if (t < 0) {
          // Staggered domino wait before pop
          sc *= 1.0 + 0.14 * Math.sin(time * 26.0 + pPhase[i]);
        } else if (t < 0.065) {
          const k = t / 0.065;
          sc *= 1.0 + 0.48 * Math.sin(k * Math.PI * 0.5);
        } else {
          emitPopSpray(pCurX[i], pCurY[i], pCurZ[i]);
          pState[i] = 2; // WAITING FOR MITOSIS
          pTimer[i] = 0.28 + rng() * 0.55;
          pParent[i] = findAliveNeighbor(i);
          sc = 0.0001;
        }
      } else if (st === 2) {
        // Waiting briefly before a neighbor undergoes mitosis to replicate it!
        pTimer[i] -= safeDt;
        sc = 0.0001;
        if (pTimer[i] <= 0) {
          pState[i] = 3; // REPLICATING VIA MITOSIS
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
        // REPLICATING: buds cleanly out of neighbor parent & springs into vacant cluster slot!
        pTimer[i] += safeDt;
        const duration = 0.58;
        const u = Math.min(1, pTimer[i] / duration);
        // Springy biological overshoot curve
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

    // Step pop-spray burst mist particles (zero CPU/GPU upload when idle!)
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
          spVel[o + 1] -= 1.8 * safeDt;
          spVel[o] *= sprayDrag;
          spVel[o + 1] *= sprayDrag;
          spVel[o + 2] *= sprayDrag;
          spPos[o] += spVel[o] * safeDt;
          spPos[o + 1] += spVel[o + 1] * safeDt;
          spPos[o + 2] += spVel[o + 2] * safeDt;
          writeTRS(sprayArr, i, spPos[o], spPos[o + 1], spPos[o + 2], Math.max(0.0001, spLife[i] * 1.9));
        }
      }
      sprayMesh.instanceMatrix.needsUpdate = true;
      sprayActive = anyAlive;
    }

    // 3. Step 6 Large Translucent Soap/Jelly Bubbles (STRETCH, RESHAPE, SPRING BACK — NEVER POP!)
    for (let i = 0; i < heroBubbles.length; i++) {
      const b = heroBubbles[i];
      const isGrabbed = grabbedBubbleIdx === i;

      if (isGrabbed) {
        tmpPlaneNormal.copy(localRay.direction).negate().normalize();
        dragPlaneLocal.setFromNormalAndCoplanarPoint(tmpPlaneNormal, b.grabAnchorLocal);
        if (localRay.intersectPlane(dragPlaneLocal, hitPoint)) {
          // Elastic taffy pull in normalized bubble space (clamped gracefully so it stretches dramatically!)
          const delta = hitPoint.sub(b.grabAnchorLocal).divideScalar(b.radius);
          const len = delta.length();
          if (len > 1.05) delta.setLength(1.05);
          b.pullTarget.copy(delta);
          b.wobbleAmp = Math.min(0.16, 0.04 + len * 0.08);
          b.rippleAge = Math.min(b.rippleAge + safeDt * 0.5, 0.25);
        }
      } else {
        b.pullTarget.set(0, 0, 0);
      }

      // Hover/brush dimple when cursor glides across bubble membrane without grabbing
      if (!isGrabbed && pointerActive) {
        hitSphere.center.copy(b.center);
        hitSphere.radius = b.radius * 1.18;
        if (localRay.intersectSphere(hitSphere, hitPoint)) {
          const dirToHit = hitPoint.sub(b.center).normalize();
          const targetIndent = dirToHit.multiplyScalar(0.24 + Math.min(0.16, pointerSpeed * 0.035));
          b.indentPos.lerp(targetIndent, 1 - Math.exp(-safeDt * 14));
          // Gentle follow-pull when swiping fast past the bubble surface!
          b.pullVel.addScaledVector(ptrVelLocal, (0.38 / b.radius) * safeDt);
          b.wobbleAmp = Math.max(b.wobbleAmp, Math.min(0.12, 0.03 + pointerSpeed * 0.014));
          if (pointerSpeed > 1.2 && b.rippleAge > 0.28) {
            b.rippleAge = 0;
          }
        } else {
          b.indentPos.multiplyScalar(Math.exp(-safeDt * 7.5));
        }
      } else {
        b.indentPos.multiplyScalar(Math.exp(-safeDt * 9.0));
      }

      // Underdamped elastic Hooke jelly oscillator -> snaps back with lush wobbles to original sphere!
      const springK = isGrabbed ? 140.0 : 68.0;
      const damp = isGrabbed ? 14.0 : 3.9;
      tmpRel.subVectors(b.pullTarget, b.pullPos).multiplyScalar(springK);
      b.pullVel.addScaledVector(tmpRel, safeDt);
      b.pullVel.multiplyScalar(Math.exp(-damp * safeDt));
      b.pullPos.addScaledVector(b.pullVel, safeDt);

      // Clamp safety envelope
      if (b.pullPos.lengthSq() > 1.44) {
        b.pullPos.setLength(1.2);
      }

      b.wobbleAmp *= Math.exp(-safeDt * 1.9);
      b.wobblePhase += safeDt * (9.5 + b.wobbleAmp * 16.0);
      b.rippleAge = Math.min(8.0, b.rippleAge + safeDt);

      b.uPull.value.copy(b.pullPos);
      b.uIndent.value.copy(b.indentPos);
      b.uWobble.value.set(b.wobbleAmp, b.wobblePhase, 0, b.rippleAge);
      b.uTension.value = Math.min(1.0, b.pullPos.length() * 1.15 + b.wobbleAmp * 2.2);
    }

    // 4. Step 7 Glossy Marbled Lollipop Orbs (Spring-Pendulum Stalk Sway!)
    for (let i = 0; i < lollipopOrbs.length; i++) {
      const orb = lollipopOrbs[i];
      orb.chimeCooldown = Math.max(0, orb.chimeCooldown - safeDt);

      if (pointerActive && !isDraggingBubble && pointerSpeed > 0.2) {
        const d = localRay.distanceToPoint(orb.restTip);
        if (d < orb.radius * 2.1 + 0.14) {
          const prox = 1.0 - d / (orb.radius * 2.1 + 0.14);
          orb.rollVel -= ptrVelLocal.x * prox * 1.45 * safeDt * 12;
          orb.pitchVel += ptrVelLocal.y * prox * 1.45 * safeDt * 12;
          if (orb.chimeCooldown <= 0 && pointerSpeed > 1.6) {
            orb.chimeCooldown = 0.55;
            soundHooks?.onOrbChime?.(i);
          }
        }
      }

      // Ambient botanical micro-sway + Hooke spring restoration
      const breezeP = Math.sin(time * 1.3 + i * 1.7) * 0.025;
      const breezeR = Math.cos(time * 1.1 + i * 2.3) * 0.025;
      orb.pitchVel += (breezeP - orb.pitch) * 44.0 * safeDt;
      orb.rollVel += (breezeR - orb.roll) * 44.0 * safeDt;
      const damp = Math.exp(-safeDt * 3.4);
      orb.pitchVel *= damp;
      orb.rollVel *= damp;
      orb.pitch = THREE.MathUtils.clamp(orb.pitch + orb.pitchVel * safeDt, -0.42, 0.42);
      orb.roll = THREE.MathUtils.clamp(orb.roll + orb.rollVel * safeDt, -0.42, 0.42);
      orb.pivot.rotation.set(orb.pitch, 0, orb.roll);
    }

    // 5. Step Floating 3D Dandelion Pappus Parachutes (low-cortisol dipole wake + tumble + righting!)
    for (let i = 0; i < pappusCount; i++) {
      const p = pappusBodies[i];

      // Ambient woodland curl breeze + gentle bobbing thermal
      const fx = Math.sin(time * 0.45 + p.pos.y * 1.3 + p.seed * 6.28) * 0.14 + 0.05;
      const fy = Math.cos(time * 0.38 + p.pos.x * 1.1 + p.seed * 9.4) * 0.1;
      const fz = Math.sin(time * 0.32 + p.pos.z * 1.2 + p.seed * 4.1) * 0.08;

      // Home drift spring
      const hx = p.home.x + Math.sin(time * 0.22 + p.seed * 19.3) * 0.42;
      const hy = p.home.y + Math.cos(time * 0.17 + p.seed * 11.7) * 0.28;
      const hz = p.home.z + Math.sin(time * 0.15 + p.seed * 7.9) * 0.2;

      p.vel.x += ((fx - p.vel.x) * 2.1 + (hx - p.pos.x) * 0.42) * safeDt;
      p.vel.y += ((fy - p.vel.y) * 2.1 + (hy - p.pos.y) * 0.42) * safeDt;
      p.vel.z += ((fz - p.vel.z) * 2.1 + (hz - p.pos.z) * 0.42) * safeDt;

      // Swept cursor dipole air wake & graceful tumble kick
      if (pointerActive) {
        tmpRel.subVectors(p.pos, currPtrLocal);
        const dist = Math.max(0.08, tmpRel.length());
        if (dist < 1.15) {
          const w = Math.pow(1 - dist / 1.15, 2);
          tmpRel.divideScalar(dist);
          p.vel.addScaledVector(tmpRel, w * (1.8 + pointerSpeed * 0.45) * safeDt * 6.5);
          p.vel.addScaledVector(ptrVelLocal, w * 0.55 * safeDt * 6.0);
          p.angVel.x += tmpRel.z * w * 4.2 * safeDt;
          p.angVel.z -= tmpRel.x * w * 4.2 * safeDt;
        }
      }

      if (p.vel.lengthSq() > 16) p.vel.setLength(4);
      p.pos.addScaledVector(p.vel, safeDt);

      // Aerodynamic parachute righting torque (seed hangs down, canopy tilts into breeze!)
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

    // 6. Step Rising Moss Micro-Spores (hoisted damping + direct TRS instanceMatrix write)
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
    if (isWebGPU) {
      furMesh.count = targetFur;
    } else if (fallbackInstGeo) {
      fallbackInstGeo.instanceCount = targetFur;
    }
  };

  return {
    root,
    elementCount: furCount + pearlCount + pappusCount + sporeCount + heroBubbles.length,
    disposables,
    setQuality,
    tryGrabBubble,
    releaseBubble,
    triggerClick,
    update,
  };
}
