import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalLocal,
  normalView,
  normalWorld,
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
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { createSliceYielder, yieldToMain, type WorldBuildProgressCallback } from './asyncBuild';
import { createPorcelainMaterial } from './porcelainMaterial';

const _makeFloatUniform = (v: number) => uniform(v);
const _makeVec3Uniform = (v: THREE.Vector3) => uniform(v);
type FloatUniform = ReturnType<typeof _makeFloatUniform>;
type Vec3Uniform = ReturnType<typeof _makeVec3Uniform>;

export interface SharedWorldUniforms {
  uTime: FloatUniform;
  uPointer: Vec3Uniform;
  uPointerVel: Vec3Uniform;
  uPulse: FloatUniform;
  uOverclock: FloatUniform;
  uRipplePos: Vec3Uniform;
  uRippleAge: FloatUniform;
  uCamRight: Vec3Uniform;
  uCamUp: Vec3Uniform;
  uFocusZ: FloatUniform;
}

export interface BuiltWorldEntry {
  root: THREE.Group;
  elementCount: number;
  disposables: Array<{ dispose: () => void }>;
  setQuality?: (overclock: boolean) => void;
  tick?: (time: number, dt: number) => void;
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

function buildSculptedBellGeometry(opts: {
  radius: number;
  height: number;
  scallops: number;
  scallopAmp: number;
  segU: number;
  segV: number;
  velariumCurl: number;
  canalRidge: number;
}): THREE.BufferGeometry {
  const { radius, height, scallops, scallopAmp, segU, segV, velariumCurl, canalRidge } = opts;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const theta = v * Math.PI * 0.88;
    const flare = 1.0 + Math.pow(v, 2.8) * 0.24 - Math.pow(v, 6.2) * velariumCurl;
    const baseR = Math.sin(theta) * radius * flare;
    const baseY =
      Math.cos(theta) * height * 0.74 +
      (1.0 - v) * height * 0.22 -
      v * height * 0.14 +
      Math.pow(v, 5.0) * 0.08 * velariumCurl;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const phi = u * Math.PI * 2;
      const sWave = Math.sin(phi * scallops);
      const sSub = Math.cos(phi * (scallops * 0.5) + 0.5);
      const canal =
        Math.pow(Math.abs(Math.cos(phi * (scallops * 0.5))), 6.0) * canalRidge * Math.sin(v * Math.PI);
      const marginAmp = Math.pow(v, 2.4) * scallopAmp;

      const r = baseR * (1.0 + sWave * marginAmp + sSub * marginAmp * 0.35) + canal;
      const py = baseY + sWave * Math.pow(v, 3.0) * marginAmp * 0.82;
      verts.push(Math.cos(phi) * r, py, Math.sin(phi) * r);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildVolumetricOralArmGeometry(
  lengthArm: number,
  baseRadius: number,
  segY: number,
  segR: number,
  seed: number
): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const spineAngle = v * 3.8 + seed;
    const spineRad = (0.08 + v * 0.24) * Math.sin(v * Math.PI * 0.85 + 0.15);
    const cx = Math.cos(spineAngle) * spineRad;
    const cz = Math.sin(spineAngle) * spineRad;
    const cy = -v * lengthArm;

    const env = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.85 + 0.12) * (1.0 - v * 0.68);
    const rCore = Math.max(0.008, baseRadius * env);

