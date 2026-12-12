import * as THREE from 'three/webgpu';
import {
  Fn,
  attribute,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  positionLocal,
  sin,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';

export interface SplatVolumeData {
  count: number;
  positions: Float32Array;
  scales: Float32Array;
  colors: Float32Array;
  opacities: Float32Array;
  phases: Float32Array;
}

export interface GaussianSplatFieldHandle {
  mesh: THREE.InstancedMesh;
  splatCount: number;
  setChapter: (chapterIndex: number) => void;
  loadCustomSplatBuffer: (buffer: ArrayBuffer, filename: string) => number;
  resetProcedural: () => void;
  isCustomLoaded: () => boolean;
  update: (time: number, dt: number, pointerWorld: THREE.Vector3, pointerVel: THREE.Vector3) => void;
  dispose: () => void;
}

const DEFAULT_SPLAT_COUNT = 18000;

function makeRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Generates 5 cohesive, layered volumetric 3D Gaussian Splat topographic terrains & spatial strata
 * that cradle the matte anodized obsidian monolith from beneath and behind (keeping the monolith's
 * front face completely crisp and unobstructed while reading unmistakably as 3DGS topography).
 */
function generateChapterFormations(count: number): {
  positions: Float32Array[];
  colors: Float32Array[];
  scales: Float32Array[];
  opacities: Float32Array[];
  phases: Float32Array;
} {
  const rng = makeRng(19952026);
  const positions: Float32Array[] = [];
  const colors: Float32Array[] = [];
  const scales: Float32Array[] = [];
  const opacities: Float32Array[] = [];
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    phases[i] = rng() * Math.PI * 2;
  }

  // Deep woodland-obsidian volumetric strata palette
  const colDeepBasalt = new THREE.Color('#1a231e');
  const colWoodland = new THREE.Color('#35593e');
  const colSandstone = new THREE.Color('#c9a45c');
  const colPaleMist = new THREE.Color('#b8c4ba');
  const colChartreuse = new THREE.Color('#c8f542');
  const colCharcoal = new THREE.Color('#27302d');
  const tmp = new THREE.Color();

  for (let ch = 0; ch < 5; ch++) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const scl = new Float32Array(count * 2);
    const opa = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const u = rng();
      const v = rng();
      const w = rng();
      let x = 0;
      let y = 0;
      let z = 0;
      let sx = 0.04;
      let sy = 0.015;
      let alpha = 0.14;

      if (ch === 0) {
        // 01 IDENTITY: Drifting neon-green bio-spores & fractured basalt contour ring tucked cleanly behind/below the Xenolith Heart
        const contourRing = Math.floor(u * 16);
        const tRing = contourRing / 15;
        const angle = v * Math.PI * 2;
        const baseR = 2.25 + tRing * 2.85 + (w - 0.5) * 0.14;
        const ridge = Math.sin(angle * 3.0 + tRing * 4.2) * 0.36 + Math.cos(angle * 5.0 - tRing * 2.4) * 0.16;

        x = Math.cos(angle) * baseR;
        z = Math.sin(angle) * baseR * 0.72 - 1.15;
        y = -1.65 + ridge + tRing * 0.42 + (w - 0.5) * 0.14;

        sx = 0.044 + (1 - tRing) * 0.022;
        sy = 0.013 + w * 0.006;
        alpha = 0.14 + (1 - tRing) * 0.15;

        if (contourRing % 5 === 0 && ridge > 0.2) tmp.copy(colChartreuse);
        else if (contourRing % 4 === 0) tmp.copy(colSandstone);
        else if (w > 0.45) tmp.copy(colWoodland);
        else tmp.copy(colDeepBasalt).lerp(colPaleMist, 0.25);
      } else if (ch === 1) {
        // 02 VENTURES: Five terraced orbital venture plinths & connecting geodesic spline arcs
        const cluster = i % 5;
        const cAngle = (cluster / 5) * Math.PI * 2 + 0.35;
        const cRad = 2.95;
        const cx = Math.cos(cAngle) * cRad;
        const cy = -0.35 + Math.sin(cAngle * 2.0) * 0.65;
        const cz = Math.sin(cAngle) * cRad - 0.65;

        if (u < 0.78) {
          const ring = Math.floor(v * 6) / 5;
          const a = w * Math.PI * 2;
          const rLocal = 0.18 + ring * 0.72;
          x = cx + Math.cos(a) * rLocal;
          y = cy + (ring - 0.5) * 0.42;
          z = cz + Math.sin(a) * rLocal;
          sx = 0.044;
          sy = 0.013;
          alpha = 0.18 + (1 - ring) * 0.14;
        } else {
          const nextAngle = (((cluster + 1) % 5) / 5) * Math.PI * 2 + 0.35;
          const t = v;
          x = cx + (Math.cos(nextAngle) * cRad - cx) * t;
          y = cy + (-0.35 + Math.sin(nextAngle * 2.0) * 0.65 - cy) * t + Math.sin(t * Math.PI) * 0.34;
          z = cz + (Math.sin(nextAngle) * cRad - 0.65 - cz) * t;
          sx = 0.038;
          sy = 0.011;
          alpha = 0.16;
        }

        if (cluster === 0 && w > 0.68) tmp.copy(colChartreuse);
        else if (cluster === 1 || w > 0.72) tmp.copy(colSandstone);
        else if (w > 0.38) tmp.copy(colWoodland);
        else tmp.copy(colPaleMist).lerp(colCharcoal, 0.45);
      } else if (ch === 2) {
        // 03 TALKS & AI: Precision planetary latitude strata behind monolith (Mexico City, Dubai, Copenhagen, Portland)
        const band = Math.floor(u * 9);
        const lat = ((band + 0.5) / 9 - 0.5) * Math.PI * 0.74;
        const lon = v * Math.PI * 2;
        const rShell = 2.75 + Math.sin(lon * 3.0 + band) * 0.18;
        x = Math.cos(lat) * Math.cos(lon) * rShell;
        y = Math.sin(lat) * rShell * 0.85;
        z = Math.cos(lat) * Math.sin(lon) * rShell - 0.85;
        sx = 0.056;
        sy = 0.013;
        alpha = band === 4 ? 0.24 : 0.14;

        if (band === 4 && w > 0.55) tmp.copy(colSandstone);
        else if (band === 2 && w > 0.75) tmp.copy(colChartreuse);
        else if (w > 0.4) tmp.copy(colPaleMist).lerp(colCharcoal, 0.4);
        else tmp.copy(colDeepBasalt);
      } else if (ch === 3) {
        // 04 MAKER LAB: Sculpted topographic interference wave floor with clean monolith opening
        const gx = (u - 0.5) * 7.6;
        const gz = (v - 0.5) * 6.4;
        const dist = Math.hypot(gx, gz);
        const push = dist < 2.2 ? 2.2 / Math.max(dist, 0.01) : 1.0;
        const px = gx * push;
        const pz = gz * push - 0.75;
        const wave = Math.sin(px * 1.45) * Math.cos(pz * 1.35) * 0.55 - 1.05;
        x = px;
        y = wave + (w - 0.5) * 0.08;
        z = pz;
        sx = 0.048;
        sy = 0.014;
        alpha = clamp01(0.24 - dist * 0.03);

        if (wave > -0.68) tmp.copy(colChartreuse);
        else if (wave < -1.35) tmp.copy(colSandstone);
        else tmp.copy(colWoodland).lerp(colDeepBasalt, 0.35);
      } else {
        // 05 CONNECT: Serene Pacific Northwest topographic horizon plane
        const ring = Math.floor(u * 14) / 13;
        const a = v * Math.PI * 2;
        const rRad = 2.2 + ring * 3.6;
        x = Math.cos(a) * rRad;
        z = Math.sin(a) * rRad - 0.8;
        y = -1.45 + Math.sin(rRad * 0.9 + a * 2.0) * 0.18 + (w - 0.5) * 0.07;
        sx = 0.06;
        sy = 0.014;
        alpha = 0.12 + (1 - ring) * 0.12;

        if (w > 0.85) tmp.copy(colChartreuse);
        else if (w > 0.55) tmp.copy(colSandstone);
        else tmp.copy(colDeepBasalt).lerp(colPaleMist, 0.25);
      }

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;

      scl[i * 2] = sx;
      scl[i * 2 + 1] = sy;
      opa[i] = alpha;
    }

    positions.push(pos);
    colors.push(col);
    scales.push(scl);
    opacities.push(opa);
  }

  return { positions, colors, scales, opacities, phases };
}

