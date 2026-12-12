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
  fract,
  length,
  max,
  mix,
  modelNormalMatrix,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { parseStandardSplatBuffer } from './GaussianSplatField';
import { curlFlow } from './tslCore';

const _makeFloatUniform = (v: number) => uniform(v);
const _makeVec3Uniform = (v: THREE.Vector3) => uniform(v);
type FloatUniform = ReturnType<typeof _makeFloatUniform>;
type Vec3Uniform = ReturnType<typeof _makeVec3Uniform>;

interface SharedUniforms {
  uTime: FloatUniform;
  uPointer: Vec3Uniform;
  uPointerVel: Vec3Uniform;
  uPulse: FloatUniform;
  uRipplePos: Vec3Uniform;
  uRippleAge: FloatUniform;
  uCamRight: Vec3Uniform;
  uCamUp: Vec3Uniform;
  uFocusZ: FloatUniform;
}

export interface LivingWorldsHandle {
  group: THREE.Group;
  setChapter: (index: number) => void;
  getElementCount: (chapterIndex: number) => number;
  triggerPulse: (worldPos?: THREE.Vector3) => void;
  loadCustomSplatBuffer: (buffer: ArrayBuffer, filename: string) => number;
  loadImageAs3DGS: (source: CanvasImageSource, width: number, height: number, filename: string) => number;
  resetCustomSplat: () => void;
  update: (
    time: number,
    dt: number,
    camera: THREE.Camera,
    pointerWorld: THREE.Vector3,
    pointerVel: THREE.Vector3,
    pointerNdc: THREE.Vector2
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
  uTime: FloatUniform;
  uPointer: Vec3Uniform;
  uPointerVel: Vec3Uniform;
  uPulse: FloatUniform;
  uCamRight: Vec3Uniform;
  uCamUp: Vec3Uniform;
  uFocusZ: FloatUniform;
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

    // Divergence-free 3D curl turbulence
    const flow = curlFlow(base.mul(0.55).add(vec3(0, options.uTime.mul(0.18), 0))).mul(curlAmp);
    const waveBreath = vec3(
      sin(options.uTime.mul(0.85).add(phs)).mul(0.025),
      cos(options.uTime.mul(0.72).add(phs.mul(1.3))).mul(0.025),
      sin(options.uTime.mul(0.64).add(phs.mul(0.9))).mul(0.025)
    );

    const p0 = base.add(flow).add(waveBreath);

    // Interactive click-pulse radial expansion
    const radialOut = p0.normalize().mul(options.uPulse.mul(0.36));

    // Potential-flow dipole wake around pointer
    const toP = p0.sub(options.uPointer);
    const dist = max(length(toP), float(0.24));
    const nDir = toP.div(dist);
    const falloff = exp(dist.mul(dist).mul(-0.62));
    const velMag = clamp(length(options.uPointerVel), float(0.0), float(5.5));
    const wake = nDir
      .mul(falloff.mul(wakeAmp.mul(float(0.35).add(velMag.mul(0.38)))))
      .add(options.uPointerVel.mul(falloff.mul(0.08)));

    const center = p0.add(radialOut).add(wake);

    // Analytical per-particle Circle-of-Confusion (CoC) optical bokeh expansion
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

    // Sharp pinpoint Gaussian in focal plane; creamy optical bokeh disc when out of focus
    const kernel = exp(r2.mul(mix(sharpness, float(2.2), coc).negate()));
    // Energy conservation so out-of-focus bokeh stays dreamy instead of blowing out
    const energy = mix(float(1.0), float(0.32), coc);

    const distPtr = length(base.sub(options.uPointer));
    const excite = exp(distPtr.mul(distPtr).mul(-0.75));
    const bright = float(1.0).add(excite.mul(0.9)).add(options.uPulse.mul(0.75));

    const alpha = clamp(kernel.mul(opa).mul(energy).mul(bright), float(0.0), float(0.95));
    return vec4(col.mul(bright), alpha);
  })();

  const mesh = new THREE.InstancedMesh(instGeo, material, options.count);
  mesh.frustumCulled = false;

  return {
    mesh,
    dispose() {
      baseQuad.dispose();
      instGeo.dispose();
      material.dispose();
    },
  };
}

/**
 * WORLD 01 — IDENTITY: "LUMINOUS NEBULA BLOOM" (inspired by glowing_orb f2fe8c5f)
 * 36 layered sculpted ruffled gossamer silk-petal shells glowing molten amber-gold
 * inside the furnace core fading through smoked amethyst into icy cerulean ruffled edges,
 * wrapped around an incandescent core with 26,000 drifting amber & cerulean 3DGS micro-spores.
 */
function buildWorld01NebulaBloom(shared: SharedUniforms, isMobile: boolean) {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Volumetric incandescent molten-amber furnace heart inside the ruffled petals (rich saturated amber, never white-clipped)
  const coreGeo = new THREE.SphereGeometry(0.46, 40, 40);
  const coreMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  coreMat.colorNode = Fn(() => {
    const viewDir = cameraPosition.sub(positionWorld).normalize();
    const ndotv = clamp(abs(dot(normalWorld.normalize(), viewDir)), float(0.0), float(1.0));
    const heart = pow(ndotv, float(2.1));
    const pulse = float(1.0).add(sin(shared.uTime.mul(1.8)).mul(0.08)).add(shared.uPulse.mul(0.55));
    const col = mix(vec3(0.85, 0.22, 0.03), vec3(1.65, 0.78, 0.12), heart);
    return vec4(col.mul(pulse), heart.mul(0.42));
  })();
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  root.add(coreMesh);
  disposables.push(coreGeo, coreMat);

  // Ruffled gossamer silk-petal material (double-sided Fresnel glass-silk transmittance in TSL)
  const petalMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  petalMat.positionNode = Fn(() => {
    const p = positionLocal;
    const r = length(p);
    const ruffle = sin(p.x.mul(5.8).add(shared.uTime.mul(1.1)))
      .mul(cos(p.y.mul(5.2).sub(shared.uTime.mul(0.85))))
      .mul(0.075)
      .mul(smoothstep(float(0.32), float(1.9), r));

    // Pointer brush parts the gossamer silk petals organically
    const toP = p.sub(shared.uPointer);
    const dist = max(length(toP), float(0.3));
    const wake = toP.div(dist).mul(exp(dist.mul(dist).mul(-0.68)).mul(0.28));
    const pulseOut = p.normalize().mul(shared.uPulse.mul(0.22));

    return p.add(p.normalize().mul(ruffle)).add(wake).add(pulseOut);
  })();

  petalMat.colorNode = Fn(() => {
    const u = uv();
    const viewDir = cameraPosition.sub(positionWorld).normalize();
    const ndotv = abs(dot(normalWorld.normalize(), viewDir));
    // Translucent gossamer silk edge glow: delicate through the body, radiant along grazing folds
    const rim = pow(float(1.0).sub(clamp(ndotv, float(0.0), float(1.0))), float(1.75));
    // Fine silk membrane striations
    const veins = sin(u.x.mul(68.0).add(sin(u.y.mul(16.0)).mul(2.4))).mul(0.18).add(0.82);

    // Deep molten amber-gold core -> smoked burnt-sienna/violet mid-folds -> crisp icy-cerulean ruffled rim
    const radial = clamp(u.y, float(0.0), float(1.0));
    const furnace = vec3(1.38, 0.56, 0.06);
    const apricot = vec3(0.76, 0.22, 0.12);
    const violet = vec3(0.24, 0.16, 0.66);
    const iceBlue = vec3(0.14, 0.7, 1.42);

    const innerMix = mix(furnace, apricot, smoothstep(float(0.08), float(0.42), radial));
    const midMix = mix(innerMix, violet, smoothstep(float(0.38), float(0.72), radial).mul(0.82));
    const fullCol = mix(midMix, iceBlue, smoothstep(float(0.64), float(0.98), radial));

    // Smooth lateral edge feathering eliminates straight radial fan seams -> pure seamless gossamer silk!
    const sideFade = smoothstep(float(0.0), float(0.24), u.x).mul(
      smoothstep(float(1.0), float(0.76), u.x)
    );
    const outerLip = smoothstep(float(0.84), float(1.0), radial).mul(0.88).mul(sideFade);
    const coreFade = smoothstep(float(0.08), float(0.28), radial);
    const pulseBoost = float(1.0).add(shared.uPulse.mul(0.75));

    // Restrained per-petal alpha so 36 overlapping gossamer silk shells preserve rich folds & amber/cerulean contrast
    const alpha = clamp(
      rim.mul(0.075).add(outerLip.mul(0.18)).add(0.01).mul(veins).mul(coreFade).mul(sideFade),
      float(0.0),
      float(0.22)
    );
    return vec4(fullCol.mul(veins).mul(pulseBoost), alpha);
  })();
  disposables.push(petalMat);

  // Build 36 uniquely oriented high-resolution ruffled silk-petal shells blooming out from center
  const rng = makeRng(101);
  const petalCount = isMobile ? 22 : 36;
  for (let p = 0; p < petalCount; p++) {
    const segU = 38;
    const segV = 22;
    const geo = new THREE.BufferGeometry();
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const phiA = (p / petalCount) * Math.PI * 2 + rng() * 0.4;
    const elev = (rng() - 0.5) * Math.PI * 0.86;
    const maxR = 1.56 + rng() * 0.62;
    const arcSpan = 1.2 + rng() * 0.85;
    const ruffleFreq = 4 + Math.floor(rng() * 5);
    const phase = rng() * Math.PI * 2;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const rad = 0.14 + Math.pow(v, 0.86) * maxR;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const a = (u - 0.5) * arcSpan;
        // Organic petal silhouette tapering smoothly at lateral edges (zero straight triangle corners)
        const lobeProfile = 0.56 + 0.44 * Math.sin(u * Math.PI);
        const radU = rad * lobeProfile;
        const ruffleZ =
          Math.sin(u * Math.PI * ruffleFreq + phase) * 0.38 * Math.pow(v, 1.32) * lobeProfile +
          Math.cos(u * Math.PI * (ruffleFreq * 1.8) - v * 4.0) * 0.14 * v * v * lobeProfile;
        const curlBack = Math.pow(v, 2.15) * 0.3 * lobeProfile;

        const lx = Math.sin(a) * radU;
        const ly = Math.cos(a) * radU - curlBack;
        const lz = ruffleZ + Math.sin(v * Math.PI) * 0.19;

        positions.push(lx, ly, lz);
        uvs.push(u, v);
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    disposables.push(geo);

    const mesh = new THREE.Mesh(geo, petalMat);
    mesh.rotation.set(elev, phiA, (rng() - 0.5) * Math.PI);
    root.add(mesh);
  }

  // 26k drifting optical bokeh micro-spores radiating from the molten core to icy perimeter
  const count = isMobile ? 12000 : 26000;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const scl = new Float32Array(count * 2);
  const opa = new Float32Array(count);
  const phs = new Float32Array(count);

  const cGold = new THREE.Color('#ffbe4f');
  const cAmber = new THREE.Color('#ff7b29');
  const cIce = new THREE.Color('#66c8ff');
  const cViolet = new THREE.Color('#8e70e8');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const u = rng();
    const r = u < 0.32 ? Math.pow(rng(), 0.7) * 0.72 : 0.72 + Math.pow(rng(), 0.8) * 1.62;

    pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    pos[i * 3 + 1] = Math.cos(phi) * r;
    pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;

    if (r < 0.72) {
      tmp.copy(cGold).lerp(cAmber, rng() * 0.55);
      scl[i * 2] = 0.014 + rng() * 0.02;
      opa[i] = 0.08 + rng() * 0.12;
    } else if (r < 1.38) {
      tmp.copy(cAmber).lerp(cViolet, rng() * 0.65);
      scl[i * 2] = 0.012 + rng() * 0.018;
      opa[i] = 0.09 + rng() * 0.14;
    } else {
      tmp.copy(cIce).lerp(cViolet, rng() * 0.28).multiplyScalar(1.1);
      scl[i * 2] = 0.01 + rng() * 0.018;
      opa[i] = 0.14 + rng() * 0.2;
    }
    scl[i * 2 + 1] = scl[i * 2] * (0.65 + rng() * 0.6);
    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
    phs[i] = rng() * Math.PI * 2;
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
    curlAmp: 0.09,
    wakeAmp: 0.44,
    bokehGain: 1.6,
  });
  root.add(splats.mesh);
  disposables.push(splats);

  return { root, elementCount: count, disposables };
}

