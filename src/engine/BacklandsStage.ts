import * as THREE from 'three/webgpu';
import {
  Fn,
  clamp,
  cos,
  dot,
  exp,
  float,
  mix,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { type WorldBuildProgress, yieldToPaint } from './asyncBuild';
import { type BioSculptureSoundHooks } from './BioSculptureWorld';
import { createLivingWorlds, type LivingWorldsHandle } from './LivingWorlds';
import { createBacklandsPostPipeline, type PostPipelineHandle } from './tslCore';

export interface StageTelemetry {
  backend: 'webgpu' | 'webgl2' | 'fallback';
  fps: number;
  splatCount: number;
  customSplatName: string | null;
  worldReady: boolean;
  buildProgress: WorldBuildProgress;
}

export interface BacklandsStageController {
  setChapter: (index: number) => void;
  notifyTextReady: () => void;
  setInspectMode: (inspect: boolean) => void;
  setOpticsEnabled: (enabled: boolean) => void;
  setRigMode: (overclock: boolean) => void;
  triggerPulse: () => void;
  loadSplatFile: (file: File) => Promise<number>;
  loadImageFile: (file: File) => Promise<number>;
  resetSplat: () => void;
  dispose: () => void;
}

interface SpaceVisualPreset {
  gradDeep: THREE.Color;
  gradMid: THREE.Color;
  gradAura: THREE.Color;
  gradRim: THREE.Color;
  cursorGlow: THREE.Color;
  key: THREE.Color;
  rim: THREE.Color;
  bio: THREE.Color;
  bloom: number;
  aberration: number;
  grain: number;
  cam: { x: number; y: number; z: number; lookX: number; lookY: number };
}

const SPACE_PRESETS: ReadonlyArray<SpaceVisualPreset> = [
  {
    // 01 Identity — Cobalt Obsidian: cool architectural dark-slate studio stage framing cobalt velvet, black obsidian, neon lime & holographic cellophane
    gradDeep: new THREE.Color('#06080c'),
    gradMid: new THREE.Color('#171c26'),
    gradAura: new THREE.Color('#18243c'),
    gradRim: new THREE.Color('#1a2814'),
    cursorGlow: new THREE.Color('#6aa8ff'),
    key: new THREE.Color('#f7faff'),
    rim: new THREE.Color('#5a98ff'),
    bio: new THREE.Color('#aaf714'),
    bloom: 0.26,
    aberration: 0.007,
    grain: 0.016,
    cam: { x: -1.96, y: 0.14, z: 8.5, lookX: -1.56, lookY: 0.06 },
  },
  {
    // 02 Origin — Abyssal Jellyfish: pitch-black above water -> deep luminous abyssal aqua-indigo below
    gradDeep: new THREE.Color('#010305'),
    gradMid: new THREE.Color('#06151c'),
    gradAura: new THREE.Color('#0d2b36'),
    gradRim: new THREE.Color('#0a1f2c'),
    cursorGlow: new THREE.Color('#86e2f2'),
    key: new THREE.Color('#f4fbff'),
    rim: new THREE.Color('#84e8fa'),
    bio: new THREE.Color('#cceeff'),
    bloom: 0.3,
    aberration: 0.007,
    grain: 0.016,
    cam: { x: -2.05, y: 0.04, z: 8.25, lookX: -1.72, lookY: -0.04 },
  },
  {
    // 03 Lab — Chromatic Echo Matrix: carbon obsidian -> smoked teal-slate -> smoldering laser crimson & cyan rim
    gradDeep: new THREE.Color('#060408'),
    gradMid: new THREE.Color('#0a1820'),
    gradAura: new THREE.Color('#380812'),
    gradRim: new THREE.Color('#08303c'),
    cursorGlow: new THREE.Color('#ff3448'),
    key: new THREE.Color('#a4f4ff'),
    rim: new THREE.Color('#ff182e'),
    bio: new THREE.Color('#00e6ff'),
    bloom: 0.44,
    aberration: 0.015,
    grain: 0.024,
    cam: { x: -2.45, y: 0.14, z: 8.7, lookX: -2.02, lookY: -0.02 },
  },
  {
    // 04 Ventures — Symbiotic Flora: moody gallery dark warm-graphite backdrop framing neon moss, pink pearls & rainbow bubbles
    gradDeep: new THREE.Color('#070808'),
    gradMid: new THREE.Color('#191c1b'),
    gradAura: new THREE.Color('#282f22'),
    gradRim: new THREE.Color('#2c1824'),
    cursorGlow: new THREE.Color('#b6ff54'),
    key: new THREE.Color('#fff7ec'),
    rim: new THREE.Color('#ff6ac8'),
    bio: new THREE.Color('#8ef538'),
    bloom: 0.28,
    aberration: 0.007,
    grain: 0.018,
    cam: { x: -2.02, y: 0.04, z: 8.65, lookX: -1.66, lookY: -0.02 },
  },
  {
    // 05 Fragments — Fibrous Glacial Ridge: arctic charcoal-plum -> alpine slate -> glacial cyan & magenta counter-glow
    gradDeep: new THREE.Color('#070610'),
    gradMid: new THREE.Color('#12192e'),
    gradAura: new THREE.Color('#103144'),
    gradRim: new THREE.Color('#330e2c'),
    cursorGlow: new THREE.Color('#78dcff'),
    key: new THREE.Color('#eef7ff'),
    rim: new THREE.Color('#ff2288'),
    bio: new THREE.Color('#78dcff'),
    bloom: 0.34,
    aberration: 0.008,
    grain: 0.022,
    cam: { x: -2.25, y: 0.22, z: 9.4, lookX: -1.85, lookY: -0.02 },
  },
  {
    // 06 Connect — Liquid Mercury Fold: deep obsidian slate -> arctic steel blue -> ice-cyan & molten rose-copper aura
    gradDeep: new THREE.Color('#05070c'),
    gradMid: new THREE.Color('#0e1c2b'),
    gradAura: new THREE.Color('#143042'),
    gradRim: new THREE.Color('#381e18'),
    cursorGlow: new THREE.Color('#7ce8ff'),
    key: new THREE.Color('#dff7ff'),
    rim: new THREE.Color('#ff9a68'),
    bio: new THREE.Color('#7ce8ff'),
    bloom: 0.24,
    aberration: 0.009,
    grain: 0.016,
    cam: { x: -2.18, y: 0.12, z: 8.1, lookX: -1.72, lookY: -0.02 },
  },
];

/**
 * Rich dark studio PMREM environment giving specular surfaces (like World 03's obsidian mirror pool)
 * crisp architectural reflections.
 */
function buildStudioEnvironment(renderer: THREE.WebGPURenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#040706');

  const panelGeo = new THREE.PlaneGeometry(1, 1);

  const overhead = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#e6f4ff').multiplyScalar(2.4),
      side: THREE.DoubleSide,
    })
  );
  overhead.position.set(0.5, 6.5, 1.8);
  overhead.rotation.x = Math.PI / 2;
  overhead.scale.set(7.5, 2.0, 1);
  envScene.add(overhead);

  const magentaRim = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff288a').multiplyScalar(1.9),
      side: THREE.DoubleSide,
    })
  );
  magentaRim.position.set(-6.5, 1.2, -2.5);
  magentaRim.rotation.y = Math.PI / 2.2;
  magentaRim.scale.set(2.4, 5.2, 1);
  envScene.add(magentaRim);

  const glacierSide = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#80dcff').multiplyScalar(2.0),
      side: THREE.DoubleSide,
    })
  );
  glacierSide.position.set(6.8, 1.8, 0.8);
  glacierSide.rotation.y = -Math.PI / 2.2;
  glacierSide.scale.set(2.4, 6.0, 1);
  envScene.add(glacierSide);

  const rt = pmrem.fromScene(envScene, 0.04);
  panelGeo.dispose();
  pmrem.dispose();
  return rt.texture;
}

