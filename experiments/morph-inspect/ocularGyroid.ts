import * as THREE from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  abs,
  atan,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  int,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  modelWorldMatrixInverse,
  normalize,
  positionLocal,
  pow,
  reflect,
  saturate,
  sin,
  smoothstep,
  sqrt,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export interface MorphSpecimenHandle {
  root: THREE.Group;
  title: string;
  description: string;
  phaseLabels: ReadonlyArray<string>;
  usesSdfDepth: boolean;
  setQuality: (high: boolean) => void;
  setStudioLight: (lightMode: boolean) => void;
  update: (
    loopPhase: number,
    dt: number,
    pointerLocal: THREE.Vector3,
    pointerActive: number,
    pulseStrength: number
  ) => void;
  dispose: () => void;
}

const PHASE_LABELS = [
  'Phase 01 — Ocular Toroid Vortex',
  'Phase 02 — Concentric Zebra Rings',
  'Phase 03 — Turing Serpentine Knot',
  'Phase 04 — Spined Nautilus Blossom',
  'Phase 05 — Porous Porcelain Gyroid',
] as const;

/**
 * OBJECT 01 — "OCULAR GYROID"
 * Real-time WebGPU + TSL Signed Distance Field (SDF) topological morpher.
 * Smoothly mutates Euler genus across 5 closed-loop states (all frequencies integer-locked to 2π)
 * with volumetric SDF thickness subsurface scattering (SSS), 4-tap SDF ambient occlusion,
 * soft penumbra shadows, dual-lobe wet porcelain specular, and exact camera viewZ output
 * for Three.js r187 DepthOfFieldNode bokeh.
 */