    for (let ir = 0; ir <= segR; ir++) {
      const u = ir / segR;
      const theta = u * Math.PI * 2;
      const twist = theta + v * 7.5 + seed;
      const pleat1 = Math.sin(twist * 4.0) * 0.48;
      const pleat2 = Math.cos(twist * 8.0 - v * 18.0) * 0.16;
      const radialMod = 1.0 + (pleat1 + pleat2) * Math.sin(v * Math.PI);
      const r = rCore * Math.max(0.32, radialMod);
      const crestY = Math.sin(twist * 4.0) * Math.cos(v * 24.0 + seed) * 0.022 * env;

      verts.push(cx + Math.cos(theta) * r, cy + crestY, cz + Math.sin(theta) * r);
      uvs.push(u, v);
    }
  }

  const stride = segR + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = iy * stride + ir;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedGonadLobeGeometry(segU = 64, segV = 20): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    const arc = (u - 0.5) * Math.PI * 1.48;
    const endTaper = Math.sin(u * Math.PI);
    const majR = 0.23 + Math.sin(u * Math.PI * 5.0) * 0.022;
    const cx = Math.cos(arc) * majR;
    const cz = Math.sin(arc) * majR;
    const cy = Math.cos(u * Math.PI * 3.0) * 0.025;

    const tx = -Math.sin(arc);
    const tz = Math.cos(arc);
    const nx = Math.cos(arc);
    const nz = Math.sin(arc);

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const phi = v * Math.PI * 2;
      const fold = 1.0 + 0.24 * Math.sin(phi * 5.0 + u * 22.0) + 0.1 * Math.cos(phi * 3.0 - u * 14.0);
      const r = (0.024 + 0.052 * Math.pow(endTaper, 0.55)) * fold;

      const localN = Math.cos(phi) * r;
      const localY = Math.sin(phi) * r * 1.18;
      verts.push(
        cx + nx * localN + tx * 0.004 * Math.sin(u * 18.0),
        cy + localY,
        cz + nz * localN + tz * 0.004 * Math.sin(u * 18.0)
      );
      uvs.push(u, v);
    }
  }

  const stride = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * stride + iv;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCylindricalTentacleGeometry(
  lengthTent: number,
  baseR: number,
  segY = 44,
  segR = 6
): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const r = baseR * (1.0 - v * 0.82) * (1.0 + 0.16 * Math.sin(v * 34.0));
    const y = -v * lengthTent;
    for (let ir = 0; ir <= segR; ir++) {
      const u = ir / segR;
      const a = u * Math.PI * 2;
      verts.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push(u, v);
    }
  }

  const stride = segR + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = iy * stride + ir;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildTeardropPapillaGeometry(sides = 8): THREE.BufferGeometry {
  const rings = [
    { y: 0.0, r: 0.012 },
    { y: 0.16, r: 0.036 },
    { y: 0.45, r: 0.044 },
    { y: 0.78, r: 0.032 },
    { y: 0.94, r: 0.018 },
    { y: 1.0, r: 0.002 },
  ];
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < rings.length; i++) {
    for (let s = 0; s <= sides; s++) {
      const u = s / sides;
      const a = u * Math.PI * 2;
      verts.push(Math.cos(a) * rings[i].r, rings[i].y, Math.sin(a) * rings[i].r);
      uvs.push(u, rings[i].y);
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
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * WORLD 02 — ORIGIN: "ABYSSAL JELLYFISH" (High-Fidelity WebGPU + TSL Rebuild)
 * Built cooperatively across non-blocking main-thread slices with live progress reporting:
 *  - Full-width split-horizon liquid water meniscus + oblique caustic sun/moon light shafts
 *  - 24-scallop crystal blown-glass exumbrella + inner coronal mesoglea dome with sculpted radial canals
 *  - Backlit porcelain-coral 4-lobe sculpted gonad heart + manubrium + 640 micro-vesicle pearls
 *  - 4 true 3D volumetric pleated organza oral arms + 1,400 frill pearls
 *  - 1,100 sculpted bell-margin rhopalia & bioluminescent papillae
 *  - 28 rim-anchored tapered 3D cylindrical trailing tentacles + 1,960 glowing nematocyst beads
 *  - 360 3D specular refractive glass micro-bubbles (depth-writing for real macro DoF bokeh)
 */
export async function buildAbyssalJellyfishWorld(
  shared: SharedWorldUniforms,
  isMobile: boolean,
  onProgress?: WorldBuildProgressCallback,
  isCancelled?: () => boolean
): Promise<BuiltWorldEntry> {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = makeRng(0xab755a10);
  const maybeYield = createSliceYielder(6);

  const waterY = 1.62;
  const jellyX = 0.24;
  const jellyY = 0.14;

  const MAX_GONAD_BEADS = isMobile ? 280 : 640;
  const MAX_FRILL_PEARLS = isMobile ? 560 : 1400;
  const MAX_PAPILLAE = isMobile ? 480 : 1100;
  const TENTACLE_COUNT = isMobile ? 16 : 28;
  const MAX_NEMA_BEADS = isMobile ? 800 : 1960;
  const MAX_BUBBLES = isMobile ? 160 : 360;
  const totalCount = MAX_GONAD_BEADS + MAX_FRILL_PEARLS + MAX_PAPILLAE + MAX_NEMA_BEADS + MAX_BUBBLES;
  let builtCount = 0;

  const emitProgress = (pct: number) => {
    onProgress?.({
      percent: Math.min(86, Math.round(pct)),
      current: builtCount,
      total: totalCount,
      phase: 'geometry',
    });
  };

  emitProgress(4);

  const jellyRoot = new THREE.Group();
  jellyRoot.position.set(jellyX, jellyY, 0);
  root.add(jellyRoot);

  // Fixed 1.0x meditative biological jet-propulsion rhythm (no speed menu)
  const swimCycle = shared.uTime.mul(1.52);

  const evalTouchActivation = Fn(([wPos]: [THREE.Node<'vec3'>]) => {
    const dPtr = length(wPos.sub(shared.uPointer));
    const ptrGlow = exp(dPtr.mul(dPtr).mul(-0.92));
    const velBoost = clamp(length(shared.uPointerVel).mul(0.16), float(0.0), float(0.6));
    const cDist = length(wPos.sub(shared.uRipplePos));
    const clickRing = pow(max(float(0.0), sin(cDist.mul(6.0).sub(shared.uRippleAge.mul(10.5)))), float(2.0))
      .mul(exp(cDist.mul(-0.42)))
      .mul(exp(shared.uRippleAge.mul(-0.85)));
    return clamp(
      ptrGlow.mul(float(0.65).add(velBoost)).add(clickRing.mul(1.3)).add(shared.uPulse.mul(0.8)),
      float(0.0),
      float(1.0)
    );
  });

  // =========================================================================
  // 1. SEAMLESS SPLIT-HORIZON WATER MENISCUS + OBLIQUE CAUSTIC LIGHT SHAFTS
  // =========================================================================
  const waterGeo = new THREE.PlaneGeometry(36, 36, isMobile ? 44 : 68, isMobile ? 44 : 68);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  waterMat.positionNode = Fn(() => {
    const p = positionLocal;
    const t = shared.uTime;
    const s1 = sin(p.x.mul(0.82).add(t.mul(1.08))).mul(0.075);
    const s2 = cos(p.x.mul(1.85).sub(p.z.mul(1.18)).sub(t.mul(1.42))).mul(0.038);
    const s3 = sin(p.x.mul(3.8).add(p.z.mul(2.2)).add(t.mul(2.25))).mul(0.017);

    const rDist = length(vec2(p.x.sub(shared.uRipplePos.x), p.z.sub(shared.uRipplePos.z)));
    const clickRipple = sin(rDist.mul(6.6).sub(shared.uRippleAge.mul(13.5)))
      .mul(exp(rDist.mul(-0.3)))
      .mul(exp(shared.uRippleAge.mul(-0.95)))
      .mul(float(0.18).add(shared.uPulse.mul(0.22)));

    return vec3(p.x, p.y.add(s1).add(s2).add(s3).add(clickRipple), p.z);
  })();

  waterMat.colorNode = Fn(() => {
    const p = positionLocal;
    const t = shared.uTime;
    const n1 = mx_fractal_noise_float(
      vec3(p.x.mul(0.68).add(t.mul(0.22)), p.z.mul(0.72).sub(t.mul(0.18)), t.mul(0.15)),
      3,
      2.0,
      0.52
    );
    const caustic = pow(saturate(float(1.0).sub(abs(n1).mul(2.7))), float(3.2));
    const rDist = length(vec2(p.x.sub(shared.uRipplePos.x), p.z.sub(shared.uRipplePos.z)));
    const ringGlow = pow(max(float(0.0), sin(rDist.mul(6.6).sub(shared.uRippleAge.mul(13.5)))), float(3.2))
      .mul(exp(rDist.mul(-0.26)))
      .mul(exp(shared.uRippleAge.mul(-0.9)));

    const radialFade = smoothstep(float(15.0), float(2.2), length(p.xz));
    const darkAqua = vec3(0.025, 0.11, 0.16);
    const silverCaustic = vec3(0.80, 0.96, 1.0);
    const col = mix(darkAqua, silverCaustic, caustic.mul(0.85)).add(vec3(0.9, 0.98, 1.0).mul(ringGlow.mul(1.1)));
    return vec4(col, radialFade.mul(float(0.14).add(caustic.mul(0.54)).add(ringGlow.mul(0.45))));
  })();

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, waterY, 0);
  waterMesh.renderOrder = 7;
  waterMesh.frustumCulled = false;
  root.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // Oblique underwater refracted caustic light shafts
  const rayGeo = new THREE.PlaneGeometry(18, 3.6, 1, 1);
  const rayMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  rayMat.colorNode = Fn(() => {
    const u = uv();
    const t = shared.uTime;
    const slant = u.x.mul(10.0).add(float(1.0).sub(u.y).mul(1.55));
    const n1 = mx_fractal_noise_float(vec3(slant.mul(0.75).add(t.mul(0.22)), t.mul(0.14), float(0.5)), 2, 2.0, 0.5);
    const n2 = sin(slant.mul(2.1).sub(t.mul(0.65)).add(n1.mul(2.8))).mul(0.5).add(0.5);
    const beam = pow(n2, float(3.2))
      .mul(smoothstep(float(0.0), float(0.85), u.y))
      .mul(smoothstep(float(1.0), float(0.88), u.y));
    const sideMask = smoothstep(float(0.08), float(0.38), u.x).mul(smoothstep(float(0.98), float(0.72), u.x));
    const beamCol = vec3(0.84, 0.96, 1.0);
    return vec4(beamCol.mul(beam.mul(sideMask).mul(0.28)), beam.mul(sideMask).mul(0.26));
  })();
  const rayMesh = new THREE.Mesh(rayGeo, rayMat);
  rayMesh.position.set(0.2, waterY - 1.65, -1.35);
  rayMesh.renderOrder = 1;
  rayMesh.frustumCulled = false;
  root.add(rayMesh);
  disposables.push(rayGeo, rayMat);

  await yieldToMain();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }
  emitProgress(14);

  // =========================================================================
  // 2. LIVING HEART: 4 SCULPTED PORCELAIN-CORAL GONADS + MANUBRIUM + 640 BEADS
  // =========================================================================
  const gonadGeo = buildSculptedGonadLobeGeometry(isMobile ? 42 : 68, isMobile ? 14 : 20);
  disposables.push(gonadGeo);

  const gonadAlbedo = Fn(() => {
    const st = uv();
    const foldRidge = sin(st.y.mul(31.4159).add(st.x.mul(22.0))).mul(0.5).add(0.5);
    const deepCoral = vec3(0.68, 0.14, 0.12);
    const warmAmber = vec3(0.96, 0.44, 0.22);
    const pearlCrown = vec3(0.97, 0.90, 0.84);
    const base = mix(deepCoral, warmAmber, smoothstep(float(0.15), float(0.75), foldRidge));
    return mix(base, pearlCrown, pow(foldRidge, float(4.0)).mul(0.55));
  })();

  const gonadMat = createPorcelainMaterial({
    albedoNode: gonadAlbedo,
    sssColor: new THREE.Color('#ff4d1a'),
    sssStrength: 1.35,
    wetness: 0.94,
    thicknessNode: float(0.88),
    aoNode: sin(uv().y.mul(31.4159).add(uv().x.mul(22.0))).mul(0.28).add(0.72),
    rimColor: new THREE.Color('#a6f2ff'),
    rimStrength: 0.46,
    roughness: 0.16,
  });

  gonadMat.positionNode = Fn(() => {
    const p = positionLocal;
    const bob = sin(swimCycle.sub(0.75)).mul(0.08).add(shared.uPulse.mul(0.1));
    const swell = float(1.0).add(sin(swimCycle.sub(0.35)).mul(0.065)).add(shared.uPulse.mul(0.08));
    return vec3(p.x.mul(swell), p.y.mul(swell).add(bob), p.z.mul(swell));
  })();
  disposables.push(gonadMat);

  const gonadGroup = new THREE.Group();
  gonadGroup.position.set(0, 0.46, 0);
  jellyRoot.add(gonadGroup);

  for (let lobe = 0; lobe < 4; lobe++) {
    const ang = (lobe / 4) * Math.PI * 2 + Math.PI * 0.25;
    const m = new THREE.Mesh(gonadGeo, gonadMat);
    m.position.set(Math.cos(ang) * 0.26, 0, Math.sin(ang) * 0.26);
    m.rotation.set(0.24 * Math.sin(ang), -ang + Math.PI * 0.5, 0.24 * Math.cos(ang));
    gonadGroup.add(m);
  }

  const manubriumGeo = buildVolumetricOralArmGeometry(0.68, 0.19, isMobile ? 22 : 32, isMobile ? 14 : 20, 0.3);
  const manubriumMat = createPorcelainMaterial({
    albedoNode: mix(vec3(0.95, 0.88, 0.84), vec3(0.92, 0.42, 0.32), smoothstep(float(0.6), float(0.0), uv().y)),
    sssColor: new THREE.Color('#ff5e2b'),
    sssStrength: 1.05,
    wetness: 0.9,
    thicknessNode: float(0.78),
    rimColor: new THREE.Color('#bcefff'),
    rimStrength: 0.42,
    roughness: 0.2,
  });
  manubriumMat.positionNode = Fn(() => {
    const p = positionLocal;
    const bob = sin(swimCycle.sub(0.65)).mul(0.08).add(shared.uPulse.mul(0.09));
    const swell = float(1.0).add(sin(swimCycle.sub(0.5)).mul(0.05));
    return vec3(p.x.mul(swell), p.y.add(bob), p.z.mul(swell));
  })();
  disposables.push(manubriumGeo, manubriumMat);
  const manubriumMesh = new THREE.Mesh(manubriumGeo, manubriumMat);
  manubriumMesh.position.set(0, 0.46, 0);
  jellyRoot.add(manubriumMesh);

  // Shared micro-pearl geometry (Icosahedron(0/1) cuts >1.3M redundant micro-triangles vs detail=2!)
  const beadGeo = new THREE.IcosahedronGeometry(1.0, isMobile ? 0 : 1);
  disposables.push(beadGeo);

  const gonadBeadInst = new THREE.InstancedBufferGeometry();
  gonadBeadInst.index = beadGeo.index;
  gonadBeadInst.attributes.position = beadGeo.attributes.position;
  gonadBeadInst.attributes.normal = beadGeo.attributes.normal;
  gonadBeadInst.attributes.uv = beadGeo.attributes.uv;
  gonadBeadInst.instanceCount = MAX_GONAD_BEADS;

  const gBeadPos = new Float32Array(MAX_GONAD_BEADS * 3);
  const gBeadMeta = new Float32Array(MAX_GONAD_BEADS * 3);
  for (let i = 0; i < MAX_GONAD_BEADS; i++) {
    const lobe = i % 4;
    const ang = (lobe / 4) * Math.PI * 2 + Math.PI * 0.25;
    const u = rng();
    const arc = (u - 0.5) * Math.PI * 1.44;
    const majR = 0.23 + Math.sin(u * Math.PI * 5.0) * 0.022;
    const phi = rng() * Math.PI * 2;
    const tubeR = (0.042 + 0.036 * Math.sin(u * Math.PI)) * (0.85 + rng() * 0.35);

    const lx = Math.cos(arc) * (majR + Math.cos(phi) * tubeR);
    const ly = Math.sin(phi) * tubeR * 1.15;
    const lz = Math.sin(arc) * (majR + Math.cos(phi) * tubeR);

    const ca = Math.cos(-ang + Math.PI * 0.5);
    const sa = Math.sin(-ang + Math.PI * 0.5);
    gBeadPos[i * 3] = Math.cos(ang) * 0.26 + lx * ca + lz * sa;
    gBeadPos[i * 3 + 1] = 0.46 + ly;
    gBeadPos[i * 3 + 2] = Math.sin(ang) * 0.26 - lx * sa + lz * ca;

    gBeadMeta[i * 3] = 0.011 + Math.pow(rng(), 1.8) * 0.022;
    gBeadMeta[i * 3 + 1] = rng() * Math.PI * 2;
    gBeadMeta[i * 3 + 2] = rng();
  }
  builtCount += MAX_GONAD_BEADS;
  gonadBeadInst.setAttribute('aHome', new THREE.InstancedBufferAttribute(gBeadPos, 3));
  gonadBeadInst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(gBeadMeta, 3));
  disposables.push(gonadBeadInst);

  const gonadBeadMat = createPorcelainMaterial({
    albedoNode: mix(vec3(1.0, 0.56, 0.28), vec3(0.98, 0.94, 0.90), attribute('aMeta', 'vec3').z),
    sssColor: new THREE.Color('#ff3e10'),
    sssStrength: 1.4,
    wetness: 0.98,
    thicknessNode: float(0.95),
    rimColor: new THREE.Color('#96f2ff'),
    rimStrength: 0.5,
    roughness: 0.1,
  });
  gonadBeadMat.positionNode = Fn(() => {
    const home = attribute('aHome', 'vec3');
    const meta = attribute('aMeta', 'vec3');
    const bob = sin(swimCycle.sub(0.75)).mul(0.08).add(shared.uPulse.mul(0.1));
    const swell = float(1.0).add(sin(swimCycle.sub(0.35)).mul(0.065));
    const pulseScl = float(1.0).add(sin(swimCycle.add(meta.y)).mul(0.18));
    const center = vec3(home.x.mul(swell), home.y.add(bob), home.z.mul(swell));
    return center.add(positionLocal.mul(meta.x.mul(pulseScl)));
  })();
  disposables.push(gonadBeadMat);
  const gonadBeadMesh = new THREE.Mesh(gonadBeadInst, gonadBeadMat);
  gonadBeadMesh.frustumCulled = false;
  jellyRoot.add(gonadBeadMesh);

  await maybeYield();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }
  emitProgress(28);

  // =========================================================================
  // 3. FOUR VOLUMETRIC 3D PLEATED ORGANZA ORAL ARMS (Merged into 1 Shader / 1 Draw Call!) + 1,400 FRILL PEARLS
  // =========================================================================
  const armSpecs = [
    { angle: 0.35, rad: 0.2, len: 2.02, width: 0.16, seed: 1.1 },
    { angle: 1.92, rad: 0.22, len: 2.22, width: 0.175, seed: 2.7 },
    { angle: 3.48, rad: 0.19, len: 1.95, width: 0.155, seed: 4.3 },
    { angle: 5.05, rad: 0.21, len: 2.15, width: 0.165, seed: 5.9 },
  ];

  {
    const armGeos: Array<{ geo: THREE.BufferGeometry; rx: number; rz: number; seed: number }> = [];
    let totalVerts = 0;
    let totalIdx = 0;
    for (const spec of armSpecs) {
      const rx = Math.cos(spec.angle) * spec.rad;
      const rz = Math.sin(spec.angle) * spec.rad;
      const g = buildVolumetricOralArmGeometry(
        spec.len,
        spec.width,
        isMobile ? 36 : 58,
        isMobile ? 14 : 20,
        spec.seed
      );
      totalVerts += g.attributes.position.count;
      totalIdx += g.index ? g.index.count : 0;
      armGeos.push({ geo: g, rx, rz, seed: spec.seed });
    }

    const mPos = new Float32Array(totalVerts * 3);
    const mNorm = new Float32Array(totalVerts * 3);
    const mUv = new Float32Array(totalVerts * 2);
    const mMeta = new Float32Array(totalVerts * 3); // rx, rz, seed
    const mIdx = new Uint32Array(totalIdx);

    let vOff = 0;
    let iOff = 0;
    for (const entry of armGeos) {
      const posArr = entry.geo.attributes.position.array as Float32Array;
      const normArr = entry.geo.attributes.normal.array as Float32Array;
      const uvArr = entry.geo.attributes.uv.array as Float32Array;
      const vCount = entry.geo.attributes.position.count;
      mPos.set(posArr, vOff * 3);
      mNorm.set(normArr, vOff * 3);
      mUv.set(uvArr, vOff * 2);
      for (let k = 0; k < vCount; k++) {
        const o = (vOff + k) * 3;
        mMeta[o] = entry.rx;
        mMeta[o + 1] = entry.rz;
        mMeta[o + 2] = entry.seed;
      }
      if (entry.geo.index) {
        const idxArr = entry.geo.index.array;
        for (let k = 0; k < idxArr.length; k++) {
          mIdx[iOff + k] = idxArr[k] + vOff;
        }
        iOff += idxArr.length;
      }
      vOff += vCount;
      entry.geo.dispose();
    }

    const mergedArmGeo = new THREE.BufferGeometry();
    mergedArmGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    mergedArmGeo.setAttribute('normal', new THREE.BufferAttribute(mNorm, 3));
    mergedArmGeo.setAttribute('uv', new THREE.BufferAttribute(mUv, 2));
    mergedArmGeo.setAttribute('aArmMeta', new THREE.BufferAttribute(mMeta, 3));
    mergedArmGeo.setIndex(new THREE.BufferAttribute(mIdx, 1));

    const armAlbedo = Fn(() => {
      const st = uv();
      const sNode = attribute('aArmMeta', 'vec3').z;
      const act = evalTouchActivation(positionWorld);
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const ph = st.y.mul(5.0).add(viewDot.mul(3.2)).add(shared.uTime.mul(0.8)).add(sNode);
      const prism = vec3(
        cos(ph).mul(0.5).add(0.5),
        cos(ph.add(2.094)).mul(0.5).add(0.5),
        cos(ph.add(4.188)).mul(0.5).add(0.5)
      );
      const upperCoral = vec3(0.96, 0.72, 0.66);
      const moonIvory = vec3(0.92, 0.96, 0.99);
      const iceEdge = vec3(0.76, 0.93, 1.0);
      const pleatHighlight = smoothstep(
        float(0.25),
        float(0.95),
        abs(sin(st.x.mul(12.566).add(st.y.mul(7.5)).add(sNode)))
      );
      const base = mix(
        upperCoral,
        mix(moonIvory, iceEdge, pleatHighlight.mul(0.55)),
        smoothstep(float(0.05), float(0.65), st.y)
      );
      return mix(base, prism, float(0.1).add(act.mul(0.74)));
    })();

    const armMat = createPorcelainMaterial({
      albedoNode: armAlbedo,
      sssColor: new THREE.Color('#ff7248'),
      sssStrength: 0.85,
      wetness: 0.86,
      thicknessNode: smoothstep(float(0.0), float(0.9), uv().y).mul(0.65).add(0.35),
      aoNode: abs(sin(uv().x.mul(12.566).add(uv().y.mul(7.5)).add(attribute('aArmMeta', 'vec3').z))).mul(0.45).add(0.55),
      rimColor: new THREE.Color('#7ee8ff'),
      rimStrength: 0.52,
      roughness: 0.18,
    });

    armMat.positionNode = Fn(() => {
      const p = positionLocal;
      const v = uv().y;
      const meta = attribute('aArmMeta', 'vec3');
      const sNode = meta.z;
      const swayX = sin(swimCycle.sub(v.mul(3.6)).add(sNode)).mul(0.22).mul(v);
      const swayZ = cos(swimCycle.sub(v.mul(3.1)).sub(sNode)).mul(0.18).mul(v);
      const bobY = sin(swimCycle.sub(0.65)).mul(0.085).add(shared.uPulse.mul(0.11));

      const baseP = vec3(p.x.add(meta.x).add(swayX), p.y.add(bobY), p.z.add(meta.y).add(swayZ));
      const worldApprox = baseP.add(vec3(jellyX, jellyY - 0.04, 0.0));
      const toPtr = worldApprox.sub(shared.uPointer);
      const d = max(length(toPtr), float(0.26));
      const push = toPtr.div(d).mul(exp(d.mul(d).mul(-0.65)).mul(v.mul(0.52)));
      return baseP.add(push);
    })();

    const mergedArmsMesh = new THREE.Mesh(mergedArmGeo, armMat);
    mergedArmsMesh.position.set(0, -0.04, 0);
    mergedArmsMesh.frustumCulled = false;
    jellyRoot.add(mergedArmsMesh);
    disposables.push(mergedArmGeo, armMat);
    await maybeYield();
  }

  const frillPearlInst = new THREE.InstancedBufferGeometry();
  frillPearlInst.index = beadGeo.index;
  frillPearlInst.attributes.position = beadGeo.attributes.position;
  frillPearlInst.attributes.normal = beadGeo.attributes.normal;
  frillPearlInst.attributes.uv = beadGeo.attributes.uv;
  frillPearlInst.instanceCount = MAX_FRILL_PEARLS;

  const fPosArr = new Float32Array(MAX_FRILL_PEARLS * 3);
  const fMetaArr = new Float32Array(MAX_FRILL_PEARLS * 4);
  for (let i = 0; i < MAX_FRILL_PEARLS; i++) {
    const spec = armSpecs[i % 4];
    const rx = Math.cos(spec.angle) * spec.rad;
    const rz = Math.sin(spec.angle) * spec.rad;
    const v = 0.06 + rng() * 0.9;
    const spineAngle = v * 3.8 + spec.seed;
    const spineRad = (0.08 + v * 0.24) * Math.sin(v * Math.PI * 0.85 + 0.15);
    const cx = rx + Math.cos(spineAngle) * spineRad;
    const cz = rz + Math.sin(spineAngle) * spineRad;
    const cy = -0.04 - v * spec.len;

    const env = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.85 + 0.12) * (1.0 - v * 0.68);
    const crestIdx = Math.floor(rng() * 4);
    const theta = crestIdx * Math.PI * 0.5 + Math.PI * 0.125 - v * 7.5 - spec.seed + (rng() - 0.5) * 0.16;
    const r = Math.max(0.012, spec.width * env * 1.48);

    fPosArr[i * 3] = cx + Math.cos(theta) * r;
    fPosArr[i * 3 + 1] = cy;
    fPosArr[i * 3 + 2] = cz + Math.sin(theta) * r;

    fMetaArr[i * 4] = v;
    fMetaArr[i * 4 + 1] = spec.seed;
    fMetaArr[i * 4 + 2] = (0.008 + rng() * 0.014) * (1.15 - v * 0.55);
    fMetaArr[i * 4 + 3] = rng() * Math.PI * 2;
  }
  builtCount += MAX_FRILL_PEARLS;
  frillPearlInst.setAttribute('aHome', new THREE.InstancedBufferAttribute(fPosArr, 3));
  frillPearlInst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(fMetaArr, 4));
  disposables.push(frillPearlInst);

  const frillPearlMat = createPorcelainMaterial({
    albedoNode: Fn(() => {
      const meta = attribute('aMeta', 'vec4');
      const spark = pow(max(float(0.0), sin(swimCycle.mul(2.0).sub(meta.x.mul(10.0)).add(meta.w))), float(6.0));
      const basePearl = mix(vec3(0.98, 0.94, 0.90), vec3(0.76, 0.95, 1.0), meta.x);
      return mix(basePearl, vec3(0.67, 0.97, 0.08), spark.mul(0.55));
    })(),
    sssColor: new THREE.Color('#4ae8ff'),
    sssStrength: 1.1,
    wetness: 0.98,
    thicknessNode: float(0.9),
    rimColor: new THREE.Color('#ffffff'),
    rimStrength: 0.55,
    roughness: 0.08,
  });
  frillPearlMat.positionNode = Fn(() => {
    const home = attribute('aHome', 'vec3');
    const meta = attribute('aMeta', 'vec4');
    const v = meta.x;
    const seed = meta.y;
    const scl = meta.z;
    const swayX = sin(swimCycle.sub(v.mul(3.6)).add(seed)).mul(0.22).mul(v);
    const swayZ = cos(swimCycle.sub(v.mul(3.1)).sub(seed)).mul(0.18).mul(v);
    const bobY = sin(swimCycle.sub(0.65)).mul(0.085).add(shared.uPulse.mul(0.11));
    const center = vec3(home.x.add(swayX), home.y.add(bobY), home.z.add(swayZ));
    return center.add(positionLocal.mul(scl));
  })();
  disposables.push(frillPearlMat);
  const frillPearlMesh = new THREE.Mesh(frillPearlInst, frillPearlMat);
  frillPearlMesh.frustumCulled = false;
  jellyRoot.add(frillPearlMesh);

  await maybeYield();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }
  emitProgress(46);

  // =========================================================================
  // 4. 1,100 SCULPTED BELL-MARGIN RHOPALIA & BIOLUMINESCENT PAPILLAE
  // =========================================================================
  const papillaBase = buildTeardropPapillaGeometry(isMobile ? 6 : 8);
  const papillaInst = new THREE.InstancedBufferGeometry();
  papillaInst.index = papillaBase.index;
  papillaInst.attributes.position = papillaBase.attributes.position;
  papillaInst.attributes.normal = papillaBase.attributes.normal;
  papillaInst.attributes.uv = papillaBase.attributes.uv;
  papillaInst.instanceCount = MAX_PAPILLAE;

  const pUVArr = new Float32Array(MAX_PAPILLAE * 2);
  const pMetaArr = new Float32Array(MAX_PAPILLAE * 4);
  for (let i = 0; i < MAX_PAPILLAE; i++) {
    const phi = (i / MAX_PAPILLAE) * Math.PI * 2 + (rng() - 0.5) * 0.015;
    const vRow = 0.87 + rng() * 0.11;
    pUVArr[i * 2] = phi;
    pUVArr[i * 2 + 1] = vRow;

    const isRhop = i % 46 === 0 ? 1.0 : 0.0;
    pMetaArr[i * 4] = isRhop > 0.5 ? 0.18 + rng() * 0.05 : 0.065 + rng() * 0.075;
    pMetaArr[i * 4 + 1] = isRhop > 0.5 ? 0.72 : 0.36 + rng() * 0.24;
    pMetaArr[i * 4 + 2] = rng() * Math.PI * 2;
    pMetaArr[i * 4 + 3] = isRhop;
  }
  builtCount += MAX_PAPILLAE;
  papillaInst.setAttribute('aBellUV', new THREE.InstancedBufferAttribute(pUVArr, 2));
  papillaInst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(pMetaArr, 4));
  disposables.push(papillaBase, papillaInst);

  const papillaAlbedo = Fn(() => {
    const st = uv();
    const meta = attribute('aMeta', 'vec4');
    const isRhop = meta.w;
    const bioPulse = pow(
      max(float(0.0), sin(swimCycle.sub(meta.z).add(attribute('aBellUV', 'vec2').x.mul(3.0)))),
      float(5.0)
    );
    const pearlStem = vec3(0.92, 0.96, 1.0);
    const bioTip = mix(vec3(0.32, 0.92, 1.0), vec3(0.67, 0.97, 0.08), bioPulse);
    const obsidianEye = vec3(0.015, 0.02, 0.032);
    const normalPap = mix(pearlStem, bioTip, smoothstep(float(0.55), float(0.96), st.y));
    const rhopCol = mix(vec3(0.96, 0.52, 0.26), obsidianEye, smoothstep(float(0.45), float(0.82), st.y));
    return mix(normalPap, rhopCol, isRhop);
  })();

  const papillaMat = createPorcelainMaterial({
    albedoNode: papillaAlbedo,
    sssColor: new THREE.Color('#3de6ff'),
    sssStrength: 1.05,
    wetness: 0.96,
    thicknessNode: smoothstep(float(0.2), float(0.95), uv().y),
    rimColor: new THREE.Color('#e0f9ff'),
    rimStrength: 0.48,
    roughness: 0.12,
  });

  papillaMat.positionNode = Fn(() => {
    const bUV = attribute('aBellUV', 'vec2');
    const meta = attribute('aMeta', 'vec4');
    const phi = bUV.x;
    const v = bUV.y;
    const len = meta.x;
    const radScale = meta.y;
    const phs = meta.z;

    const theta = v.mul(3.14159265 * 0.88);
    const flare = float(1.0).add(pow(v, float(2.8)).mul(0.24)).sub(pow(v, float(6.2)).mul(0.16));
    const sWave = sin(phi.mul(24.0));
    const sSub = cos(phi.mul(12.0).add(0.5));
    const marginAmp = pow(v, float(2.4)).mul(0.068);
    const baseR = sin(theta)
      .mul(1.26)
      .mul(flare)
      .mul(float(1.0).add(sWave.mul(marginAmp)).add(sSub.mul(marginAmp).mul(0.35)));
    const baseY = cos(theta)
      .mul(1.08 * 0.74)
      .add(float(1.0).sub(v).mul(1.08 * 0.22))
      .sub(v.mul(1.08 * 0.14))
      .add(pow(v, float(5.0)).mul(0.08 * 0.16))
      .add(sWave.mul(pow(v, float(3.0))).mul(marginAmp).mul(0.82));

    const contract = sin(swimCycle.sub(v.mul(2.1))).mul(0.12).add(shared.uPulse.mul(0.18)).mul(v);
    const radExp = float(1.0).sub(contract);
    const bob = sin(swimCycle.sub(0.6)).mul(0.085).add(shared.uPulse.mul(0.11));

    const rootPos = vec3(cos(phi).mul(baseR).mul(radExp), baseY.add(bob), sin(phi).mul(baseR).mul(radExp));

    const outDir = vec3(cos(phi), float(0.0), sin(phi));
    const sway = sin(swimCycle.sub(1.8).add(phs)).mul(0.32).add(contract.mul(1.6));
    const axisY = normalize(vec3(outDir.x.mul(float(0.32).add(sway)), float(-1.0), outDir.z.mul(float(0.32).add(sway))));
    const tanX = normalize(cross(vec3(0, 1, 0), outDir));
    const tanZ = normalize(cross(axisY, tanX));

    return rootPos
      .add(tanX.mul(positionLocal.x.mul(radScale)))
      .add(axisY.mul(positionLocal.y.mul(len)))
      .add(tanZ.mul(positionLocal.z.mul(radScale)));
  })();
  disposables.push(papillaMat);
  const papillaMesh = new THREE.Mesh(papillaInst, papillaMat);
  papillaMesh.frustumCulled = false;
  jellyRoot.add(papillaMesh);

  await maybeYield();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }
  emitProgress(62);

  // =========================================================================
  // 5. 28 RIM-ANCHORED 3D CYLINDRICAL TENTACLES + 1,960 NEMATOCYST BEADS
  // =========================================================================
  const tentacleSpecs: Array<{ phi: number; rRoot: number; yRoot: number; len: number; baseR: number; phase: number }> = [];
  for (let i = 0; i < TENTACLE_COUNT; i++) {
    const phi = (i / TENTACLE_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.07;
    const vRow = 0.90 + rng() * 0.07;
    const theta = vRow * Math.PI * 0.88;
    const flare = 1.0 + Math.pow(vRow, 2.8) * 0.24 - Math.pow(vRow, 6.2) * 0.16;
    const sWave = Math.sin(phi * 24.0);
    const marginAmp = Math.pow(vRow, 2.4) * 0.068;
    const rRoot = Math.sin(theta) * 1.22 * flare * (1.0 + sWave * marginAmp);
    const yRoot =
      Math.cos(theta) * 1.08 * 0.74 +
      (1.0 - vRow) * 1.08 * 0.22 -
      vRow * 1.08 * 0.14 +
      Math.pow(vRow, 5.0) * 0.08 * 0.16 +
      sWave * Math.pow(vRow, 3.0) * marginAmp * 0.82;
    tentacleSpecs.push({
      phi,
      rRoot,
      yRoot,
      len: 1.55 + rng() * 0.95,
      baseR: 0.0085 + rng() * 0.0055,
      phase: rng() * Math.PI * 2,
    });
  }

  // Single GPU-instanced tentacle mesh (1 PBR shader + 1 draw call instead of 28 separate pipelines!)
  const unitTentGeo = buildCylindricalTentacleGeometry(1.0, 1.0, isMobile ? 24 : 38, 6);
  const tentInst = new THREE.InstancedBufferGeometry();
  tentInst.index = unitTentGeo.index;
  tentInst.attributes.position = unitTentGeo.attributes.position;
  tentInst.attributes.normal = unitTentGeo.attributes.normal;
  tentInst.attributes.uv = unitTentGeo.attributes.uv;
  tentInst.instanceCount = TENTACLE_COUNT;

  const tentRootArr = new Float32Array(TENTACLE_COUNT * 4); // rx, yRoot, rz, phi
  const tentShapeArr = new Float32Array(TENTACLE_COUNT * 3); // len, baseR, phase
  for (let idx = 0; idx < tentacleSpecs.length; idx++) {
    const ts = tentacleSpecs[idx];
    const rx = Math.cos(ts.phi) * ts.rRoot;
    const rz = Math.sin(ts.phi) * ts.rRoot;
    tentRootArr[idx * 4] = rx;
    tentRootArr[idx * 4 + 1] = ts.yRoot;
    tentRootArr[idx * 4 + 2] = rz;
    tentRootArr[idx * 4 + 3] = ts.phi;

    tentShapeArr[idx * 3] = ts.len;
    tentShapeArr[idx * 3 + 1] = ts.baseR;
    tentShapeArr[idx * 3 + 2] = ts.phase;
  }
  tentInst.setAttribute('aTentRoot', new THREE.InstancedBufferAttribute(tentRootArr, 4));
  tentInst.setAttribute('aTentShape', new THREE.InstancedBufferAttribute(tentShapeArr, 3));

  const tMat = createPorcelainMaterial({
    albedoNode: Fn(() => {
      const v = uv().y;
      const phsNode = attribute('aTentShape', 'vec3').z;
      const act = evalTouchActivation(positionWorld);
      const ph = v.mul(6.0).add(shared.uTime.mul(0.8)).add(phsNode);
      const prism = vec3(
        cos(ph).mul(0.5).add(0.5),
        cos(ph.add(2.094)).mul(0.5).add(0.5),
        cos(ph.add(4.188)).mul(0.5).add(0.5)
      );
      const silk = mix(vec3(0.95, 0.98, 1.0), vec3(0.62, 0.88, 0.98), v);
      return mix(silk, prism, float(0.12).add(act.mul(0.75)));
    })(),
    sssColor: new THREE.Color('#56d8ff'),
    sssStrength: 0.9,
    wetness: 0.94,
    thicknessNode: float(0.85),
    rimColor: new THREE.Color('#ffffff'),
    rimStrength: 0.45,
    roughness: 0.14,
  });

  tMat.positionNode = Fn(() => {
    const p = positionLocal;
    const v = uv().y;
    const rootA = attribute('aTentRoot', 'vec4'); // rx, yRoot, rz, phi
    const shape = attribute('aTentShape', 'vec3'); // len, baseR, phase
    const phiNode = rootA.w;
    const phsNode = shape.z;

    const scaledP = vec3(p.x.mul(shape.y), p.y.mul(shape.x), p.z.mul(shape.y));
    const contract = sin(swimCycle.sub(1.9)).mul(0.12).add(shared.uPulse.mul(0.16));
    const rootScale = float(1.0).sub(contract);
    const bob = sin(swimCycle.sub(0.6)).mul(0.085).add(shared.uPulse.mul(0.11));

    const swayX = sin(swimCycle.sub(v.mul(4.2)).add(phsNode)).mul(0.26).mul(v);
    const swayZ = cos(swimCycle.sub(v.mul(3.6)).sub(phsNode)).mul(0.22).mul(v);
    const flareOut = cos(phiNode).mul(v.mul(0.14));
    const flareOutZ = sin(phiNode).mul(v.mul(0.14));

    const px = scaledP.x.add(rootA.x.mul(rootScale)).add(swayX).add(flareOut);
    const py = scaledP.y.add(rootA.y).add(bob);
    const pz = scaledP.z.add(rootA.z.mul(rootScale)).add(swayZ).add(flareOutZ);
    const pos = vec3(px, py, pz);

    const worldP = pos.add(vec3(jellyX, jellyY, 0.0));
    const toPtr = worldP.sub(shared.uPointer);
    const d = max(length(toPtr), float(0.24));
    const wake = toPtr.div(d).mul(exp(d.mul(d).mul(-0.62)).mul(v.mul(0.65)));
    return pos.add(wake);
  })();

  const tentMesh = new THREE.Mesh(tentInst, tMat);
  tentMesh.frustumCulled = false;
  jellyRoot.add(tentMesh);
  disposables.push(unitTentGeo, tentInst, tMat);
  await maybeYield();

  const nemaInst = new THREE.InstancedBufferGeometry();
  nemaInst.index = beadGeo.index;
  nemaInst.attributes.position = beadGeo.attributes.position;
  nemaInst.attributes.normal = beadGeo.attributes.normal;
  nemaInst.attributes.uv = beadGeo.attributes.uv;
  nemaInst.instanceCount = MAX_NEMA_BEADS;

  const nRootArr = new Float32Array(MAX_NEMA_BEADS * 4);
  const nMetaArr = new Float32Array(MAX_NEMA_BEADS * 4);
  for (let i = 0; i < MAX_NEMA_BEADS; i++) {
    const ts = tentacleSpecs[i % TENTACLE_COUNT];
    const rank = Math.floor(i / TENTACLE_COUNT);
    const v = 0.03 + (rank / (MAX_NEMA_BEADS / TENTACLE_COUNT)) * 0.95;
    nRootArr[i * 4] = Math.cos(ts.phi) * ts.rRoot;
    nRootArr[i * 4 + 1] = Math.sin(ts.phi) * ts.rRoot;
    nRootArr[i * 4 + 2] = ts.len;
    nRootArr[i * 4 + 3] = ts.yRoot;

    nMetaArr[i * 4] = v;
    nMetaArr[i * 4 + 1] = ts.phase;
    nMetaArr[i * 4 + 2] = (0.009 + (rank % 5 === 0 ? 0.008 : 0.0025)) * (1.0 - v * 0.58);
    nMetaArr[i * 4 + 3] = ts.phi;
  }
  builtCount += MAX_NEMA_BEADS;
  nemaInst.setAttribute('aRoot', new THREE.InstancedBufferAttribute(nRootArr, 4));
  nemaInst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(nMetaArr, 4));
  disposables.push(nemaInst);

  const nemaMat = createPorcelainMaterial({
    albedoNode: Fn(() => {
      const meta = attribute('aMeta', 'vec4');
      const pulse = pow(max(float(0.0), sin(swimCycle.mul(2.0).sub(meta.x.mul(14.0)).add(meta.y))), float(8.0));
      const basePearl = mix(vec3(0.97, 0.99, 1.0), vec3(0.58, 0.92, 1.0), meta.x);
      return mix(basePearl, vec3(0.67, 0.97, 0.08), pulse.mul(0.75));
    })(),
    sssColor: new THREE.Color('#66f0ff'),
    sssStrength: 1.25,
    wetness: 1.0,
    thicknessNode: float(0.95),
    rimColor: new THREE.Color('#ffffff'),
    rimStrength: 0.65,
    roughness: 0.06,
  });

  nemaMat.positionNode = Fn(() => {
    const aRoot = attribute('aRoot', 'vec4');
    const meta = attribute('aMeta', 'vec4');
    const rx = aRoot.x;
    const rz = aRoot.y;
    const len = aRoot.z;
    const yRoot = aRoot.w;
    const v = meta.x;
    const phs = meta.y;
    const rad = meta.z;
    const phi = meta.w;

    const contract = sin(swimCycle.sub(1.9)).mul(0.12).add(shared.uPulse.mul(0.16));
    const rootScale = float(1.0).sub(contract);
    const bob = sin(swimCycle.sub(0.6)).mul(0.085).add(shared.uPulse.mul(0.11));

    const swayX = sin(swimCycle.sub(v.mul(4.2)).add(phs)).mul(0.26).mul(v);
    const swayZ = cos(swimCycle.sub(v.mul(3.6)).sub(phs)).mul(0.22).mul(v);
    const cx = rx.mul(rootScale).add(swayX).add(cos(phi).mul(v.mul(0.14)));
    const cy = v.mul(len).negate().add(yRoot).add(bob);
    const cz = rz.mul(rootScale).add(swayZ).add(sin(phi).mul(v.mul(0.14)));
    const center = vec3(cx, cy, cz);

    const worldP = center.add(vec3(jellyX, jellyY, 0.0));
    const toPtr = worldP.sub(shared.uPointer);
    const d = max(length(toPtr), float(0.24));
    const wake = toPtr.div(d).mul(exp(d.mul(d).mul(-0.62)).mul(v.mul(0.65)));
    return center.add(wake).add(positionLocal.mul(rad));
  })();
  disposables.push(nemaMat);
  const nemaMesh = new THREE.Mesh(nemaInst, nemaMat);
  nemaMesh.frustumCulled = false;
  jellyRoot.add(nemaMesh);

  await maybeYield();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }
  emitProgress(74);

  // =========================================================================
  // 6. DUAL-LAYER CRYSTAL BLOWN-GLASS EXUMBRELLA & CORONAL MESOGLEA BELL
  // =========================================================================
  const buildGlassBellLayer = (opts: {
    radius: number;
    height: number;
    scallops: number;
    scallopAmp: number;
    velariumCurl: number;
    canalRidge: number;
    phaseLag: number;
    baseAlpha: number;
    rimAlpha: number;
    hueOffset: number;
    isOuterGlass: boolean;
    renderOrder: number;
  }) => {
    const geo = buildSculptedBellGeometry({
      radius: opts.radius,
      height: opts.height,
      scallops: opts.scallops,
      scallopAmp: opts.scallopAmp,
      segU: isMobile ? 84 : 148,
      segV: isMobile ? 54 : 88,
      velariumCurl: opts.velariumCurl,
      canalRidge: opts.canalRidge,
    });

    const mat = new THREE.MeshPhysicalNodeMaterial({
      transparent: true,
      depthWrite: false,
      roughness: opts.isOuterGlass ? 0.03 : 0.11,
      metalness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      envMapIntensity: opts.isOuterGlass ? 2.4 : 1.5,
      side: THREE.DoubleSide,
    });

    const lag = float(opts.phaseLag);
    const hueOff = float(opts.hueOffset);

    mat.positionNode = Fn(() => {
      const p = positionLocal;
      const v = uv().y;
      const swim = swimCycle.sub(v.mul(2.1)).sub(lag);
      const contract = sin(swim).mul(0.12).add(shared.uPulse.mul(0.18)).mul(v);
      const radExp = float(1.0).sub(contract);
      const bob = sin(swimCycle.sub(0.6).sub(lag.mul(0.4))).mul(0.085).add(shared.uPulse.mul(0.11));

      const displaced = vec3(p.x.mul(radExp), p.y.add(bob), p.z.mul(radExp));
      const worldP = displaced.add(vec3(jellyX, jellyY, 0.0));
      const toPtr = worldP.sub(shared.uPointer);
      const d = max(length(toPtr), float(0.28));
      const ptrIndent = toPtr.div(d).mul(exp(d.mul(d).mul(-0.85)).mul(float(0.12).add(v.mul(0.24))));
      return displaced.add(ptrIndent);
    })();

    mat.normalNode = Fn(() => {
      const st = uv();
      const phi = st.x.mul(6.2831853);
      const radialRipple = sin(phi.mul(opts.isOuterGlass ? 16.0 : 24.0)).mul(0.065).mul(sin(st.y.mul(3.14159)));
      const coronalMuscle = cos(st.y.mul(opts.isOuterGlass ? 42.0 : 68.0))
        .mul(opts.isOuterGlass ? 0.02 : 0.055)
        .mul(smoothstep(float(0.35), float(0.95), st.y));
      return normalize(normalLocal.add(vec3(radialRipple, coronalMuscle, radialRipple.negate())));
    })();

    const evalFilm = Fn(() => {
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const fres = pow(viewDot.oneMinus(), float(opts.isOuterGlass ? 2.55 : 1.85));
      const swirl = mx_fractal_noise_float(
        positionLocal.mul(2.1).add(vec3(shared.uTime.mul(0.16), shared.uTime.mul(-0.12), hueOff.mul(3.0))),
        3,
        2.0,
        0.5
      );
      const act = evalTouchActivation(positionWorld);
      const thick = float(1.15).add(swirl.mul(0.45)).add(viewDot.mul(1.05)).add(act.mul(1.65)).add(hueOff);
      const ph = thick.mul(6.2831853);
      const rainbow = vec3(
        cos(ph).mul(0.5).add(0.5),
        cos(ph.add(2.094)).mul(0.5).add(0.5),
        cos(ph.add(4.188)).mul(0.5).add(0.5)
      );
      return vec4(rainbow, fres);
    });

    const film = evalFilm();
    const act = evalTouchActivation(positionWorld);

    mat.colorNode = Fn(() => {
      const st = uv();
      const pureWhite = vec3(0.98, 0.995, 1.0);
      const iceBlue = vec3(0.76, 0.92, 0.99);
      const pearl = mix(iceBlue, pureWhite, smoothstep(float(0.95), float(0.1), st.y));
      return vec4(mix(pearl, film.rgb, float(0.16).add(act.mul(0.78))), float(1.0));
    })();

    mat.opacityNode = Fn(() => {
      const st = uv();
      const margin = smoothstep(float(1.0), float(0.92), st.y);
      const sharpF = pow(film.a, float(opts.isOuterGlass ? 1.3 : 1.05));
      return clamp(
        float(opts.baseAlpha).add(sharpF.mul(opts.rimAlpha)).add(act.mul(0.14)).mul(margin),
        float(0.0),
        float(0.86)
      );
    })();

    mat.emissiveNode = Fn(() => {
      const st = uv();
      const nW = normalize(normalWorld);
      const vDir = normalize(cameraPosition.sub(positionWorld));
      const Lkey = normalize(vec3(0.52, 0.78, 0.56));
      const Hkey = normalize(Lkey.add(vDir));

      const specSharp = pow(max(dot(nW, Hkey), float(0.0)), float(140.0)).mul(opts.isOuterGlass ? 2.4 : 1.1);
      const specBroad = pow(max(dot(nW, Hkey), float(0.0)), float(34.0)).mul(0.38);

      const canalMask = pow(abs(cos(st.x.mul(Math.PI * 16.0))), float(14.0))
        .mul(smoothstep(float(0.06), float(0.88), st.y));
      const nerveWave = pow(max(float(0.0), sin(swimCycle.sub(st.y.mul(5.2)))), float(5.0));
      // Inspect Overclock — Abyssal Biolume Cascade: continuous synaptic neon surge & heightened glass prism!
      const ocCascade = pow(max(float(0.0), sin(shared.uTime.mul(3.6).sub(st.y.mul(9.5)).add(st.x.mul(12.566)))), float(4.0)).mul(shared.uOverclock);
      const nerveCol = mix(vec3(0.75, 0.96, 1.0), vec3(0.67, 0.97, 0.08), clamp(nerveWave.mul(0.65).add(ocCascade.mul(0.95)), float(0.0), float(1.0)));

      const muscleRing = opts.isOuterGlass
        ? float(0.0)
        : pow(sin(st.y.mul(56.0)).mul(0.5).add(0.5), float(4.0))
            .mul(smoothstep(float(0.35), float(0.9), st.y))
            .mul(0.16);

      const heartBounce = vec3(1.0, 0.44, 0.22).mul(smoothstep(float(0.78), float(0.12), st.y)).mul(float(0.16).add(shared.uOverclock.mul(0.28)));
      const prismCol = mix(vec3(0.95, 0.98, 1.0), film.rgb, clamp(float(0.18).add(act.mul(0.82)).add(shared.uOverclock.mul(0.58)), float(0.0), float(1.0)));
      return vec3(1.0, 0.99, 0.98)
        .mul(specSharp.add(specBroad))
        .add(nerveCol.mul(canalMask.mul(float(0.32).add(nerveWave.mul(0.72)).add(ocCascade.mul(1.45))).add(muscleRing)))
        .add(heartBounce)
        .add(prismCol.mul(film.a.mul(float(0.45).add(act.mul(1.4)).add(shared.uOverclock.mul(0.75)))));
    })();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = opts.renderOrder;
    mesh.frustumCulled = false;
    jellyRoot.add(mesh);
    disposables.push(geo, mat);
    return mesh;
  };

  const innerGlassBell = buildGlassBellLayer({
    radius: 1.02,
    height: 0.9,
    scallops: 12,
    scallopAmp: 0.048,
    velariumCurl: 0.08,
    canalRidge: 0.014,
    phaseLag: 0.34,
    baseAlpha: 0.065,
    rimAlpha: 0.56,
    hueOffset: 0.32,
    isOuterGlass: false,
    renderOrder: 4,
  });

  await maybeYield();

  buildGlassBellLayer({
    radius: 1.26,
    height: 1.08,
    scallops: 24,
    scallopAmp: 0.068,
    velariumCurl: 0.16,
    canalRidge: 0.022,
    phaseLag: 0.0,
    baseAlpha: 0.045,
    rimAlpha: 0.78,
    hueOffset: 0.04,
    isOuterGlass: true,
    renderOrder: 5,
  });

  // =========================================================================
  // 7. 360 3D REFRACTIVE GLASS MICRO-BUBBLES (100% GPU TSL, Zero CPU Tick!)
  // =========================================================================
  const bubInst = new THREE.InstancedBufferGeometry();
  bubInst.index = beadGeo.index;
  bubInst.attributes.position = beadGeo.attributes.position;
  bubInst.attributes.normal = beadGeo.attributes.normal;
  bubInst.attributes.uv = beadGeo.attributes.uv;
  bubInst.instanceCount = MAX_BUBBLES;

  const bubHomeArr = new Float32Array(MAX_BUBBLES * 3);
  const bubMetaArr = new Float32Array(MAX_BUBBLES * 3); // scl, phase, speed
  for (let i = 0; i < MAX_BUBBLES; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 0.75 + rng() * 3.1;
    const zBand = i % 3 === 0 ? 1.15 + rng() * 1.85 : -3.0 + rng() * 4.2;
    bubHomeArr[i * 3] = jellyX + Math.cos(a) * rad;
    bubHomeArr[i * 3 + 1] = -2.2 + rng() * 3.7;
    bubHomeArr[i * 3 + 2] = zBand;
    bubMetaArr[i * 3] = 0.006 + Math.pow(rng(), 2.2) * 0.022;
    bubMetaArr[i * 3 + 1] = rng() * Math.PI * 2;
    bubMetaArr[i * 3 + 2] = 0.4 + rng() * 0.5;
  }
  builtCount += MAX_BUBBLES;
  bubInst.setAttribute('aBubHome', new THREE.InstancedBufferAttribute(bubHomeArr, 3));
  bubInst.setAttribute('aBubMeta', new THREE.InstancedBufferAttribute(bubMetaArr, 3));

  const bubMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#dff6ff'),
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.2,
  });
  bubMat.positionNode = Fn(() => {
    const home = attribute('aBubHome', 'vec3');
    const meta = attribute('aBubMeta', 'vec3');
    const ang = shared.uTime.mul(meta.z).add(meta.y);
    const drift = vec3(sin(ang).mul(0.14), cos(ang.mul(0.85)).mul(0.18), sin(ang.add(1.3)).mul(0.1));
    return home.add(drift).add(positionLocal.mul(meta.x));
  })();
  const bubMesh = new THREE.Mesh(bubInst, bubMat);
  bubMesh.frustumCulled = false;
  root.add(bubMesh);
  disposables.push(bubInst, bubMat);
  emitProgress(86);

  return {
    root,
    elementCount: totalCount,
    disposables,
    setQuality(overclock: boolean) {
      // Ghost trims overdraw & micro-instances (~32% density + single outer glass bell); Overclock unlocks 100% + both bells!
      innerGlassBell.visible = overclock;
      tentInst.instanceCount = overclock ? TENTACLE_COUNT : Math.max(10, Math.round(TENTACLE_COUNT * 0.58));
      gonadBeadInst.instanceCount = overclock ? MAX_GONAD_BEADS : Math.round(MAX_GONAD_BEADS * 0.34);
      frillPearlInst.instanceCount = overclock ? MAX_FRILL_PEARLS : Math.round(MAX_FRILL_PEARLS * 0.32);
      papillaInst.instanceCount = overclock ? MAX_PAPILLAE : Math.round(MAX_PAPILLAE * 0.34);
      nemaInst.instanceCount = overclock ? MAX_NEMA_BEADS : Math.round(MAX_NEMA_BEADS * 0.32);
      bubInst.instanceCount = overclock ? MAX_BUBBLES : Math.round(MAX_BUBBLES * 0.35);
    },
  };
}
