import * as THREE from 'three/webgpu';
import {
  Fn,
  attribute,
  cameraPosition,
  cos,
  cross,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  saturate,
  sin,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl';
import { createSliceYielder, type WorldBuildProgressCallback } from './asyncBuild';
import type { BuiltWorldEntry, SharedWorldUniforms } from './AbyssalJellyfishWorld';
import { createPorcelainMaterial } from './porcelainMaterial';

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
 * Curved 5-segment sculptural 3D silk-hair strand with central V-ridge normal profile
 * so directional light catches realistic anisotropic hair-sheen highlights along every strand.
 */
function buildCurvedSilkStrandGeometry(): THREE.BufferGeometry {
  const segs = 4;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const halfW = 0.029 * Math.pow(1.0 - t * 0.88, 0.75);
    const archZ = Math.pow(t, 1.65) * 0.24;
    const ridgeZ = halfW * 0.35;

    if (i < segs) {
      // 3 vertices per ring (left, raised center spine, right) -> sculpted 3D hair cross-section!
      verts.push(-halfW, t, archZ);
      uvs.push(0.0, t);
      verts.push(0.0, t, archZ + ridgeZ);
      uvs.push(0.5, t);
      verts.push(halfW, t, archZ);
      uvs.push(1.0, t);
    } else {
      // Tapered needle tip
      verts.push(0.0, 1.0, archZ);
      uvs.push(0.5, 1.0);
    }
  }

  for (let i = 0; i < segs - 1; i++) {
    const r0 = i * 3;
    const r1 = (i + 1) * 3;
    indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
  }
  const lastRing = (segs - 1) * 3;
  const tipIdx = segs * 3;
  indices.push(lastRing, lastRing + 1, tipIdx, lastRing + 1, lastRing + 2, tipIdx);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Faceted hexagonal glacier-quartz crystal prism emerging from the volcanic fur saddle.
 */
function buildCrystalPrismGeometry(height: number, radius: number, rng: () => number): THREE.BufferGeometry {
  const sides = 6;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rings = [
    { y: 0.0, r: radius * 1.15 },
    { y: height * 0.72, r: radius * 0.92 },
    { y: height * 0.88, r: radius * 0.56 },
  ];

  const jitter = Array.from({ length: sides }, () => 0.86 + rng() * 0.28);

  for (let ri = 0; ri < rings.length; ri++) {
    for (let s = 0; s <= sides; s++) {
      const idx = s % sides;
      const a = (idx / sides) * Math.PI * 2;
      const r = rings[ri].r * jitter[idx];
      verts.push(Math.cos(a) * r, rings[ri].y, Math.sin(a) * r);
      uvs.push(s / sides, rings[ri].y / height);
    }
  }
  const tipIdx = verts.length / 3;
  verts.push((rng() - 0.5) * radius * 0.2, height, (rng() - 0.5) * radius * 0.2);
  uvs.push(0.5, 1.0);

  const stride = sides + 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let s = 0; s < sides; s++) {
      const a = ri * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const topRing = (rings.length - 1) * stride;
  for (let s = 0; s < sides; s++) {
    indices.push(topRing + s, topRing + s + 1, tipIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * WORLD 05 — FRAGMENTS: "FIBROUS GLACIAL RIDGE" (Upgraded High-Fidelity Rebuild)
 * Preserves the signature wind-combed hot-magenta -> violet -> glacier-cyan 3D fur sculpture
 * and tactile cursor-parting brush physics, elevated with:
 *  - Sculpted volcanic-obsidian alpine massif featuring a concave mirror-black caldera pool
 *    nestled in the upper saddle (visible & gleaming as your cursor parts the silk fur!)
 *  - 52,000 (20k mobile) curved 3D V-ridged silk-hair strands with dual-lobe anisotropic sheen
 *    and backlit subsurface tip transmission
 *  - 16 translucent backlit glacier-quartz crystal prisms emerging from the volcanic saddle
 *  - 900 wet porcelain-ice dew pearls clinging to combed hair crests + 380 floating frost motes
 *  - Cooperative time-sliced async synthesis (zero main-thread freeze + live counter)
 */
export async function buildFragmentsRidgeWorld(
  shared: SharedWorldUniforms,
  isMobile: boolean,
  onProgress?: WorldBuildProgressCallback,
  isCancelled?: () => boolean
): Promise<BuiltWorldEntry> {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const maybeYield = createSliceYielder(6);

  const MAX_FIBERS = isMobile ? 20000 : 52000;
  const MAX_DEW = isMobile ? 360 : 900;
  const MAX_MOTES = isMobile ? 160 : 380;
  const totalCount = MAX_FIBERS + MAX_DEW + MAX_MOTES;

  const emitProgress = (current: number) => {
    onProgress?.({
      percent: Math.min(86, Math.round((current / totalCount) * 86)),
      current,
      total: totalCount,
      phase: 'geometry',
    });
  };
  emitProgress(0);

  // Seamless closed 3D twin-lobed alpine massif with an upper concave caldera depression!
  const calderaDepression = (ux: number, uy: number, uz: number): number => {
    const dx = ux - 0.08;
    const dz = uz - 0.12;
    const d2 = dx * dx + dz * dz;
    const topMask = Math.max(0, uy - 0.35);
    return -0.26 * Math.exp(-d2 * 6.5) * topMask;
  };

  const deformSurface = (ux: number, uy: number, uz: number, scale = 1.0): [number, number, number] => {
    const ridge1 = 0.24 * Math.sin(ux * 2.5 + uz * 1.35);
    const ridge2 = 0.16 * Math.cos(uy * 2.7 - ux * 1.75);
    const ridge3 = 0.11 * Math.sin((ux - uz) * 3.2 + uy * 1.85);
    const twinLobe =
      0.23 * Math.exp(-Math.pow(ux + 0.54, 2) * 2.6 - Math.pow(uy - 0.26, 2) * 2.2) +
      0.21 * Math.exp(-Math.pow(ux - 0.56, 2) * 2.4 - Math.pow(uz - 0.22, 2) * 2.2);
    const cald = calderaDepression(ux, uy, uz);
    const disp = 1.0 + ridge1 * 0.36 + ridge2 * 0.32 + ridge3 * 0.28 + twinLobe + cald;

    const px = ux * 1.72 * disp * scale;
    const py = (uy * 1.16 * disp + 0.12 * Math.sin(ux * 1.8 + 0.35)) * scale;
    const pz = (uz * 1.30 * disp + 0.10 * Math.cos(ux * 1.4 - uy * 1.1)) * scale;
    return [px, py, pz];
  };

  const surfaceNormalAt = (ux: number, uy: number, uz: number): [number, number, number] => {
    const eps = 0.015;
    let rx = 0, ry = 1, rz = 0;
    if (Math.abs(uy) > 0.9) {
      rx = 1; ry = 0; rz = 0;
    }
    let t1x = ry * uz - rz * uy;
    let t1y = rz * ux - rx * uz;
    let t1z = rx * uy - ry * ux;
    const t1Inv = 1 / (Math.hypot(t1x, t1y, t1z) || 1);
    t1x *= t1Inv; t1y *= t1Inv; t1z *= t1Inv;

    const t2x = uy * t1z - uz * t1y;
    const t2y = uz * t1x - ux * t1z;
    const t2z = ux * t1y - uy * t1x;

    const p0 = deformSurface(ux, uy, uz);
    const u1x = ux + t1x * eps, u1y = uy + t1y * eps, u1z = uz + t1z * eps;
    const n1 = 1 / Math.hypot(u1x, u1y, u1z);
    const p1 = deformSurface(u1x * n1, u1y * n1, u1z * n1);

    const u2x = ux + t2x * eps, u2y = uy + t2y * eps, u2z = uz + t2z * eps;
    const n2 = 1 / Math.hypot(u2x, u2y, u2z);
    const p2 = deformSurface(u2x * n2, u2y * n2, u2z * n2);

    const d1x = p1[0] - p0[0], d1y = p1[1] - p0[1], d1z = p1[2] - p0[2];
    const d2x = p2[0] - p0[0], d2y = p2[1] - p0[1], d2z = p2[2] - p0[2];

    let nx = d1y * d2z - d1z * d2y;
    let ny = d1z * d2x - d1x * d2z;
    let nz = d1x * d2y - d1y * d2x;
    if (nx * ux + ny * uy + nz * uz < 0) {
      nx = -nx; ny = -ny; nz = -nz;
    }
    const invN = 1 / (Math.hypot(nx, ny, nz) || 1);
    return [nx * invN, ny * invN, nz * invN];
  };

  const cHotPink = new THREE.Color('#ff1a7a');
  const cViolet = new THREE.Color('#8e44f5');
  const cLavender = new THREE.Color('#b8bcff');
  const cGlacier = new THREE.Color('#82dcff');
  const cIceWhite = new THREE.Color('#f2fbff');
  const tmp = new THREE.Color();

  const sampleFurPalette = (px: number, jitter = 0): THREE.Color => {
    const tCol = Math.max(0, Math.min(1, (px + 1.95) / 3.9 + jitter));
    if (tCol < 0.34) {
      tmp.copy(cHotPink).lerp(cViolet, tCol / 0.34);
    } else if (tCol < 0.58) {
      tmp.copy(cViolet).lerp(cLavender, (tCol - 0.34) / 0.24);
    } else if (tCol < 0.82) {
      tmp.copy(cLavender).lerp(cGlacier, (tCol - 0.58) / 0.24);
    } else {
      tmp.copy(cGlacier).lerp(cIceWhite, (tCol - 0.82) / 0.18);
    }
    return tmp;
  };

  // =========================================================================
  // 1. SCULPTED VOLCANIC-OBSIDIAN CORE + EMBEDDED MIRROR CALDERA POOL
  // =========================================================================
  const baseGeo = new THREE.SphereGeometry(1, 64, 48);
  const bPosAttr = baseGeo.attributes.position as THREE.BufferAttribute;
  const bColors = new Float32Array(bPosAttr.count * 3);
  for (let i = 0; i < bPosAttr.count; i++) {
    const ux = bPosAttr.getX(i);
    const uy = bPosAttr.getY(i);
    const uz = bPosAttr.getZ(i);
    const inv = 1 / (Math.hypot(ux, uy, uz) || 1);
    const [px, py, pz] = deformSurface(ux * inv, uy * inv, uz * inv, 0.945);
    bPosAttr.setXYZ(i, px, py, pz);
    const c = sampleFurPalette(px, 0);
    bColors[i * 3] = c.r * 0.22;
    bColors[i * 3 + 1] = c.g * 0.22;
    bColors[i * 3 + 2] = c.b * 0.22;
  }
  baseGeo.setAttribute('color', new THREE.BufferAttribute(bColors, 3));
  baseGeo.computeVertexNormals();
  const baseMat = new THREE.MeshPhysicalNodeMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  root.add(baseMesh);
  disposables.push(baseGeo, baseMat);

  // Embedded mirror obsidian caldera pool gleaming in the carved upper saddle!
  const poolGeo = new THREE.CircleGeometry(0.62, 56);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#0b151e'),
    metalness: 0.96,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.6,
  });
  poolMat.positionNode = Fn(() => {
    const p = positionLocal;
    const r = length(p.xz);
    const ripple = sin(r.mul(18.0).sub(shared.uTime.mul(2.4))).mul(0.008).mul(smoothstep(float(0.62), float(0.05), r));
    const pulseW = sin(r.mul(24.0).sub(shared.uPulse.mul(12.0))).mul(shared.uPulse).mul(0.028);
    return vec3(p.x, p.y.add(ripple).add(pulseW), p.z);
  })();
  poolMat.emissiveNode = Fn(() => {
    const r = length(positionLocal.xz);
    const rimRing = smoothstep(float(0.32), float(0.60), r);
    const ocRings = pow(sin(r.mul(26.0).sub(shared.uTime.mul(3.2))).mul(0.5).add(0.5), float(4.0)).mul(shared.uOverclock);
    const col = mix(vec3(0.18, 0.72, 1.0), vec3(1.0, 0.12, 0.52), sin(shared.uTime.mul(0.6).add(positionLocal.x.mul(3.0))).mul(0.5).add(0.5));
    return col.mul(rimRing.mul(0.28).add(shared.uPulse.mul(0.35)).add(ocRings.mul(0.85)));
  })();
  const poolMesh = new THREE.Mesh(poolGeo, poolMat);
  poolMesh.position.set(0.12, 0.98, 0.14);
  poolMesh.rotation.set(0.12, 0, -0.06);
  root.add(poolMesh);
  disposables.push(poolGeo, poolMat);

  // =========================================================================
  // 2. 16 TRANSLUCENT BACKLIT GLACIER-QUARTZ CRYSTAL PRISMS ON THE SADDLE
  // =========================================================================
  const rng = makeRng(303505);
  const crystalMat = createPorcelainMaterial({
    albedoNode: Fn(() => {
      const h = uv().y;
      return mix(vec3(0.22, 0.14, 0.36), vec3(0.84, 0.96, 1.0), smoothstep(float(0.05), float(0.95), h));
    })(),
    sssColor: new THREE.Color('#ff2288'),
    sssStrength: 1.25,
    wetness: 0.98,
    thicknessNode: smoothstep(float(0.1), float(1.0), uv().y),
    rimColor: new THREE.Color('#82dcff'),
    rimStrength: 0.65,
    roughness: 0.08,
    metalness: 0.08,
  });
  disposables.push(crystalMat);

  for (let c = 0; c < 16; c++) {
    const a = (c / 16) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const ringR = 0.42 + rng() * 0.36;
    const ux = 0.08 + Math.cos(a) * ringR;
    const uz = 0.12 + Math.sin(a) * ringR;
    const uy = Math.sqrt(Math.max(0.12, 1 - Math.min(0.88, ux * ux + uz * uz)));
    const inv = 1 / Math.hypot(ux, uy, uz);
    const [px, py, pz] = deformSurface(ux * inv, uy * inv, uz * inv, 0.92);
    const [nx, ny, nz] = surfaceNormalAt(ux * inv, uy * inv, uz * inv);

    const h = 0.24 + rng() * 0.38;
    const r = 0.042 + rng() * 0.045;
    const cGeo = buildCrystalPrismGeometry(h, r, rng);
    const mesh = new THREE.Mesh(cGeo, crystalMat);
    mesh.position.set(px, py, pz);
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3(nx + (rng() - 0.5) * 0.35, ny + 0.2, nz + (rng() - 0.5) * 0.35).normalize();
    mesh.quaternion.setFromUnitVectors(up, dir);
    root.add(mesh);
    disposables.push(cGeo);
  }

  await maybeYield();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }

  // =========================================================================
  // 3. 52,000 CURVED V-RIDGED 3D SILK-HAIR STRANDS (Time-Sliced Async Loop!)
  // =========================================================================
  const bladeGeo = buildCurvedSilkStrandGeometry();
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = bladeGeo.index;
  instGeo.attributes.position = bladeGeo.attributes.position;
  instGeo.attributes.normal = bladeGeo.attributes.normal;
  instGeo.attributes.uv = bladeGeo.attributes.uv;
  instGeo.instanceCount = MAX_FIBERS;

  const origins = new Float32Array(MAX_FIBERS * 3);
  const dirs = new Float32Array(MAX_FIBERS * 3);
  const colors = new Float32Array(MAX_FIBERS * 3);
  const sizes = new Float32Array(MAX_FIBERS * 2);

  for (let i = 0; i < MAX_FIBERS; i++) {
    const uy = 1.0 - 2.0 * rng();
    const theta = rng() * Math.PI * 2;
    const rPlane = Math.sqrt(Math.max(0, 1.0 - uy * uy));
    let ux = Math.cos(theta) * rPlane;
    let uz = Math.sin(theta) * rPlane;

    // Keep the mirror obsidian caldera pool center cleanly parted so volcanic glass gleams through!
    const caldDist = Math.hypot(ux - 0.08, uz - 0.12);
    if (uy > 0.62 && caldDist < 0.34) {
      const pushR = 0.36 + rng() * 0.25;
      ux = 0.08 + Math.cos(theta) * pushR;
      uz = 0.12 + Math.sin(theta) * pushR;
      const inv = 1 / Math.hypot(ux, uy, uz);
      ux *= inv;
      uz *= inv;
    }

    const [px, py, pz] = deformSurface(ux, uy, uz, 0.955 + rng() * 0.04);
    const [nx, ny, nz] = surfaceNormalAt(ux, uy, uz);

    origins[i * 3] = px;
    origins[i * 3 + 1] = py;
    origins[i * 3 + 2] = pz;

    // Sweeping turbulent curl-combed whorl field
    const wx = 0.85 + Math.cos(pz * 1.25 + py * 0.95) * 0.42;
    const wy = 0.36 + Math.sin(px * 1.4 + pz * 0.85) * 0.38;
    const wz = 0.22 + Math.sin(px * 1.15 - py * 1.25) * 0.34;
    const dotWN = wx * nx + wy * ny + wz * nz;
    let tx = wx - dotWN * nx;
    let ty = wy - dotWN * ny;
    let tz = wz - dotWN * nz;
    const tLen = Math.hypot(tx, ty, tz);
    if (tLen > 0.001) {
      tx /= tLen; ty /= tLen; tz /= tLen;
    } else {
      tx = 0; ty = 1; tz = 0;
    }

    const loft = 0.56 + rng() * 0.28;
    const comb = 0.78 + rng() * 0.28;
    let dx = nx * loft + tx * comb;
    let dy = ny * loft + ty * comb;
    let dz = nz * loft + tz * comb;
    const dInv = 1 / (Math.hypot(dx, dy, dz) || 1);
    dirs[i * 3] = dx * dInv;
    dirs[i * 3 + 1] = dy * dInv;
    dirs[i * 3 + 2] = dz * dInv;

    const c = sampleFurPalette(px, (rng() - 0.5) * 0.07);
    const crestLift = 0.88 + Math.max(0, (py + 0.9) * 0.22);
    colors[i * 3] = c.r * crestLift;
    colors[i * 3 + 1] = c.g * crestLift;
    colors[i * 3 + 2] = c.b * crestLift;

    sizes[i * 2] = 0.40 + rng() * 0.42;
    sizes[i * 2 + 1] = 0.95 + rng() * 0.65;

    if ((i & 4095) === 4095) {
      emitProgress(i + 1);
      await maybeYield();
      if (isCancelled?.()) {
        bladeGeo.dispose();
        instGeo.dispose();
        disposables.forEach((d) => d.dispose());
        return { root, elementCount: 0, disposables: [] };
      }
    }
  }

  // Keep total vertex attributes <= 7 (+1 instanceMatrix = 8 WebGPU limit!)
  instGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
  instGeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(dirs, 3));
  instGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(colors, 3));
  instGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 2));

  const frondMat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.26,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  frondMat.positionNode = Fn(() => {
    const origin = attribute('aOrigin', 'vec3');
    const dir = attribute('aDir', 'vec3');
    const size = attribute('aSize', 'vec2');
    const local = positionLocal;
    const tipT = uv().y;

    const poleBlend = smoothstep(float(0.8), float(0.92), dir.y.abs());
    const upRef = mix(vec3(0, 1, 0), vec3(1, 0, 0), poleBlend);
    const side = cross(dir, upRef).normalize();
    const fwd = cross(dir, side).normalize();

    const toRoot = origin.sub(shared.uPointer);
    const dist = max(length(toRoot), float(0.24));
    const brush = exp(dist.mul(dist).mul(-0.82)).mul(tipT.mul(tipT));
    const bend = toRoot
      .div(dist)
      .mul(brush.mul(0.82))
      .add(shared.uPointerVel.mul(brush.mul(0.075)));

    const wind = sin(shared.uTime.mul(1.55).add(origin.x.mul(2.3)).add(origin.z.mul(1.9)))
      .mul(0.075)
      .add(cos(shared.uTime.mul(0.95).sub(origin.y.mul(2.6))).mul(0.035))
      .add(shared.uPulse.mul(0.2))
      .mul(tipT.mul(tipT));

    return origin
      .add(side.mul(local.x.mul(size.y)))
      .add(dir.mul(local.y.mul(size.x)))
      .add(fwd.mul(local.z.mul(size.x).add(wind)))
      .add(bend);
  })();

  frondMat.colorNode = Fn(() => {
    const c = attribute('aCol', 'vec3');
    const tipT = uv().y;
    // Deep velvety roots -> luminous sunlit silk tips
    return c.mul(mix(float(0.26), float(1.48), pow(tipT, float(0.72))));
  })();

  // Anisotropic Kajiya-Kay-style silk hair sheen + backlit translucent tip scatter!
  frondMat.emissiveNode = Fn(() => {
    const c = attribute('aCol', 'vec3');
    const origin = attribute('aOrigin', 'vec3');
    const tipT = uv().y;
    const N = normalize(normalWorld);
    const V = normalize(cameraPosition.sub(positionWorld));
    const Lkey = normalize(vec3(0.55, 0.75, 0.6));
    const H = normalize(Lkey.add(V));

    // Hair-band anisotropic sheen peaking across mid-to-upper shaft
    const sinTH = saturate(float(1.0).sub(pow(dot(N, H), float(2.0))));
    const silkSheen = pow(sinTH, float(18.0)).mul(smoothstep(float(0.2), float(0.85), tipT)).mul(0.36);

    // Backlit translucent SSS glow through fine tips
    const rimBack = pow(saturate(float(1.0).sub(max(dot(N, V), float(0.0)))), float(2.8)).mul(tipT);

    const distPtr = length(origin.sub(shared.uPointer));
    const excite = exp(distPtr.mul(distPtr).mul(-0.82));

    // Inspect Overclock — Aurora Windstorm: sweeping incandescent magenta/cyan aurora ribbons across silk tips!
    const auroraWave = pow(
      sin(origin.x.mul(3.4).sub(shared.uTime.mul(2.6)).add(origin.z.mul(2.2))).mul(0.5).add(0.5),
      float(5.0)
    ).mul(shared.uOverclock);
    const auroraCol = mix(vec3(1.0, 0.12, 0.55), vec3(0.35, 0.94, 1.0), sin(origin.y.mul(2.5).add(shared.uTime)).mul(0.5).add(0.5));

    return c
      .mul(tipT)
      .mul(float(0.18).add(rimBack.mul(0.52)).add(excite.mul(0.75)).add(shared.uPulse.mul(0.45)))
      .add(mix(c, vec3(1.0, 0.98, 1.0), float(0.55)).mul(silkSheen.mul(float(1.0).add(shared.uOverclock.mul(0.65)))))
      .add(auroraCol.mul(tipT).mul(auroraWave.mul(0.95)));
  })();

  const frondMesh = new THREE.InstancedMesh(instGeo, frondMat, MAX_FIBERS);
  frondMesh.frustumCulled = false;
  root.add(frondMesh);
  disposables.push(bladeGeo, instGeo, frondMat);

  // =========================================================================
  // 4. 900 WET PORCELAIN-ICE DEW PEARLS CLINGING TO COMBED CRESTS + 380 MOTES
  // =========================================================================
  const pearlGeo = new THREE.IcosahedronGeometry(1.0, isMobile ? 1 : 2);
  const dewInst = new THREE.InstancedBufferGeometry();
  dewInst.index = pearlGeo.index;
  dewInst.attributes.position = pearlGeo.attributes.position;
  dewInst.attributes.normal = pearlGeo.attributes.normal;
  dewInst.attributes.uv = pearlGeo.attributes.uv;
  dewInst.instanceCount = MAX_DEW;

  const dewPos = new Float32Array(MAX_DEW * 3);
  const dewCol = new Float32Array(MAX_DEW * 3);
  const dewMeta = new Float32Array(MAX_DEW * 2); // radius, phase
  for (let i = 0; i < MAX_DEW; i++) {
    const fIdx = Math.floor(rng() * MAX_FIBERS);
    const len = sizes[fIdx * 2] * (0.68 + rng() * 0.34);
    dewPos[i * 3] = origins[fIdx * 3] + dirs[fIdx * 3] * len;
    dewPos[i * 3 + 1] = origins[fIdx * 3 + 1] + dirs[fIdx * 3 + 1] * len;
    dewPos[i * 3 + 2] = origins[fIdx * 3 + 2] + dirs[fIdx * 3 + 2] * len;

    dewCol[i * 3] = Math.min(1, colors[fIdx * 3] * 0.55 + 0.45);
    dewCol[i * 3 + 1] = Math.min(1, colors[fIdx * 3 + 1] * 0.55 + 0.45);
    dewCol[i * 3 + 2] = Math.min(1, colors[fIdx * 3 + 2] * 0.55 + 0.45);

    dewMeta[i * 2] = 0.011 + Math.pow(rng(), 2.2) * 0.022;
    dewMeta[i * 2 + 1] = rng() * Math.PI * 2;
  }
  dewInst.setAttribute('aDewPos', new THREE.InstancedBufferAttribute(dewPos, 3));
  dewInst.setAttribute('aDewCol', new THREE.InstancedBufferAttribute(dewCol, 3));
  dewInst.setAttribute('aDewMeta', new THREE.InstancedBufferAttribute(dewMeta, 2));

  const dewMat = createPorcelainMaterial({
    albedoNode: attribute('aDewCol', 'vec3'),
    sssColor: new THREE.Color('#ff55aa'),
    sssStrength: 1.25,
    wetness: 1.0,
    thicknessNode: float(0.95),
    rimColor: new THREE.Color('#ffffff'),
    rimStrength: 0.65,
    roughness: 0.05,
  });
  dewMat.positionNode = Fn(() => {
    const dp = attribute('aDewPos', 'vec3');
    const dm = attribute('aDewMeta', 'vec2');
    const sway = sin(shared.uTime.mul(1.55).add(dp.x.mul(2.3)).add(dm.y)).mul(0.055);
    return dp.add(vec3(sway, float(0.0), sway.mul(0.6))).add(positionLocal.mul(dm.x));
  })();
  const dewMesh = new THREE.Mesh(dewInst, dewMat);
  dewMesh.frustumCulled = false;
  root.add(dewMesh);
  disposables.push(pearlGeo, dewInst, dewMat);

  // 380 floating 3D micro-frost bokeh motes (100% GPU TSL, Zero CPU Tick!)
  const moteInst = new THREE.InstancedBufferGeometry();
  moteInst.index = pearlGeo.index;
  moteInst.attributes.position = pearlGeo.attributes.position;
  moteInst.attributes.normal = pearlGeo.attributes.normal;
  moteInst.attributes.uv = pearlGeo.attributes.uv;
  moteInst.instanceCount = MAX_MOTES;

  const moteHomeArr = new Float32Array(MAX_MOTES * 3);
  const moteMetaArr = new Float32Array(MAX_MOTES * 2); // scl, ph
  for (let i = 0; i < MAX_MOTES; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 1.65 + rng() * 2.1;
    moteHomeArr[i * 3] = Math.cos(a) * rad;
    moteHomeArr[i * 3 + 1] = (rng() - 0.5) * 3.1;
    moteHomeArr[i * 3 + 2] = (rng() - 0.5) * 3.2;
    moteMetaArr[i * 2] = 0.006 + Math.pow(rng(), 2.2) * 0.018;
    moteMetaArr[i * 2 + 1] = rng() * Math.PI * 2;
  }
  moteInst.setAttribute('aMoteHome', new THREE.InstancedBufferAttribute(moteHomeArr, 3));
  moteInst.setAttribute('aMoteMeta', new THREE.InstancedBufferAttribute(moteMetaArr, 2));

  const moteMat = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#d6f2ff'),
    emissive: new THREE.Color('#9068ff'),
    emissiveIntensity: 0.35,
    roughness: 0.12,
    clearcoat: 1.0,
  });
  moteMat.positionNode = Fn(() => {
    const home = attribute('aMoteHome', 'vec3');
    const meta = attribute('aMoteMeta', 'vec2');
    const ph = meta.y;
    const drift = vec3(
      sin(shared.uTime.mul(0.42).add(ph)).mul(0.14),
      cos(shared.uTime.mul(0.36).add(ph.mul(1.3))).mul(0.12),
      sin(shared.uTime.mul(0.31).add(ph.mul(0.7))).mul(0.12)
    );
    return home.add(drift).add(positionLocal.mul(meta.x));
  })();
  const moteMesh = new THREE.Mesh(moteInst, moteMat);
  moteMesh.frustumCulled = false;
  root.add(moteMesh);
  disposables.push(moteInst, moteMat);

  emitProgress(totalCount);

  return {
    root,
    elementCount: totalCount,
    disposables,
    setQuality(overclock: boolean) {
      instGeo.instanceCount = overclock ? MAX_FIBERS : Math.round(MAX_FIBERS * 0.45);
      dewInst.instanceCount = overclock ? MAX_DEW : Math.round(MAX_DEW * 0.45);
      moteInst.instanceCount = overclock ? MAX_MOTES : Math.round(MAX_MOTES * 0.45);
    },
  };
}