/**
 * WORLD 02 — ORIGIN: "ABYSSAL JELLYFISH"
 * Pure split-horizon underwater fluid dynamics: pitch-black stillness above a full-width
 * liquid-silver water meniscus; beneath the surface floats a luminous translucent white
 * bioluminescent jellyfish sculpted from undulating liquid-silk bell membranes, inner ribbed
 * mantle, and trailing gossamer ribbons — responding directly to pointer currents, contracting
 * on click/touch, launching full-width waterline ripples, and erupting crisp refractive bubbles.
 */
function buildWorld02OriginTerrain(shared: SharedUniforms, isMobile: boolean) {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const waterY = 1.44;
  const jellyX = 0.36;
  const jellyY = 0.24;

  // 1. Full-width edge-to-edge liquid water surface meniscus spanning 100% of the viewport width
  const waterGeo = new THREE.PlaneGeometry(38, 4.4, isMobile ? 140 : 260, isMobile ? 18 : 28);
  waterGeo.rotateX(-Math.PI / 2);

  const waterMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  waterMat.positionNode = Fn(() => {
    const p = positionLocal;
    const t = shared.uTime;
    const wx = p.x;
    const wz = p.z;

    // Multi-octave organic fluid swells spanning the full width of the viewport
    const swell1 = sin(wx.mul(0.82).add(t.mul(1.12))).mul(0.068);
    const swell2 = sin(wx.mul(1.92).sub(wz.mul(1.12)).sub(t.mul(1.52))).mul(0.036);
    const swell3 = cos(wx.mul(3.75).add(wz.mul(2.05)).add(t.mul(2.3))).mul(0.015);
    const jellyLift = exp(wx.sub(jellyX).mul(wx.sub(jellyX)).add(wz.mul(wz)).mul(-0.48)).mul(0.055);

    // Live circular click/touch ripple shockwave propagating across the entire waterline width
    const rdx = wx.sub(shared.uRipplePos.x);
    const rdz = wz.sub(shared.uRipplePos.z);
    const rDist = length(vec2(rdx, rdz));
    const waveFront = sin(rDist.mul(6.8).sub(shared.uRippleAge.mul(14.0)));
    const clickRipple = waveFront
      .mul(exp(rDist.mul(-0.32)))
      .mul(exp(shared.uRippleAge.mul(-1.05)))
      .mul(float(0.16).add(shared.uPulse.mul(0.2)));

    // Gentle pointer surface depression / wake
    const pDist = length(vec2(wx.sub(shared.uPointer.x), wz.sub(shared.uPointer.z)));
    const ptrSwell = sin(pDist.mul(5.2).sub(t.mul(3.8)))
      .mul(exp(pDist.mul(-0.85)))
      .mul(0.038);

    const wy = p.y.add(swell1).add(swell2).add(swell3).add(jellyLift).add(clickRipple).add(ptrSwell);
    return vec3(wx, wy, wz);
  })();

  waterMat.colorNode = Fn(() => {
    const p = positionLocal;
    const uvCoord = uv();
    const t = shared.uTime;
    const wx = p.x;
    const wz = p.z;

    const waveSlope =
      cos(wx.mul(0.82).add(t.mul(1.12))).mul(0.55)
        .add(cos(wx.mul(1.92).sub(wz.mul(1.12)).sub(t.mul(1.52))).mul(0.45));
    const crestGlint = smoothstep(float(0.3), float(0.9), waveSlope.abs());

    // Propagating click ripple specular caustic ring
    const rDist = length(vec2(wx.sub(shared.uRipplePos.x), wz.sub(shared.uRipplePos.z)));
    const ringGlow = pow(
      max(float(0.0), sin(rDist.mul(6.8).sub(shared.uRippleAge.mul(14.0)))),
      float(3.5)
    )
      .mul(exp(rDist.mul(-0.28)))
      .mul(exp(shared.uRippleAge.mul(-0.95)));

    const meniscusSharp = exp(pow(uvCoord.y.sub(0.86), float(2.0)).mul(-155.0));
    const subMeniscus = exp(pow(uvCoord.y.sub(0.74), float(2.0)).mul(-28.0));

    // Soft pearlescent moonlight & jellyfish bioluminescent reflection on the underside of the waterline
    const jellyRefl = exp(wx.sub(jellyX).mul(wx.sub(jellyX)).mul(-0.55)).mul(
      smoothstep(float(0.12), float(0.84), uvCoord.y)
    );

    const darkGlassWater = vec3(0.014, 0.056, 0.072);
    const aquaSilver = vec3(0.56, 0.84, 0.92);
    const pearlGlow = vec3(0.86, 0.94, 1.0);
    const liquidHighlight = vec3(0.96, 0.99, 1.0);

    return mix(darkGlassWater, aquaSilver, subMeniscus.mul(0.44).add(crestGlint.mul(0.28)))
      .add(pearlGlow.mul(jellyRefl.mul(0.55)))
      .add(liquidHighlight.mul(meniscusSharp.mul(1.02).add(crestGlint.mul(meniscusSharp).mul(0.82))))
      .add(liquidHighlight.mul(ringGlow.mul(1.05)));
  })();

  waterMat.opacityNode = Fn(() => {
    const uvCoord = uv();
    const edgeBack = smoothstep(float(0.02), float(0.32), uvCoord.y);
    const edgeFront = smoothstep(float(1.0), float(0.93), uvCoord.y);
    const meniscusSharp = exp(pow(uvCoord.y.sub(0.86), float(2.0)).mul(-140.0)).mul(0.74);
    return clamp(edgeBack.mul(edgeFront).mul(0.44).add(meniscusSharp), float(0.0), float(0.95));
  })();

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(-2.0, waterY, 0.0);
  waterMesh.renderOrder = 6;
  waterMesh.frustumCulled = false;
  root.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // 2. Interactive Sculpted Translucent White Jellyfish Bell (outer dome + scalloped fluted skirt)
  const buildJellyBell = (
    radius: number,
    height: number,
    radialRibs: number,
    isInnerCore: boolean
  ) => {
    const segU = isMobile ? 56 : 112;
    const segV = isMobile ? 42 : 80;
    const geo = new THREE.BufferGeometry();
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = crown apex, 1 = scalloped trailing bell rim
      const theta = v * Math.PI * 0.86;
      // Graceful organic jellyfish umbrella silhouette: rounded dome flaring softly into scalloped margin
      const flare = 1.0 + Math.pow(v, 3.2) * 0.24 - Math.pow(v, 6.0) * 0.14;
      const baseR = Math.sin(theta) * radius * flare;
      const baseY = Math.cos(theta) * height * 0.72 + (1.0 - v) * height * 0.22 - v * height * 0.12;

      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const phi = u * Math.PI * 2;
        // Organic radial scalloped lappets along the bell margin
        const scallopAmp = Math.pow(v, 2.2) * (isInnerCore ? 0.05 : 0.11);
        const scallop =
          1.0 +
          Math.sin(phi * radialRibs) * scallopAmp +
          Math.cos(phi * (radialRibs * 0.5) + 0.7) * scallopAmp * 0.45;
        const r = baseR * scallop;
        const px = Math.cos(phi) * r;
        const pz = Math.sin(phi) * r;
        const py = baseY + Math.sin(phi * radialRibs) * Math.pow(v, 3.0) * (isInnerCore ? 0.04 : 0.085);
        verts.push(px, py, pz);
        uvs.push(u, v);
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Organic rhythmic jellyfish swimming pulse + direct cursor push/wake + click propulsion contraction!
    mat.positionNode = Fn(() => {
      const p = positionLocal;
      const uvCoord = uv();
      const t = shared.uTime;
      const skirt = uvCoord.y; // 0 at apex -> 1 at flowing margin

      // Rhythmic aquatic swim contraction traveling top-to-bottom down the bell
      const swimPhase = t.mul(1.65).sub(skirt.mul(2.1));
      const pulseContract = sin(swimPhase).mul(0.11).add(shared.uPulse.mul(0.22)).mul(skirt);
      const radialExpand = float(1.0).sub(pulseContract);
      const bobY = sin(t.mul(1.65).sub(0.6)).mul(0.085).add(shared.uPulse.mul(0.16));

      // Silky fluid curl wave rippling through the skirt edge
      const flow = curlFlow(p.mul(1.2).add(vec3(0.0, t.mul(0.32), 0.0))).mul(
        skirt.mul(skirt).mul(isInnerCore ? 0.08 : 0.16)
      );

      let displaced = vec3(p.x.mul(radialExpand), p.y.add(bobY), p.z.mul(radialExpand)).add(flow);

      // Direct interactive pointer water-current displacement (user can push, bend, and swirl the jellyfish!)
      const worldP = displaced.add(vec3(jellyX, jellyY, 0.0));
      const toPtr = worldP.sub(shared.uPointer);
      const pDist = max(length(toPtr), float(0.25));
      const ptrField = exp(pDist.mul(pDist).mul(-0.68));
      const ptrPush = toPtr
        .div(pDist)
        .mul(ptrField.mul(float(0.18).add(skirt.mul(0.42))))
        .add(shared.uPointerVel.mul(ptrField.mul(float(0.04).add(skirt.mul(0.08)))));

      // Click/touch fluid shockwave billowing the bell & skirt
      const toClick = worldP.sub(shared.uRipplePos);
      const cDist = max(length(toClick), float(0.28));
      const clickWave = toClick
        .div(cDist)
        .mul(sin(cDist.mul(6.0).sub(shared.uRippleAge.mul(11.0))))
        .mul(exp(cDist.mul(-0.55)))
        .mul(exp(shared.uRippleAge.mul(-1.25)))
        .mul(float(0.12).add(skirt.mul(0.24)));

      displaced = displaced.add(ptrPush).add(clickWave);
      return displaced;
    })();

    // Studio-lit translucent opalescent white liquid-glass shading (overhead key + Fresnel rim + subtle aqua caustics)
    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      const t = shared.uTime;
      const nW = normalWorld.normalize();
      const vDir = cameraPosition.sub(positionWorld).normalize();
      const ndv = abs(dot(nW, vDir));

      const fresnel = pow(float(1.0).sub(ndv), float(1.75));
      const rimSharp = pow(float(1.0).sub(ndv), float(3.4));

      // Overhead underwater key light & soft side fill lighting
      const keyDir = vec3(0.25, 0.92, 0.35).normalize();
      const fillDir = vec3(-0.72, 0.25, 0.65).normalize();
      const keyLit = clamp(dot(nW, keyDir).mul(0.5).add(0.5), float(0.0), float(1.0));
      const fillLit = clamp(dot(nW, fillDir).mul(0.5).add(0.5), float(0.0), float(1.0));

      // Specular glass-silk highlight catching the water light above
      const halfVec = keyDir.add(vDir).normalize();
      const spec = pow(max(float(0.0), abs(dot(nW, halfVec))), float(28.0));

      // Fine luminous bioluminescent radial canal veins running down the translucent white bell
      const veins = pow(abs(sin(uvCoord.x.mul(Math.PI * 2 * radialRibs * 0.5))), float(6.0))
        .mul(smoothstep(float(0.05), float(0.75), uvCoord.y))
        .mul(0.32);

      // Subtle moving underwater caustic shimmer dancing across the crown
      const caustic = pow(
        sin(uvCoord.x.mul(18.0).add(t.mul(1.6))).mul(cos(uvCoord.y.mul(12.0).sub(t.mul(1.2)))).mul(0.5).add(0.5),
        float(3.0)
      ).mul(0.18);

      // Cursor bioluminescent proximity excitation (glows softly right where the user touches/hovers!)
      const ptrDist = length(positionWorld.sub(shared.uPointer));
      const ptrGlow = exp(ptrDist.mul(ptrDist).mul(-0.9));

      const purePearl = vec3(0.97, 0.985, 1.0);
      const iceAqua = vec3(0.68, 0.92, 0.98);
      const warmIvory = vec3(1.0, 0.96, 0.91);

      const baseTone = mix(iceAqua, purePearl, keyLit.mul(0.72).add(0.28));
      const innerTint = isInnerCore ? warmIvory.mul(0.28) : vec3(0.0, 0.0, 0.0);

      return baseTone
        .mul(float(0.45).add(fresnel.mul(0.85)).add(fillLit.mul(0.22)))
        .add(purePearl.mul(rimSharp.mul(0.95).add(spec.mul(0.9)).add(veins).add(caustic)))
        .add(iceAqua.mul(ptrGlow.mul(0.52).add(shared.uPulse.mul(0.38))))
        .add(innerTint);
    })();

    mat.opacityNode = Fn(() => {
      const uvCoord = uv();
      const nW = normalWorld.normalize();
      const vDir = cameraPosition.sub(positionWorld).normalize();
      const ndv = abs(dot(nW, vDir));
      const fresnel = pow(float(1.0).sub(ndv), float(1.35));
      const marginFade = smoothstep(float(1.0), float(0.88), uvCoord.y);
      const crownSoft = smoothstep(float(0.0), float(0.08), uvCoord.y).mul(0.25).add(0.75);
      const baseAlpha = isInnerCore ? float(0.22) : float(0.16);
      const rimAlpha = isInnerCore ? float(0.52) : float(0.64);
      return clamp(
        baseAlpha.add(fresnel.mul(rimAlpha)).mul(marginFade).mul(crownSoft),
        float(0.0),
        float(0.86)
      );
    })();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(jellyX, jellyY, 0.0);
    mesh.renderOrder = isInnerCore ? 2 : 4;
    root.add(mesh);
    disposables.push(geo, mat);
  };

  // Outer silky translucent umbrella bell + inner warm-pearlescent glowing mantle dome
  buildJellyBell(1.22, 1.06, 12, false);
  buildJellyBell(0.82, 0.78, 8, true);

  // 3. Flowing Ruffled Translucent White Oral Arms & Trailing Gossamer Tentacle Ribbons
  const armCount = isMobile ? 8 : 12;
  const rng = makeRng(219);
  for (let a = 0; a < armCount; a++) {
    const isOralFrill = a < 4;
    const angle = (a / armCount) * Math.PI * 2 + (isOralFrill ? 0.35 : 0.0);
    const rootRad = isOralFrill ? 0.22 + rng() * 0.14 : 0.62 + rng() * 0.38;
    const lengthArm = isOralFrill ? 1.55 + rng() * 0.45 : 1.75 + rng() * 0.72;
    const widthBase = isOralFrill ? 0.36 : 0.095 + rng() * 0.06;
    const segY = isMobile ? 28 : 44;
    const segX = isOralFrill ? 12 : 6;
    const phaseOff = rng() * Math.PI * 2;

    const geo = new THREE.BufferGeometry();
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const rx0 = Math.cos(angle) * rootRad;
    const rz0 = Math.sin(angle) * rootRad;
    const tx = -Math.sin(angle);
    const tz = Math.cos(angle);

    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY; // 0 = attached under bell, 1 = delicate trailing tip
      const taper = isOralFrill
        ? Math.sin(v * Math.PI * 0.85 + 0.15) * (1.0 - v * 0.55)
        : 1.0 - v * 0.78;
      const halfW = widthBase * taper;
      const driftX = Math.sin(v * 3.8 + phaseOff) * (isOralFrill ? 0.18 : 0.24) * v;
      const driftZ = Math.cos(v * 3.2 - phaseOff) * (isOralFrill ? 0.16 : 0.22) * v;
      const cy = -0.05 - v * lengthArm;

      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX; // 0..1 across ribbon width
        const side = (u - 0.5) * 2.0;
        // Ruffled organic silk folds along oral-arm edges
        const ruffle = isOralFrill
          ? Math.sin(v * 16.0 + phaseOff) * side * side * 0.09
          : Math.sin(v * 10.0 + phaseOff) * side * 0.025;
        const px = rx0 + driftX + tx * (side * halfW) + Math.cos(angle) * ruffle;
        const pz = rz0 + driftZ + tz * (side * halfW) + Math.sin(angle) * ruffle;
        const py = cy + Math.cos(v * 14.0 + side * 2.0 + phaseOff) * (isOralFrill ? 0.035 : 0.012);
        verts.push(px, py, pz);
        uvs.push(u, v);
      }
    }

    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const p0 = iy * (segX + 1) + ix;
        const p1 = p0 + 1;
        const p2 = p0 + (segX + 1);
        const p3 = p2 + 1;
        indices.push(p0, p2, p1, p1, p2, p3);
      }
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    mat.positionNode = Fn(() => {
      const p = positionLocal;
      const uvCoord = uv();
      const t = shared.uTime;
      const v = uvCoord.y; // 0 at root -> 1 at free-flowing tip

      // Graceful trailing underwater wave lagging behind the bell's swim cycle
      const swayX = sin(t.mul(1.65).sub(v.mul(3.4)).add(phaseOff)).mul(0.22).mul(v);
      const swayZ = cos(t.mul(1.35).sub(v.mul(2.9)).sub(phaseOff)).mul(0.18).mul(v);
      const bobY = sin(t.mul(1.65).sub(0.6)).mul(0.085).add(shared.uPulse.mul(0.14));

      const basePos = vec3(p.x.add(swayX), p.y.add(bobY), p.z.add(swayZ));

      // Direct interactive water-drag: cursor parts and sweeps the trailing ribbons smoothly!
      const worldP = basePos.add(vec3(jellyX, jellyY, 0.0));
      const toPtr = worldP.sub(shared.uPointer);
      const pDist = max(length(toPtr), float(0.22));
      const ptrField = exp(pDist.mul(pDist).mul(-0.62)).mul(v);
      const ptrSweep = toPtr
        .div(pDist)
        .mul(ptrField.mul(0.68))
        .add(shared.uPointerVel.mul(ptrField.mul(0.14)));

      // Click turbulence kick ripples down the arms
      const toClick = worldP.sub(shared.uRipplePos);
      const cDist = max(length(toClick), float(0.25));
      const clickKick = toClick
        .div(cDist)
        .mul(sin(cDist.mul(5.5).sub(shared.uRippleAge.mul(10.5))))
        .mul(exp(cDist.mul(-0.5)))
        .mul(exp(shared.uRippleAge.mul(-1.15)))
        .mul(v.mul(0.32));

      return basePos.add(ptrSweep).add(clickKick);
    })();

    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      const nW = normalWorld.normalize();
      const vDir = cameraPosition.sub(positionWorld).normalize();
      const ndv = abs(dot(nW, vDir));
      const silkEdge = pow(float(1.0).sub(ndv), float(1.1));
      const ptrDist = length(positionWorld.sub(shared.uPointer));
      const ptrGlow = exp(ptrDist.mul(ptrDist).mul(-0.95));

      const pearl = vec3(0.95, 0.98, 1.0);
      const aqua = vec3(0.65, 0.92, 0.98);
      const edgeRibbon = smoothstep(float(0.0), float(0.5), abs(uvCoord.x.sub(0.5)).mul(2.0));

      return mix(pearl, aqua, uvCoord.y.mul(0.38))
        .mul(float(0.55).add(silkEdge.mul(0.65)).add(edgeRibbon.mul(0.35)))
        .add(aqua.mul(ptrGlow.mul(0.45).add(shared.uPulse.mul(0.32))));
    })();

    mat.opacityNode = Fn(() => {
      const uvCoord = uv();
      const edgeSoft = sin(uvCoord.x.mul(Math.PI));
      const tipFade = smoothstep(float(1.0), float(0.62), uvCoord.y);
      const rootFade = smoothstep(float(0.0), float(0.12), uvCoord.y);
      const baseOpa = isOralFrill ? float(0.42) : float(0.32);
      return clamp(edgeSoft.mul(tipFade).mul(rootFade).mul(baseOpa), float(0.0), float(0.56));
    })();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(jellyX, jellyY, 0.0);
    mesh.renderOrder = isOralFrill ? 3 : 2;
    root.add(mesh);
    disposables.push(geo, mat);
  }

  // 4. Crisp Refractive Underwater Bubbles + Interactive Click/Touch Turbulent Burst (zero scattershot dots!)
  const bubbleCount = isMobile ? 550 : 1200;
  const quad = new THREE.PlaneGeometry(2, 2);
  const bubGeo = new THREE.InstancedBufferGeometry();
  bubGeo.index = quad.index;
  bubGeo.attributes.position = quad.attributes.position;
  bubGeo.attributes.uv = quad.attributes.uv;
  bubGeo.instanceCount = bubbleCount;

  const bPos = new Float32Array(bubbleCount * 3);
  const bMeta = new Float32Array(bubbleCount * 3); // x: size, y: riseSpeed, z: phase / burst flag (>=1 = click burst)

  for (let i = 0; i < bubbleCount; i++) {
    const isBurst = i >= Math.floor(bubbleCount * 0.45);
    if (isBurst) {
      // Interactive click/touch bubble burst erupting directly from click/touch point
      const a = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.72) * 1.1;
      bPos[i * 3] = Math.cos(a) * rad;
      bPos[i * 3 + 1] = -0.2 - rng() * 0.85;
      bPos[i * 3 + 2] = Math.sin(a) * rad * 0.55;
      bMeta[i * 3] = 0.008 + Math.pow(rng(), 2.4) * 0.036;
      bMeta[i * 3 + 1] = 0.72 + rng() * 1.25;
      bMeta[i * 3 + 2] = 1.0 + rng() * 6.28;
    } else {
      // Delicate ambient rising bubbles drifting softly around the jellyfish silhouette & waterline
      const side = rng() < 0.5 ? -1 : 1;
      const bx = jellyX + side * (0.45 + rng() * 1.25) + (rng() - 0.5) * 0.35;
      const by = -1.2 + rng() * 2.55;
      const bz = (rng() - 0.5) * 0.95;
      bPos[i * 3] = bx;
      bPos[i * 3 + 1] = by;
      bPos[i * 3 + 2] = bz;
      bMeta[i * 3] = 0.006 + Math.pow(rng(), 2.8) * 0.028;
      bMeta[i * 3 + 1] = 0.14 + rng() * 0.28;
      bMeta[i * 3 + 2] = rng() * 0.99;
    }
  }

  bubGeo.setAttribute('aBubPos', new THREE.InstancedBufferAttribute(bPos, 3));
  bubGeo.setAttribute('aBubMeta', new THREE.InstancedBufferAttribute(bMeta, 3));

  const bubMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  bubMat.positionNode = Fn(() => {
    const base = attribute('aBubPos', 'vec3');
    const meta = attribute('aBubMeta', 'vec3');
    const corner = positionLocal;
    const t = shared.uTime;

    const isBurst = smoothstep(float(0.99), float(1.01), meta.z);

    // Ambient bubbles float gently upward to the waterline meniscus
    const span = float(2.55);
    const ambRise = fract(base.y.add(1.2).add(t.mul(meta.y)).div(span)).mul(span).sub(1.2);
    const ambWobbleX = sin(t.mul(2.2).add(meta.z.mul(18.0)).add(ambRise.mul(3.6))).mul(0.06);
    const ambPos = vec3(base.x.add(ambWobbleX), ambRise, base.z);

    // Click/touch bubble eruption rising from uRipplePos
    const age = shared.uRippleAge;
    const burstRise = age.mul(meta.y.mul(1.2));
    const swirlAng = age.mul(3.2).add(meta.z);
    const spread = float(0.2).add(age.mul(0.55));
    const bx = shared.uRipplePos.x.add(base.x.mul(spread)).add(sin(swirlAng).mul(0.12));
    const by = clamp(
      shared.uRipplePos.y.add(base.y.mul(0.32)).add(burstRise),
      float(-2.0),
      float(waterY - 0.06)
    );
    const bz = shared.uRipplePos.z.add(base.z.mul(spread));
    const burstPos = vec3(bx, by, bz);

    const worldCenter = mix(ambPos, burstPos, isBurst);

    const burstLife = smoothstep(float(0.0), float(0.08), age)
      .mul(smoothstep(float(3.4), float(1.1), age))
      .mul(smoothstep(float(waterY - 0.02), float(waterY - 0.24), by));
    const radius = meta.x.mul(mix(float(1.0), burstLife.mul(1.45), isBurst));

    return worldCenter
      .add(shared.uCamRight.mul(corner.x.mul(radius)))
      .add(shared.uCamUp.mul(corner.y.mul(radius)));
  })();

  bubMat.colorNode = Fn(() => {
    const q = uv().mul(2.0).sub(1.0);
    const r = length(q);
    const rim = smoothstep(float(0.46), float(0.88), r).mul(smoothstep(float(1.0), float(0.88), r));
    const specDot = exp(dot(q.sub(vec2(-0.3, 0.34)), q.sub(vec2(-0.3, 0.34))).mul(-28.0));
    const aquaTint = vec3(0.72, 0.95, 1.0);
    const whiteSpec = vec3(1.0, 1.0, 1.0);
    return aquaTint.mul(rim.mul(1.15)).add(whiteSpec.mul(specDot.mul(1.9)));
  })();

  bubMat.opacityNode = Fn(() => {
    const q = uv().mul(2.0).sub(1.0);
    const r = length(q);
    const rim = smoothstep(float(0.38), float(0.88), r).mul(smoothstep(float(1.0), float(0.9), r));
    const specDot = exp(dot(q.sub(vec2(-0.3, 0.34)), q.sub(vec2(-0.3, 0.34))).mul(-24.0));
    const fill = smoothstep(float(0.95), float(0.1), r).mul(0.12);
    return clamp(rim.mul(0.8).add(specDot.mul(0.94)).add(fill), float(0.0), float(1.0));
  })();

  const bubbleMesh = new THREE.Mesh(bubGeo, bubMat);
  bubbleMesh.frustumCulled = false;
  bubbleMesh.renderOrder = 5;
  root.add(bubbleMesh);
  disposables.push(quad, bubGeo, bubMat);

  return { root, elementCount: 28000, disposables };
}