/**
 * Parses a standard 32-byte-per-splat Antimatter15 `.splat` binary buffer.
 */
export function parseStandardSplatBuffer(buffer: ArrayBuffer, maxSplats = DEFAULT_SPLAT_COUNT): SplatVolumeData {
  const stride = 32;
  const total = Math.floor(buffer.byteLength / stride);
  if (total <= 0) {
    throw new Error('Empty or invalid .splat file');
  }
  const view = new DataView(buffer);
  const step = Math.max(1, Math.floor(total / maxSplats));
  const count = Math.min(maxSplats, Math.ceil(total / step));

  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  const opacities = new Float32Array(count);
  const phases = new Float32Array(count);

  let cx = 0;
  let cy = 0;
  let cz = 0;
  let out = 0;

  for (let i = 0; i < total && out < count; i += step) {
    const off = i * stride;
    const x = view.getFloat32(off, true);
    const y = -view.getFloat32(off + 4, true);
    const z = -view.getFloat32(off + 8, true);

    const sx = view.getFloat32(off + 12, true);
    const sy = view.getFloat32(off + 16, true);

    const r = view.getUint8(off + 24) / 255;
    const g = view.getUint8(off + 25) / 255;
    const b = view.getUint8(off + 26) / 255;
    const a = view.getUint8(off + 27) / 255;

    positions[out * 3] = x;
    positions[out * 3 + 1] = y;
    positions[out * 3 + 2] = z;
    cx += x;
    cy += y;
    cz += z;

    scales[out * 2] = clamp01(Math.abs(sx) * 1.4) * 0.1 + 0.012;
    scales[out * 2 + 1] = clamp01(Math.abs(sy) * 1.4) * 0.1 + 0.012;

    colors[out * 3] = Math.pow(r, 2.2);
    colors[out * 3 + 1] = Math.pow(g, 2.2);
    colors[out * 3 + 2] = Math.pow(b, 2.2);
    opacities[out] = clamp01(a * 0.85);
    phases[out] = (out * 0.6180339) % (Math.PI * 2);
    out++;
  }

  cx /= Math.max(1, out);
  cy /= Math.max(1, out);
  cz /= Math.max(1, out);

  let maxR = 0.001;
  for (let i = 0; i < out; i++) {
    const dx = positions[i * 3] - cx;
    const dy = positions[i * 3 + 1] - cy;
    const dz = positions[i * 3 + 2] - cz;
    const r = Math.hypot(dx, dy, dz);
    if (r > maxR && Number.isFinite(r)) maxR = r;
  }
  const norm = 3.2 / maxR;
  for (let i = 0; i < out; i++) {
    positions[i * 3] = (positions[i * 3] - cx) * norm;
    positions[i * 3 + 1] = (positions[i * 3 + 1] - cy) * norm;
    positions[i * 3 + 2] = (positions[i * 3 + 2] - cz) * norm;
  }

  return { count: out, positions, scales, colors, opacities, phases };
}

