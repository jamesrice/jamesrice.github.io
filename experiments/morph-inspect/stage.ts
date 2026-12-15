import * as THREE from 'three/webgpu';
import {
  Fn,
  clamp,
  convertToTexture,
  dot,
  exp,
  float,
  fract,
  length,
  mix,
  pass,
  renderOutput,
  screenCoordinate,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { createAbyssalJellyfishSpecimen } from './abyssalJellyfish';
import { createOcularGyroidSpecimen, type MorphSpecimenHandle } from './ocularGyroid';

export interface InspectTelemetry {
  backend: 'WEBGPU' | 'WEBGL2';
  fps: number;
  phaseNorm: number; // 0..1
  phaseLabel: string;
}

export interface MorphInspectController {
  setSpecimen: (index: number) => void;
  getSpecimenInfo: () => { index: number; title: string; description: string };
  setQuality: (high: boolean) => void;
  setDofEnabled: (enabled: boolean) => void;
  setMacroMode: (macro: boolean) => void;
  setStudioLight: (light: boolean) => void;
  setPaused: (paused: boolean) => void;
  setSpeed: (speed: number) => void;
  setPhaseNorm: (norm: number) => void;
  resetCamera: () => void;
  dispose: () => void;
}

function buildMacroStudioEnv(renderer: THREE.WebGPURenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#070b0d');

  const panelGeo = new THREE.PlaneGeometry(1, 1);

  const overhead = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff9f0').multiplyScalar(2.8),
      side: THREE.DoubleSide,
    })
  );
  overhead.position.set(1.2, 6.5, 2.2);
  overhead.rotation.x = Math.PI / 2;
  overhead.scale.set(7.5, 2.6, 1);
  envScene.add(overhead);

  const warmSide = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff7a3a').multiplyScalar(1.7),
      side: THREE.DoubleSide,
    })
  );
  warmSide.position.set(-6.5, -0.5, -1.8);
  warmSide.rotation.y = Math.PI / 2.1;
  warmSide.scale.set(3.2, 5.2, 1);
  envScene.add(warmSide);

  const coolRim = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#78d8ff').multiplyScalar(2.2),
      side: THREE.DoubleSide,
    })
  );
  coolRim.position.set(6.8, 2.2, -1.0);
  coolRim.rotation.y = -Math.PI / 2.1;
  coolRim.scale.set(2.8, 6.2, 1);
  envScene.add(coolRim);

  const rt = pmrem.fromScene(envScene, 0.04);
  panelGeo.dispose();
  pmrem.dispose();
  return rt.texture;
}