/**
 * WORLD 03 — VENTURES: "STIPPLED SILK-WAVE CURTAIN" (inspired by vertical_abstract_flowing 2492dc24)
 * 52,000 razor-fine glittering 3DGS micro-particles woven into 3 dramatic soaring
 * silk-ribbon ocean waves transitioning from midnight sapphire -> electric magenta -> molten copper gold
 * with true per-particle Circle-of-Confusion optical bokeh.
 */
function buildWorld02SilkWave(shared: SharedUniforms, isMobile: boolean) {
  const root = new THREE.Group();
  const count = isMobile ? 22000 : 52000;
  const rng = makeRng(202);

  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const scl = new Float32Array(count * 2);
  const opa = new Float32Array(count);
  const phs = new Float32Array(count);

  const cSapphire = new THREE.Color('#0a2ea6');
  const cIceCyan = new THREE.Color('#2894ff');
  const cMagenta = new THREE.Color('#db1498');
  const cCopper = new THREE.Color('#ff4e1a');
  const cWarmGold = new THREE.Color('#ffbc5c');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const layer = i % 3;
    const u = rng();
    const v = rng();

    const x = (u - 0.5) * 4.5 + (layer - 1) * 0.24;
    const zBase = (v - 0.5) * 3.8 + (layer - 1) * 0.42;

    // Dramatic sweeping silk wave crest & trough folding like 2492dc24
    const fold =
      Math.sin(x * 1.48 + zBase * 0.88 + layer * 0.65) * 0.96 +
      Math.cos(x * 2.55 - zBase * 1.65) * 0.38 +
      Math.sin(zBase * 2.1 + x * 0.72) * 0.28;

    const y = fold + (rng() - 0.5) * 0.04;

    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = zBase;

    // Diagonal sweep: midnight sapphire upper-left -> vivid ultraviolet magenta middle -> molten copper-gold crest
    const grad = Math.max(0, Math.min(1, u * 0.56 + (1 - v) * 0.44 + fold * 0.14));
    if (grad < 0.36) {
      tmp.copy(cSapphire).lerp(cIceCyan, (grad / 0.36) * 0.78);
    } else if (grad < 0.66) {
      tmp.copy(cIceCyan).lerp(cMagenta, (grad - 0.36) / 0.3);
    } else {
      tmp.copy(cMagenta).lerp(cCopper, (grad - 0.66) / 0.34);
      if (fold > 0.6 && rng() > 0.45) tmp.lerp(cWarmGold, 0.7).multiplyScalar(1.22);
    }

    // Restrained energy per stipple so dense overlapping folds keep rich jewel saturation without white-out
    const isGlint = rng() > 0.86;
    const s = isGlint ? 0.017 + rng() * 0.014 : 0.01 + rng() * 0.01;
    scl[i * 2] = s;
    scl[i * 2 + 1] = s;
    opa[i] = isGlint ? 0.44 : 0.14 + rng() * 0.18;

    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
    phs[i] = u * 8.0 + v * 5.0;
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
    curlAmp: 0.12,
    wakeAmp: 0.52,
    bokehGain: 2.7,
    sharpness: 6.0,
  });
  root.add(splats.mesh);
  return { root, elementCount: count, disposables: [splats] };
}

