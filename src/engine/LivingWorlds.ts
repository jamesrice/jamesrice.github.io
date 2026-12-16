import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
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
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import type { BuiltWorldEntry, SharedWorldUniforms } from './AbyssalJellyfishWorld';
import { createSliceYielder, yieldToPaint, type WorldBuildProgress, type WorldBuildProgressCallback } from './asyncBuild';
import type {
  BioSculptureHandle,
  BioSculptureSoundHooks,
} from './BioSculptureWorld';
import { parseStandardSplatBuffer } from './GaussianSplatField';
import { curlFlow } from './tslCore';

export interface LivingWorldsHandle {
  group: THREE.Group;
  setChapter: (index: number) => void;
  isWorldBuilt: (index: number) => boolean;
  getWorldRoot: (index: number) => THREE.Group | null;
  ensureWorld: (
    index: number,
    onProgress?: WorldBuildProgressCallback,
    isCancelled?: () => boolean
  ) => Promise<boolean>;
  setQuality: (overclock: boolean) => void;
  getElementCount: (chapterIndex: number) => number;
  triggerPulse: (worldPos?: THREE.Vector3) => void;
  tryGrabInteractable: (worldRay: THREE.Ray) => boolean;
  releaseInteractable: () => void;
  triggerClickRay: (worldRay: THREE.Ray) => void;
  loadCustomSplatBuffer: (buffer: ArrayBuffer, filename: string) => number;
  loadImageAs3DGS: (source: CanvasImageSource, width: number, height: number, filename: string) => number;
  resetCustomSplat: () => void;
  update: (
    renderer: THREE.WebGPURenderer,
    isWebGPU: boolean,
    time: number,
    dt: number,
    camera: THREE.Camera,
    pointerWorld: THREE.Vector3,
    pointerVel: THREE.Vector3,
    pointerNdc: THREE.Vector2,
    worldRay: THREE.Ray,
    pointerActive: boolean,
    isDraggingInteractable: boolean
  ) => void;
  dispose: () => void;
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
 * High-density GPU-instanced 3DGS optical bokeh particle cloud with per-splat
 * 3D position, anisotropic ellipse scale, HDR linear RGB color, opacity,
 * analytical depth-of-field Circle-of-Confusion expansion, TSL curl flow, and pointer dipole wake.
 */
function createOpticalSplatLayer(options: {
  count: number;
  positions: Float32Array;
  colors: Float32Array;
  scales: Float32Array;
  opacities: Float32Array;
  phases: Float32Array;
  blending: THREE.Blending;
  uTime: SharedWorldUniforms['uTime'];
  uPointer: SharedWorldUniforms['uPointer'];
  uPointerVel: SharedWorldUniforms['uPointerVel'];
  uPulse: SharedWorldUniforms['uPulse'];
  uOverclock: SharedWorldUniforms['uOverclock'];
  uCamRight: SharedWorldUniforms['uCamRight'];
  uCamUp: SharedWorldUniforms['uCamUp'];
  uFocusZ: SharedWorldUniforms['uFocusZ'];
  curlAmp?: number;
  wakeAmp?: number;
  bokehGain?: number;
  sharpness?: number;
}) {
  const baseQuad = new THREE.PlaneGeometry(2, 2);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseQuad.index;
  instGeo.attributes.position = baseQuad.attributes.position;
  instGeo.attributes.uv = baseQuad.attributes.uv;
  instGeo.instanceCount = options.count;

  instGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(options.positions, 3));
  instGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(options.colors, 3));
  instGeo.setAttribute('aScl', new THREE.InstancedBufferAttribute(options.scales, 2));
  instGeo.setAttribute('aOpa', new THREE.InstancedBufferAttribute(options.opacities, 1));
  instGeo.setAttribute('aPhs', new THREE.InstancedBufferAttribute(options.phases, 1));

  const curlAmp = float(options.curlAmp ?? 0.08);
  const wakeAmp = float(options.wakeAmp ?? 0.36);
  const bokehGain = float(options.bokehGain ?? 1.9);
  const sharpness = float(options.sharpness ?? 5.4);

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: options.blending,
    side: THREE.DoubleSide,
  });

  material.positionNode = Fn(() => {
    const base = attribute('aPos', 'vec3');
    const scl = attribute('aScl', 'vec2');
    const phs = attribute('aPhs', 'float');
    const q = positionLocal;

    const flow = curlFlow(base.mul(0.55).add(vec3(0, options.uTime.mul(0.18), 0))).mul(curlAmp);
    const waveBreath = vec3(
      sin(options.uTime.mul(0.85).add(phs)).mul(0.025),
      cos(options.uTime.mul(0.72).add(phs.mul(1.3))).mul(0.025),
      sin(options.uTime.mul(0.64).add(phs.mul(0.9))).mul(0.025)
    );

    const p0 = base.add(flow).add(waveBreath);
    const radialOut = p0.normalize().mul(options.uPulse.mul(0.36));

    const toP = p0.sub(options.uPointer);
    const dist = max(length(toP), float(0.24));
    const nDir = toP.div(dist);
    const falloff = exp(dist.mul(dist).mul(-0.62));
    const velMag = clamp(length(options.uPointerVel), float(0.0), float(5.5));
    const wake = nDir
      .mul(falloff.mul(wakeAmp.mul(float(0.35).add(velMag.mul(0.38)))))
      .add(options.uPointerVel.mul(falloff.mul(0.08)));

    const center = p0.add(radialOut).add(wake);

    const distFromFocal = abs(center.z.sub(options.uFocusZ));
    const coc = smoothstep(float(0.45), float(3.0), distFromFocal);
    const expand = float(1.0).add(coc.mul(bokehGain));

    const ang = phs.add(options.uTime.mul(0.12));
    const ca = cos(ang);
    const sa = sin(ang);
    const rx = q.x.mul(scl.x).mul(expand).mul(ca).sub(q.y.mul(scl.y).mul(expand).mul(sa));
    const ry = q.x.mul(scl.x).mul(expand).mul(sa).add(q.y.mul(scl.y).mul(expand).mul(ca));

    return center.add(options.uCamRight.mul(rx)).add(options.uCamUp.mul(ry));
  })();

  material.colorNode = Fn(() => {
    const col = attribute('aCol', 'vec3');
    const opa = attribute('aOpa', 'float');
    const base = attribute('aPos', 'vec3');

    const d = uv().mul(2.0).sub(1.0);
    const r2 = dot(d, d);
    const distFromFocal = abs(base.z.sub(options.uFocusZ));
    const coc = smoothstep(float(0.45), float(3.0), distFromFocal);

    const kernel = exp(r2.mul(mix(sharpness, float(2.2), coc).negate()));
    const energy = mix(float(1.0), float(0.32), coc);

    const distPtr = length(base.sub(options.uPointer));
    const excite = exp(distPtr.mul(distPtr).mul(-0.75));
    // Inspect Overclock — Hyper-Phase Interference Scan: sweeping laser-wave band across the 3DGS matrix!
    const scanBand = exp(pow(base.y.sub(sin(options.uTime.mul(1.4)).mul(1.35)), float(2.0)).mul(-14.0)).mul(options.uOverclock);
    const bright = float(1.0).add(excite.mul(0.9)).add(options.uPulse.mul(0.75)).add(scanBand.mul(1.35));

    const alpha = clamp(kernel.mul(opa).mul(energy).mul(bright), float(0.0), float(0.95));
    return vec4(col.mul(bright), alpha);
  })();

  const mesh = new THREE.InstancedMesh(instGeo, material, options.count);
  mesh.frustumCulled = false;

  return {
    mesh,
    instGeo,
    maxCount: options.count,
    dispose() {
      baseQuad.dispose();
      instGeo.dispose();
      material.dispose();
    },
  };
}

