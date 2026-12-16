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
  modelNormalMatrix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { createSliceYielder, yieldToMain, type WorldBuildProgressCallback } from './asyncBuild';
import type { BuiltWorldEntry, SharedWorldUniforms } from './AbyssalJellyfishWorld';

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
 * Smooth flared-base ferrofluid liquid-mercury spike geometry (blends seamlessly out of molten chrome).
 */
function buildFerrofluidSpikeGeometry(sides = 10): THREE.BufferGeometry {
  const rings = [
    { y: 0.0, r: 0.145 },
    { y: 0.12, r: 0.088 },
    { y: 0.30, r: 0.052 },
    { y: 0.56, r: 0.028 },
    { y: 0.80, r: 0.015 },
    { y: 0.94, r: 0.018 },
    { y: 1.0, r: 0.002 },
  ];
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < rings.length; i++) {
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      verts.push(Math.cos(a) * rings[i].r, rings[i].y, Math.sin(a) * rings[i].r);
      uvs.push(s / sides, rings[i].y);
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
 * Closed parametric orbiting liquid-chrome Möbius ribbon halo wrapping gracefully around the core.
 */
function buildChromeHaloGeometry(segU = 160, segV = 22): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const evalCurve = (u: number, out: THREE.Vector3) => {
    const a = u * Math.PI * 2;
    const rx = 2.02 + 0.24 * Math.cos(a * 3.0);
    const ry = 1.48 + 0.20 * Math.sin(a * 2.0);
    out.set(
      Math.cos(a) * rx,
      Math.sin(a) * ry * 0.56 + Math.sin(a * 2.0) * 0.36,
      Math.sin(a) * 1.42 + Math.cos(a * 3.0) * 0.28
    );
  };

  const p0 = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const binorm = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    evalCurve(u, p0);
    evalCurve((u + 0.002) % 1.0, pNext);
    tan.subVectors(pNext, p0).normalize();
    norm.crossVectors(up, tan);
    if (norm.lengthSq() < 1e-4) norm.set(1, 0, 0);
    norm.normalize();
    binorm.crossVectors(tan, norm).normalize();

    const twist = u * Math.PI * 4.0;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);
    const pinch = 0.72 + 0.38 * Math.sin(u * Math.PI * 6.0);
    const rWide = 0.135 * pinch;
    const rFlat = 0.048 * pinch;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const phi = v * Math.PI * 2;
      const lx = Math.cos(phi) * rWide;
      const ly = Math.sin(phi) * rFlat;
      const rn = lx * ct - ly * st;
      const rb = lx * st + ly * ct;

      verts.push(
        p0.x + norm.x * rn + binorm.x * rb,
        p0.y + norm.y * rn + binorm.y * rb,
        p0.z + norm.z * rn + binorm.z * rb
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

/**
 * WORLD 06 — CONNECT: "LIQUID MERCURY FOLD" (Upgraded Ferrofluid & Chrome Rebuild)
 * Preserves the luxury dark obsidian-gunmetal liquid chrome with razor-sharp glacial-cyan
 * and molten rose-copper softbox reflections, elevated with:
 *  - High-resolution zero-freeze sculpted liquid-mercury centerpiece (deep Möbius pleats,
 *    concave obsidian mirror pockets, cursor gravity dimple, and capillary ripples)
 *  - Orbiting twisted Liquid-Chrome Möbius Ribbon Halo with fluid pinching waves
 *  - 640 (280 mobile) Dynamic Magnetic Ferrofluid Spikes emerging seamlessly from the chrome
 *    and erecting sharply along local magnetic field lines toward cursor & click shockwaves
 *  - Upgraded Studio Chrome + Grazing Thin-Film Chromatic Dispersion Shader
 *  - 14 teardrop-stretched orbiting mercury satellite drops + 360 3D specular chrome micro-beads
 */
export async function buildConnectMercuryWorld(
  shared: SharedWorldUniforms,
  isMobile: boolean,
  onProgress?: WorldBuildProgressCallback,
  isCancelled?: () => boolean
): Promise<BuiltWorldEntry> {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const maybeYield = createSliceYielder(6);
  const rng = makeRng(606999);

  const MAX_SPIKES = isMobile ? 280 : 640;
  const MAX_SPARKS = isMobile ? 180 : 420;
  const totalCount = 65000 + MAX_SPIKES + MAX_SPARKS;

  const emitProgress = (pct: number, current: number) => {
    onProgress?.({
      percent: Math.min(86, Math.round(pct)),
      current,
      total: totalCount,
      phase: 'geometry',
    });
  };
  emitProgress(5, 0);

  // Shared hydrodynamic displacement field used by BOTH the sculpted core AND ferrofluid spike anchors
  const mercuryDisplace = Fn(([posIn]: [THREE.Node<'vec3'>]) => {
    const p = posIn.toVar();
    const t = shared.uTime;

    const w1 = vec3(
      sin(p.y.mul(1.85).add(t.mul(0.46))).mul(0.50),
      cos(p.z.mul(1.75).sub(t.mul(0.38))).mul(0.50),
      sin(p.x.mul(1.95).add(t.mul(0.42))).mul(0.50)
    );
    const q = p.add(w1);

    const cavityA = sin(q.x.mul(2.45).add(cos(q.y.mul(2.15).sub(t.mul(0.52))).mul(1.35))).mul(0.33);
    const cavityB = cos(q.z.mul(2.6).sub(sin(q.x.mul(2.05).add(t.mul(0.48))).mul(1.25))).mul(0.27);
    const ribbonPleat = sin(q.x.mul(5.2).add(q.y.mul(2.8)).sub(q.z.mul(3.4)).add(t.mul(0.68)))
      .mul(0.115)
      .mul(smoothstep(float(-0.4), float(0.9), cos(q.y.mul(1.9).sub(q.x.mul(1.4)))));
    const microFluid = sin(q.y.mul(7.4).add(q.z.mul(6.2)).add(t.mul(1.1))).mul(0.02);

    const toPtr = p.sub(shared.uPointer);
    const dPtr = length(toPtr);
    const ptrGauss = exp(dPtr.mul(dPtr).mul(-1.45));
    const capillary = sin(dPtr.mul(13.0).sub(t.mul(7.2))).mul(ptrGauss).mul(0.09);
    const dent = ptrGauss.mul(-0.24);

    const r = max(length(p), float(0.001));
    const pulseWave = sin(r.mul(10.5).sub(t.mul(8.0))).mul(shared.uPulse).mul(0.17);

    const nDir = p.div(r);
    const disp = cavityA.add(cavityB).add(ribbonPleat).add(microFluid).add(capillary).add(dent).add(pulseWave);

    return vec3(
      p.x.mul(1.26).add(nDir.x.mul(disp)),
      p.y.mul(0.88).add(nDir.y.mul(disp)),
      p.z.mul(1.04).add(nDir.z.mul(disp))
    );
  });

  // Upgraded Studio Liquid-Chrome + Grazing Thin-Film Chromatic Dispersion Shader in TSL
  const evaluateStudioChrome = Fn(([N, cavityAO]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
    const viewDir = cameraPosition.sub(positionWorld).normalize();
    const Nf = mix(N, N.negate(), smoothstep(float(0.0), float(-0.01), dot(N, viewDir))).normalize();
    const ndotv = clamp(dot(Nf, viewDir), float(0.0), float(1.0));
    const fresnel = pow(float(1.0).sub(ndotv), float(3.4));

    const R = Nf.mul(ndotv.mul(2.0)).sub(viewDir).normalize();
    const col = vec3(0.008, 0.013, 0.022).toVar();

    const rx = R.x;
    const ry = R.y;
    const rz = R.z;

    // Glacial Ice-Cyan Studio Softbox
    const cyanBoxX = smoothstep(float(0.68), float(0.28), abs(rx.add(0.22)));
    const cyanBoxY = smoothstep(float(0.52), float(0.18), abs(ry.sub(0.52)));
    const cyanWindow = cyanBoxX.mul(cyanBoxY).mul(smoothstep(float(-0.4), float(0.3), rz.add(0.25)));
    const cyanGrad = mix(vec3(0.06, 0.44, 0.68), vec3(0.55, 1.18, 1.38), smoothstep(float(0.15), float(0.75), ry));
    col.addAssign(cyanGrad.mul(cyanWindow.mul(1.18)));

    // Arctic Specular Strip-Light
    const cyanTube = exp(pow(ry.sub(0.56).add(rx.mul(0.28)), float(2.0)).mul(-140.0))
      .mul(smoothstep(float(-0.55), float(0.45), rx.negate().add(0.35)));
    col.addAssign(vec3(1.95, 2.6, 2.95).mul(cyanTube));

    // Molten Rose-Copper & Champagne Studio Softbox
    const copBoxX = smoothstep(float(0.62), float(0.18), abs(rx.sub(0.54)));
    const copBoxY = smoothstep(float(0.54), float(0.16), abs(ry.add(0.26)));
    const copperWindow = copBoxX.mul(copBoxY);
    const copperGrad = mix(vec3(0.74, 0.2, 0.08), vec3(1.72, 0.90, 0.48), smoothstep(float(0.25), float(0.85), rx));
    col.addAssign(copperGrad.mul(copperWindow.mul(1.28)));

    // Champagne-Gold Specular Filament
    const warmTube = exp(pow(rx.sub(0.58).add(ry.mul(0.42)), float(2.0)).mul(-120.0))
      .mul(smoothstep(float(0.25), float(-0.45), ry));
    col.addAssign(vec3(2.85, 1.58, 0.84).mul(warmTube));

    // Liquid Horizon S-Curve Reflection Ribbon
    const horizonWave = ry.add(0.06).add(sin(rx.mul(3.4).add(rz.mul(2.1))).mul(0.11));
    const horizonLine = exp(pow(horizonWave, float(2.0)).mul(-180.0));
    const horizonTint = mix(vec3(0.32, 0.95, 1.25), vec3(1.58, 0.84, 0.48), smoothstep(float(-0.2), float(0.45), rx));
    col.addAssign(horizonTint.mul(horizonLine.mul(1.08)));

    // Smoked-Amethyst Back-Bounce
    const violetBounce = smoothstep(float(0.52), float(0.88), rx.negate().mul(0.85).sub(ry.mul(0.45)));
    col.addAssign(vec3(0.28, 0.14, 0.48).mul(violetBounce.mul(0.58)));

    // Bold Studio Negative-Fill Black Flag Stripes
    const darkFlag1 = smoothstep(float(0.08), float(0.28), abs(ry.add(0.18).sub(rx.mul(0.38))));
    const darkFlag2 = smoothstep(float(0.06), float(0.22), abs(rx.add(0.18).add(ry.mul(0.55))));
    col.mulAssign(mix(float(0.04), float(1.0), darkFlag1.mul(darkFlag2)));

    // Deep Concave Cavity AO
    col.mulAssign(mix(float(0.34), float(1.14), cavityAO));

    // Grazing Chrome Fresnel + Subtle Oil-Slick Chromatic Edge Dispersion!
    const dispPh = ndotv.mul(7.5).add(rx.mul(2.5)).add(shared.uTime.mul(0.4));
    const oilDisp = vec3(
      cos(dispPh).mul(0.5).add(0.5),
      cos(dispPh.add(2.094)).mul(0.5).add(0.5),
      cos(dispPh.add(4.188)).mul(0.5).add(0.5)
    );
    const rimHue = mix(
      mix(vec3(0.28, 0.84, 1.15), vec3(1.42, 0.74, 0.42), smoothstep(float(-0.15), float(0.45), Nf.x)),
      oilDisp.mul(1.45),
      clamp(float(0.24).add(shared.uPulse.mul(0.42)).add(shared.uOverclock.mul(0.55)), float(0.0), float(1.0))
    );
    col.addAssign(rimHue.mul(fresnel.mul(float(0.95).add(shared.uOverclock.mul(0.45)))));

    col.mulAssign(float(1.0).add(shared.uPulse.mul(0.38)));
    return col;
  });

  // =========================================================================
  // 1. HIGH-RES ZERO-FREEZE SCULPTED LIQUID-MERCURY CENTERPIECE
  //    (SphereGeometry(1.38, 112, 84) is ~6x faster to synthesize than Icosahedron(82)!)
  // =========================================================================
  const coreGeo = new THREE.SphereGeometry(1.38, isMobile ? 64 : 112, isMobile ? 48 : 84);
  const coreMat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  coreMat.positionNode = Fn(() => mercuryDisplace(positionLocal))();
  coreMat.colorNode = Fn(() => {
    const eps = float(0.01);
    const p0 = positionLocal;
    const n0 = p0.normalize();
    const ref = mix(vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0), smoothstep(float(0.92), float(0.98), abs(n0.y)));
    const t1 = cross(n0, ref).normalize();
    const t2 = cross(n0, t1).normalize();

    const d0 = mercuryDisplace(p0);
    const d1 = mercuryDisplace(p0.add(t1.mul(eps)));
    const d2 = mercuryDisplace(p0.add(t2.mul(eps)));
    const geoN = cross(d1.sub(d0), d2.sub(d0)).normalize();
    const worldN = modelNormalMatrix.mul(geoN).normalize();
    const cavityAO = smoothstep(float(1.0), float(1.86), length(d0));
    return vec4(evaluateStudioChrome(worldN, cavityAO), 1.0);
  })();

  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  root.add(coreMesh);
  disposables.push(coreGeo, coreMat);

  await yieldToMain();
  if (isCancelled?.()) {
    disposables.forEach((d) => d.dispose());
    return { root, elementCount: 0, disposables: [] };
  }
  emitProgress(35, 32000);

  // =========================================================================
  // 2. ORBITING TWISTED LIQUID-CHROME MÖBIUS RIBBON HALO
  // =========================================================================
  const haloGeo = buildChromeHaloGeometry(isMobile ? 96 : 160, isMobile ? 14 : 22);
  const haloMat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  haloMat.positionNode = Fn(() => {
    const p = positionLocal;
    const u = uv().x;
    const wave = sin(u.mul(18.8495).sub(shared.uTime.mul(1.8))).mul(0.085);
    const pulseGrow = float(1.0).add(shared.uPulse.mul(0.14));
    return p.mul(pulseGrow).add(normalize(p).mul(wave));
  })();
  haloMat.colorNode = Fn(() => vec4(evaluateStudioChrome(normalWorld.normalize(), float(0.92)), 1.0))();
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  root.add(haloMesh);
  disposables.push(haloGeo, haloMat);

  await maybeYield();
  emitProgress(55, 52000);

  // =========================================================================
  // 3. 640 DYNAMIC MAGNETIC FERROFLUID SPIKES ON THE LIQUID MERCURY SURFACE!
  //    (Breathe subtly at rest -> erect dramatically along magnetic field lines near pointer & on click!)
  // =========================================================================
  const spikeBase = buildFerrofluidSpikeGeometry(isMobile ? 7 : 10);
  const spikeInst = new THREE.InstancedBufferGeometry();
  spikeInst.index = spikeBase.index;
  spikeInst.attributes.position = spikeBase.attributes.position;
  spikeInst.attributes.normal = spikeBase.attributes.normal;
  spikeInst.attributes.uv = spikeBase.attributes.uv;
  spikeInst.instanceCount = MAX_SPIKES;

  const spDirArr = new Float32Array(MAX_SPIKES * 3); // unit sphere anchor direction
  const spMetaArr = new Float32Array(MAX_SPIKES * 3); // maxLen, width, phase
  const golden = 2.39996323;
  for (let i = 0; i < MAX_SPIKES; i++) {
    const y = 1 - ((i + 0.5) / MAX_SPIKES) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = i * golden;
    spDirArr[i * 3] = Math.cos(phi) * r;
    spDirArr[i * 3 + 1] = y;
    spDirArr[i * 3 + 2] = Math.sin(phi) * r;

    spMetaArr[i * 3] = 0.24 + rng() * 0.26;
    spMetaArr[i * 3 + 1] = 0.72 + rng() * 0.45;
    spMetaArr[i * 3 + 2] = rng() * Math.PI * 2;
  }
  spikeInst.setAttribute('aSpDir', new THREE.InstancedBufferAttribute(spDirArr, 3));
  spikeInst.setAttribute('aSpMeta', new THREE.InstancedBufferAttribute(spMetaArr, 3));

  const spikeMat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  spikeMat.positionNode = Fn(() => {
    const uDir = normalize(attribute('aSpDir', 'vec3'));
    const meta = attribute('aSpMeta', 'vec3');
    const maxLen = meta.x;
    const wMul = meta.y;
    const phs = meta.z;

    // Anchor spike smoothly onto the live displaced mercury surface!
    const anchorLocal = uDir.mul(1.36);
    const surfPos = mercuryDisplace(anchorLocal);

    // Compute local displaced surface normal via tangent frame
    const ref = mix(vec3(0, 1, 0), vec3(1, 0, 0), smoothstep(float(0.9), float(0.96), abs(uDir.y)));
    const t1 = normalize(cross(uDir, ref));
    const t2 = normalize(cross(uDir, t1));
    const p1 = mercuryDisplace(anchorLocal.add(t1.mul(0.02)));
    const p2 = mercuryDisplace(anchorLocal.add(t2.mul(0.02)));
    const surfN = normalize(cross(p1.sub(surfPos), p2.sub(surfPos)));
    const bTan = normalize(cross(surfN, t1));

    // Magnetic ferrofluid erection: calm mounds in Ghost -> rotating Ferrofluid Magnetic Storm in Inspect Overclock!
    const dPtr = length(surfPos.sub(shared.uPointer));
    const magPull = exp(dPtr.mul(dPtr).mul(-0.95));
    const waveCrown = pow(max(float(0.0), sin(shared.uTime.mul(1.25).add(phs).add(surfPos.x.mul(2.4)))), float(4.0));
    const stormDipole = pow(
      max(float(0.0), sin(shared.uTime.mul(2.4).add(uDir.x.mul(4.5)).sub(uDir.z.mul(4.0)).add(uDir.y.mul(3.2)))),
      float(2.2)
    ).mul(shared.uOverclock);
    const heightFactor = clamp(
      waveCrown.mul(0.32).add(magPull.mul(1.25)).add(shared.uPulse.mul(1.1)).add(stormDipole.mul(1.35)),
      float(0.04),
      float(1.75)
    );

    const lx = positionLocal.x.mul(wMul);
    const ly = positionLocal.y.mul(maxLen.mul(heightFactor));
    const lz = positionLocal.z.mul(wMul);

    return surfPos
      .sub(surfN.mul(0.03))
      .add(t1.mul(lx))
      .add(surfN.mul(ly))
      .add(bTan.mul(lz));
  })();

  spikeMat.colorNode = Fn(() => vec4(evaluateStudioChrome(normalWorld.normalize(), float(0.94)), 1.0))();
  const spikeMesh = new THREE.Mesh(spikeInst, spikeMat);
  spikeMesh.frustumCulled = false;
  root.add(spikeMesh);
  disposables.push(spikeBase, spikeInst, spikeMat);

  await maybeYield();
  emitProgress(74, 65000 + MAX_SPIKES);

  // =========================================================================
  // 4. 14 VELOCITY-STRETCHED ORBITING MERCURY DROPS + 420 CHROME MICRO-BEADS
  // =========================================================================
  const dropGeo = new THREE.IcosahedronGeometry(1.0, isMobile ? 14 : 20);
  const dropMat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  dropMat.colorNode = Fn(() => vec4(evaluateStudioChrome(normalWorld.normalize(), float(0.88)), 1.0))();
  disposables.push(dropGeo, dropMat);

  const orbitDrops: Array<{ mesh: THREE.Mesh; radius: number; speed: number; tilt: number; phase: number; baseScale: number }> = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(dropGeo, dropMat);
    const baseScale = 0.055 + Math.pow(rng(), 1.6) * 0.145;
    m.scale.set(baseScale * 1.25, baseScale * 0.88, baseScale * 0.96);
    root.add(m);
    orbitDrops.push({
      mesh: m,
      radius: 1.72 + rng() * 0.95,
      speed: (i % 2 === 0 ? 1 : -1) * (0.28 + rng() * 0.42),
      tilt: (rng() - 0.5) * 1.4,
      phase: (i / 14) * Math.PI * 2 + rng() * 0.5,
      baseScale,
    });
  }

  // 420 crisp 3D chrome micro-beads floating around the outer magnetic field (100% GPU TSL!)
  const microGeo = new THREE.IcosahedronGeometry(1.0, 1);
  const microInst = new THREE.InstancedBufferGeometry();
  microInst.index = microGeo.index;
  microInst.attributes.position = microGeo.attributes.position;
  microInst.attributes.normal = microGeo.attributes.normal;
  microInst.attributes.uv = microGeo.attributes.uv;
  microInst.instanceCount = MAX_SPARKS;

  const microHomeArr = new Float32Array(MAX_SPARKS * 3);
  const microMetaArr = new Float32Array(MAX_SPARKS * 2); // scl, ph
  for (let i = 0; i < MAX_SPARKS; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = 1.95 + Math.pow(rng(), 0.75) * 1.85;
    microHomeArr[i * 3] = Math.sin(phi) * Math.cos(theta) * r * 1.2;
    microHomeArr[i * 3 + 1] = Math.cos(phi) * r * 0.9;
    microHomeArr[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    microMetaArr[i * 2] = 0.006 + Math.pow(rng(), 2.2) * 0.018;
    microMetaArr[i * 2 + 1] = theta * 2.0 + phi;
  }
  microInst.setAttribute('aMicroHome', new THREE.InstancedBufferAttribute(microHomeArr, 3));
  microInst.setAttribute('aMicroMeta', new THREE.InstancedBufferAttribute(microMetaArr, 2));

  const microMat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  microMat.positionNode = Fn(() => {
    const home = attribute('aMicroHome', 'vec3');
    const meta = attribute('aMicroMeta', 'vec2');
    const ph = meta.y;
    const drift = vec3(
      sin(shared.uTime.mul(0.4).add(ph)).mul(0.12),
      cos(shared.uTime.mul(0.35).add(ph)).mul(0.1),
      sin(shared.uTime.mul(0.3).add(ph.mul(0.8))).mul(0.12)
    );
    return home.add(drift).add(positionLocal.mul(meta.x));
  })();
  microMat.colorNode = Fn(() => vec4(evaluateStudioChrome(normalWorld.normalize(), float(0.88)), 1.0))();

  const microMesh = new THREE.Mesh(microInst, microMat);
  microMesh.frustumCulled = false;
  root.add(microMesh);
  disposables.push(microGeo, microInst, microMat);

  emitProgress(86, totalCount);

  return {
    root,
    elementCount: totalCount,
    disposables,
    setQuality(overclock: boolean) {
      spikeInst.instanceCount = overclock ? MAX_SPIKES : Math.round(MAX_SPIKES * 0.32);
      microInst.instanceCount = overclock ? MAX_SPARKS : Math.round(MAX_SPARKS * 0.32);
    },
    tick(time: number) {
      // Gently counter-precess the chrome Möbius halo
      haloMesh.rotation.set(
        Math.sin(time * 0.34) * 0.32,
        -time * 0.24,
        Math.cos(time * 0.28) * 0.22
      );

      // Orbit the 14 teardrop-stretched mercury satellite drops
      for (let i = 0; i < orbitDrops.length; i++) {
        const d = orbitDrops[i];
        const a = time * d.speed + d.phase;
        const r = d.radius + Math.sin(time * 1.1 + d.phase) * 0.12;
        const x = Math.cos(a) * r;
        const y = Math.sin(a * 0.8 + d.tilt) * r * 0.62;
        const z = Math.sin(a) * r * 0.85;
        d.mesh.position.set(x, y, z);
        d.mesh.rotation.set(a * 0.6, -a, d.tilt);
      }
    },
  };
}