/**
 * WORLD 04 — FRAGMENTS: "FIBROUS GLACIAL-MAGENTA RIDGE" (inspired by abstract_wallpaper_art c162090e)
 * 50,000 GPU-instanced slender 3D sculptural micro-fibers (like moss-tree's combed fronds)
 * wrapping 360° around a completely closed, seamless organic alpine massif (zero hole, zero
 * underside gap, zero pole pinch from any orbit angle), sweeping from hot crimson-magenta &
 * violet into arctic glacier cyan-white.
 */
function buildWorld03FibrousRidge(shared: SharedUniforms, isMobile: boolean) {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Seamless closed 3D organic boulder / twin-lobed alpine crest deformation of the unit sphere S^2
  const deformSurface = (ux: number, uy: number, uz: number, scale = 1.0): [number, number, number] => {
    const ridge1 = 0.24 * Math.sin(ux * 2.5 + uz * 1.35);
    const ridge2 = 0.16 * Math.cos(uy * 2.7 - ux * 1.75);
    const ridge3 = 0.11 * Math.sin((ux - uz) * 3.2 + uy * 1.85);
    const twinLobe =
      0.22 * Math.exp(-Math.pow(ux + 0.52, 2) * 2.6 - Math.pow(uy - 0.28, 2) * 2.2) +
      0.2 * Math.exp(-Math.pow(ux - 0.56, 2) * 2.4 - Math.pow(uz - 0.22, 2) * 2.2);
    const disp = 1.0 + ridge1 * 0.36 + ridge2 * 0.32 + ridge3 * 0.28 + twinLobe;

    const px = ux * 1.74 * disp * scale;
    const py = (uy * 1.18 * disp + 0.14 * Math.sin(ux * 1.8 + 0.35)) * scale;
    const pz = (uz * 1.32 * disp + 0.1 * Math.cos(ux * 1.4 - uy * 1.1)) * scale;
    return [px, py, pz];
  };

  // Outward surface normal via tangent finite differences on S^2 (100% continuous, zero seam)
  const surfaceNormalAt = (ux: number, uy: number, uz: number): [number, number, number] => {
    const eps = 0.015;
    // Build orthonormal tangent basis (t1, t2) on the unit sphere at u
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
    // Ensure outward orientation matching radial direction u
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

  // Seamless closed inner subsurface core (smoothly indexed sphere deformed to 0.94x, tinted with
  // velvety root fur palette so there is ZERO hole and ZERO harsh black underside from any angle)
  const baseGeo = new THREE.SphereGeometry(1, 56, 40);
  const bPosAttr = baseGeo.attributes.position as THREE.BufferAttribute;
  const bColors = new Float32Array(bPosAttr.count * 3);
  for (let i = 0; i < bPosAttr.count; i++) {
    const ux = bPosAttr.getX(i);
    const uy = bPosAttr.getY(i);
    const uz = bPosAttr.getZ(i);
    const inv = 1 / (Math.hypot(ux, uy, uz) || 1);
    const [px, py, pz] = deformSurface(ux * inv, uy * inv, uz * inv, 0.94);
    bPosAttr.setXYZ(i, px, py, pz);
    const c = sampleFurPalette(px, 0);
    bColors[i * 3] = c.r * 0.28;
    bColors[i * 3 + 1] = c.g * 0.28;
    bColors[i * 3 + 2] = c.b * 0.28;
  }
  baseGeo.setAttribute('color', new THREE.BufferAttribute(bColors, 3));
  baseGeo.computeVertexNormals();
  const baseMat = new THREE.MeshStandardNodeMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  root.add(baseMesh);
  disposables.push(baseGeo, baseMat);

  // Lush slender tapered 3D sculpted fur blade
  const bladeGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array([
    -0.028, 0.0, 0.0,
     0.028, 0.0, 0.0,
    -0.019, 0.52, 0.06,
     0.019, 0.52, 0.06,
     0.0,   1.0,  0.2,
  ]);
  const bUv = new Float32Array([0, 0, 1, 0, 0, 0.52, 1, 0.52, 0.5, 1]);
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bladeGeo.setAttribute('uv', new THREE.BufferAttribute(bUv, 2));
  bladeGeo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  bladeGeo.computeVertexNormals();

  const count = isMobile ? 22000 : 50000;
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = bladeGeo.index;
  instGeo.attributes.position = bladeGeo.attributes.position;
  instGeo.attributes.normal = bladeGeo.attributes.normal;
  instGeo.attributes.uv = bladeGeo.attributes.uv;
  instGeo.instanceCount = count;

  const rng = makeRng(303);
  const origins = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    // 100% uniform area sampling over the entire closed 360° unit sphere (top, sides, front, back, bottom!)
    const uy = 1.0 - 2.0 * rng();
    const theta = rng() * Math.PI * 2;
    const rPlane = Math.sqrt(Math.max(0, 1.0 - uy * uy));
    const ux = Math.cos(theta) * rPlane;
    const uz = Math.sin(theta) * rPlane;

    // Slight root inset (0.95..0.995) so roots embed cleanly into the velvety core with zero gap
    const [px, py, pz] = deformSurface(ux, uy, uz, 0.95 + rng() * 0.045);
    const [nx, ny, nz] = surfaceNormalAt(ux, uy, uz);

    origins[i * 3] = px;
    origins[i * 3 + 1] = py;
    origins[i * 3 + 2] = pz;

    // Continuous sweeping 3D wind-combed flow projected smoothly onto the local surface tangent plane
    const wx = 0.85 + Math.cos(pz * 1.15 + py * 0.9) * 0.35;
    const wy = 0.38 + Math.sin(px * 1.35 + pz * 0.8) * 0.36;
    const wz = 0.24 + Math.sin(px * 1.1 - py * 1.2) * 0.32;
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

    // Lush combed coat: springs organically outward along N while sweeping smoothly along tangent T
    const loft = 0.62 + rng() * 0.24;
    const comb = 0.72 + rng() * 0.26;
    let dx = nx * loft + tx * comb;
    let dy = ny * loft + ty * comb;
    let dz = nz * loft + tz * comb;
    const dInv = 1 / (Math.hypot(dx, dy, dz) || 1);
    dx *= dInv; dy *= dInv; dz *= dInv;
    dirs[i * 3] = dx;
    dirs[i * 3 + 1] = dy;
    dirs[i * 3 + 2] = dz;

    const c = sampleFurPalette(px, (rng() - 0.5) * 0.065);
    const crestLift = 0.86 + Math.max(0, (py + 0.9) * 0.22);
    colors[i * 3] = c.r * crestLift;
    colors[i * 3 + 1] = c.g * crestLift;
    colors[i * 3 + 2] = c.b * crestLift;

    sizes[i * 2] = 0.42 + rng() * 0.36; // lush fur fiber length
    sizes[i * 2 + 1] = 1.05 + rng() * 0.65; // dense blade width multiplier
  }

  // Keep total vertex attributes <= 7 (+1 instanceMatrix = 8, WebGPU maxVertexBuffers limit!)
  instGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
  instGeo.setAttribute('aDir', new THREE.InstancedBufferAttribute(dirs, 3));
  instGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(colors, 3));
  instGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 2));

  const frondMat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.38,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });

  // Tactile combed wind + pointer brush bending in TSL (direct cousin of moss-tree)
  frondMat.positionNode = Fn(() => {
    const origin = attribute('aOrigin', 'vec3');
    const dir = attribute('aDir', 'vec3');
    const size = attribute('aSize', 'vec2');
    const local = positionLocal;
    const tipT = uv().y;

    // Singularity-free orthonormal blade basis across all 360° of S^2 (zero extra vertex buffer, zero pinch!)
    const poleBlend = smoothstep(float(0.8), float(0.92), dir.y.abs());
    const upRef = mix(vec3(0, 1, 0), vec3(1, 0, 0), poleBlend);
    const side = cross(dir, upRef).normalize();
    const fwd = cross(dir, side).normalize();

    // Pointer brush bends combed fiber tips cleanly away from cursor
    const toRoot = origin.sub(shared.uPointer);
    const dist = max(length(toRoot), float(0.25));
    const brush = exp(dist.mul(dist).mul(-0.85)).mul(tipT.mul(tipT));
    const bend = toRoot
      .div(dist)
      .mul(brush.mul(0.75))
      .add(shared.uPointerVel.mul(brush.mul(0.065)));

    // Gentle silky mountain breeze wave + click ripple
    const wind = sin(shared.uTime.mul(1.6).add(origin.x.mul(2.4)).add(origin.z.mul(1.8)))
      .mul(0.07)
      .add(shared.uPulse.mul(0.18))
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
    return c.mul(mix(float(0.36), float(1.42), pow(tipT, float(0.68))));
  })();

  frondMat.emissiveNode = Fn(() => {
    const c = attribute('aCol', 'vec3');
    const origin = attribute('aOrigin', 'vec3');
    const tipT = uv().y;
    const distPtr = length(origin.sub(shared.uPointer));
    const excite = exp(distPtr.mul(distPtr).mul(-0.82));
    return c.mul(tipT).mul(float(0.22).add(excite.mul(0.72)).add(shared.uPulse.mul(0.45)));
  })();

  const frondMesh = new THREE.InstancedMesh(instGeo, frondMat, count);
  frondMesh.frustumCulled = false;
  root.add(frondMesh);

  disposables.push(bladeGeo, instGeo, frondMat);
  return { root, elementCount: count, disposables };
}