/**
 * WORLD 03 — MAKER LAB: "CRIMSON-CYAN CHROMATIC ECHO MATRIX"
 * Cooperatively time-sliced async builder with live counter.
 */
async function buildWorld04ChromaticEcho(
  shared: SharedWorldUniforms,
  isMobile: boolean,
  onProgress?: WorldBuildProgressCallback,
  isCancelled?: () => boolean
): Promise<BuiltWorldEntry> {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const maybeYield = createSliceYielder(6);

  const topoPoint = (u: number, v: number): [number, number, number] => {
    const x = u * 1.42 + Math.sin(v * 2.4) * 0.28;
    const y = v * 1.56 + Math.cos(u * 1.8) * 0.18;
    const crest1 = Math.exp(-((u - 0.18) ** 2 * 2.6 + (v - 0.24) ** 2 * 2.2)) * 1.12;
    const crest2 = Math.exp(-((u + 0.36) ** 2 * 3.1 + (v + 0.34) ** 2 * 2.8)) * 0.82;
    const ridgeWave = Math.sin(u * 4.2 + v * 2.6) * 0.16 * (1 - 0.4 * Math.abs(v));
    const z = crest1 - crest2 * 0.55 + ridgeWave;
    return [x, y, z];
  };

  const ribPositions: number[] = [];
  const contourLines = 30;
  const segCount = 68;
  for (let rIdx = 0; rIdx < contourLines; rIdx++) {
    const v = -1 + (rIdx / (contourLines - 1)) * 2;
    for (let s = 0; s < segCount; s++) {
      const u0 = -1 + (s / segCount) * 2;
      const u1 = -1 + ((s + 1) / segCount) * 2;
      const [x0, y0, z0] = topoPoint(u0, v);
      const [x1, y1, z1] = topoPoint(u1, v);
      ribPositions.push(x0, y0, z0, x1, y1, z1);
    }
  }
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribPositions, 3));
  const ribMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#00f0ff'),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ribs = new THREE.LineSegments(ribGeo, ribMat);
  root.add(ribs);
  disposables.push(ribGeo, ribMat);

  const count = isMobile ? 16000 : 34000;
  const rng = makeRng(404);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const scl = new Float32Array(count * 2);
  const opa = new Float32Array(count);
  const phs = new Float32Array(count);

  const cCyan = new THREE.Color('#00e6ff');
  const cWhite = new THREE.Color('#d8fbff');
  const cCrimson = new THREE.Color('#ff0a24');
  const cDeepRed = new THREE.Color('#a80016');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const mode = rng();
    if (mode < 0.42) {
      const lineIdx = Math.floor(rng() * 34);
      const v = -1 + (lineIdx / 33) * 2;
      const u = rng() * 2 - 1;
      const [x, y, z] = topoPoint(u, v);

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      tmp.copy(cCyan).lerp(cWhite, rng() > 0.9 ? 0.55 : 0.05);
      scl[i * 2] = 0.0085 + rng() * 0.0055;
      scl[i * 2 + 1] = 0.0085 + rng() * 0.0055;
      opa[i] = 0.24 + rng() * 0.18;
    } else if (mode < 0.84) {
      const echoIdx = 1 + (i % 4);
      const lineIdx = Math.floor(rng() * 26);
      const v = -1 + (lineIdx / 25) * 2;
      const u = rng() * 2 - 1;
      const [bx, by, bz] = topoPoint(u, v);

      pos[i * 3] = bx + echoIdx * 0.24;
      pos[i * 3 + 1] = by + echoIdx * 0.08;
      pos[i * 3 + 2] = bz - echoIdx * 0.52;

      const fade = 1 - echoIdx * 0.14;
      tmp.copy(cCrimson).lerp(cDeepRed, (echoIdx - 1) / 3).multiplyScalar(1.42 * fade);
      scl[i * 2] = 0.015 + echoIdx * 0.004;
      scl[i * 2 + 1] = 0.009 + echoIdx * 0.003;
      opa[i] = (0.36 - echoIdx * 0.05) * (0.7 + rng() * 0.3);
    } else {
      const y = (rng() - 0.5) * 2.5;
      const x = (rng() - 0.5) * 2.8 + 0.35;
      const z = (rng() - 0.5) * 1.6 - 0.5;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const isCyanStreak = rng() > 0.78;
      tmp.copy(isCyanStreak ? cCyan : cCrimson).multiplyScalar(1.38);
      scl[i * 2] = 0.095 + rng() * 0.075;
      scl[i * 2 + 1] = 0.0055;
      opa[i] = 0.24 + rng() * 0.28;
    }

    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
    phs[i] = rng() * Math.PI * 2;

    if ((i & 4095) === 4095) {
      onProgress?.({
        percent: Math.min(86, Math.round(((i + 1) / count) * 86)),
        current: i + 1,
        total: count,
        phase: 'geometry',
      });
      await maybeYield();
      if (isCancelled?.()) {
        disposables.forEach((d) => d.dispose());
        return { root, elementCount: 0, disposables: [] };
      }
    }
  }

  const splats = createOpticalSplatLayer({
    count,
    positions: pos,
    colors: col,
    scales: scl,
    opacities: opa,
    phases: phs,
    blending: THREE.AdditiveBlending,
    ...shared,
    curlAmp: 0.04,
    wakeAmp: 0.68,
    bokehGain: 1.8,
    sharpness: 6.2,
  });
  root.add(splats.mesh);
  disposables.push(splats);

  return {
    root,
    elementCount: count,
    disposables,
    setQuality(overclock: boolean) {
      splats.instGeo.instanceCount = overclock ? splats.maxCount : Math.round(splats.maxCount * 0.32);
    },
  };
}