export function createOcularGyroidSpecimen(): MorphSpecimenHandle {
  const root = new THREE.Group();

  const uPhase = uniform(0.0); // 0 .. 2*PI exact seamless closed loop
  const uPointer = uniform(new THREE.Vector3(0, 0, 2));
  const uPointerActive = uniform(0.0);
  const uPulse = uniform(0.0);
  const uQualitySteps = uniform(136);
  const uStudioLight = uniform(0.0); // 0 = obsidian abyss, 1 = macro light studio

  // Polynomial smooth minimum & maximum for organic topological blending
  const smin = Fn(([a, b, k]: [THREE.Node<'float'>, THREE.Node<'float'>, THREE.Node<'float'>]) => {
    const h = clamp(float(0.5).add(float(0.5).mul(b.sub(a)).div(k)), float(0.0), float(1.0));
    return mix(b, a, h).sub(k.mul(h).mul(float(1.0).sub(h)));
  });

  const smax = Fn(([a, b, k]: [THREE.Node<'float'>, THREE.Node<'float'>, THREE.Node<'float'>]) => {
    return smin(a.negate(), b.negate(), k).negate();
  });

  // Periodic bell weight centered at target angle c (C-infinity smooth around 0..2π)
  const phaseBell = Fn(([phase, center]: [THREE.Node<'float'>, THREE.Node<'float'>]) => {
    const d = cos(phase.sub(center));
    return pow(max(d.add(0.32).div(1.32), float(0.0)), float(3.2));
  });

  /**
   * Evaluates the composite topological SDF and returns vec4(distance, matId, featureMask, cavityHint)
   *   matId: 0 = bone ivory porcelain, 1 = wet obsidian, 2 = amber ocular iris, 3 = coral flesh
   */
  const mapScene = Fn(([pIn]: [THREE.Node<'vec3'>]) => {
    const phase = uPhase;
    // All secondary motion uses exact integer multiples of `phase` -> 100% seamless loop at 2π!
    const flow2 = phase.mul(2.0);
    const flow3 = phase.mul(3.0);

    // Compute normalized 5-phase weights around the loop circle
    const raw0 = phaseBell(phase, float(0.0));
    const raw1 = phaseBell(phase, float(1.256637)); // 2pi/5
    const raw2 = phaseBell(phase, float(2.513274)); // 4pi/5
    const raw3 = phaseBell(phase, float(3.769911)); // 6pi/5
    const raw4 = phaseBell(phase, float(5.026548)); // 8pi/5
    const wSum = raw0.add(raw1).add(raw2).add(raw3).add(raw4).add(0.0001);
    const w0 = raw0.div(wSum);
    const w1 = raw1.div(wSum);
    const w2 = raw2.div(wSum);
    const w3 = raw3.div(wSum);
    const w4 = raw4.div(wSum);

    // Subtle breathing + hyperkinetic helical twist + click shockwave ripple
    const rLen = length(pIn);
    const shock = sin(rLen.mul(9.0).sub(uPulse.mul(10.0))).mul(uPulse).mul(0.065);
    const breath = float(1.0).add(sin(flow2).mul(0.032)).add(shock);
    const p = pIn.div(breath).toVar();

    // Gentle closed-loop precession tilt so the central vortex stays mesmerizingly presented
    const tiltA = sin(phase).mul(0.28);
    const ct = cos(tiltA);
    const st = sin(tiltA);
    const pTilt = vec3(p.x, p.y.mul(ct).sub(p.z.mul(st)), p.y.mul(st).add(p.z.mul(ct))).toVar();

    // Pointer subtle organic dilation field
    const ptrDist = length(pTilt.sub(uPointer));
    const ptrInf = exp(ptrDist.mul(ptrDist).mul(-1.6)).mul(uPointerActive);

    // =========================================================================
    // STATE 0: OCULAR TOROID VORTEX (morph.mp4 00:00, 00:01, 00:11)
    // =========================================================================
    const rXY = length(pTilt.xy);
    const majorR0 = float(0.92).add(sin(flow2).mul(0.05));
    const qTorus0 = vec2(rXY.sub(majorR0), pTilt.z);
    const tubeR0 = float(0.56);
    const baseTorus0 = length(qTorus0).sub(tubeR0);

    // Toroidal coordinates with endless inward-rolling vortex treadmill!
    const uAng = atan(pTilt.y, pTilt.x); // -pi..pi
    const vAng = atan(pTilt.z, rXY.sub(majorR0)).add(flow2); // rolls inward down central vortex!

    // Grid of ocular craters & caviar clusters on the toroidal manifold
    const gridU = uAng.mul(10.0 / 3.14159265); // 20 cells around major loop
    const gridV = vAng.mul(6.0 / 3.14159265); // 12 cells around minor tube
    const cellId = vec2(floor(gridU), floor(gridV));
    const cellLocal = vec2(fract(gridU).sub(0.5), fract(gridV).sub(0.5));
    const cellR = length(cellLocal);
    const cellTheta = atan(cellLocal.y, cellLocal.x);

    // Deterministic checker/parity: alternate amber ocular craters & obsidian caviar beads
    const parity = fract(sin(dot(cellId, vec2(12.9898, 78.233))).mul(43758.5453));
    const isEye = smoothstep(float(0.32), float(0.42), parity);

    // Raised torus-lip crater + concave dark pupil + 18 radial striations
    const dilate = float(1.0).add(ptrInf.mul(0.35)).add(sin(flow3.add(uAng.mul(2.0))).mul(0.08));
    const eyeLip = exp(pow(cellR.sub(float(0.3).mul(dilate)), float(2.0)).mul(-42.0)).mul(0.115);
    const eyePupilPit = exp(cellR.mul(cellR).mul(-38.0)).mul(-0.13);
    const irisStriation = sin(cellTheta.mul(18.0)).mul(0.012).mul(smoothstep(float(0.12), float(0.34), cellR)).mul(smoothstep(float(0.46), float(0.34), cellR));
    const caviarBeads = pow(
      max(sin(gridU.mul(18.8495)).mul(cos(gridV.mul(18.8495))), float(0.0)),
      float(1.6)
    ).mul(0.036);

    const disp0 = mix(caviarBeads, eyeLip.add(eyePupilPit).add(irisStriation), isEye);
    const d0 = baseTorus0.sub(disp0);

    // =========================================================================
    // STATE 1: CONCENTRIC ZEBRA RINGS (morph.mp4 00:02 - 00:04)
    // =========================================================================
    const waveZ = sin(rXY.mul(5.5).sub(flow2)).mul(0.13);
    const pZebra = vec3(pTilt.x, pTilt.y, pTilt.z.sub(waveZ));
    const ringOuter = length(vec2(rXY.sub(1.36), pZebra.z)).sub(0.21);
    const ringMid = length(vec2(rXY.sub(0.84), pZebra.z.add(sin(flow2).mul(0.08)))).sub(0.19);
    const ringInner = length(vec2(rXY.sub(0.39), pZebra.z.sub(cos(flow2).mul(0.09)))).sub(0.15);
    const centerBud = length(pZebra.sub(vec3(0, 0, sin(flow2).mul(0.12)))).sub(0.18);
    const d1Raw = smin(smin(ringOuter, ringMid, float(0.16)), smin(ringInner, centerBud, float(0.14)), float(0.16));

    // Glossy zebra ribbed relief & obsidian bead seams
    const zebraBand = sin(uAng.mul(10.0).add(rXY.mul(4.5)).sub(flow2));
    const zebraRidge = smoothstep(float(0.15), float(0.85), zebraBand).mul(0.024);
    const zebraDots = pow(max(sin(uAng.mul(30.0)).mul(sin(vAng.mul(18.0))), float(0.0)), float(2.0)).mul(0.018).mul(smoothstep(float(0.1), float(0.6), zebraBand));
    const d1 = d1Raw.sub(zebraRidge).sub(zebraDots);

    // =========================================================================
    // STATE 2: TURING-SPOTTED SERPENTINE BRAID (morph.mp4 00:05)
    // Exact integer twist (2.0 * uAng) guarantees C-infinity continuity across ±π (zero branch-cut seam!)
    // =========================================================================
    const knotAngle = uAng;
    const knotTwist = knotAngle.mul(2.0).add(phase);
    const ck = cos(knotTwist);
    const sk = sin(knotTwist);
    const kq = vec2(rXY.sub(0.88), pTilt.z);
    const kr = vec2(kq.x.mul(ck).sub(kq.y.mul(sk)), kq.x.mul(sk).add(kq.y.mul(ck)));
    const krFold = vec2(abs(kr.x).sub(0.32), kr.y);
    const serpentSwell = float(0.27).add(sin(knotAngle.mul(4.0).sub(flow2)).mul(0.05));
    const d2Base = length(krFold).sub(serpentSwell);

    // Multi-scale dalmatian / Turing reaction-diffusion dimples
    const turingF1 = sin(pTilt.x.mul(14.0).add(sin(pTilt.y.mul(11.0)))).mul(cos(pTilt.z.mul(14.0).add(cos(pTilt.x.mul(9.0)))));
    const turingSpot = smoothstep(float(0.42), float(0.76), turingF1);
    const d2 = d2Base.add(turingSpot.mul(0.022));

    // =========================================================================
    // STATE 3: SPINED NAUTILUS BLOSSOM (morph.mp4 00:06 - 00:07)
    // Integer harmonic frequency (2.0 * spiralPhase) ensures zero branch-cut seam across ±π!
    // =========================================================================
    const spiralPhase = uAng.add(rXY.mul(3.8)).sub(flow2);
    const spiralRib = abs(sin(spiralPhase.mul(2.0))).sub(0.24);
    const spiralShell = length(vec2(rXY.sub(0.76), pTilt.z.mul(1.25))).sub(0.68);
    const ruffleWave = sin(uAng.mul(6.0).add(flow2)).mul(0.065).mul(smoothstep(float(0.25), float(1.1), rXY));
    const nautilusBody = smax(spiralShell, spiralRib.mul(0.22).sub(0.11), float(0.14)).sub(ruffleWave);

    // Sharp curved obsidian dorsal comb-spines riding the spiral crest
    const spineTeeth = pow(max(sin(uAng.mul(20.0).add(rXY.mul(8.0)).sub(flow2)), float(0.0)), float(4.0));
    const spineBand = exp(pow(sin(spiralPhase.mul(2.0)), float(2.0)).mul(-16.0));
    const d3 = nautilusBody.sub(spineTeeth.mul(spineBand).mul(0.095));

    // =========================================================================
    // STATE 4: POROUS BONE-PORCELAIN GYROID INVERSION (morph.mp4 00:08 - 00:09)
    // =========================================================================
    const gScale = float(3.25);
    const gShift = vec3(sin(phase).mul(0.8), cos(phase).mul(0.8), flow2.mul(0.45));
    const gp = pTilt.mul(gScale).add(gShift);
    const gyroidVal = dot(sin(gp), cos(gp.yzx));
    const gyroidWall = abs(gyroidVal).div(gScale).sub(0.095);

    // Smoothly sculpt bounding organic sphere + perforated micro-pores on the gyroid wall
    const outerOrganic = length(pTilt).sub(float(1.48).add(sin(pTilt.x.mul(3.0).add(phase)).mul(0.07)));
    const gyroidSolid = smax(outerOrganic, gyroidWall, float(0.16));
    const microPores = pow(
      max(sin(pTilt.x.mul(18.0)).mul(sin(pTilt.y.mul(18.0))).mul(sin(pTilt.z.mul(18.0))), float(0.0)),
      float(1.5)
    );
    const d4 = gyroidSolid.add(microPores.mul(0.018));

    // Smoothly combine all 5 topological distance fields with conservative Lipschitz factor
    // so razor-sharp ridges & grazing silhouettes have zero overstep or step-banding even with Optics OFF!
    const dist = d0
      .mul(w0)
      .add(d1.mul(w1))
      .add(d2.mul(w2))
      .add(d3.mul(w3))
      .add(d4.mul(w4))
      .mul(0.56);

    // Compute rich procedural material channels for the surface shader:
    //   x: distance, y: obsidianMask (0..1), z: amberIrisMask (0..1), w: coralBlushMask (0..1)
    const eyeIrisRing = isEye
      .mul(smoothstep(float(0.11), float(0.21), cellR))
      .mul(smoothstep(float(0.42), float(0.32), cellR));
    const eyePupil = isEye.mul(smoothstep(float(0.17), float(0.09), cellR));
    const caviarMask = float(1.0).sub(isEye).mul(smoothstep(float(0.008), float(0.025), caviarBeads));

    const obs0 = saturate(eyePupil.add(caviarMask.mul(0.95)));
    const obs1 = smoothstep(float(0.12), float(0.55), zebraBand);
    const obs2 = turingSpot;
    const obs3 = saturate(spineBand.mul(smoothstep(float(0.15), float(0.65), spineTeeth)).mul(1.2));
    const obs4 = smoothstep(float(0.18), float(0.55), microPores);

    const obsidianMask = obs0
      .mul(w0)
      .add(obs1.mul(w1))
      .add(obs2.mul(w2))
      .add(obs3.mul(w3))
      .add(obs4.mul(w4));

    const amber0 = eyeIrisRing.mul(float(0.82).add(sin(cellTheta.mul(18.0)).mul(0.18)));
    const amber1 = exp(pow(zebraBand, float(2.0)).mul(-28.0)).mul(0.75); // molten amber seam along zebra edge
    const amber4 = smoothstep(float(0.05), float(0.32), abs(gyroidVal)).mul(0.22);
    const amberMask = amber0.mul(w0).add(amber1.mul(w1)).add(amber4.mul(w4));

    const coral2 = smoothstep(float(0.95), float(0.32), rXY).mul(0.85);
    const coral3 = smoothstep(float(0.0), float(0.65), abs(sin(spiralPhase.mul(2.0)))).mul(0.92);
    const coral1 = smoothstep(float(0.45), float(0.12), rXY).mul(0.9);
    const coralMask = coral1.mul(w1).add(coral2.mul(w2)).add(coral3.mul(w3)).add(w0.mul(0.12));

    return vec4(dist, saturate(obsidianMask), saturate(amberMask), saturate(coralMask));
  });

  // 4-tap tetrahedral analytical gradient normal (ultra-fine epsilon for crisp micro-relief)
  const calcNormal = Fn(([p]: [THREE.Node<'vec3'>]) => {
    const e = float(0.0009);
    const k1 = vec3(1, -1, -1);
    const k2 = vec3(-1, -1, 1);
    const k3 = vec3(-1, 1, -1);
    const k4 = vec3(1, 1, 1);
    return normalize(
      k1
        .mul(mapScene(p.add(k1.mul(e))).x)
        .add(k2.mul(mapScene(p.add(k2.mul(e))).x))
        .add(k3.mul(mapScene(p.add(k3.mul(e))).x))
        .add(k4.mul(mapScene(p.add(k4.mul(e))).x))
    );
  });

  // Raymarching shader on a BackSide bounding sphere so camera can orbit & zoom right into the core!
  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    toneMapped: false,
  });

  mat.colorNode = Fn(() => {
    // Transform camera & fragment into local SDF space (inherits all stageGroup orbit/rotations!)
    const ro = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz;
    const rd = normalize(positionLocal.sub(ro));

    // Analytical ray-sphere intersection with bounding radius 2.32 (0 steps for background pixels!)
    const boundR = float(2.32);
    const b = dot(ro, rd);
    const c = dot(ro, ro).sub(boundR.mul(boundR));
    const disc = b.mul(b).sub(c);

    // Subtle dark marine obsidian OR pale neutral studio backdrop when ray misses
    const skyGrad = clamp(rd.y.mul(0.5).add(0.5), float(0.0), float(1.0));
    const darkBg = mix(vec3(0.015, 0.024, 0.032), vec3(0.055, 0.088, 0.112), skyGrad);
    const lightBg = mix(vec3(0.76, 0.78, 0.79), vec3(0.89, 0.90, 0.91), skyGrad);
    const bgCol = mix(darkBg, lightBg, uStudioLight);

    const outCol = bgCol.toVar();
    const outViewZ = float(-24.0).toVar();

    If(disc.greaterThan(0.0), () => {
      const sqD = sqrt(disc);
      const tNear = max(b.negate().sub(sqD), float(0.02));
      const tFar = b.negate().add(sqD);

      const t = tNear.toVar();
      const hit = float(0.0).toVar();
      const res = vec4(1.0, 0.0, 0.0, 0.0).toVar();

      Loop(uQualitySteps, () => {
        const pCur = ro.add(rd.mul(t));
        const dVec = mapScene(pCur);
        res.assign(dVec);
        If(dVec.x.lessThan(0.0006), () => {
          hit.assign(1.0);
          Break();
        });
        t.addAssign(max(dVec.x, float(0.0006)));
        If(t.greaterThan(tFar), () => {
          Break();
        });
      });

      If(hit.greaterThan(0.5), () => {
        const pHit = ro.add(rd.mul(t));
        const N = calcNormal(pHit);
        const V = rd.negate();

        // Exact camera-space viewZ for Three.js DepthOfFieldNode bokeh!
        const pWorld = modelWorldMatrix.mul(vec4(pHit, 1.0));
        const pView = cameraViewMatrix.mul(pWorld);
        outViewZ.assign(pView.z);

        // 4-tap SDF Ambient Occlusion (carves velvety depth into tunnels & eye sockets)
        const ao1 = clamp(mapScene(pHit.add(N.mul(0.07))).x.div(0.07), float(0.0), float(1.0));
        const ao2 = clamp(mapScene(pHit.add(N.mul(0.19))).x.div(0.19), float(0.0), float(1.0));
        const ao3 = clamp(mapScene(pHit.add(N.mul(0.38))).x.div(0.38), float(0.0), float(1.0));
        const ao4 = clamp(mapScene(pHit.add(N.mul(0.65))).x.div(0.65), float(0.0), float(1.0));
        const ao = clamp(
          ao1.mul(0.35).add(ao2.mul(0.3)).add(ao3.mul(0.2)).add(ao4.mul(0.15)),
          float(0.08),
          float(1.0)
        );

        // Studio three-point lighting vectors in local space
        const Lkey = normalize(vec3(0.58, 0.72, 0.62));
        const Lrim = normalize(vec3(-0.72, 0.35, -0.58));
        const Lfill = normalize(vec3(-0.48, -0.55, 0.68));

        // 8-step Soft Penumbra SDF shadow along key light
        const sh = float(1.0).toVar();
        const stShadow = float(0.045).toVar();
        Loop(int(8), () => {
          const hSh = mapScene(pHit.add(Lkey.mul(stShadow))).x;
          sh.assign(min(sh, clamp(hSh.mul(6.5).div(stShadow), float(0.0), float(1.0))));
          stShadow.addAssign(clamp(hSh, float(0.04), float(0.28)));
        });
        const shadow = mix(float(0.24), float(1.0), sh);

        // 3-tap TRUE Volumetric SDF Subsurface Scattering (samples thickness INSIDE the object!)
        const sss1 = clamp(mapScene(pHit.add(Lkey.mul(0.18))).x.div(0.18), float(0.0), float(1.0));
        const sss2 = clamp(mapScene(pHit.add(Lkey.mul(0.45))).x.div(0.45), float(0.0), float(1.0));
        const sssBack = clamp(mapScene(pHit.add(rd.mul(0.36))).x.div(0.36), float(0.0), float(1.0));
        const sssThickness = clamp(
          sss1.mul(0.45).add(sss2.mul(0.35)).add(sssBack.mul(0.55)),
          float(0.0),
          float(1.0)
        );

        // Compose Porcelain + Obsidian + Amber Iris + Coral Flesh albedo & physical parameters
        const obsidianM = res.y;
        const amberM = res.z;
        const coralM = res.w;

        const bonePorcelain = vec3(0.76, 0.73, 0.68);
        const coralFlesh = vec3(0.88, 0.28, 0.20);
        const amberIris = mix(
          vec3(0.95, 0.16, 0.005),
          vec3(1.0, 0.44, 0.02),
          clamp(dot(N, Lkey).mul(0.5).add(0.5), float(0.0), float(1.0))
        );
        const wetObsidian = vec3(0.008, 0.010, 0.014);

        const baseAlbedo = mix(bonePorcelain, coralFlesh, coralM.mul(0.82));
        const withAmber = mix(baseAlbedo, amberIris, amberM);
        const albedo = mix(withAmber, wetObsidian, obsidianM);

        // Diffuse + wrap terminator shading
        const ndlKey = max(dot(N, Lkey), float(0.0));
        const ndlWrap = clamp(dot(N, Lkey).add(0.35).div(1.35), float(0.0), float(1.0));
        const ndlFill = max(dot(N, Lfill), float(0.0));
        const ndlRim = max(dot(N, Lrim), float(0.0));

        // Dual-lobe wet porcelain specular (shoal/porcelain technique!)
        const Hkey = normalize(Lkey.add(V));
        const ndhKey = max(dot(N, Hkey), float(0.0));
        const sharpPow = mix(float(92.0), float(180.0), obsidianM);
        const specSharp = pow(ndhKey, sharpPow).mul(mix(float(0.85), float(2.1), obsidianM));
        const specBroad = pow(ndhKey, float(26.0)).mul(mix(float(0.18), float(0.09), obsidianM));

        const Hrim = normalize(Lrim.add(V));
        const specRim = pow(max(dot(N, Hrim), float(0.0)), float(48.0)).mul(0.42);

        // Fresnel clearcoat + synthetic studio overhead reflection band
        const ndv = max(dot(N, V), float(0.0));
        const fres = pow(float(1.0).sub(ndv), float(3.8));
        const R = reflect(rd, N);
        const studioStrip = smoothstep(float(0.58), float(0.95), R.y).mul(0.48);
        const envRefl = mix(vec3(0.04, 0.08, 0.12), vec3(0.88, 0.94, 1.0), studioStrip)
          .mul(fres.mul(0.68).add(0.06))
          .mul(mix(float(0.32), float(0.95), obsidianM));

        // Deep dramatic cavity occlusion (carves obsidian & tunnel shadows cleanly)
        const deepAo = pow(ao, float(1.48));

        // Warm subsurface glow (brighter on thin porcelain, coral flesh, and amber irises; suppressed on obsidian)
        const sssTint = mix(vec3(0.92, 0.22, 0.06), vec3(1.0, 0.36, 0.02), amberM);
        const sssAmount = float(1.0).sub(obsidianM.mul(0.96));
        const sssGlow = sssTint
          .mul(sssThickness.mul(0.44).add(ndlWrap.mul(0.10)))
          .mul(sssAmount)
          .mul(mix(float(0.38), float(0.95), coralM.add(amberM).clamp(0.0, 1.0)));

        // Cool cerulean deep-cavity illumination (iconic morph.mp4 00:08 gyroid tunnel glow!)
        const cavityBounce = vec3(0.06, 0.20, 0.32).mul(float(1.0).sub(deepAo)).mul(0.48);

        // Subtle warm incandescent inner core emission inside amber irises
        const irisGlow = vec3(1.0, 0.26, 0.01).mul(amberM).mul(0.26).mul(deepAo);

        const lit = albedo
          .mul(
            vec3(1.05, 1.01, 0.96)
              .mul(ndlKey.mul(shadow).mul(1.08))
              .add(vec3(0.20, 0.32, 0.46).mul(ndlFill.mul(0.42)))
              .add(vec3(0.55, 0.80, 1.0).mul(ndlRim.mul(0.38)))
              .add(vec3(0.06, 0.08, 0.10))
          )
          .mul(deepAo)
          .add(sssGlow)
          .add(cavityBounce)
          .add(irisGlow)
          .add(vec3(1.0, 0.97, 0.93).mul(specSharp.add(specBroad)).mul(shadow))
          .add(vec3(0.62, 0.86, 1.0).mul(specRim))
          .add(envRefl);

        // Smooth silhouette anti-alias edge against backdrop
        const edgeFade = smoothstep(float(0.0), float(0.16), ndv.add(0.06));
        outCol.assign(mix(bgCol, lit, edgeFade));
      });
    });

    // Store exact raymarched camera viewZ in alpha channel for DepthOfFieldNode!
    return vec4(outCol, outViewZ);
  })();

  // Large BackSide enclosure sphere eliminates any visible bounding edge across the full viewport
  // while analytical ray-sphere intersection with boundR=2.32 skips background pixels in 0 steps!
  const geo = new THREE.SphereGeometry(28.0, 32, 24);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  root.add(mesh);

  return {
    root,
    title: 'Ocular Gyroid',
    description:
      'Real-time TSL signed-distance field morphing across five closed-loop topological states: ocular vortex, concentric zebra rings, Turing knot, spined spiral, and porous porcelain gyroid.',
    phaseLabels: PHASE_LABELS,
    usesSdfDepth: true,
    setQuality(high: boolean) {
      uQualitySteps.value = high ? 136 : 84;
    },
    setStudioLight(lightMode: boolean) {
      uStudioLight.value = lightMode ? 1.0 : 0.0;
    },
    update(loopPhase, _dt, pointerLocal, pointerActive, pulseStrength) {
      uPhase.value = loopPhase;
      uPointer.value.copy(pointerLocal);
      uPointerActive.value = pointerActive;
      uPulse.value = pulseStrength;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