/**
 * WORLD 04 — MAKER LAB: "CRIMSON-CYAN CHROMATIC ECHO MATRIX"
 * (inspired by red_neon_glowing_light 737869fd & red_neon_cowgirl cd288133)
 * Razor-sharp electric cyan topographic laser-contour wireframe sculpture +
 * 34,000 crisp scan-line 3DGS points trailed by 4 receding fiery crimson-red neon echo ghosts
 * and horizontal laser streaks that physically shear behind pointer velocity.
 */
function buildWorld04ChromaticEcho(shared: SharedUniforms, isMobile: boolean) {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Asymmetric sculpted topographic laser-contour wave surface (evoking cd288133 & 737869fd scan echoes)
  const topoPoint = (u: number, v: number): [number, number, number] => {
    // u in [-1..1] horizontal sweep, v in [-1..1] vertical contour index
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
      // 4 receding fiery crimson-red neon topographic echoes fanned diagonally back (+X / -Z / +Y)
      const echoIdx = 1 + (i % 4);
      const lineIdx = Math.floor(rng() * 26);
      const v = -1 + (lineIdx / 25) * 2;
      const u = rng() * 2 - 1;
      const [bx, by, bz] = topoPoint(u, v);
      const x = bx + echoIdx * 0.24;
      const y = by + echoIdx * 0.08;
      const z = bz - echoIdx * 0.52;

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const fade = 1 - echoIdx * 0.14;
      tmp.copy(cCrimson).lerp(cDeepRed, (echoIdx - 1) / 3).multiplyScalar(1.42 * fade);
      scl[i * 2] = 0.015 + echoIdx * 0.004;
      scl[i * 2 + 1] = 0.009 + echoIdx * 0.003;
      opa[i] = (0.36 - echoIdx * 0.05) * (0.7 + rng() * 0.3);
    } else {
      // Crisp horizontal crimson & cyan laser motion streaks tightly framed around the right-stage sculpture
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

  return { root, elementCount: count, disposables };
}

/**
 * WORLD 06 — CONNECT: "LIQUID MERCURY FOLD"
 * Frontier-grade photorealistic liquid-chrome fluid sculpture with per-pixel analytical TSL normals:
 * - Seamless 150k-triangle zero-G liquid mercury body carved by deep harmonic hydrodynamic folds,
 *   concave studio cavities, pointer capillary ripples, and click-to-pulse shockwaves
 * - High-contrast luxury studio chrome cyclorama in TSL (deep pitch-black negative-fill flags
 *   alternating with razor-sharp glacial-cyan softboxes, molten rose-copper/champagne bounce banks,
 *   iridescent amethyst fold tints, and piercing HDR specular strips)
 * - Orbiting chrome liquid satellite droplets + 6,000 crisp caustic micro-droplet 3DGS splats
 */
function buildWorld06LiquidMercury(shared: SharedUniforms, isMobile: boolean) {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Deep organic liquid-mercury hydrodynamic displacement field (sculpts dramatic cavities & silky folded ridges)
  const mercuryDisplace = Fn(([posIn]: [THREE.Node<'vec3'>]) => {
    const p = posIn.toVar();
    const t = shared.uTime;

    // 1. Domain-warped fluid velocity swirl carving deep undulating liquid hollows (image 1 & image 3)
    const w1 = vec3(
      sin(p.y.mul(1.85).add(t.mul(0.46))).mul(0.52),
      cos(p.z.mul(1.75).sub(t.mul(0.38))).mul(0.52),
      sin(p.x.mul(1.95).add(t.mul(0.42))).mul(0.52)
    );
    const q = p.add(w1);

    // 2. Sculpted folded chrome ridges + concave dimple pockets (sharp curvature -> hypnotic liquid reflections!)
    const cavityA = sin(q.x.mul(2.45).add(cos(q.y.mul(2.15).sub(t.mul(0.52))).mul(1.35))).mul(0.34);
    const cavityB = cos(q.z.mul(2.6).sub(sin(q.x.mul(2.05).add(t.mul(0.48))).mul(1.25))).mul(0.28);
    // Crisp nested liquid ribbon pleats (evoking image 1's folded metallic ripples)
    const ribbonPleat = sin(q.x.mul(5.2).add(q.y.mul(2.8)).sub(q.z.mul(3.4)).add(t.mul(0.68)))
      .mul(0.11)
      .mul(smoothstep(float(-0.4), float(0.9), cos(q.y.mul(1.9).sub(q.x.mul(1.4)))));
    // Smooth micro-capillary surface tension shimmer
    const microFluid = sin(q.y.mul(7.4).add(q.z.mul(6.2)).add(t.mul(1.1))).mul(0.022);

    // 3. Interactive pointer gravity dimple + concentric liquid-mercury capillary ripple wave
    const toPtr = p.sub(shared.uPointer);
    const dPtr = length(toPtr);
    const ptrGauss = exp(dPtr.mul(dPtr).mul(-1.45));
    const capillary = sin(dPtr.mul(13.0).sub(t.mul(7.2))).mul(ptrGauss).mul(0.095);
    const dent = ptrGauss.mul(-0.26);

    // 4. Click-pulse hydrodynamic shockwave
    const r = max(length(p), float(0.001));
    const pulseWave = sin(r.mul(10.5).sub(t.mul(8.0))).mul(shared.uPulse).mul(0.18);

    const nDir = p.div(r);
    const disp = cavityA.add(cavityB).add(ribbonPleat).add(microFluid).add(capillary).add(dent).add(pulseWave);

    // Sculptural asymmetric zero-G liquid silhouette (wider horizontal sweep, sleek organic depth)
    return vec3(
      p.x.mul(1.28).add(nDir.x.mul(disp)),
      p.y.mul(0.88).add(nDir.y.mul(disp)),
      p.z.mul(1.04).add(nDir.z.mul(disp))
    );
  });

  // Infinite-resolution photorealistic DARK LIQUID-CHROME reflection shader in TSL
  // (65% deep gunmetal-obsidian negative fill + razor-sharp glacial-cyan & molten rose-copper softbox reflections)
  const evaluateStudioChrome = Fn(([N, cavityAO]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
    const viewDir = cameraPosition.sub(positionWorld).normalize();
    const Nf = mix(N, N.negate(), smoothstep(float(0.0), float(-0.01), dot(N, viewDir))).normalize();
    const ndotv = clamp(dot(Nf, viewDir), float(0.0), float(1.0));
    const fresnel = pow(float(1.0).sub(ndotv), float(3.6));

    // Exact mirror reflection vector R = 2*(N·V)*N - V
    const R = Nf.mul(ndotv.mul(2.0)).sub(viewDir).normalize();

    // Base: deep liquid obsidian-gunmetal studio void (preserves dramatic jet-black chrome shadows!)
    const col = vec3(0.008, 0.013, 0.022).toVar();

    const rx = R.x;
    const ry = R.y;
    const rz = R.z;

    // 1. Primary Glacial Ice-Cyan Studio Softbox (tight sharp-edged overhead-left window, like image 3)
    const cyanBoxX = smoothstep(float(0.68), float(0.28), abs(rx.add(0.22)));
    const cyanBoxY = smoothstep(float(0.52), float(0.18), abs(ry.sub(0.52)));
    const cyanWindow = cyanBoxX.mul(cyanBoxY).mul(smoothstep(float(-0.4), float(0.3), rz.add(0.25)));
    const cyanGrad = mix(vec3(0.06, 0.44, 0.68), vec3(0.55, 1.18, 1.38), smoothstep(float(0.15), float(0.75), ry));
    col.addAssign(cyanGrad.mul(cyanWindow.mul(1.15)));

    // 2. Razor-Sharp Arctic Specular Strip-Light (piercing white-cyan photographic tube reflection)
    const cyanTube = exp(pow(ry.sub(0.56).add(rx.mul(0.28)), float(2.0)).mul(-140.0))
      .mul(smoothstep(float(-0.55), float(0.45), rx.negate().add(0.35)));
    col.addAssign(vec3(1.9, 2.55, 2.9).mul(cyanTube));

    // 3. Molten Rose-Copper & Champagne Studio Softbox (rich warm lower-right cavity reflection, images 1-3!)
    const copBoxX = smoothstep(float(0.62), float(0.18), abs(rx.sub(0.54)));
    const copBoxY = smoothstep(float(0.54), float(0.16), abs(ry.add(0.26)));
    const copperWindow = copBoxX.mul(copBoxY);
    const copperGrad = mix(vec3(0.72, 0.2, 0.08), vec3(1.65, 0.88, 0.48), smoothstep(float(0.25), float(0.85), rx));
    col.addAssign(copperGrad.mul(copperWindow.mul(1.25)));

    // 4. Piercing Champagne-Gold Specular Filament inside the warm reflection band
    const warmTube = exp(pow(rx.sub(0.58).add(ry.mul(0.42)), float(2.0)).mul(-120.0))
      .mul(smoothstep(float(0.25), float(-0.45), ry));
    col.addAssign(vec3(2.8, 1.55, 0.82).mul(warmTube));

    // 5. Crisp Liquid Horizon Reflection Ribbon (signature S-curve chrome stripe across organic folds)
    const horizonWave = ry.add(0.06).add(sin(rx.mul(3.4).add(rz.mul(2.1))).mul(0.11));
    const horizonLine = exp(pow(horizonWave, float(2.0)).mul(-180.0));
    const horizonTint = mix(vec3(0.32, 0.95, 1.25), vec3(1.55, 0.82, 0.48), smoothstep(float(-0.2), float(0.45), rx));
    col.addAssign(horizonTint.mul(horizonLine.mul(1.05)));

    // 6. Subtle Deep Smoked-Amethyst Back-Bounce (only in far-left negative grazing reflections)
    const violetBounce = smoothstep(float(0.52), float(0.88), rx.negate().mul(0.85).sub(ry.mul(0.45)));
    col.addAssign(vec3(0.26, 0.14, 0.46).mul(violetBounce.mul(0.55)));

    // 7. Bold Studio Negative-Fill Black Flag Stripes (carves ultra-sharp jet-black chrome contrast!)
    const darkFlag1 = smoothstep(float(0.08), float(0.28), abs(ry.add(0.18).sub(rx.mul(0.38))));
    const darkFlag2 = smoothstep(float(0.06), float(0.22), abs(rx.add(0.18).add(ry.mul(0.55))));
    col.mulAssign(mix(float(0.04), float(1.0), darkFlag1.mul(darkFlag2)));

    // 8. Concave Cavity Ambient Occlusion (deepens folded mercury troughs into liquid obsidian ink!)
    col.mulAssign(mix(float(0.38), float(1.12), cavityAO));

    // 9. Crisp Grazing Chrome Fresnel Rim (razor-thin metallic edge glow against dark obsidian stage)
    const rimHue = mix(vec3(0.28, 0.82, 1.12), vec3(1.38, 0.72, 0.42), smoothstep(float(-0.15), float(0.45), Nf.x));
    col.addAssign(rimHue.mul(fresnel.mul(0.88)));

    // Click-pulse liquid-metal flash
    col.mulAssign(float(1.0).add(shared.uPulse.mul(0.38)));

    return col;
  });

  // Primary ultra-high-resolution liquid-mercury fluid mass (~150k triangles desktop, ~45k mobile)
  const coreGeo = new THREE.IcosahedronGeometry(1.42, isMobile ? 46 : 82);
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
    // Derive cavity AO directly from radial displacement height (hollows dark, convex chrome ridges bright!)
    const cavityAO = smoothstep(float(1.02), float(1.88), length(d0));
    return vec4(evaluateStudioChrome(worldN, cavityAO), 1.0);
  })();

  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  root.add(coreMesh);
  disposables.push(coreGeo, coreMat);

  // 7 orbiting zero-G liquid-mercury satellite beads detached in the fluid wake
  const dropGeo = new THREE.IcosahedronGeometry(1.0, isMobile ? 16 : 24);
  const dropMat = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  dropMat.colorNode = Fn(() => vec4(evaluateStudioChrome(normalWorld.normalize(), float(0.85)), 1.0))();
  disposables.push(dropGeo, dropMat);

  const dropSpecs: ReadonlyArray<{ pos: [number, number, number]; scale: [number, number, number] }> = [
    { pos: [-1.88, 0.86, 0.35], scale: [0.15, 0.12, 0.13] },
    { pos: [1.96, 0.62, -0.25], scale: [0.2, 0.16, 0.18] },
    { pos: [1.65, -0.98, 0.48], scale: [0.13, 0.11, 0.12] },
    { pos: [-1.54, -0.94, -0.32], scale: [0.16, 0.13, 0.15] },
    { pos: [0.46, 1.52, 0.38], scale: [0.1, 0.085, 0.095] },
    { pos: [-0.9, 1.36, -0.45], scale: [0.12, 0.1, 0.11] },
    { pos: [2.2, -0.18, 0.15], scale: [0.085, 0.075, 0.08] },
  ];
  dropSpecs.forEach((d) => {
    const m = new THREE.Mesh(dropGeo, dropMat);
    m.position.set(d.pos[0], d.pos[1], d.pos[2]);
    m.scale.set(d.scale[0], d.scale[1], d.scale[2]);
    root.add(m);
  });

  // 1,600 whisper-fine distant caustic micro-sparks framing the velvet dark stage (never crowding the chrome!)
  const count = isMobile ? 800 : 1600;
  const rng = makeRng(606);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const scl = new Float32Array(count * 2);
  const opa = new Float32Array(count);
  const phs = new Float32Array(count);

  const cIce = new THREE.Color('#64dcff');
  const cChrome = new THREE.Color('#c8dce8');
  const cCopper = new THREE.Color('#ff884c');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = 2.15 + Math.pow(rng(), 0.78) * 1.25;

    const x = Math.sin(phi) * Math.cos(theta) * r * 1.24;
    const y = Math.cos(phi) * r * 0.88;
    const z = Math.sin(phi) * Math.sin(theta) * r * 0.85;

    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;

    if (x < 0 && y > -0.1) {
      tmp.copy(cIce).lerp(cChrome, rng() * 0.45);
    } else {
      tmp.copy(cCopper).lerp(cChrome, rng() * 0.45);
    }

    const isGlint = rng() > 0.88;
    if (isGlint) tmp.multiplyScalar(1.25);
    const s = isGlint ? 0.01 + rng() * 0.008 : 0.005 + rng() * 0.004;
    scl[i * 2] = s;
    scl[i * 2 + 1] = s;
    opa[i] = isGlint ? 0.36 : 0.08 + rng() * 0.1;

    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
    phs[i] = theta * 2.0 + phi;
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
    curlAmp: 0.08,
    wakeAmp: 0.48,
    bokehGain: 1.9,
    sharpness: 7.2,
  });
  root.add(splats.mesh);
  disposables.push(splats);

  return { root, elementCount: 150000, disposables };
}