export function createLivingWorlds(
  isMobile: boolean,
  initialChapter = 0,
  isWebGPU = true,
  bioSoundHooks?: BioSculptureSoundHooks
): LivingWorldsHandle {
  const group = new THREE.Group();

  const shared: SharedWorldUniforms = {
    uTime: uniform(0),
    uPointer: uniform(new THREE.Vector3(0, 0, 0)),
    uPointerVel: uniform(new THREE.Vector3(0, 0, 0)),
    uPulse: uniform(0),
    uOverclock: uniform(0),
    uRipplePos: uniform(new THREE.Vector3(0, 0, 0)),
    uRippleAge: uniform(10.0),
    uCamRight: uniform(new THREE.Vector3(1, 0, 0)),
    uCamUp: uniform(new THREE.Vector3(0, 1, 0)),
    uFocusZ: uniform(0),
  };

  const worldCount = 6;
  const worlds: Array<BuiltWorldEntry | null> = Array.from({ length: worldCount }, () => null);
  const pendingBuilds: Array<Promise<boolean> | null> = Array.from({ length: worldCount }, () => null);
  let identityWorld: BioSculptureHandle | null = null;
  let bioWorld: BioSculptureHandle | null = null;
  // Ghost mode is site-wide default; Overclock is strictly an Inspect Mode superpower!
  let overclockMode = false;
  let targetOverclock = 0;
  let disposed = false;

  const startIdx = ((initialChapter % worldCount) + worldCount) % worldCount;
  const scales: number[] = Array.from({ length: worldCount }, () => 0);
  let activeChapter = startIdx;
  let pulseEnergy = 0;

  const isWorldBuilt = (index: number): boolean => {
    const idx = ((index % worldCount) + worldCount) % worldCount;
    return worlds[idx] !== null;
  };

  const getWorldRoot = (index: number): THREE.Group | null => {
    const idx = ((index % worldCount) + worldCount) % worldCount;
    return worlds[idx]?.root ?? null;
  };

  const ensureWorld = (
    index: number,
    onProgress?: WorldBuildProgressCallback,
    isCancelled?: () => boolean
  ): Promise<boolean> => {
    const idx = ((index % worldCount) + worldCount) % worldCount;
    if (worlds[idx]) return Promise.resolve(true);
    if (disposed || isCancelled?.()) return Promise.resolve(false);
    const existing = pendingBuilds[idx];
    if (existing) return existing;

    const buildPromise = (async (): Promise<boolean> => {
      let highWater = 10;
      const emitMonotonic = (p: WorldBuildProgress) => {
        const clamped = Math.max(highWater, Math.min(100, Math.round(p.percent)));
        highWater = clamped;
        onProgress?.({ ...p, percent: clamped });
      };

      const mappedGeometryProgress: WorldBuildProgressCallback = (p) => {
        const norm = Math.max(0, Math.min(1, p.percent / 86));
        const mappedPct = 24 + norm * 54; // 24%..78%
        emitMonotonic({
          percent: mappedPct,
          current: p.current,
          total: p.total,
          phase: 'geometry',
        });
      };

      emitMonotonic({ percent: 12, current: 0, total: 100, phase: 'loading' });
      await yieldToPaint();
      if (disposed || isCancelled?.()) return false;

      let created: BuiltWorldEntry;
      if (idx === 0) {
        const mod = await import('./IdentityRelicWorld');
        if (disposed || isCancelled?.()) return false;
        emitMonotonic({ percent: 24, current: 0, total: 100, phase: 'geometry' });
        await yieldToPaint();
        if (disposed || isCancelled?.()) return false;
        identityWorld = await mod.createIdentityRelicWorld(
          isMobile,
          isWebGPU,
          bioSoundHooks,
          mappedGeometryProgress,
          () => disposed || Boolean(isCancelled?.())
        );
        created = {
          root: identityWorld.root,
          elementCount: identityWorld.elementCount,
          disposables: identityWorld.disposables,
          setQuality: identityWorld.setQuality,
        };
      } else if (idx === 1) {
        const mod = await import('./AbyssalJellyfishWorld');
        if (disposed || isCancelled?.()) return false;
        emitMonotonic({ percent: 24, current: 0, total: 100, phase: 'geometry' });
        await yieldToPaint();
        if (disposed || isCancelled?.()) return false;
        created = await mod.buildAbyssalJellyfishWorld(
          shared,
          isMobile,
          mappedGeometryProgress,
          () => disposed || Boolean(isCancelled?.())
        );
      } else if (idx === 2) {
        emitMonotonic({ percent: 24, current: 0, total: 100, phase: 'geometry' });
        await yieldToPaint();
        if (disposed || isCancelled?.()) return false;
        created = await buildWorld04ChromaticEcho(
          shared,
          isMobile,
          mappedGeometryProgress,
          () => disposed || Boolean(isCancelled?.())
        );
      } else if (idx === 3) {
        const mod = await import('./BioSculptureWorld');
        if (disposed || isCancelled?.()) return false;
        emitMonotonic({ percent: 24, current: 0, total: 100, phase: 'geometry' });
        await yieldToPaint();
        if (disposed || isCancelled?.()) return false;
        bioWorld = await mod.createBioSculptureWorld(
          isMobile,
          isWebGPU,
          bioSoundHooks,
          mappedGeometryProgress,
          () => disposed || Boolean(isCancelled?.())
        );
        created = {
          root: bioWorld.root,
          elementCount: bioWorld.elementCount,
          disposables: bioWorld.disposables,
          setQuality: bioWorld.setQuality,
        };
      } else if (idx === 4) {
        const mod = await import('./FragmentsRidgeWorld');
        if (disposed || isCancelled?.()) return false;
        emitMonotonic({ percent: 24, current: 0, total: 100, phase: 'geometry' });
        await yieldToPaint();
        if (disposed || isCancelled?.()) return false;
        created = await mod.buildFragmentsRidgeWorld(
          shared,
          isMobile,
          mappedGeometryProgress,
          () => disposed || Boolean(isCancelled?.())
        );
      } else {
        const mod = await import('./ConnectMercuryWorld');
        if (disposed || isCancelled?.()) return false;
        emitMonotonic({ percent: 24, current: 0, total: 100, phase: 'geometry' });
        await yieldToPaint();
        if (disposed || isCancelled?.()) return false;
        created = await mod.buildConnectMercuryWorld(
          shared,
          isMobile,
          mappedGeometryProgress,
          () => disposed || Boolean(isCancelled?.())
        );
      }

      if (disposed || isCancelled?.()) {
        created.disposables.forEach((d) => d.dispose());
        return false;
      }

      emitMonotonic({
        percent: 78,
        current: created.elementCount,
        total: created.elementCount,
        phase: 'geometry',
      });

      created.setQuality?.(overclockMode);
      worlds[idx] = created;
      const isActive = idx === activeChapter && !customLayer;
      scales[idx] = isActive ? 0.94 : 0;
      created.root.scale.setScalar(isActive ? 0.94 : 0.001);
      created.root.visible = false; // stays hidden until BacklandsStage finishes async compileAsync!
      group.add(created.root);
      return true;
    })().finally(() => {
      pendingBuilds[idx] = null;
    });

    pendingBuilds[idx] = buildPromise;
    return buildPromise;
  };

  let customLayer: ReturnType<typeof createOpticalSplatLayer> | null = null;
  let customCount = 0;

  const setChapter = (index: number) => {
    activeChapter = ((index % worldCount) + worldCount) % worldCount;
    pulseEnergy = Math.min(1, pulseEnergy + 0.38);
    // Immediately hide previous world when switching to an unbuilt chapter so it never overlaps the incoming wireframe!
    if (!worlds[activeChapter]) {
      for (let i = 0; i < worlds.length; i++) {
        const w = worlds[i];
        if (w) {
          w.root.visible = false;
          scales[i] = 0;
        }
      }
    }
  };

  const setQuality = (overclock: boolean) => {
    overclockMode = overclock;
    targetOverclock = overclock ? 1.0 : 0.0;
    for (const w of worlds) {
      w?.setQuality?.(overclock);
    }
  };

  const triggerPulse = (worldPos?: THREE.Vector3) => {
    pulseEnergy = 1.0;
    if (worldPos) {
      shared.uRipplePos.value.copy(worldPos);
    } else {
      shared.uRipplePos.value.set(0, 0, 0);
    }
    shared.uRippleAge.value = 0.0;
  };

  const tryGrabInteractable = (worldRay: THREE.Ray): boolean => {
    if (customLayer) return false;
    if (activeChapter === 0 && identityWorld) return identityWorld.tryGrabBubble(worldRay);
    if (activeChapter === 3 && bioWorld) return bioWorld.tryGrabBubble(worldRay);
    return false;
  };

  const releaseInteractable = () => {
    identityWorld?.releaseBubble();
    bioWorld?.releaseBubble();
  };

  const triggerClickRay = (worldRay: THREE.Ray) => {
    if (customLayer) return;
    if (activeChapter === 0) identityWorld?.triggerClick(worldRay);
    else if (activeChapter === 3) bioWorld?.triggerClick(worldRay);
  };

  const mountCustomLayer = (layer: ReturnType<typeof createOpticalSplatLayer>, count: number) => {
    if (customLayer) {
      group.remove(customLayer.mesh);
      customLayer.dispose();
      customLayer = null;
    }
    customCount = count;
    customLayer = layer;
    group.add(customLayer.mesh);
    worlds.forEach((w) => {
      if (w) w.root.visible = false;
    });
    pulseEnergy = 0.85;
  };

  const loadCustomSplatBuffer = (buffer: ArrayBuffer, _filename: string): number => {
    const parsed = parseStandardSplatBuffer(buffer, isMobile ? 20000 : 48000);
    const layer = createOpticalSplatLayer({
      count: parsed.count,
      positions: parsed.positions,
      colors: parsed.colors,
      scales: parsed.scales,
      opacities: parsed.opacities,
      phases: parsed.phases,
      blending: THREE.NormalBlending,
      ...shared,
      curlAmp: 0.03,
      wakeAmp: 0.35,
      bokehGain: 1.4,
    });
    mountCustomLayer(layer, parsed.count);
    return parsed.count;
  };

  const loadImageAs3DGS = (
    source: CanvasImageSource,
    srcW: number,
    srcH: number,
    _filename: string
  ): number => {
    const maxDim = isMobile ? 128 : 196;
    const aspect = srcW / Math.max(1, srcH);
    const cols = aspect >= 1 ? maxDim : Math.max(48, Math.round(maxDim * aspect));
    const rows = aspect >= 1 ? Math.max(48, Math.round(maxDim / aspect)) : maxDim;

    const canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(source, 0, 0, cols, rows);
    const { data } = ctx.getImageData(0, 0, cols, rows);

    const lumas = new Float32Array(cols * rows);
    let borderSum = 0;
    let borderN = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = (y * cols + x) * 4;
        const l = (0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]) / 255;
        lumas[y * cols + x] = l;
        if (x < 3 || x >= cols - 3 || y < 3 || y >= rows - 3) {
          borderSum += l;
          borderN++;
        }
      }
    }
    const isLightSketch = borderSum / Math.max(1, borderN) > 0.72;

    const maxSplats = cols * rows;
    const tmpPos = new Float32Array(maxSplats * 3);
    const tmpCol = new Float32Array(maxSplats * 3);
    const tmpScl = new Float32Array(maxSplats * 2);
    const tmpOpa = new Float32Array(maxSplats);
    const tmpPhs = new Float32Array(maxSplats);

    const rng = makeRng(777);
    const worldW = aspect >= 1 ? 3.5 : 3.5 * aspect;
    const worldH = aspect >= 1 ? 3.5 / aspect : 3.5;
    const cTmp = new THREE.Color();
    const cSketchGlow = new THREE.Color('#9bf6ff');
    const cSketchBio = new THREE.Color('#aaf714');

    let n = 0;
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const pIdx = y * cols + x;
        const cIdx = pIdx * 4;
        const a = data[cIdx + 3] / 255;
        if (a < 0.15) continue;

        const l = lumas[pIdx];
        const gx = lumas[pIdx + 1] - lumas[pIdx - 1];
        const gy = lumas[pIdx + cols] - lumas[pIdx - cols];
        const edge = Math.min(1, Math.hypot(gx, gy) * 3.4);

        const r = data[cIdx] / 255;
        const g = data[cIdx + 1] / 255;
        const b = data[cIdx + 2] / 255;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);

        if (isLightSketch) {
          const ink = 1.0 - l;
          if (ink < 0.12 && edge < 0.16 && sat < 0.18) continue;

          const nx = (x / (cols - 1) - 0.5) * worldW + (rng() - 0.5) * 0.012;
          const ny = (0.5 - y / (rows - 1)) * worldH + (rng() - 0.5) * 0.012;
          const nz = ink * 1.05 + edge * 0.55 - 0.35 + (rng() - 0.5) * 0.09;

          tmpPos[n * 3] = nx;
          tmpPos[n * 3 + 1] = ny;
          tmpPos[n * 3 + 2] = nz;

          if (sat > 0.22) {
            cTmp.setRGB(r, g, b).convertSRGBToLinear().multiplyScalar(1.35);
          } else {
            cTmp
              .set('#eef6f2')
              .lerp(edge > 0.4 ? cSketchBio : cSketchGlow, 0.35 + ink * 0.35)
              .multiplyScalar(1.15);
          }
          tmpCol[n * 3] = cTmp.r;
          tmpCol[n * 3 + 1] = cTmp.g;
          tmpCol[n * 3 + 2] = cTmp.b;

          const s = (0.012 + ink * 0.015) * (196 / Math.max(cols, rows));
          tmpScl[n * 2] = s;
          tmpScl[n * 2 + 1] = s * (0.7 + edge * 0.6);
          tmpOpa[n] = Math.min(0.82, 0.24 + ink * 0.52 + edge * 0.24);
          tmpPhs[n] = Math.atan2(gy, gx) + rng() * 0.4;
          n++;
        } else {
          if (l < 0.045 && edge < 0.1) continue;

          const u = x / (cols - 1) - 0.5;
          const v = 0.5 - y / (rows - 1);
          const radialLift = Math.max(0, 0.45 - (u * u + v * v)) * 0.72;
          const nx = u * worldW + (rng() - 0.5) * 0.012;
          const ny = v * worldH + (rng() - 0.5) * 0.012;
          const nz = (l - 0.46) * 1.4 + edge * 0.52 + radialLift + (rng() - 0.5) * 0.06;

          tmpPos[n * 3] = nx;
          tmpPos[n * 3 + 1] = ny;
          tmpPos[n * 3 + 2] = nz;

          cTmp.setRGB(r, g, b).convertSRGBToLinear();
          const boost = 1.05 + edge * 0.35;
          tmpCol[n * 3] = cTmp.r * boost;
          tmpCol[n * 3 + 1] = cTmp.g * boost;
          tmpCol[n * 3 + 2] = cTmp.b * boost;

          const s = (0.015 + (1 - edge) * 0.009) * (196 / Math.max(cols, rows));
          tmpScl[n * 2] = s;
          tmpScl[n * 2 + 1] = s * (0.75 + rng() * 0.4);
          tmpOpa[n] = Math.min(0.88, 0.38 + l * 0.38 + edge * 0.24);
          tmpPhs[n] = Math.atan2(gy, gx) + rng() * 0.6;
          n++;
        }
      }
    }

    if (n < 32) {
      throw new Error('Could not extract enough visible detail from image');
    }

    const layer = createOpticalSplatLayer({
      count: n,
      positions: tmpPos.subarray(0, n * 3),
      colors: tmpCol.subarray(0, n * 3),
      scales: tmpScl.subarray(0, n * 2),
      opacities: tmpOpa.subarray(0, n),
      phases: tmpPhs.subarray(0, n),
      blending: isLightSketch ? THREE.AdditiveBlending : THREE.NormalBlending,
      ...shared,
      curlAmp: isLightSketch ? 0.065 : 0.048,
      wakeAmp: 0.52,
      bokehGain: 1.85,
      sharpness: isLightSketch ? 6.2 : 5.4,
    });
    mountCustomLayer(layer, n);
    return n;
  };

  const resetCustomSplat = () => {
    if (customLayer) {
      group.remove(customLayer.mesh);
      customLayer.dispose();
      customLayer = null;
      customCount = 0;
    }
    worlds.forEach((w, idx) => {
      if (w) w.root.visible = idx === activeChapter;
    });
  };

  const update = (
    renderer: THREE.WebGPURenderer,
    useWebGPU: boolean,
    time: number,
    dt: number,
    camera: THREE.Camera,
    pointerWorld: THREE.Vector3,
    pointerVel: THREE.Vector3,
    pointerNdc: THREE.Vector2,
    worldRay: THREE.Ray,
    pointerActive: boolean,
    isDraggingInteractable: boolean
  ) => {
    camera.updateMatrixWorld();
    const m = camera.matrixWorld.elements;
    shared.uCamRight.value.set(m[0], m[1], m[2]).normalize();
    shared.uCamUp.value.set(m[4], m[5], m[6]).normalize();

    pulseEnergy *= Math.exp(-dt * 2.2);
    shared.uOverclock.value += (targetOverclock - shared.uOverclock.value) * (1 - Math.exp(-dt * 4.2));
    shared.uTime.value = time;
    shared.uPointer.value.copy(pointerWorld);
    shared.uPointerVel.value.copy(pointerVel);
    shared.uPulse.value = pulseEnergy;
    shared.uRippleAge.value = Math.min(12.0, shared.uRippleAge.value + dt);
    shared.uFocusZ.value = Math.sin(time * 0.4) * 0.35 + pointerNdc.y * 0.45;

    if (customLayer) {
      customLayer.mesh.rotation.y = Math.sin(time * 0.38) * 0.24 + pointerNdc.x * 0.38;
      customLayer.mesh.rotation.x = Math.cos(time * 0.26) * 0.1 + pointerNdc.y * 0.24;
      return;
    }

    const ease = 1 - Math.exp(-dt * 4.8);
    for (let i = 0; i < worlds.length; i++) {
      const w = worlds[i];
      if (!w) continue;
      const target = i === activeChapter ? 1.0 : 0.0;
      scales[i] += (target - scales[i]) * ease;
      const s = scales[i];

      if (s < 0.006 && i !== activeChapter) {
        w.root.visible = false;
        continue;
      }

      w.root.visible = true;
      w.root.scale.setScalar(Math.max(0.001, s));

      if (i === 0) {
        w.root.rotation.set(
          0.08 + Math.sin(time * 0.24) * 0.04 + pointerNdc.y * 0.12,
          -0.14 + Math.cos(time * 0.18) * 0.06 + pointerNdc.x * 0.18,
          0.0
        );
        identityWorld?.update(renderer, useWebGPU, time, dt, worldRay, pointerActive, isDraggingInteractable);
      } else if (i === 1) {
        // Rebuilt Abyssal Jellyfish: keeps water ceiling level while swaying gently in abyssal current
        w.root.rotation.set(
          0.04 + pointerNdc.y * 0.04,
          pointerNdc.x * 0.05,
          0.0
        );
        w.tick?.(time, dt);
      } else if (i === 2) {
        w.root.rotation.set(
          0.12 + pointerNdc.y * 0.24,
          -0.22 + time * 0.16 + pointerNdc.x * 0.42,
          0.06
        );
      } else if (i === 3) {
        w.root.rotation.set(
          0.04 + Math.sin(time * 0.24) * 0.025 + pointerNdc.y * 0.07,
          -0.06 + Math.cos(time * 0.19) * 0.035 + pointerNdc.x * 0.12,
          0.0
        );
        bioWorld?.update(renderer, useWebGPU, time, dt, worldRay, pointerActive, isDraggingInteractable);
      } else if (i === 4) {
        // Upgraded Fibrous Glacial Ridge (hair/fur + mirror obsidian caldera + quartz crystals)
        w.root.rotation.set(
          0.26 + Math.sin(time * 0.26) * 0.08 + pointerNdc.y * 0.18,
          -0.16 + Math.sin(time * 0.22) * 0.16 + pointerNdc.x * 0.28,
          0.05
        );
        w.tick?.(time, dt);
      } else {
        // Upgraded Liquid Mercury Fold (chrome core + Möbius halo + dynamic ferrofluid spikes)
        w.root.rotation.set(
          0.16 + Math.sin(time * 0.32) * 0.14 + pointerNdc.y * 0.26,
          time * 0.14 + pointerNdc.x * 0.42,
          Math.cos(time * 0.22) * 0.08
        );
        w.tick?.(time, dt);
      }
    }
  };

  const dispose = () => {
    disposed = true;
    worlds.forEach((w) => w?.disposables.forEach((d) => d.dispose()));
    if (customLayer) customLayer.dispose();
  };

  return {
    group,
    setChapter,
    isWorldBuilt,
    getWorldRoot,
    ensureWorld,
    setQuality,
    getElementCount(idx: number) {
      if (customLayer) return customCount;
      const w = worlds[((idx % worldCount) + worldCount) % worldCount];
      return w ? w.elementCount : 0;
    },
    triggerPulse,
    tryGrabInteractable,
    releaseInteractable,
    triggerClickRay,
    loadCustomSplatBuffer,
    loadImageAs3DGS,
    resetCustomSplat,
    update,
    dispose,
  };
}