/**
 * Creates a real-time 3D Gaussian Splatting volumetric field using Three.js r187 + TSL
 * with anisotropic tangent-aligned Gaussian kernels, normal alpha blending (zero white-out),
 * subtle breathing drift, and pointer velocity dipole wake.
 */
export function createGaussianSplatField(count = DEFAULT_SPLAT_COUNT): GaussianSplatFieldHandle {
  const formations = generateChapterFormations(count);

  const curPos = new Float32Array(formations.positions[0]);
  const curCol = new Float32Array(formations.colors[0]);
  const curScl = new Float32Array(formations.scales[0]);
  const curOpa = new Float32Array(formations.opacities[0]);

  let targetPos = formations.positions[0];
  let targetCol = formations.colors[0];
  let targetScl = formations.scales[0];
  let targetOpa = formations.opacities[0];

  const baseQuad = new THREE.PlaneGeometry(2, 2);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseQuad.index;
  instGeo.attributes.position = baseQuad.attributes.position;
  instGeo.attributes.uv = baseQuad.attributes.uv;
  instGeo.instanceCount = count;

  const posAttr = new THREE.InstancedBufferAttribute(curPos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.InstancedBufferAttribute(curCol, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  const sclAttr = new THREE.InstancedBufferAttribute(curScl, 2);
  sclAttr.setUsage(THREE.DynamicDrawUsage);
  const opaAttr = new THREE.InstancedBufferAttribute(curOpa, 1);
  opaAttr.setUsage(THREE.DynamicDrawUsage);
  const phaseAttr = new THREE.InstancedBufferAttribute(formations.phases, 1);

  instGeo.setAttribute('aSplatPos', posAttr);
  instGeo.setAttribute('aSplatColor', colAttr);
  instGeo.setAttribute('aSplatScale', sclAttr);
  instGeo.setAttribute('aSplatOpacity', opaAttr);
  instGeo.setAttribute('aSplatPhase', phaseAttr);

  const uTime = uniform(0);
  const uPointer = uniform(new THREE.Vector3(0, 0, 0));
  const uPointerVel = uniform(new THREE.Vector3(0, 0, 0));
  const uCamRight = uniform(new THREE.Vector3(1, 0, 0));
  const uCamUp = uniform(new THREE.Vector3(0, 1, 0));

  // NormalBlending prevents overlapping splats from blowing out into white clouds
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });

  material.positionNode = Fn(() => {
    const baseCenter = attribute('aSplatPos', 'vec3');
    const splatScale = attribute('aSplatScale', 'vec2');
    const phase = attribute('aSplatPhase', 'float');
    const localQuad = positionLocal;

    const drift = vec3(
      sin(uTime.mul(0.45).add(phase).add(baseCenter.y.mul(0.9))).mul(0.032),
      cos(uTime.mul(0.42).add(phase.mul(1.2)).add(baseCenter.x.mul(0.8))).mul(0.028),
      sin(uTime.mul(0.48).add(phase.mul(0.7)).add(baseCenter.z.mul(0.9))).mul(0.032)
    );

    const pWorld = baseCenter.add(drift);

    // Potential-flow dipole wake around pointer
    const toSplat = pWorld.sub(uPointer);
    const dist = max(length(toSplat), float(0.32));
    const wakeFalloff = exp(dist.mul(dist).mul(-0.48));
    const radialDir = toSplat.div(dist);
    const velMag = clamp(length(uPointerVel), float(0.0), float(3.8));
    const wakePush = radialDir
      .mul(wakeFalloff.mul(float(0.14).add(velMag.mul(0.18))))
      .add(uPointerVel.mul(wakeFalloff.mul(0.06)));

    const center = pWorld.add(wakePush);

    // Keep contour ellipses horizontally aligned along the horizon strata with subtle wave tilt
    const ang = sin(phase.add(uTime.mul(0.12))).mul(0.18);
    const ca = cos(ang);
    const sa = sin(ang);
    const qx = localQuad.x.mul(splatScale.x);
    const qy = localQuad.y.mul(splatScale.y);
    const rx = qx.mul(ca).sub(qy.mul(sa));
    const ry = qx.mul(sa).add(qy.mul(ca));

    return center.add(uCamRight.mul(rx)).add(uCamUp.mul(ry));
  })();

  material.colorNode = Fn(() => {
    const splatColor = attribute('aSplatColor', 'vec3');
    const splatOpacity = attribute('aSplatOpacity', 'float');
    const baseCenter = attribute('aSplatPos', 'vec3');

    const delta = uv().mul(2.0).sub(1.0);
    const r2 = dot(delta, delta);
    // Crisp Gaussian kernel exp(-0.5 * r^2 * 11.2)
    const gaussian = exp(r2.mul(-5.6));

    const distPtr = length(baseCenter.sub(uPointer));
    const excite = exp(distPtr.mul(distPtr).mul(-0.62));
    const excitedColor = mix(splatColor, vec3(0.78, 0.96, 0.26), excite.mul(0.45));

    const alpha = clamp(
      gaussian.mul(splatOpacity).mul(float(1.0).add(excite.mul(0.6))),
      float(0.0),
      float(0.85)
    );
    return vec4(excitedColor.mul(float(1.12).add(gaussian.mul(0.28))), alpha);
  })();

  const mesh = new THREE.InstancedMesh(instGeo, material, count);
  mesh.frustumCulled = false;

  let customLoaded = false;
  let activeCount = count;
  let morphProgress = 1;

  const setChapter = (chapterIndex: number) => {
    if (customLoaded) return;
    const idx = ((chapterIndex % 5) + 5) % 5;
    targetPos = formations.positions[idx];
    targetCol = formations.colors[idx];
    targetScl = formations.scales[idx];
    targetOpa = formations.opacities[idx];
    morphProgress = 0;
  };

  const loadCustomSplatBuffer = (buffer: ArrayBuffer, _filename: string): number => {
    const parsed = parseStandardSplatBuffer(buffer, count);
    customLoaded = true;
    activeCount = parsed.count;
    instGeo.instanceCount = activeCount;
    mesh.count = activeCount;

    targetPos = new Float32Array(count * 3);
    targetCol = new Float32Array(count * 3);
    targetScl = new Float32Array(count * 2);
    targetOpa = new Float32Array(count);

    targetPos.set(parsed.positions);
    targetCol.set(parsed.colors);
    targetScl.set(parsed.scales);
    targetOpa.set(parsed.opacities);
    morphProgress = 0;
    return parsed.count;
  };

  const resetProcedural = () => {
    customLoaded = false;
    activeCount = count;
    instGeo.instanceCount = count;
    mesh.count = count;
    morphProgress = 0;
  };

  const update = (
    time: number,
    dt: number,
    pointerWorld: THREE.Vector3,
    pointerVel: THREE.Vector3
  ) => {
    uTime.value = time;
    uPointer.value.copy(pointerWorld);
    uPointerVel.value.copy(pointerVel);

    if (morphProgress < 0.999) {
      const k = 1 - Math.exp(-dt * 4.8);
      morphProgress = Math.min(1, morphProgress + k * 0.35);
      const n3 = activeCount * 3;
      const n2 = activeCount * 2;
      for (let i = 0; i < n3; i++) {
        curPos[i] += (targetPos[i] - curPos[i]) * k;
        curCol[i] += (targetCol[i] - curCol[i]) * k;
      }
      for (let i = 0; i < n2; i++) {
        curScl[i] += (targetScl[i] - curScl[i]) * k;
      }
      for (let i = 0; i < activeCount; i++) {
        curOpa[i] += (targetOpa[i] - curOpa[i]) * k;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sclAttr.needsUpdate = true;
      opaAttr.needsUpdate = true;
    }

    mesh.rotation.y = time * 0.032;
  };

  mesh.userData.setCameraBasis = (camera: THREE.Camera) => {
    camera.updateMatrixWorld();
    const m = camera.matrixWorld.elements;
    uCamRight.value.set(m[0], m[1], m[2]).normalize();
    uCamUp.value.set(m[4], m[5], m[6]).normalize();
  };

  const dispose = () => {
    baseQuad.dispose();
    instGeo.dispose();
    material.dispose();
  };

  return {
    mesh,
    splatCount: count,
    setChapter,
    loadCustomSplatBuffer,
    resetProcedural,
    isCustomLoaded: () => customLoaded,
    update,
    dispose,
  };
}