function createMacroBackdrop(camera: THREE.PerspectiveCamera) {
  const uStudioLight = uniform(0.0);
  const uTime = uniform(0.0);

  const mat = new THREE.MeshBasicNodeMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  mat.colorNode = Fn(() => {
    const p = uv();
    const drift = vec2(sin(uTime.mul(0.25)).mul(0.03), sin(uTime.mul(0.19).add(1.2)).mul(0.025));
    const dCenter = p.sub(vec2(0.5, 0.5).add(drift)).mul(vec2(1.0, 1.1));
    const halo = exp(dot(dCenter, dCenter).mul(-3.6));

    // Dark abyssal emerald-obsidian marine void (inspired by shoal dark mode + Backlands obsidian)
    const darkBase = mix(vec3(0.012, 0.020, 0.026), vec3(0.038, 0.068, 0.086), clamp(p.y, float(0.0), float(1.0)));
    const darkStage = darkBase.add(vec3(0.024, 0.062, 0.082).mul(halo));

    // Pale neutral studio backdrop (inspired by shoal/?focus=roe default light mode!)
    const lightBase = mix(vec3(0.76, 0.78, 0.79), vec3(0.90, 0.91, 0.92), clamp(p.y, float(0.0), float(1.0)));
    const lightStage = lightBase.add(vec3(0.05, 0.05, 0.05).mul(halo));

    return vec4(mix(darkStage, lightStage, uStudioLight), 1.0);
  })();

  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, mat);
  const depthZ = 42;
  mesh.position.set(0, 0, -depthZ);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  camera.add(mesh);

  const fit = () => {
    const h = 2 * depthZ * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
    const w = h * camera.aspect;
    mesh.scale.set(w * 1.04, h * 1.04, 1);
  };
  fit();

  return {
    mesh,
    fit,
    setStudioLight(light: boolean) {
      uStudioLight.value = light ? 1.0 : 0.0;
    },
    setTime(t: number) {
      uTime.value = t;
    },
    dispose() {
      camera.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}

export async function createMorphInspectStage(options: {
  container: HTMLElement;
  initialSpecimen?: number;
  onTelemetry?: (t: InspectTelemetry) => void;
}): Promise<MorphInspectController> {
  const { container, onTelemetry } = options;
  const params = new URLSearchParams(window.location.search);
  const forceWebGL = params.has('webgl');

  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    forceWebGL,
  });
  await renderer.init();

  let highQuality = !params.has('ghost') && !params.has('low');
  const applyDpr = () => {
    const base = window.devicePixelRatio || 1;
    renderer.setPixelRatio(highQuality ? Math.min(base, 2.0) : Math.min(base, 1.25));
  };
  applyDpr();
  renderer.setSize(
    container.clientWidth || window.innerWidth,
    container.clientHeight || window.innerHeight
  );
  container.appendChild(renderer.domElement);

  const isWebGPU = Boolean(
    (renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend
  );
  const backendLabel: 'WEBGPU' | 'WEBGL2' = isWebGPU ? 'WEBGPU' : 'WEBGL2';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#050806');
  const envTex = buildMacroStudioEnv(renderer);
  scene.environment = envTex;
  scene.environmentIntensity = 1.05;

  const camera = new THREE.PerspectiveCamera(
    36,
    (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
    0.1,
    100
  );
  camera.position.set(0, 0.1, 5.15);
  scene.add(camera);

  const backdrop = createMacroBackdrop(camera);

  // Macro 3-point + aquatic rim studio lighting
  const keyLight = new THREE.DirectionalLight('#fff8ee', 3.0);
  keyLight.position.set(4.2, 5.6, 5.0);
  scene.add(keyLight);

  const rimLight = new THREE.SpotLight('#82dcff', 18, 22, Math.PI * 0.48, 0.72, 1.2);
  rimLight.position.set(-5.0, 2.5, -4.0);
  scene.add(rimLight);

  const warmBounce = new THREE.PointLight('#ff5e28', 8.5, 14, 1.5);
  warmBounce.position.set(0.8, -2.8, 2.2);
  scene.add(warmBounce);

  const fillLight = new THREE.DirectionalLight('#b4d2e4', 1.15);
  fillLight.position.set(-3.8, -1.0, 4.4);
  scene.add(fillLight);

  const stageGroup = new THREE.Group();
  scene.add(stageGroup);

  // Build both Backlands Inspect-mode specimens (Rebuilt Abyssal Jellyfish primary + Precision Ocular Gyroid)
  const specimens: MorphSpecimenHandle[] = [
    createAbyssalJellyfishSpecimen(),
    createOcularGyroidSpecimen(),
  ];
  for (const s of specimens) {
    s.setQuality(highQuality);
    s.root.visible = false;
    stageGroup.add(s.root);
  }

  let activeIdx = options.initialSpecimen ?? (params.get('specimen') === 'gyroid' ? 1 : 0);
  if (activeIdx < 0 || activeIdx >= specimens.length) activeIdx = 0;
  specimens[activeIdx].root.visible = true;

  // =========================================================================
  // UNIFIED WEBGPU HDR POST-PROCESSING PIPELINE WITH TRUE VOGEL-DISC DOF!
  // =========================================================================
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');

  const uUseSdfDepth = uniform(specimens[activeIdx].usesSdfDepth ? 1.0 : 0.0);
  const uDofMix = uniform(1.0);
  const uFocusDistance = uniform(4.35);
  const uFocalLength = uniform(2.85);
  const uBokehScale = uniform(2.8);
  const uAberration = uniform(0.0045);
  const uVignette = uniform(0.26);
  const uGrain = uniform(0.016);
  const uFrame = uniform(0);

  // Full-resolution unfiltered scene texture + real 80-sample Vogel-disc DepthOfFieldNode
  // When Optics (DoF) is OFF (uDofMix = 0), bypasses half-res DoF entirely for 100% razor-sharp native Retina clarity!
  const rawSceneTex = convertToTexture(sceneColor);
  const effectiveViewZ = mix(scenePass.getViewZNode(), sceneColor.a, uUseSdfDepth);
  const dofPass = dof(sceneColor, effectiveViewZ, uFocusDistance, uFocalLength, uBokehScale);
  const dofTex = convertToTexture(dofPass);

  const bloomPass = bloom(rawSceneTex, 0.22, 0.56, 0.88);
  const bloomColor = convertToTexture(bloomPass);

  const lensColor = Fn(() => {
    const st = uv();
    const centered = st.sub(0.5);
    const offset = centered.mul(dot(centered, centered)).mul(uAberration);
    const r = mix(rawSceneTex.sample(st.add(offset)).r, dofTex.sample(st.add(offset)).r, uDofMix).add(
      bloomColor.sample(st.add(offset)).r
    );
    const g = mix(rawSceneTex.sample(st).g, dofTex.sample(st).g, uDofMix).add(bloomColor.sample(st).g);
    const b = mix(rawSceneTex.sample(st.sub(offset)).b, dofTex.sample(st.sub(offset)).b, uDofMix).add(
      bloomColor.sample(st.sub(offset)).b
    );
    return vec4(r, g, b, 1.0);
  });

  const display = renderOutput(lensColor(), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);

  const graded = Fn(() => {
    const color = display.rgb.toVar();
    const centered = uv().sub(0.5);
    const falloff = smoothstep(float(0.38), float(1.16), length(centered.mul(vec2(1.0, 1.06))).mul(1.32));
    color.mulAssign(mix(float(1.0), float(1.0).sub(uVignette), falloff));

    const seed = screenCoordinate.xy.add(vec2(uFrame.mul(37.0), uFrame.mul(17.0)));
    const grainNoise = fract(sin(dot(seed, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
    const luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color.addAssign(grainNoise.mul(uGrain).mul(mix(float(1.0), float(0.28), luma)));

    return vec4(color, 1.0);
  });

  pipeline.outputColorTransform = false;
  pipeline.outputNode = graded();

  // =========================================================================
  // INTERACTIVE ARCBALL ORBIT, ZOOM, POINTER DILATION & CLICK SHOCKWAVE
  // =========================================================================
  let orbitYawTarget = 0.16;
  let orbitPitchTarget = -0.14;
  let orbitYaw = orbitYawTarget;
  let orbitPitch = orbitPitchTarget;
  let camZTarget = 5.15;
  let camZ = camZTarget;
  let macroMode = false;
  let dofEnabled = true;
  let studioLight = params.has('light');
  let paused = false;
  let speed = 1.0;
  let loopPhase = Number(params.get('phase') ?? 0) * Math.PI * 2;
  if (!Number.isFinite(loopPhase)) loopPhase = 0;

  let pulseStrength = 0;
  let dragging = false;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let pointerActive = 0;

  const pointerNdc = new THREE.Vector2(0, 0);
  const pointerWorld = new THREE.Vector3(0, 0, 2);
  const pointerLocal = new THREE.Vector3(0, 0, 2);
  const raycaster = new THREE.Raycaster();
  const focusPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  const applyStudioLight = (light: boolean) => {
    studioLight = light;
    backdrop.setStudioLight(light);
    for (const s of specimens) s.setStudioLight(light);
    uVignette.value = light ? 0.12 : 0.28;
    bloomPass.strength.value = light ? 0.14 : 0.28;
    document.body.classList.toggle('is-studio-light', light);
  };
  applyStudioLight(studioLight);

  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, .pill-group, .specimen-meta')) return;
    dragging = true;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
  };

  const onPointerMove = (e: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    pointerNdc.set(nx, ny);
    pointerActive = 1.0;

    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      orbitYawTarget += dx * 0.007;
      orbitPitchTarget = THREE.MathUtils.clamp(orbitPitchTarget + dy * 0.006, -1.25, 1.25);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (dragging) {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved < 7) {
        pulseStrength = 1.0;
      }
    }
    dragging = false;
  };

  const onPointerLeave = () => {
    pointerActive = 0.0;
    dragging = false;
  };

  const onWheel = (e: WheelEvent) => {
    if ((e.target as HTMLElement).closest('.specimen-meta, .pill-group')) return;
    e.preventDefault();
    camZTarget = THREE.MathUtils.clamp(camZTarget + e.deltaY * 0.0035, 2.55, 8.8);
  };

  const onResize = () => {
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    backdrop.fit();
    applyDpr();
    renderer.setSize(w, h);
  };

  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', onResize);

  let disposed = false;
  let rafId = 0;
  let lastMs = performance.now();
  let elapsed = 0;
  let fpsFrames = 0;
  let fpsAccum = 0;
  let currentFps = 60;
  let telemetryTimer = 0;

  const LOOP_DURATION_SEC = 15.0; // Full 5-phase hyperkinetic closed loop at 1.0x

  const animate = (nowMs: number) => {
    if (disposed) return;
    rafId = window.requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
    lastMs = nowMs;
    elapsed += dt;

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.5) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsFrames = 0;
      fpsAccum = 0;
    }

    if (!paused) {
      loopPhase = (loopPhase + (dt * speed * Math.PI * 2) / LOOP_DURATION_SEC) % (Math.PI * 2);
      // Gentle living turntable drift when not dragging
      if (!dragging) {
        orbitYawTarget += dt * 0.14 * speed;
      }
    }

    pulseStrength *= Math.exp(-dt * 2.8);

    const ease = 1 - Math.exp(-dt * 7.0);
    orbitYaw += (orbitYawTarget - orbitYaw) * ease;
    orbitPitch += (orbitPitchTarget - orbitPitch) * ease;
    camZ += (camZTarget - camZ) * (1 - Math.exp(-dt * 5.2));

    camera.position.set(0, 0.08, camZ);
    camera.lookAt(0, 0, 0);

    stageGroup.rotation.y = orbitYaw;
    stageGroup.rotation.x = orbitPitch;
    stageGroup.updateMatrixWorld(true);

    // Update DoF optical focus locked onto specimen front working surface (and hard-bypass DoF when Optics is OFF!)
    const targetFocus = Math.max(1.4, camZ - (macroMode ? 0.95 : 0.85));
    const targetFocalLen = macroMode ? 1.45 : 2.85;
    const targetBokeh = dofEnabled ? (highQuality ? (macroMode ? 4.8 : 2.8) : 1.9) : 0.0;
    const targetDofMix = dofEnabled ? 1.0 : 0.0;
    uFocusDistance.value += (targetFocus - uFocusDistance.value) * ease;
    uFocalLength.value += (targetFocalLen - uFocalLength.value) * ease;
    uBokehScale.value += (targetBokeh - uBokehScale.value) * ease;
    uDofMix.value += (targetDofMix - uDofMix.value) * (1 - Math.exp(-dt * 12.0));

    // Project cursor ray into specimen local space for pore dilation
    raycaster.setFromCamera(pointerNdc, camera);
    raycaster.ray.intersectPlane(focusPlane, pointerWorld);
    pointerLocal.copy(pointerWorld);
    stageGroup.worldToLocal(pointerLocal);

    backdrop.setTime(elapsed);
    const activeSpec = specimens[activeIdx];
    activeSpec.update(loopPhase, dt, pointerLocal, pointerActive, pulseStrength);

    uFrame.value = (uFrame.value + 1) % 4096;
    pipeline.render();

    telemetryTimer += dt;
    if (telemetryTimer >= 0.06) {
      telemetryTimer = 0;
      const norm = ((loopPhase / (Math.PI * 2)) % 1 + 1) % 1;
      const labels = activeSpec.phaseLabels;
      const phaseIdx = Math.floor(norm * labels.length) % labels.length;
      onTelemetry?.({
        backend: backendLabel,
        fps: currentFps,
        phaseNorm: norm,
        phaseLabel: labels[phaseIdx],
      });
    }
  };

  rafId = window.requestAnimationFrame(animate);

  return {
    setSpecimen(index: number) {
      const next = ((index % specimens.length) + specimens.length) % specimens.length;
      specimens[activeIdx].root.visible = false;
      activeIdx = next;
      specimens[activeIdx].root.visible = true;
      uUseSdfDepth.value = specimens[activeIdx].usesSdfDepth ? 1.0 : 0.0;
      // Hide mesh backdrop when SDF specimen renders its own integrated backdrop
      backdrop.mesh.visible = !specimens[activeIdx].usesSdfDepth;
      pulseStrength = 0.65;
    },
    getSpecimenInfo() {
      const s = specimens[activeIdx];
      return { index: activeIdx, title: s.title, description: s.description };
    },
    setQuality(high: boolean) {
      highQuality = high;
      applyDpr();
      for (const s of specimens) s.setQuality(high);
    },
    setDofEnabled(enabled: boolean) {
      dofEnabled = enabled;
    },
    setMacroMode(macro: boolean) {
      macroMode = macro;
      camZTarget = macro ? 3.25 : 5.15;
    },
    setStudioLight(light: boolean) {
      applyStudioLight(light);
    },
    setPaused(p: boolean) {
      paused = p;
    },
    setSpeed(s: number) {
      speed = s;
    },
    setPhaseNorm(norm: number) {
      const clamped = Math.max(0, Math.min(0.9999, norm));
      loopPhase = clamped * Math.PI * 2;
    },
    resetCamera() {
      orbitYawTarget = 0.16;
      orbitPitchTarget = -0.14;
      macroMode = false;
      camZTarget = 5.15;
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      for (const s of specimens) s.dispose();
      backdrop.dispose();
      pipeline.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