/**
 * Procedural TSL atmospheric studio gradient stage rendered inside the WebGPU HDR pipeline.
 * Builds a 4-stop theatrical gallery light well PLUS a tcosta-Fragments-inspired volumetric
 * inverse-square cursor torch light that smoothly illuminates the background gradient whenever
 * the pointer moves off the 3DGS sculpture into open space (dimming gently when over the 3D object).
 */
function createDramaticGradientStage(camera: THREE.PerspectiveCamera, initialChapter: number) {
  const initPreset = SPACE_PRESETS[initialChapter] ?? SPACE_PRESETS[0];

  const uDeep = uniform(initPreset.gradDeep.clone());
  const uMid = uniform(initPreset.gradMid.clone());
  const uAura = uniform(initPreset.gradAura.clone());
  const uRim = uniform(initPreset.gradRim.clone());
  const uCursorGlowCol = uniform(initPreset.cursorGlow.clone());
  const uStageCenter = uniform(new THREE.Vector2(0.68, 0.52));
  const uCursorUv = uniform(new THREE.Vector2(0.32, 0.62));
  const uCursorBgIntensity = uniform(0.0);
  const uScreenAspect = uniform(camera.aspect);
  const uWaterSplit = uniform(initialChapter === 1 ? 1.0 : 0.0);
  const uWaterLineY = uniform(0.71);
  const uTime = uniform(0);
  const uPointer = uniform(new THREE.Vector2(0, 0));
  const uBoost = uniform(1.0);

  const mat = new THREE.MeshBasicNodeMaterial({
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  mat.colorNode = Fn(() => {
    const p = uv();
    // Subtle breathing theatrical light-well shift + gentle pointer parallax
    const drift = vec2(
      sin(uTime.mul(0.28)).mul(0.025).add(uPointer.x.mul(0.045)),
      sin(uTime.mul(0.21).add(1.4)).mul(0.02).add(uPointer.y.mul(0.035))
    );

    // 1. Diagonal velvety architectural sweep from deep obsidian lower-left toward luminous upper-right
    const diag = clamp(dot(p, vec2(0.68, 0.56)).sub(0.14), float(0.0), float(1.0));
    const baseGrad = mix(uDeep, uMid, smoothstep(float(0.05), float(0.95), diag));

    // 2. Primary dramatic gallery spotlight aura directly behind the living 3DGS sculpture
    const center = uStageCenter.add(drift);
    const dAura = p.sub(center).mul(vec2(1.0, 1.15));
    const auraFalloff = exp(dot(dAura, dAura).mul(-4.4));

    // 3. Secondary opposing counter-rim atmospheric bloom along far horizon/corner
    const rimPos = vec2(float(0.92).sub(drift.x.mul(0.6)), float(0.18).add(drift.y.mul(0.5)));
    const dRim = p.sub(rimPos).mul(vec2(0.85, 1.35));
    const rimFalloff = exp(dot(dRim, dRim).mul(-3.8));

    // 4. Subtle cool-horizon crown lift across the upper stage edge
    const crown = smoothstep(float(0.45), float(1.0), p.y).mul(0.16);

    // 5. tcosta-Fragments-inspired volumetric cursor light (physical light reveal + inverse-square scatter!)
    // Aspect-corrected radial distance from cursor in stage UV space
    const dCursor = p.sub(uCursorUv).mul(vec2(uScreenAspect, float(1.0)));
    const dist2 = dot(dCursor, dCursor);
    // Physical inverse-square luminous scatter + incandescent filament core + wide velvety volumetric penumbra
    const invSqScatter = float(1.0).div(float(1.0).add(dist2.mul(9.5)));
    const tightCore = exp(dist2.mul(-20.0));
    const wideAtmosphere = exp(dist2.mul(-2.4));

    // Real light illuminates the underlying dark tonal field (multiplicative diffuse lift) + casts a
    // rich, velvety tcosta-style chromatic volumetric glow halo whenever the cursor moves off the 3DGS object
    // (calibrated to keep foreground typography contrast razor-sharp while feeling unmistakably luminous)
    const litBase = baseGrad.mul(float(1.0).add(wideAtmosphere.mul(1.35).mul(uCursorBgIntensity)));
    const cursorGlow = uCursorGlowCol
      .mul(invSqScatter.mul(0.28).add(wideAtmosphere.mul(0.2)))
      .add(mix(uCursorGlowCol, vec4(1.0, 0.96, 0.9, 1.0).rgb, float(0.26)).mul(tightCore.mul(0.26)))
      .mul(uCursorBgIntensity);

    const col = litBase
      .add(uAura.mul(auraFalloff.mul(1.18)))
      .add(uRim.mul(rimFalloff.mul(0.92)))
      .add(uMid.mul(crown))
      .add(cursorGlow)
      .mul(uBoost);

    // Subtle deep floor anchor keeps bottom dock & lower-left typography rich and grounded
    const floorAnchor = smoothstep(float(0.0), float(0.18), p.y);
    const stageCol = mix(uDeep.mul(0.85), col, mix(float(0.65), float(1.0), floorAnchor));

    // Origin split-horizon underwater backdrop: pitch-black stillness above the undulating full-width
    // refractive waterline meniscus, with shifting caustic dispersion & liquid specular bands below!
    const waveY = uWaterLineY
      .add(sin(p.x.mul(7.2).add(uTime.mul(1.05))).mul(0.009))
      .add(sin(p.x.mul(15.5).sub(uTime.mul(1.55))).mul(0.0042))
      .add(cos(p.x.mul(26.0).add(uTime.mul(2.1))).mul(0.0018));
    const aboveWater = smoothstep(waveY.sub(0.011), waveY.add(0.011), p.y);
    const dyW = p.y.sub(waveY);
    const meniscusLine = exp(dyW.mul(dyW).mul(-4600.0));

    // Shifting underwater surface refraction shimmer + subtle chromatic prism sheen right beneath the waves
    const causticShift = sin(p.x.mul(19.0).add(uTime.mul(1.4)).add(sin(p.y.mul(12.0).sub(uTime.mul(0.9))).mul(1.8)))
      .mul(0.5)
      .add(0.5);
    const refractWave = causticShift.mul(causticShift).mul(exp(dyW.mul(dyW).mul(-68.0)));
    const prismPhase = p.x.mul(9.5).add(uTime.mul(0.85)).add(causticShift.mul(2.4));
    const surfPrism = vec3(
      cos(prismPhase).mul(0.5).add(0.5),
      cos(prismPhase.add(2.094)).mul(0.5).add(0.5),
      cos(prismPhase.add(4.188)).mul(0.5).add(0.5)
    );
    const refractTint = mix(vec3(0.56, 0.9, 0.98), surfPrism, float(0.28));

    const belowWaterTint = stageCol
      .add(vec3(0.14, 0.4, 0.46).mul(exp(dyW.mul(dyW).mul(-85.0)).mul(0.46)))
      .add(refractTint.mul(refractWave.mul(0.28)));
    const skyBlack = vec3(0.003, 0.004, 0.006).add(cursorGlow.mul(0.3));
    const meniscusCol = mix(vec3(0.84, 0.97, 1.0), surfPrism, float(0.22));
    const splitCol = mix(belowWaterTint, skyBlack, aboveWater).add(meniscusCol.mul(meniscusLine.mul(0.54)));

    const finalCol = mix(stageCol, splitCol, uWaterSplit);

    return vec4(finalCol, 1.0);
  })();

  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, mat);
  const depthZ = 42;
  mesh.position.set(0, 0, -depthZ);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  camera.add(mesh);

  const fitToCamera = () => {
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const h = 2 * depthZ * Math.tan(vFovRad * 0.5);
    const w = h * camera.aspect;
    mesh.scale.set(w * 1.03, h * 1.03, 1);
    uScreenAspect.value = camera.aspect;
  };
  fitToCamera();

  const targetCenter = new THREE.Vector2(0.68, 0.52);
  const targetCursorUv = new THREE.Vector2(0.32, 0.62);

  const update = (
    dt: number,
    elapsed: number,
    preset: SpaceVisualPreset,
    chapterIndex: number,
    pointerSmooth: THREE.Vector2,
    pointerActive: boolean,
    cursorLightGate: number,
    isMobile: boolean,
    inspectMode: boolean
  ) => {
    const ease = 1 - Math.exp(-dt * 3.0);
    uDeep.value.lerp(preset.gradDeep, ease);
    uMid.value.lerp(preset.gradMid, ease);
    uAura.value.lerp(preset.gradAura, ease);
    uRim.value.lerp(preset.gradRim, ease);
    uCursorGlowCol.value.lerp(preset.cursorGlow, ease);

    const targetWaterSplit = chapterIndex === 1 ? 1.0 : 0.0;
    uWaterSplit.value += (targetWaterSplit - uWaterSplit.value) * ease;
    const targetWaterLineY = isMobile && !inspectMode ? 0.87 : inspectMode ? 0.74 : 0.785;
    uWaterLineY.value += (targetWaterLineY - uWaterLineY.value) * ease;

    targetCenter.set(
      inspectMode ? 0.5 : isMobile ? 0.5 : 0.69,
      inspectMode ? 0.5 : isMobile ? 0.74 : 0.51
    );
    uStageCenter.value.lerp(targetCenter, ease);

    // Smooth cursor UV in [0..1]
    targetCursorUv.set(pointerSmooth.x * 0.5 + 0.5, pointerSmooth.y * 0.5 + 0.5);
    const curEase = 1 - Math.exp(-dt * 8.5);
    uCursorUv.value.lerp(targetCursorUv, curEase);

    // Compute aspect-corrected distance from cursor to the 3DGS sculpture's screen-space footprint:
    // Full dramatic tcosta-style background volumetric glow when off the 3DGS object; dims smoothly when over it!
    const dx = (uCursorUv.value.x - uStageCenter.value.x) * camera.aspect;
    const dy = uCursorUv.value.y - uStageCenter.value.y;
    const distToObj = Math.hypot(dx, dy);
    const objRadius = inspectMode ? 0.44 : isMobile ? 0.28 : 0.38;
    const offObjectFactor = Math.max(0, Math.min(1, (distToObj - objRadius * 0.72) / (objRadius * 0.62)));
    const smoothOff = offObjectFactor * offObjectFactor * (3 - 2 * offObjectFactor);
    const targetBgIntensity = pointerActive ? (0.05 + smoothOff * 0.95) * cursorLightGate : 0.0;
    uCursorBgIntensity.value += (targetBgIntensity - uCursorBgIntensity.value) * (1 - Math.exp(-dt * 5.2));

    const targetBoost = inspectMode ? 1.24 : 1.0;
    uBoost.value += (targetBoost - uBoost.value) * ease;

    uTime.value = elapsed;
    uPointer.value.copy(pointerSmooth);
  };

  const dispose = () => {
    camera.remove(mesh);
    geo.dispose();
    mat.dispose();
  };

  return { fitToCamera, update, dispose };
}

export async function createBacklandsStage(options: {
  container: HTMLElement;
  initialChapter: number;
  onTelemetry?: (t: StageTelemetry) => void;
  onStagePulse?: (chapterIndex: number) => void;
  bioSoundHooks?: BioSculptureSoundHooks;
}): Promise<BacklandsStageController> {
  const { container, initialChapter, onTelemetry, onStagePulse, bioSoundHooks } = options;

  const params = new URLSearchParams(window.location.search);
  const forceWebGL = params.has('webgl');
  const forceProxy = params.has('previewProxy');

  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL,
  });

  await renderer.init();

  const isStackedViewport = (w: number, h: number) => w < 740 || w / Math.max(1, h) < 1.12;
  const initW = container.clientWidth || window.innerWidth;
  const initH = Math.max(1, container.clientHeight || window.innerHeight);
  const initIsMobile = isStackedViewport(initW, initH);

  // Ghost mode is site-wide default (1.0x mobile / 1.15x desktop DPR, zero bloom overhead) for silky 60fps;
  // Overclock (up to 2.0x Retina DPR + HDR Bloom + 100% density) is toggleable globally from the header!
  const initDprCap = initIsMobile ? 1.0 : 1.15;
  const maxDpr = Math.min(window.devicePixelRatio || 1, initDprCap);
  renderer.setPixelRatio(maxDpr);
  renderer.setSize(initW, initH);

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050806');
  const envTex = buildStudioEnvironment(renderer);
  scene.environment = envTex;
  scene.environmentIntensity = 0.95;

  const camera = new THREE.PerspectiveCamera(
    36,
    (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight),
    0.1,
    100
  );
  scene.add(camera);

  const initPreset = SPACE_PRESETS[initialChapter] ?? SPACE_PRESETS[0];
  camera.position.set(
    initIsMobile ? 0 : initPreset.cam.x,
    initIsMobile ? -2.35 : initPreset.cam.y,
    initIsMobile ? 10.6 : initPreset.cam.z
  );

  // Camera-locked procedural TSL dramatic gradient stage unified inside HDR post-processing
  const gradientStage = createDramaticGradientStage(camera, initialChapter);

  // Per-space dynamic lighting tuned for sculpted physical layers (World 03 fibers & obsidian pool)
  const keyLight = new THREE.DirectionalLight(initPreset.key, 2.8);
  keyLight.position.set(4.5, 6.2, 5.2);
  scene.add(keyLight);

  const rimLight = new THREE.SpotLight(initPreset.rim, 18, 24, Math.PI * 0.45, 0.7, 1.3);
  rimLight.position.set(-5.2, 2.8, -3.5);
  scene.add(rimLight);

  const bioBounce = new THREE.PointLight(initPreset.bio, 7.2, 16, 1.5);
  bioBounce.position.set(0.6, -2.4, 2.6);
  scene.add(bioBounce);

  const fillLight = new THREE.DirectionalLight('#a6c0d0', 0.95);
  fillLight.position.set(-4.0, -0.8, 4.8);
  scene.add(fillLight);

  // Floating tcosta-style cursor point light casting gentle grazing illumination onto sculpted 3D surfaces
  const cursorPointLight = new THREE.PointLight(initPreset.cursorGlow, 0, 14, 1.7);
  cursorPointLight.position.set(-2.5, 1.2, 3.8);
  scene.add(cursorPointLight);

  const stageGroup = new THREE.Group();
  if (initIsMobile) {
    stageGroup.scale.setScalar(0.56);
  }
  scene.add(stageGroup);

  const isWebGPU = Boolean(
    (renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend
  );
  const backend: StageTelemetry['backend'] = isWebGPU ? 'webgpu' : 'webgl2';

  // Six distinct GPU-simulated 3DGS + TSL worlds (including Ventures' interactive Symbiotic Flora sculpture!)
  const livingWorlds: LivingWorldsHandle = createLivingWorlds(
    initIsMobile,
    initialChapter,
    isWebGPU,
    bioSoundHooks
  );
  stageGroup.add(livingWorlds.group);

  // Unified HDR WebGPU Post-Processing Pipeline (selective Bloom + Chromatic Aberration + ACES + Vignette + Grain)
  const post: PostPipelineHandle = createBacklandsPostPipeline(renderer, scene, camera);
  post.setSpaceParams(initPreset.bloom, initPreset.aberration, initPreset.grain);

  let customSplatName: string | null = null;
  let currentChapter = initialChapter;
  let inspectMode = false;
  let opticsEnabled = true;
  let overclockRig = false; // Ghost default site-wide!
  let textReadyForChapter = false;
  let cursorLightReady = false;
  let cursorLightGate = 0.0;
  let disposed = false;
  let worldReady = false;
  let warmupFramesRemaining = 0;
  let pendingBuildTimer: number | null = null;
  let buildGen = 0;
  let curBuildProgress: WorldBuildProgress = {
    percent: 4,
    current: 0,
    total: 100,
    phase: 'boot',
  };

  let frames = 0;
  let fpsTimer = 0;
  let currentFps = 60;
  let adaptiveDprScale = 1.0;
  let lowFpsStreak = 0;
  let highFpsStreak = 0;

  const emitTelemetry = (countOverride?: number) => {
    onTelemetry?.({
      backend,
      fps: currentFps,
      splatCount: countOverride ?? livingWorlds.getElementCount(currentChapter),
      customSplatName,
      worldReady,
      buildProgress: curBuildProgress,
    });
  };

  const computeTargetDpr = (w: number, h: number) => {
    const base = window.devicePixelRatio || 1;
    const stacked = isStackedViewport(w, h);
    const cap = overclockRig ? (stacked ? 1.5 : 2.0) : stacked ? 1.0 : 1.15;
    return Math.max(0.65, Math.round(Math.min(base, cap) * adaptiveDprScale * 100) / 100);
  };

  const applyRigDpr = () => {
    const targetDpr = computeTargetDpr(lastW, lastH);
    if (Math.abs(targetDpr - lastDpr) >= 0.02) {
      lastDpr = targetDpr;
      renderer.setPixelRatio(targetDpr);
      renderer.setSize(lastW, lastH);
    }
  };

  const startWorldSynthesis = (chapterIdx: number, myGen: number) => {
    if (disposed || myGen !== buildGen || currentChapter !== chapterIdx) return;
    const isCancelled = () => disposed || myGen !== buildGen || currentChapter !== chapterIdx;

    void (async () => {
      const built = await livingWorlds.ensureWorld(
        chapterIdx,
        (prog) => {
          if (isCancelled()) return;
          curBuildProgress = prog;
          emitTelemetry();
        },
        isCancelled
      );
      if (!built || isCancelled()) return;

      // Precompile WebGPU/WGSL pipelines asynchronously while the wireframe keeps spinning smoothly!
      const totalElems = livingWorlds.getElementCount(chapterIdx);
      curBuildProgress = {
        percent: 82,
        current: totalElems,
        total: totalElems,
        phase: 'shaders',
      };
      emitTelemetry();
      await yieldToPaint();
      if (isCancelled()) return;

      const worldRoot = livingWorlds.getWorldRoot(chapterIdx);
      if (worldRoot) {
        const prevVis = worldRoot.visible;
        worldRoot.visible = true;
        try {
          const asyncRenderer = renderer as unknown as {
            compileAsync?: (obj: THREE.Object3D, cam: THREE.Camera, targetScene?: THREE.Scene) => Promise<unknown>;
          };
          if (typeof asyncRenderer.compileAsync === 'function') {
            await asyncRenderer.compileAsync(worldRoot, camera, scene);
          }
        } catch {
          // Graceful fallback if compileAsync is unsupported on a given WebGL2 driver
        }
        if (isCancelled()) {
          worldRoot.visible = prevVis;
          return;
        }
      }

      curBuildProgress = {
        percent: 95,
        current: totalElems,
        total: totalElems,
        phase: 'warmup',
      };
      warmupFramesRemaining = 4;
      emitTelemetry();
    })();
  };

  /**
   * Strict staged load order (prevents text/UI freeze!):
   *   1. Text pixel-assembly + Wireframe + Live counter finish uncontested
   *   2. Cursor lighting smoothly wakes up (120ms lead-in)
   *   3. 3DGS / WebGPU world synthesizes cooperatively in Ghost mode -> compileAsync -> reveal
   */
  const scheduleEnsureChapter = (chapterIdx: number, waitForText: boolean) => {
    buildGen++;
    const myGen = buildGen;
    if (pendingBuildTimer !== null) {
      window.clearTimeout(pendingBuildTimer);
      pendingBuildTimer = null;
    }
    if (forceProxy) {
      worldReady = false;
      cursorLightReady = true;
      curBuildProgress = { percent: 38, current: 14200, total: 38000, phase: 'geometry' };
      emitTelemetry();
      return;
    }
    if (customSplatName !== null || livingWorlds.isWorldBuilt(chapterIdx)) {
      worldReady = true;
      warmupFramesRemaining = 0;
      cursorLightReady = true;
      curBuildProgress = {
        percent: 100,
        current: livingWorlds.getElementCount(chapterIdx),
        total: livingWorlds.getElementCount(chapterIdx),
        phase: 'ready',
      };
      emitTelemetry();
      return;
    }

    worldReady = false;
    warmupFramesRemaining = 0;
    textReadyForChapter = !waitForText || inspectMode;
    cursorLightReady = textReadyForChapter;
    curBuildProgress = { percent: 6, current: 0, total: 100, phase: 'boot' };
    emitTelemetry();

    if (textReadyForChapter) {
      // Stage 2 -> Stage 3: Cursor lighting activates first, then 3DGS synthesis starts cleanly 120ms later
      pendingBuildTimer = window.setTimeout(() => {
        pendingBuildTimer = null;
        startWorldSynthesis(chapterIdx, myGen);
      }, 120);
    } else {
      // Safety fallback timeout (900ms) in case a hidden/non-animating view never triggers onTransitionComplete
      pendingBuildTimer = window.setTimeout(() => {
        pendingBuildTimer = null;
        if (disposed || myGen !== buildGen || currentChapter !== chapterIdx) return;
        textReadyForChapter = true;
        cursorLightReady = true;
        startWorldSynthesis(chapterIdx, myGen);
      }, 900);
    }
  };

  emitTelemetry();

  const splatUrl = params.get('splat');
  if (splatUrl) {
    fetch(splatUrl)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('Fetch failed'))))
      .then((buf) => {
        const loaded = livingWorlds.loadCustomSplatBuffer(buf, splatUrl);
        customSplatName = splatUrl.split('/').pop() || 'custom.splat';
        emitTelemetry(loaded);
      })
      .catch(() => {
        /* Keep procedural 3DGS silently on URL error */
      });
  }

  const pointerNdc = new THREE.Vector2(0, 0);
  const pointerSmooth = new THREE.Vector2(0, 0);
  const pointerWorld = new THREE.Vector3(0, 0, 0);
  const prevPointerWorld = new THREE.Vector3(0, 0, 0);
  const pointerVel = new THREE.Vector3(0, 0, 0);
  const raycaster = new THREE.Raycaster();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  let dragging = false;
  let draggingInteractable = false;
  let pointerActive = false;

  // Optional deterministic preview param (?cursor=u,v in 0..1 screen UV) overridden on first real pointermove
  const cursorParam = params.get('cursor');
  if (cursorParam) {
    const [cu, cv] = cursorParam.split(',').map(Number);
    if (Number.isFinite(cu) && Number.isFinite(cv)) {
      pointerActive = true;
      pointerNdc.set(cu * 2 - 1, cv * 2 - 1);
      pointerSmooth.copy(pointerNdc);
    }
  }
  let downX = 0;
  let downY = 0;
  let lastDragX = 0;
  let lastDragY = 0;
  let orbitYawTarget = 0;
  let orbitPitchTarget = 0;
  let orbitYaw = 0;
  let orbitPitch = 0;

  let rectLeft = 0;
  let rectTop = 0;
  let rectW = Math.max(1, initW);
  let rectH = Math.max(1, initH);
  const syncContainerRect = () => {
    const r = container.getBoundingClientRect();
    rectLeft = r.left;
    rectTop = r.top;
    rectW = Math.max(1, r.width || window.innerWidth);
    rectH = Math.max(1, r.height || window.innerHeight);
  };
  syncContainerRect();

  const onPointerMove = (e: PointerEvent) => {
    pointerActive = true;
    const nx = ((e.clientX - rectLeft) / rectW) * 2 - 1;
    const ny = -((e.clientY - rectTop) / rectH) * 2 + 1;
    pointerNdc.set(nx, ny);

    if (dragging && !draggingInteractable) {
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      orbitYawTarget += dx * 0.0065;
      orbitPitchTarget = Math.max(-0.68, Math.min(0.68, orbitPitchTarget + dy * 0.005));
    }
  };

  const onPointerLeave = () => {
    pointerActive = false;
  };

  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a, input, [data-ui-interactive="true"]')) return;
    const nx = ((e.clientX - rectLeft) / rectW) * 2 - 1;
    const ny = -((e.clientY - rectTop) / rectH) * 2 + 1;
    pointerNdc.set(nx, ny);
    pointerActive = true;
    raycaster.setFromCamera(pointerNdc, camera);

    // Check if the user grabbed a stretchable translucent bubble directly (stretches instead of orbiting!)
    if (livingWorlds.tryGrabInteractable(raycaster.ray)) {
      draggingInteractable = true;
      dragging = true;
      downX = e.clientX;
      downY = e.clientY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      return;
    }

    draggingInteractable = false;
    dragging = true;
    downX = e.clientX;
    downY = e.clientY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (draggingInteractable) {
      livingWorlds.releaseInteractable();
    }
    if (dragging) {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved < 8) {
        // Compute exact 3D click/touch world point for fluid ripples, bubble eruptions, & bio-sculpture pops
        const nx = ((e.clientX - rectLeft) / rectW) * 2 - 1;
        const ny = -((e.clientY - rectTop) / rectH) * 2 + 1;
        pointerNdc.set(nx, ny);
        raycaster.setFromCamera(pointerNdc, camera);
        raycaster.ray.intersectPlane(dragPlane, pointerWorld);
        livingWorlds.triggerPulse(pointerWorld);
        livingWorlds.triggerClickRay(raycaster.ray);
        onStagePulse?.(currentChapter);
      }
    }
    draggingInteractable = false;
    dragging = false;
  };

  const onPointerCancel = () => {
    if (draggingInteractable) {
      livingWorlds.releaseInteractable();
    }
    draggingInteractable = false;
    dragging = false;
    pointerActive = false;
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerCancel, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave, { passive: true });

  let lastW = initW;
  let lastH = initH;
  let lastDpr = maxDpr;
  const onResize = () => {
    syncContainerRect();
    const w = Math.max(1, Math.round(rectW));
    const h = Math.max(1, Math.round(rectH));
    const dpr = computeTargetDpr(w, h);
    if (w === lastW && h === lastH && Math.abs(dpr - lastDpr) < 0.02) return;
    lastW = w;
    lastH = h;
    lastDpr = dpr;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    gradientStage.fitToCamera();
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  resizeObserver?.observe(container);

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lookTarget = new THREE.Vector3(
    initIsMobile ? 0 : initPreset.cam.lookX,
    initIsMobile ? -2.15 : initPreset.cam.lookY,
    0
  );

  let curBloom = initPreset.bloom;
  let curAberration = initPreset.aberration;
  let curGrain = initPreset.grain;

  let lastMs = performance.now();
  let elapsed = 0;
  let rafId = 0;
  let paused = document.hidden;

  const animate = (nowMs: number) => {
    if (disposed || paused) return;
    rafId = window.requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
    lastMs = nowMs;
    elapsed += prefersReduced ? dt * 0.15 : dt;

    frames++;
    fpsTimer += dt;
    if (fpsTimer >= 0.75) {
      currentFps = Math.round(frames / fpsTimer);
      frames = 0;
      fpsTimer = 0;

      // Silent adaptive FPS governor: if sustained FPS dips below 38 on any device, smoothly step DPR down
      if (worldReady && warmupFramesRemaining === 0) {
        if (currentFps < 38) {
          lowFpsStreak++;
          highFpsStreak = 0;
          if (lowFpsStreak >= 2 && adaptiveDprScale > 0.68) {
            adaptiveDprScale = adaptiveDprScale > 0.85 ? 0.82 : 0.68;
            lowFpsStreak = 0;
            applyRigDpr();
          }
        } else if (currentFps >= 55) {
          highFpsStreak++;
          lowFpsStreak = 0;
          if (highFpsStreak >= 4 && adaptiveDprScale < 1.0) {
            adaptiveDprScale = adaptiveDprScale < 0.8 ? 0.82 : 1.0;
            highFpsStreak = 0;
            applyRigDpr();
          }
        } else {
          lowFpsStreak = 0;
          highFpsStreak = 0;
        }
      }
    }

    const ease = 1 - Math.exp(-dt * 5.0);
    pointerSmooth.x += (pointerNdc.x - pointerSmooth.x) * ease;
    pointerSmooth.y += (pointerNdc.y - pointerSmooth.y) * ease;

    const vpW = lastW;
    const vpH = Math.max(1, lastH);
    const isMobile = isStackedViewport(vpW, vpH);
    const isCompactLandscape = !isMobile && (vpW < 1100 || vpH < 680);
    const preset = SPACE_PRESETS[currentChapter] ?? SPACE_PRESETS[0];
    const lightEase = 1 - Math.exp(-dt * 3.4);
    keyLight.color.lerp(preset.key, lightEase);
    rimLight.color.lerp(preset.rim, lightEase);
    bioBounce.color.lerp(preset.bio, lightEase);

    curBloom += (preset.bloom - curBloom) * lightEase;
    curAberration += (preset.aberration - curAberration) * lightEase;
    curGrain += (preset.grain - curGrain) * lightEase;
    post.setSpaceParams(curBloom, curAberration, curGrain);

    // Tri-path render pipeline:
    //  - Ghost: Direct single-pass ACES render (zero HDR bloom or DoF overhead!)
    //  - Overclock: Full selective HDR Bloom + Chromatic Aberration + Film Grain
    //  - Overclock + Inspect Optics: Full 80-sample Vogel-disc Macro Bokeh DoF + HDR Bloom
    post.setPostEnabled(overclockRig);
    const useOptics = overclockRig && inspectMode && opticsEnabled;
    const focusDist = Math.max(2.0, camera.position.length() - 0.55);
    const bokehScale = overclockRig ? 3.2 : 2.2;
    post.setOpticsParams(useOptics, focusDist, 2.75, bokehScale);
    post.stepFrame();

    // Stage 2 gate: cursor lighting smoothly illuminates once Stage 1 text has crisply landed!
    const targetCursorGate = cursorLightReady ? 1.0 : 0.0;
    cursorLightGate += (targetCursorGate - cursorLightGate) * (1 - Math.exp(-dt * 6.0));

    gradientStage.update(
      dt,
      elapsed,
      preset,
      currentChapter,
      pointerSmooth,
      pointerActive,
      cursorLightGate,
      isMobile,
      inspectMode
    );
    cursorPointLight.color.lerp(preset.cursorGlow, lightEase);
    cursorPointLight.position.set(pointerWorld.x, pointerWorld.y, 3.6);
    const targetLightIntensity = pointerActive ? 6.5 * cursorLightGate : 0.0;
    cursorPointLight.intensity += (targetLightIntensity - cursorPointLight.intensity) * (1 - Math.exp(-dt * 4.5));

    if (!dragging && !inspectMode) {
      orbitYawTarget *= Math.exp(-dt * 0.85);
      orbitPitchTarget *= Math.exp(-dt * 0.85);
    }
    orbitYaw += (orbitYawTarget - orbitYaw) * ease;
    orbitPitch += (orbitPitchTarget - orbitPitch) * ease;

    const targetScale = inspectMode
      ? 1.0
      : isMobile
        ? vpW >= 540
          ? 0.66
          : 0.56
        : isCompactLandscape
          ? 0.82
          : 1.0;
    stageGroup.scale.x += (targetScale - stageGroup.scale.x) * ease;
    stageGroup.scale.y += (targetScale - stageGroup.scale.y) * ease;
    stageGroup.scale.z += (targetScale - stageGroup.scale.z) * ease;

    const targetCamX = inspectMode
      ? 0
      : isMobile
        ? vpW >= 540
          ? -0.85
          : 0
        : isCompactLandscape
          ? preset.cam.x * 1.14
          : preset.cam.x;
    const targetCamY = inspectMode ? 0.15 : isMobile ? (vpW >= 540 ? -1.8 : -2.15) : preset.cam.y;
    const targetCamZ = inspectMode ? 6.0 : isMobile ? (vpW >= 540 ? 9.8 : 10.6) : preset.cam.z;

    const camEase = 1 - Math.exp(-dt * 3.2);
    camera.position.x += (targetCamX + pointerSmooth.x * 0.36 - camera.position.x) * camEase;
    camera.position.y += (targetCamY + pointerSmooth.y * 0.24 - camera.position.y) * camEase;
    camera.position.z += (targetCamZ - camera.position.z) * camEase;

    const targetLookX = inspectMode
      ? 0
      : isMobile
        ? vpW >= 540
          ? -0.7
          : 0
        : isCompactLandscape
          ? preset.cam.lookX * 1.14
          : preset.cam.lookX;
    const targetLookY = inspectMode ? 0 : isMobile ? (vpW >= 540 ? -1.65 : -2.0) : preset.cam.lookY;
    lookTarget.x += (targetLookX - lookTarget.x) * camEase;
    lookTarget.y += (targetLookY - lookTarget.y) * camEase;
    camera.lookAt(lookTarget);

    stageGroup.rotation.y = orbitYaw;
    stageGroup.rotation.x = orbitPitch;

    raycaster.setFromCamera(pointerSmooth, camera);
    prevPointerWorld.copy(pointerWorld);
    raycaster.ray.intersectPlane(dragPlane, pointerWorld);
    pointerVel.subVectors(pointerWorld, prevPointerWorld).divideScalar(Math.max(dt, 0.008));

    livingWorlds.update(
      renderer,
      isWebGPU,
      elapsed,
      dt,
      camera,
      pointerWorld,
      pointerVel,
      pointerSmooth,
      raycaster.ray,
      pointerActive,
      draggingInteractable
    );
    post.render();

    if (warmupFramesRemaining > 0) {
      warmupFramesRemaining--;
      const totalElems = livingWorlds.getElementCount(currentChapter);
      if (warmupFramesRemaining > 1) {
        curBuildProgress = {
          percent: Math.min(99, 95 + (4 - warmupFramesRemaining) * 2),
          current: totalElems,
          total: totalElems,
          phase: 'warmup',
        };
        emitTelemetry();
      } else if (warmupFramesRemaining === 1) {
        curBuildProgress = {
          percent: 100,
          current: totalElems,
          total: totalElems,
          phase: 'ready',
        };
        emitTelemetry();
      } else if (warmupFramesRemaining === 0 && !forceProxy && livingWorlds.isWorldBuilt(currentChapter)) {
        curBuildProgress = {
          percent: 100,
          current: totalElems,
          total: totalElems,
          phase: 'ready',
        };
        worldReady = true;
        emitTelemetry();
      }
    }
  };

  // Immediate frame 0 gradient backdrop render, then lazily compile active world behind HologramPreviewProxy
  camera.lookAt(lookTarget);
  raycaster.setFromCamera(pointerSmooth, camera);
  gradientStage.update(1.0, 0, initPreset, initialChapter, pointerSmooth, false, 0.0, initIsMobile, false);
  livingWorlds.update(
    renderer,
    isWebGPU,
    0,
    0.016,
    camera,
    pointerWorld,
    pointerVel,
    pointerSmooth,
    raycaster.ray,
    false,
    false
  );
  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      paused = true;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (paused) {
      paused = false;
      lastMs = performance.now();
      rafId = window.requestAnimationFrame(animate);
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  post.render();
  scheduleEnsureChapter(initialChapter, true);
  if (!paused) {
    rafId = window.requestAnimationFrame(animate);
  }

  return {
    setChapter(index: number) {
      const n = SPACE_PRESETS.length;
      const next = ((index % n) + n) % n;
      if (customSplatName !== null && next !== currentChapter) {
        customSplatName = null;
        livingWorlds.resetCustomSplat();
      }
      currentChapter = next;
      livingWorlds.setChapter(currentChapter);
      scheduleEnsureChapter(currentChapter, true);
    },
    notifyTextReady() {
      if (disposed || textReadyForChapter) return;
      textReadyForChapter = true;
      cursorLightReady = true;
      if (pendingBuildTimer !== null) {
        window.clearTimeout(pendingBuildTimer);
        pendingBuildTimer = null;
      }
      if (!worldReady && !forceProxy && customSplatName === null) {
        const myGen = buildGen;
        const ch = currentChapter;
        // Brief 110ms pause so Stage 2 cursor lighting visibly wakes up before Stage 3 3DGS synthesis starts
        pendingBuildTimer = window.setTimeout(() => {
          pendingBuildTimer = null;
          startWorldSynthesis(ch, myGen);
        }, 110);
      }
    },
    setInspectMode(inspect: boolean) {
      inspectMode = inspect;
      applyRigDpr();
      if (inspect && !textReadyForChapter) {
        textReadyForChapter = true;
        cursorLightReady = true;
        if (pendingBuildTimer !== null) {
          window.clearTimeout(pendingBuildTimer);
          pendingBuildTimer = null;
        }
        if (!worldReady && !forceProxy) {
          startWorldSynthesis(currentChapter, buildGen);
        }
      }
    },
    setOpticsEnabled(enabled: boolean) {
      opticsEnabled = enabled;
    },
    setRigMode(overclock: boolean) {
      overclockRig = overclock;
      adaptiveDprScale = 1.0;
      lowFpsStreak = 0;
      highFpsStreak = 0;
      post.setPostEnabled(overclock);
      applyRigDpr();
      livingWorlds.setQuality(overclock);
    },
    triggerPulse() {
      livingWorlds.triggerPulse();
    },
    async loadSplatFile(file: File): Promise<number> {
      const buf = await file.arrayBuffer();
      const loaded = livingWorlds.loadCustomSplatBuffer(buf, file.name);
      customSplatName = file.name;
      worldReady = true;
      emitTelemetry(loaded);
      return loaded;
    },
    async loadImageFile(file: File): Promise<number> {
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image decode failed'));
          el.src = url;
        });
        const loaded = livingWorlds.loadImageAs3DGS(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          file.name
        );
        customSplatName = file.name;
        worldReady = true;
        emitTelemetry(loaded);
        return loaded;
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    resetSplat() {
      customSplatName = null;
      livingWorlds.resetCustomSplat();
      livingWorlds.setChapter(currentChapter);
      scheduleEnsureChapter(currentChapter, false);
    },
    dispose() {
      disposed = true;
      if (pendingBuildTimer !== null) {
        window.clearTimeout(pendingBuildTimer);
        pendingBuildTimer = null;
      }
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver?.disconnect();
      post.dispose();
      gradientStage.dispose();
      livingWorlds.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