export function createLivingWorlds(
  isMobile: boolean,
  initialChapter = 0
): LivingWorldsHandle {
  const group = new THREE.Group();

  const shared: SharedUniforms = {
    uTime: uniform(0),
    uPointer: uniform(new THREE.Vector3(0, 0, 0)),
    uPointerVel: uniform(new THREE.Vector3(0, 0, 0)),
    uPulse: uniform(0),
    uRipplePos: uniform(new THREE.Vector3(0, 0, 0)),
    uRippleAge: uniform(10.0),
    uCamRight: uniform(new THREE.Vector3(1, 0, 0)),
    uCamUp: uniform(new THREE.Vector3(0, 1, 0)),
    uFocusZ: uniform(0),
  };

  const worlds = [
    buildWorld01NebulaBloom(shared, isMobile),
    buildWorld02OriginTerrain(shared, isMobile),
    buildWorld04ChromaticEcho(shared, isMobile),
    buildWorld02SilkWave(shared, isMobile),
    buildWorld03FibrousRidge(shared, isMobile),
    buildWorld06LiquidMercury(shared, isMobile),
  ];

  const worldCount = worlds.length;
  const startIdx = ((initialChapter % worldCount) + worldCount) % worldCount;
  const scales = worlds.map((_, idx) => (idx === startIdx ? 1 : 0));
  let activeChapter = startIdx;
  let pulseEnergy = 0;

  worlds.forEach((w, idx) => {
    w.root.scale.setScalar(idx === startIdx ? 1 : 0.001);
    w.root.visible = idx === startIdx;
    group.add(w.root);
  });

  // Optional custom dropped photo/sketch or `.splat` 3DGS capture layer
  let customLayer: ReturnType<typeof createOpticalSplatLayer> | null = null;
  let customCount = 0;

  const setChapter = (index: number) => {
    activeChapter = ((index % worldCount) + worldCount) % worldCount;
    pulseEnergy = Math.min(1, pulseEnergy + 0.38);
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
      w.root.visible = false;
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

  /**
   * Transform any dropped photo or hand-drawn sketch into a live interactive WebGPU 3DGS sculpture:
   * - Automatically detects light-paper sketches vs photographs via border luminance.
   * - Extracts ink strokes (for sketches) or luminance + Sobel edge relief (for photos) into 3D depth.
   * - Renders as an optical bokeh Gaussian splat cloud with curl turbulence, pointer wake, and click-pulse.
   */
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
          const nz = (ink * 1.05 + edge * 0.55 - 0.35) + (rng() - 0.5) * 0.09;

          tmpPos[n * 3] = nx;
          tmpPos[n * 3 + 1] = ny;
          tmpPos[n * 3 + 2] = nz;

          if (sat > 0.22) {
            cTmp.setRGB(r, g, b).convertSRGBToLinear().multiplyScalar(1.35);
          } else {
            // Luminous blueprint-silver + cyan/chartreuse holographic sketch ink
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

          // True sRGB-to-linear pixel color with subtle studio vibrance boost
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
      w.root.visible = idx === activeChapter;
    });
  };

  const update = (
    time: number,
    dt: number,
    camera: THREE.Camera,
    pointerWorld: THREE.Vector3,
    pointerVel: THREE.Vector3,
    pointerNdc: THREE.Vector2
  ) => {
    camera.updateMatrixWorld();
    const m = camera.matrixWorld.elements;
    shared.uCamRight.value.set(m[0], m[1], m[2]).normalize();
    shared.uCamUp.value.set(m[4], m[5], m[6]).normalize();

    pulseEnergy *= Math.exp(-dt * 2.2);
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
      const target = i === activeChapter ? 1.0 : 0.0;
      scales[i] += (target - scales[i]) * ease;
      const s = scales[i];

      if (s < 0.006 && i !== activeChapter) {
        w.root.visible = false;
        continue;
      }

      w.root.visible = true;
      w.root.scale.setScalar(Math.max(0.001, s));

      // Signature living motion tailored to each world's personality
      if (i === 0) {
        w.root.rotation.y = time * 0.1 + pointerNdc.x * 0.38;
        w.root.rotation.x = Math.sin(time * 0.32) * 0.18 + pointerNdc.y * 0.25;
      } else if (i === 1) {
        // Submerged Fluid Bloom: keep the full-width water horizon crisp and level across the viewport
        w.root.rotation.set(
          0.03 + pointerNdc.y * 0.035,
          pointerNdc.x * 0.045,
          0.0
        );
      } else if (i === 2) {
        // Lab — Chromatic Echo Matrix
        w.root.rotation.set(
          0.12 + pointerNdc.y * 0.24,
          -0.22 + time * 0.16 + pointerNdc.x * 0.42,
          0.06
        );
      } else if (i === 3) {
        // Ventures — Stippled Silk-Wave
        w.root.rotation.set(
          0.38 + pointerNdc.y * 0.16,
          -0.32 + time * 0.05 + pointerNdc.x * 0.24,
          -0.22
        );
      } else if (i === 4) {
        // Fragments — Fibrous Glacial Ridge
        w.root.rotation.set(
          0.26 + Math.sin(time * 0.28) * 0.08 + pointerNdc.y * 0.18,
          -0.16 + Math.sin(time * 0.22) * 0.16 + pointerNdc.x * 0.28,
          0.05
        );
      } else {
        // Liquid Mercury Fold: hypnotic zero-gravity floating chrome inertia
        w.root.rotation.set(
          0.16 + Math.sin(time * 0.34) * 0.14 + pointerNdc.y * 0.28,
          time * 0.14 + pointerNdc.x * 0.42,
          Math.cos(time * 0.24) * 0.08
        );
      }
    }
  };

  const dispose = () => {
    worlds.forEach((w) => w.disposables.forEach((d) => d.dispose()));
    if (customLayer) customLayer.dispose();
  };

  return {
    group,
    setChapter,
    getElementCount(idx: number) {
      if (customLayer) return customCount;
      return worlds[((idx % worldCount) + worldCount) % worldCount].elementCount;
    },
    triggerPulse,
    loadCustomSplatBuffer,
    loadImageAs3DGS,
    resetCustomSplat,
    update,
    dispose,
  };
}
