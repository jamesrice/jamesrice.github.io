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
import { createPorcelainMaterial } from './materials';
import type { MorphSpecimenHandle } from './ocularGyroid';

const PHASE_LABELS = [
  'Phase 01 — Diastole Expansion',
  'Phase 02 — Velarium Jet Pulse',
  'Phase 03 — Synaptic Biolume Surge',
  'Phase 04 — Abyssal Drift Equilibrium',
] as const;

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
 * High-resolution 24-scallop jellyfish bell dome with upturned velarium lip,
 * radial gastrovascular canal relief, and smooth vertex normals.
 */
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
    // Organic dome profile: broad translucent crown -> subtle waist -> upturned velarium flare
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
      const canal = Math.pow(Math.abs(Math.cos(phi * (scallops * 0.5))), 6.0) * canalRidge * Math.sin(v * Math.PI);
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

/**
 * Sculpted volumetric 3D pleated oral arm:
 * Closed helical tubular cross-section with 5 organic undulating longitudinal ruffles
 * so the arm has real thickness, lush backlit SSS folds, and ZERO flat-paper-edge artifacts!
 */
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
    // Organic helical spine path descending from manubrium core
    const spineAngle = v * 3.8 + seed;
    const spineRad = (0.08 + v * 0.24) * Math.sin(v * Math.PI * 0.85 + 0.15);
    const cx = Math.cos(spineAngle) * spineRad;
    const cz = Math.sin(spineAngle) * spineRad;
    const cy = -v * lengthArm;

    // Swells lushly in upper-mid third, then tapers organically to a curled velvet tip
    const env = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.85 + 0.12) * (1.0 - v * 0.68);
    const rCore = Math.max(0.008, baseRadius * env);

    for (let ir = 0; ir <= segR; ir++) {
      const u = ir / segR;
      const theta = u * Math.PI * 2;
      const twist = theta + v * 7.5 + seed;

      // 4 deep organic organza pleats with secondary micro-fluting
      const pleat1 = Math.sin(twist * 4.0) * 0.48;
      const pleat2 = Math.cos(twist * 8.0 - v * 18.0) * 0.16;
      const radialMod = 1.0 + (pleat1 + pleat2) * Math.sin(v * Math.PI);
      const r = rCore * Math.max(0.32, radialMod);

      // Slight vertical crinkle along outer pleat crests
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

/**
 * True 3D sculpted horseshoe gonad lobe with convoluted biological folds (replaces basic TorusGeometry).
 */
function buildSculptedGonadLobeGeometry(segU = 64, segV = 20): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    // Open horseshoe arc spanning 250° with swollen organic folds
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
      // Fluted convoluted biological cross-section (not a smooth donut!)
      const fold = 1.0 + 0.24 * Math.sin(phi * 5.0 + u * 22.0) + 0.1 * Math.cos(phi * 3.0 - u * 14.0);
      const r = (0.024 + 0.052 * Math.pow(endTaper, 0.55)) * fold;

      const localN = Math.cos(phi) * r;
      const localY = Math.sin(phi) * r * 1.18;

      verts.push(cx + nx * localN + tx * 0.004 * Math.sin(u * 18.0), cy + localY, cz + nz * localN + tz * 0.004 * Math.sin(u * 18.0));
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

/**
 * True 3D cylindrical tapered trailing tentacle (replaces flat unlit PlaneGeometry ribbons).
 */
function buildCylindricalTentacleGeometry(
  lengthTent: number,
  baseR: number,
  segY = 48,
  segR = 7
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

/**
 * Sculpted teardrop micro-papilla / rhopalium organ for bell margin & oral frills.
 */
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
 * REBUILT BACKLANDS SPECIMEN — "ABYSSAL JELLYFISH" (High-Fidelity WebGPU + TSL Rebuild)
 * Preserves the iconic soul of Backlands 02 Origin (crystal-white blown-glass moon jellyfish beneath
 * a shimmering liquid meniscus, erupting into spectral thin-film refraction on touch/pulse), elevated
 * to macro-photography museum fidelity:
 *   1. Sculpted 24-scallop crystal blown-glass exumbrella with raised branching gastrovascular canals,
 *      dual-lobe wet specular, and reactive thin-film spectral refraction
 *   2. Phase-lagged inner mesoglea bell with fine concentric coronal muscle striations
 *   3. Living Heart: 4 sculpted convoluted porcelain-coral gonad horseshoes + central manubrium +
 *      640 packed micro-vesicle pearls glowing with warm backlit Subsurface Scattering (SSS)
 *   4. 1,100 sculpted rhopalia & bioluminescent margin papillae fringing all 24 bell scallops
 *   5. 4 true 3D volumetric pleated organza oral arms (zero flat paper strips!) stitched with
 *      1,400 glossy nematocyst pearls
 *   6. 28 tapered 3D cylindrical trailing tentacles strung with 1,960 micro-beaded nematocyst nodes
 *   7. Overhead shifting refractive liquid meniscus + oblique caustic light shafts + 360 3D micro-bubbles
 */
export function createAbyssalJellyfishSpecimen(): MorphSpecimenHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = makeRng(0xab755a10);

  const uPhase = uniform(0.0); // 0..2*PI exact seamless closed loop (2 jet-propulsion pulses per loop)
  const uPointer = uniform(new THREE.Vector3(0, 0, 2));
  const uPointerActive = uniform(0.0);
  const uPulse = uniform(0.0);
  const uStudioLight = uniform(0.0);

  // Center the organism gracefully so macro orbit frames the bell crown, glowing heart, and cascading arms
  const jellyRoot = new THREE.Group();
  jellyRoot.position.set(0, 0.34, 0);
  root.add(jellyRoot);

  // Shared GPU propulsion kinematics helper (exact integer multiples of uPhase -> 100% seamless loop!)
  const swimCycle = uPhase.mul(2.0); // 2 full meditative jet-propulsion beats per loop

  // Shared thin-film spectral activation around cursor & click shockwave
  const evalTouchActivation = Fn(([wPos]: [THREE.Node<'vec3'>]) => {
    const dPtr = length(wPos.sub(uPointer));
    const ptrGlow = exp(dPtr.mul(dPtr).mul(-0.95)).mul(uPointerActive);
    const wave = pow(max(float(0.0), sin(length(wPos).mul(5.5).sub(uPulse.mul(9.0)))), float(2.0)).mul(uPulse);
    return clamp(ptrGlow.mul(0.95).add(wave.mul(1.25)).add(uPulse.mul(0.45)), float(0.0), float(1.0));
  });

  // =========================================================================
  // 1. LIVING HEART: 4 SCULPTED CONVOLUTED GONAD HORSESHOES + MANUBRIUM CORE
  //    (Writes real hardware depth + warm backlit porcelain SSS radiating through the glass bell!)
  // =========================================================================
  const gonadGeo = buildSculptedGonadLobeGeometry(72, 22);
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
    const bob = sin(swimCycle.sub(0.75)).mul(0.08).add(uPulse.mul(0.1));
    const swell = float(1.0).add(sin(swimCycle.sub(0.35)).mul(0.065)).add(uPulse.mul(0.08));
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

  // Central sculpted manubrium stem connecting the 4 gonads into the oral arms
  const manubriumGeo = buildVolumetricOralArmGeometry(0.68, 0.19, 32, 20, 0.3);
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
    const bob = sin(swimCycle.sub(0.65)).mul(0.08).add(uPulse.mul(0.09));
    const swell = float(1.0).add(sin(swimCycle.sub(0.5)).mul(0.05));
    return vec3(p.x.mul(swell), p.y.add(bob), p.z.mul(swell));
  })();
  disposables.push(manubriumGeo, manubriumMat);
  const manubriumMesh = new THREE.Mesh(manubriumGeo, manubriumMat);
  manubriumMesh.position.set(0, 0.46, 0);
  jellyRoot.add(manubriumMesh);

  // 640 packed translucent micro-vesicle beads along the 4 horseshoe gonad folds!
  const MAX_GONAD_BEADS = 640;
  const beadGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const gonadBeadInst = new THREE.InstancedBufferGeometry();
  gonadBeadInst.index = beadGeo.index;
  gonadBeadInst.attributes.position = beadGeo.attributes.position;
  gonadBeadInst.attributes.normal = beadGeo.attributes.normal;
  gonadBeadInst.attributes.uv = beadGeo.attributes.uv;
  gonadBeadInst.instanceCount = MAX_GONAD_BEADS;

  const gBeadPos = new Float32Array(MAX_GONAD_BEADS * 3);
  const gBeadMeta = new Float32Array(MAX_GONAD_BEADS * 3); // scale, phase, tint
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

    // Rotate lobe into its quadrant around the crown
    const ca = Math.cos(-ang + Math.PI * 0.5);
    const sa = Math.sin(-ang + Math.PI * 0.5);
    gBeadPos[i * 3] = Math.cos(ang) * 0.26 + lx * ca + lz * sa;
    gBeadPos[i * 3 + 1] = 0.46 + ly;
    gBeadPos[i * 3 + 2] = Math.sin(ang) * 0.26 - lx * sa + lz * ca;

    gBeadMeta[i * 3] = 0.011 + Math.pow(rng(), 1.8) * 0.022;
    gBeadMeta[i * 3 + 1] = rng() * Math.PI * 2;
    gBeadMeta[i * 3 + 2] = rng();
  }
  gonadBeadInst.setAttribute('aHome', new THREE.InstancedBufferAttribute(gBeadPos, 3));
  gonadBeadInst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(gBeadMeta, 3));
  disposables.push(beadGeo, gonadBeadInst);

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
    const bob = sin(swimCycle.sub(0.75)).mul(0.08).add(uPulse.mul(0.1));
    const swell = float(1.0).add(sin(swimCycle.sub(0.35)).mul(0.065));
    const pulseScl = float(1.0).add(sin(swimCycle.add(meta.y)).mul(0.18));
    const center = vec3(home.x.mul(swell), home.y.add(bob), home.z.mul(swell));
    return center.add(positionLocal.mul(meta.x.mul(pulseScl)));
  })();
  disposables.push(gonadBeadMat);
  const gonadBeadMesh = new THREE.Mesh(gonadBeadInst, gonadBeadMat);
  gonadBeadMesh.frustumCulled = false;
  jellyRoot.add(gonadBeadMesh);

  // =========================================================================
  // 2. FOUR TRUE 3D VOLUMETRIC PLEATED ORGANZA ORAL ARMS + 1,400 FRILL PEARLS
  // =========================================================================
  const armSpecs = [
    { angle: 0.35, rad: 0.2, len: 2.05, width: 0.16, seed: 1.1 },
    { angle: 1.92, rad: 0.22, len: 2.25, width: 0.175, seed: 2.7 },
    { angle: 3.48, rad: 0.19, len: 1.98, width: 0.155, seed: 4.3 },
    { angle: 5.05, rad: 0.21, len: 2.18, width: 0.165, seed: 5.9 },
  ];

  const oralArmMatBase = (seedVal: number, rootX: number, rootZ: number) => {
    const sNode = float(seedVal);
    const armAlbedo = Fn(() => {
      const st = uv();
      const act = evalTouchActivation(positionWorld);
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const ph = st.y.mul(5.0).add(viewDot.mul(3.2)).add(uPhase.mul(2.0)).add(sNode);
      const prism = vec3(
        cos(ph).mul(0.5).add(0.5),
        cos(ph.add(2.094)).mul(0.5).add(0.5),
        cos(ph.add(4.188)).mul(0.5).add(0.5)
      );
      // Warm pearlescent coral near the manubrium -> cool moonlit ivory-ice along the cascading folds
      const upperCoral = vec3(0.96, 0.72, 0.66);
      const moonIvory = vec3(0.92, 0.96, 0.99);
      const iceEdge = vec3(0.76, 0.93, 1.0);
      const pleatHighlight = smoothstep(float(0.25), float(0.95), abs(sin(st.x.mul(12.566).add(st.y.mul(7.5)).add(sNode))));
      const base = mix(upperCoral, mix(moonIvory, iceEdge, pleatHighlight.mul(0.55)), smoothstep(float(0.05), float(0.65), st.y));
      return mix(base, prism, float(0.10).add(act.mul(0.72)));
    })();

    const mat = createPorcelainMaterial({
      albedoNode: armAlbedo,
      sssColor: new THREE.Color('#ff7248'),
      sssStrength: 0.85,
      wetness: 0.86,
      thicknessNode: smoothstep(float(0.0), float(0.9), uv().y).mul(0.65).add(0.35),
      aoNode: abs(sin(uv().x.mul(12.566).add(uv().y.mul(7.5)).add(sNode))).mul(0.45).add(0.55),
      rimColor: new THREE.Color('#7ee8ff'),
      rimStrength: 0.52,
      roughness: 0.18,
    });

    mat.positionNode = Fn(() => {
      const p = positionLocal;
      const v = uv().y;
      const swayX = sin(swimCycle.sub(v.mul(3.6)).add(sNode)).mul(0.22).mul(v);
      const swayZ = cos(swimCycle.sub(v.mul(3.1)).sub(sNode)).mul(0.18).mul(v);
      const bobY = sin(swimCycle.sub(0.65)).mul(0.085).add(uPulse.mul(0.11));

      const baseP = vec3(p.x.add(swayX), p.y.add(bobY), p.z.add(swayZ));
      const worldApprox = baseP.add(vec3(rootX, 0.24, rootZ));
      const toPtr = worldApprox.sub(uPointer);
      const d = max(length(toPtr), float(0.26));
      const push = toPtr.div(d).mul(exp(d.mul(d).mul(-0.65)).mul(uPointerActive).mul(v.mul(0.55)));
      return baseP.add(push);
    })();
    return mat;
  };

  for (const spec of armSpecs) {
    const rx = Math.cos(spec.angle) * spec.rad;
    const rz = Math.sin(spec.angle) * spec.rad;
    const armGeo = buildVolumetricOralArmGeometry(spec.len, spec.width, 72, 24, spec.seed);
    const armMat = oralArmMatBase(spec.seed, rx, rz);
    const m = new THREE.Mesh(armGeo, armMat);
    m.position.set(rx, -0.04, rz);
    jellyRoot.add(m);
    disposables.push(armGeo, armMat);
  }

  // 1,400 glossy beaded nematocyst pearls stitched along the outer ruffled crests of the 4 oral arms!
  const MAX_FRILL_PEARLS = 1400;
  const frillPearlInst = new THREE.InstancedBufferGeometry();
  frillPearlInst.index = beadGeo.index;
  frillPearlInst.attributes.position = beadGeo.attributes.position;
  frillPearlInst.attributes.normal = beadGeo.attributes.normal;
  frillPearlInst.attributes.uv = beadGeo.attributes.uv;
  frillPearlInst.instanceCount = MAX_FRILL_PEARLS;

  const fPosArr = new Float32Array(MAX_FRILL_PEARLS * 3);
  const fMetaArr = new Float32Array(MAX_FRILL_PEARLS * 4); // v, seed, scale, bioPhase
  for (let i = 0; i < MAX_FRILL_PEARLS; i++) {
    const spec = armSpecs[i % 4];
    const rx = Math.cos(spec.angle) * spec.rad;
    const rz = Math.sin(spec.angle) * spec.rad;
    const v = 0.06 + rng() * 0.90;
    const spineAngle = v * 3.8 + spec.seed;
    const spineRad = (0.08 + v * 0.24) * Math.sin(v * Math.PI * 0.85 + 0.15);
    const cx = rx + Math.cos(spineAngle) * spineRad;
    const cz = rz + Math.sin(spineAngle) * spineRad;
    const cy = -0.04 - v * spec.len;

    const env = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.85 + 0.12) * (1.0 - v * 0.68);
    // Snap pearls directly onto one of the 4 outer ruffle crests!
    const crestIdx = Math.floor(rng() * 4);
    const theta = (crestIdx * Math.PI * 0.5 + Math.PI * 0.125) - v * 7.5 - spec.seed + (rng() - 0.5) * 0.16;
    const r = Math.max(0.012, spec.width * env * 1.48);

    fPosArr[i * 3] = cx + Math.cos(theta) * r;
    fPosArr[i * 3 + 1] = cy;
    fPosArr[i * 3 + 2] = cz + Math.sin(theta) * r;

    fMetaArr[i * 4] = v;
    fMetaArr[i * 4 + 1] = spec.seed;
    fMetaArr[i * 4 + 2] = (0.008 + rng() * 0.014) * (1.15 - v * 0.55);
    fMetaArr[i * 4 + 3] = rng() * Math.PI * 2;
  }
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
    const bobY = sin(swimCycle.sub(0.65)).mul(0.085).add(uPulse.mul(0.11));
    const center = vec3(home.x.add(swayX), home.y.add(bobY), home.z.add(swayZ));
    return center.add(positionLocal.mul(scl));
  })();
  disposables.push(frillPearlMat);
  const frillPearlMesh = new THREE.Mesh(frillPearlInst, frillPearlMat);
  frillPearlMesh.frustumCulled = false;
  jellyRoot.add(frillPearlMesh);

  // =========================================================================
  // 3. 1,100 SCULPTED BELL-MARGIN RHOPALIA & BIOLUMINESCENT PAPILLAE
  //    (Dense anatomical fringe lining all 24 scallops of the velarium rim!)
  // =========================================================================
  const MAX_PAPILLAE = 1100;
  const papillaBase = buildTeardropPapillaGeometry(8);
  const papillaInst = new THREE.InstancedBufferGeometry();
  papillaInst.index = papillaBase.index;
  papillaInst.attributes.position = papillaBase.attributes.position;
  papillaInst.attributes.normal = papillaBase.attributes.normal;
  papillaInst.attributes.uv = papillaBase.attributes.uv;
  papillaInst.instanceCount = MAX_PAPILLAE;

  const pUVArr = new Float32Array(MAX_PAPILLAE * 2); // phi, vRow (0.86..0.99)
  const pMetaArr = new Float32Array(MAX_PAPILLAE * 4); // length, radius, phase, isObsidianRhopalium
  for (let i = 0; i < MAX_PAPILLAE; i++) {
    const phi = (i / MAX_PAPILLAE) * Math.PI * 2 + (rng() - 0.5) * 0.015;
    const vRow = 0.87 + rng() * 0.11;
    pUVArr[i * 2] = phi;
    pUVArr[i * 2 + 1] = vRow;

    // Every ~45th organ is a larger dark obsidian-tipped sensory rhopalium (real moon-jelly anatomy!)
    const isRhop = i % 46 === 0 ? 1.0 : 0.0;
    pMetaArr[i * 4] = isRhop > 0.5 ? 0.18 + rng() * 0.05 : 0.065 + rng() * 0.075;
    pMetaArr[i * 4 + 1] = isRhop > 0.5 ? 0.72 : 0.36 + rng() * 0.24;
    pMetaArr[i * 4 + 2] = rng() * Math.PI * 2;
    pMetaArr[i * 4 + 3] = isRhop;
  }
  papillaInst.setAttribute('aBellUV', new THREE.InstancedBufferAttribute(pUVArr, 2));
  papillaInst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(pMetaArr, 4));
  disposables.push(papillaBase, papillaInst);

  const papillaAlbedo = Fn(() => {
    const st = uv();
    const meta = attribute('aMeta', 'vec4');
    const isRhop = meta.w;
    const bioPulse = pow(max(float(0.0), sin(swimCycle.sub(meta.z).add(attribute('aBellUV', 'vec2').x.mul(3.0)))), float(5.0));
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

    // Evaluate exact outer bell margin position + contraction kinematics
    const theta = v.mul(3.14159265 * 0.88);
    const flare = float(1.0).add(pow(v, float(2.8)).mul(0.24)).sub(pow(v, float(6.2)).mul(0.16));
    const sWave = sin(phi.mul(24.0));
    const sSub = cos(phi.mul(12.0).add(0.5));
    const marginAmp = pow(v, float(2.4)).mul(0.068);
    const baseR = sin(theta).mul(1.26).mul(flare).mul(float(1.0).add(sWave.mul(marginAmp)).add(sSub.mul(marginAmp).mul(0.35)));
    const baseY = cos(theta).mul(1.08 * 0.74).add(float(1.0).sub(v).mul(1.08 * 0.22)).sub(v.mul(1.08 * 0.14)).add(pow(v, float(5.0)).mul(0.08 * 0.16)).add(sWave.mul(pow(v, float(3.0))).mul(marginAmp).mul(0.82));

    const contract = sin(swimCycle.sub(v.mul(2.1))).mul(0.12).add(uPulse.mul(0.18)).mul(v);
    const radExp = float(1.0).sub(contract);
    const bob = sin(swimCycle.sub(0.6)).mul(0.085).add(uPulse.mul(0.11));

    const rootPos = vec3(cos(phi).mul(baseR).mul(radExp), baseY.add(bob), sin(phi).mul(baseR).mul(radExp));

    // Orient papilla hanging downward & gently fanning outward with propulsion wake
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

  // =========================================================================
  // 4. 28 TAPERED 3D CYLINDRICAL TRAILING TENTACLES + 1,960 NEMATOCYST BEADS
  //    (Anchored cleanly right at the scalloped bell velarium margin y ≈ -0.74!)
  // =========================================================================
  const TENTACLE_COUNT = 28;
  const tentacleSpecs: Array<{ phi: number; rRoot: number; yRoot: number; len: number; baseR: number; phase: number }> = [];
  for (let i = 0; i < TENTACLE_COUNT; i++) {
    const phi = (i / TENTACLE_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.07;
    // Match exact outer bell margin (v ≈ 0.94 -> theta ≈ 2.60 rad, baseR ≈ 0.94..1.14, baseY ≈ -0.72..-0.79)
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

  for (const ts of tentacleSpecs) {
    const tGeo = buildCylindricalTentacleGeometry(ts.len, ts.baseR, 44, 6);
    const phiNode = float(ts.phi);
    const phsNode = float(ts.phase);
    const yRootNode = float(ts.yRoot);
    const rx = Math.cos(ts.phi) * ts.rRoot;
    const rz = Math.sin(ts.phi) * ts.rRoot;

    const tMat = createPorcelainMaterial({
      albedoNode: Fn(() => {
        const v = uv().y;
        const act = evalTouchActivation(positionWorld);
        const ph = v.mul(6.0).add(uPhase.mul(2.0)).add(phsNode);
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
      const contract = sin(swimCycle.sub(1.9)).mul(0.12).add(uPulse.mul(0.16));
      const rootScale = float(1.0).sub(contract);
      const bob = sin(swimCycle.sub(0.6)).mul(0.085).add(uPulse.mul(0.11));

      const swayX = sin(swimCycle.sub(v.mul(4.2)).add(phsNode)).mul(0.26).mul(v);
      const swayZ = cos(swimCycle.sub(v.mul(3.6)).sub(phsNode)).mul(0.22).mul(v);
      const flareOut = cos(phiNode).mul(v.mul(0.14));
      const flareOutZ = sin(phiNode).mul(v.mul(0.14));

      const px = p.x.add(float(rx).mul(rootScale)).add(swayX).add(flareOut);
      const py = p.y.add(yRootNode).add(bob);
      const pz = p.z.add(float(rz).mul(rootScale)).add(swayZ).add(flareOutZ);
      const pos = vec3(px, py, pz);

      const toPtr = pos.sub(uPointer);
      const d = max(length(toPtr), float(0.24));
      const wake = toPtr.div(d).mul(exp(d.mul(d).mul(-0.62)).mul(uPointerActive).mul(v.mul(0.68)));
      return pos.add(wake);
    })();

    const tMesh = new THREE.Mesh(tGeo, tMat);
    tMesh.frustumCulled = false;
    jellyRoot.add(tMesh);
    disposables.push(tGeo, tMat);
  }

  // 1,960 glowing micro-beaded nematocyst batteries strung along the 28 tentacles (70 beads per tentacle!)
  const MAX_NEMA_BEADS = 1960;
  const nemaInst = new THREE.InstancedBufferGeometry();
  nemaInst.index = beadGeo.index;
  nemaInst.attributes.position = beadGeo.attributes.position;
  nemaInst.attributes.normal = beadGeo.attributes.normal;
  nemaInst.attributes.uv = beadGeo.attributes.uv;
  nemaInst.instanceCount = MAX_NEMA_BEADS;

  const nRootArr = new Float32Array(MAX_NEMA_BEADS * 4); // rx, rz, len, yRoot
  const nMetaArr = new Float32Array(MAX_NEMA_BEADS * 4); // v, phase, beadRadius, phi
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

    const contract = sin(swimCycle.sub(1.9)).mul(0.12).add(uPulse.mul(0.16));
    const rootScale = float(1.0).sub(contract);
    const bob = sin(swimCycle.sub(0.6)).mul(0.085).add(uPulse.mul(0.11));

    const swayX = sin(swimCycle.sub(v.mul(4.2)).add(phs)).mul(0.26).mul(v);
    const swayZ = cos(swimCycle.sub(v.mul(3.6)).sub(phs)).mul(0.22).mul(v);
    const cx = rx.mul(rootScale).add(swayX).add(cos(phi).mul(v.mul(0.14)));
    const cy = v.mul(len).negate().add(yRoot).add(bob);
    const cz = rz.mul(rootScale).add(swayZ).add(sin(phi).mul(v.mul(0.14)));
    const center = vec3(cx, cy, cz);

    const toPtr = center.sub(uPointer);
    const d = max(length(toPtr), float(0.24));
    const wake = toPtr.div(d).mul(exp(d.mul(d).mul(-0.62)).mul(uPointerActive).mul(v.mul(0.68)));
    return center.add(wake).add(positionLocal.mul(rad));
  })();
  disposables.push(nemaMat);
  const nemaMesh = new THREE.Mesh(nemaInst, nemaMat);
  nemaMesh.frustumCulled = false;
  jellyRoot.add(nemaMesh);

  // =========================================================================
  // 5. DUAL-LAYER CRYSTAL BLOWN-GLASS EXUMBRELLA & CORONAL MESOGLEA BELL
  //    (Ultra-sharp wet reflections, sculpted gastrovascular canals, reactive thin-film prism!)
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
      segU: 160,
      segV: 96,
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
      const contract = sin(swim).mul(0.12).add(uPulse.mul(0.18)).mul(v);
      const radExp = float(1.0).sub(contract);
      const bob = sin(swimCycle.sub(0.6).sub(lag.mul(0.4))).mul(0.085).add(uPulse.mul(0.11));

      const displaced = vec3(p.x.mul(radExp), p.y.add(bob), p.z.mul(radExp));
      const toPtr = displaced.sub(uPointer);
      const d = max(length(toPtr), float(0.28));
      const ptrIndent = toPtr.div(d).mul(exp(d.mul(d).mul(-0.85)).mul(uPointerActive).mul(float(0.12).add(v.mul(0.24))));
      return displaced.add(ptrIndent);
    })();

    // Fine procedural micro-bump for gastrovascular radial veins + concentric coronal muscle striations
    mat.normalNode = Fn(() => {
      const st = uv();
      const phi = st.x.mul(6.2831853);
      const radialRipple = sin(phi.mul(opts.isOuterGlass ? 16.0 : 24.0)).mul(0.065).mul(sin(st.y.mul(3.14159)));
      const coronalMuscle = cos(st.y.mul(opts.isOuterGlass ? 42.0 : 68.0)).mul(opts.isOuterGlass ? 0.02 : 0.055).mul(smoothstep(float(0.35), float(0.95), st.y));
      return normalize(normalLocal.add(vec3(radialRipple, coronalMuscle, radialRipple.negate())));
    })();

    const evalFilm = Fn(() => {
      const viewDot = saturate(abs(dot(normalView, positionViewDirection)));
      const fres = pow(viewDot.oneMinus(), float(opts.isOuterGlass ? 2.55 : 1.85));
      const swirl = mx_fractal_noise_float(
        positionLocal.mul(2.1).add(vec3(uPhase.mul(0.35), uPhase.mul(-0.25), hueOff.mul(3.0))),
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
      const darkRim = vec3(0.52, 0.68, 0.80);
      const studioTint = mix(pureWhite, darkRim, uStudioLight.mul(0.32));
      const pearl = mix(iceBlue, studioTint, smoothstep(float(0.95), float(0.1), st.y));
      return vec4(mix(pearl, film.rgb, float(0.16).add(act.mul(0.78))), float(1.0));
    })();

    mat.opacityNode = Fn(() => {
      const st = uv();
      const margin = smoothstep(float(1.0), float(0.92), st.y);
      const sharpF = pow(film.a, float(opts.isOuterGlass ? 1.3 : 1.05));
      // Slightly deeper glass silhouette in Studio Light mode so blown glass stays razor-legible over white!
      const lightBoost = mix(float(1.0), float(1.38), uStudioLight);
      return clamp(
        float(opts.baseAlpha).add(sharpF.mul(opts.rimAlpha)).add(act.mul(0.14)).mul(margin).mul(lightBoost),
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

      // Dual-lobe wet blown-glass specular window highlights
      const specSharp = pow(max(dot(nW, Hkey), float(0.0)), float(140.0)).mul(opts.isOuterGlass ? 2.4 : 1.1);
      const specBroad = pow(max(dot(nW, Hkey), float(0.0)), float(34.0)).mul(0.38);

      // Luminous branching radial gastrovascular canals + traveling synaptic nerve wave!
      const canalMask = pow(abs(cos(st.x.mul(Math.PI * 16.0))), float(14.0))
        .mul(smoothstep(float(0.06), float(0.88), st.y));
      const nerveWave = pow(max(float(0.0), sin(swimCycle.sub(st.y.mul(5.2)))), float(5.0));
      const nerveCol = mix(vec3(0.75, 0.96, 1.0), vec3(0.67, 0.97, 0.08), nerveWave.mul(0.65));

      // Concentric coronal muscle rings on inner mesoglea
      const muscleRing = opts.isOuterGlass
        ? float(0.0)
        : pow(sin(st.y.mul(56.0)).mul(0.5).add(0.5), float(4.0)).mul(smoothstep(float(0.35), float(0.9), st.y)).mul(0.16);

      // Warm internal bounce from the coral gonad heart up into the glass crown
      const heartBounce = vec3(1.0, 0.44, 0.22).mul(smoothstep(float(0.78), float(0.12), st.y)).mul(0.16);

      const prismCol = mix(vec3(0.95, 0.98, 1.0), film.rgb, float(0.18).add(act.mul(0.82)));
      const emissiveScale = mix(float(1.0), float(0.42), uStudioLight);
      return vec3(1.0, 0.99, 0.98)
        .mul(specSharp.add(specBroad))
        .add(nerveCol.mul(canalMask.mul(float(0.32).add(nerveWave.mul(0.72))).add(muscleRing)).mul(emissiveScale))
        .add(heartBounce.mul(emissiveScale))
        .add(prismCol.mul(film.a.mul(float(0.45).add(act.mul(1.4))).mul(emissiveScale)));
    })();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = opts.renderOrder;
    mesh.frustumCulled = false;
    jellyRoot.add(mesh);
    disposables.push(geo, mat);
  };

  // Inner mesoglea bell with fine coronal muscle striations
  buildGlassBellLayer({
    radius: 1.02,
    height: 0.90,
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

  // Outer crystal blown-glass exumbrella dome with 24 scallops & sculpted radial canals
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
  // 6. OVERHEAD SHIFTING LIQUID WATER MENISCUS (Seamless circular radial fade — zero rectangular edge!)
  // =========================================================================
  const waterGeo = new THREE.PlaneGeometry(34, 34, 140, 140);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  waterMat.positionNode = Fn(() => {
    const p = positionLocal;
    const s1 = sin(p.x.mul(0.85).add(uPhase.mul(2.0))).mul(0.08);
    const s2 = cos(p.x.mul(1.9).sub(p.z.mul(1.25)).sub(uPhase.mul(3.0))).mul(0.04);
    const s3 = sin(p.x.mul(3.8).add(p.z.mul(2.4)).add(uPhase.mul(4.0))).mul(0.018);
    const r = length(p.xz);
    const pulseRing = sin(r.mul(4.5).sub(uPulse.mul(10.0))).mul(exp(r.mul(-0.35))).mul(uPulse).mul(0.16);
    return vec3(p.x, p.y.add(s1).add(s2).add(s3).add(pulseRing), p.z);
  })();
  waterMat.colorNode = Fn(() => {
    const p = positionLocal;
    const n1 = mx_fractal_noise_float(vec3(p.x.mul(0.7).add(uPhase.mul(0.5)), p.z.mul(0.7), uPhase.mul(0.25)), 3, 2.0, 0.52);
    const caustic = pow(saturate(float(1.0).sub(abs(n1).mul(2.8))), float(3.2));
    const radialFade = smoothstep(float(13.5), float(2.2), length(p.xz));
    const darkAqua = vec3(0.03, 0.14, 0.20);
    const silverCaustic = vec3(0.78, 0.96, 1.0);
    const col = mix(darkAqua, silverCaustic, caustic.mul(0.85));
    return vec4(col, radialFade.mul(float(0.16).add(caustic.mul(0.55))).mul(float(1.0).sub(uStudioLight.mul(0.82))));
  })();
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, 2.05, 0);
  waterMesh.renderOrder = 6;
  root.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // =========================================================================
  // 7. 360 3D REFRACTIVE MACRO MICRO-BUBBLES (Writes Depth -> Real DoF Bokeh!)
  // =========================================================================
  const MAX_BUBBLES = 360;
  const bubMesh = new THREE.InstancedMesh(
    beadGeo,
    new THREE.MeshPhysicalNodeMaterial({
      color: new THREE.Color('#dff6ff'),
      roughness: 0.04,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.2,
    }),
    MAX_BUBBLES
  );
  disposables.push(bubMesh.material as THREE.Material);

  const dummy = new THREE.Object3D();
  const bubSeeds: Array<{ x: number; y: number; z: number; scl: number; phase: number; speed: number }> = [];
  for (let i = 0; i < MAX_BUBBLES; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 0.65 + rng() * 3.1;
    const zBand = i % 3 === 0 ? 1.15 + rng() * 1.85 : -3.0 + rng() * 4.2;
    const x = Math.cos(a) * rad;
    const y = -2.2 + rng() * 4.1;
    const scl = 0.006 + Math.pow(rng(), 2.2) * 0.024;
    bubSeeds.push({ x, y, z: zBand, scl, phase: rng() * Math.PI * 2, speed: 1 + Math.floor(rng() * 2) });
    dummy.position.set(x, y, zBand);
    dummy.scale.setScalar(scl);
    dummy.updateMatrix();
    bubMesh.setMatrixAt(i, dummy.matrix);
  }
  bubMesh.instanceMatrix.needsUpdate = true;
  root.add(bubMesh);

  // Silence unused helpers
  void vec2;

  return {
    root,
    title: 'Abyssal Jellyfish',
    description:
      'High-fidelity Backlands 02 Origin rebuild: 24-scallop blown-glass exumbrella with branching gastrovascular canals, backlit porcelain-coral gonad heart, 4 volumetric pleated oral arms, and 5,100+ instanced papillae & nematocyst pearls.',
    phaseLabels: PHASE_LABELS,
    usesSdfDepth: false,
    setQuality(high: boolean) {
      gonadBeadInst.instanceCount = high ? MAX_GONAD_BEADS : 260;
      frillPearlInst.instanceCount = high ? MAX_FRILL_PEARLS : 520;
      papillaInst.instanceCount = high ? MAX_PAPILLAE : 440;
      nemaInst.instanceCount = high ? MAX_NEMA_BEADS : 780;
      bubMesh.count = high ? MAX_BUBBLES : 140;
    },
    setStudioLight(lightMode: boolean) {
      uStudioLight.value = lightMode ? 1.0 : 0.0;
    },
    update(loopPhase, _dt, pointerLocal, pointerActive, pulseStrength) {
      uPhase.value = loopPhase;
      uPointer.value.copy(pointerLocal);
      uPointerActive.value = pointerActive;
      uPulse.value = pulseStrength;

      // Meditative closed-loop buoyancy & gentle macro bubble drift
      const count = bubMesh.count;
      for (let i = 0; i < count; i++) {
        const b = bubSeeds[i];
        const a = loopPhase * b.speed + b.phase;
        dummy.position.set(
          b.x + Math.sin(a) * 0.14,
          b.y + Math.cos(a) * 0.18,
          b.z + Math.sin(a + 1.3) * 0.1
        );
        dummy.scale.setScalar(b.scl);
        dummy.updateMatrix();
        bubMesh.setMatrixAt(i, dummy.matrix);
      }
      bubMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
