import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { createMorphInspectStage, type MorphInspectController } from './stage';

async function boot() {
  const stageRoot = document.getElementById('stage-root');
  if (!stageRoot) return;

  const elBackend = document.getElementById('telemetry-backend')!;
  const elRig = document.getElementById('telemetry-rig')!;
  const elFps = document.getElementById('telemetry-fps')!;
  const elPhase = document.getElementById('telemetry-phase')!;
  const elTitle = document.getElementById('specimen-title')!;
  const elDesc = document.getElementById('specimen-desc')!;
  const elPhaseName = document.getElementById('phase-name')!;
  const elPhaseTrack = document.getElementById('phase-track')!;
  const elPhaseFill = document.getElementById('phase-fill')!;

  const btnLow = document.getElementById('btn-quality-low')!;
  const btnHigh = document.getElementById('btn-quality-high')!;
  const btnPrev = document.getElementById('btn-prev')!;
  const btnNext = document.getElementById('btn-next')!;
  const btnSpec0 = document.getElementById('btn-spec-0')!;
  const btnSpec1 = document.getElementById('btn-spec-1')!;
  const btnDof = document.getElementById('btn-dof')!;
  const btnMacro = document.getElementById('btn-macro')!;
  const btnBackdrop = document.getElementById('btn-backdrop')!;
  const btnPause = document.getElementById('btn-pause')!;
  const btnReset = document.getElementById('btn-reset')!;

  const ctrl: MorphInspectController = await createMorphInspectStage({
    container: stageRoot,
    onTelemetry(t) {
      elBackend.textContent = t.backend;
      elFps.textContent = `${t.fps} FPS`;
      const pct = Math.round(t.phaseNorm * 100);
      elPhase.textContent = `${String(pct).padStart(2, '0')}%`;
      elPhaseName.textContent = t.phaseLabel;
      elPhaseFill.style.width = `${(t.phaseNorm * 100).toFixed(1)}%`;
      elPhaseTrack.setAttribute('aria-valuenow', String(pct));
    },
  });

  // Ensure initial backdrop visibility matches initial specimen
  const initInfo = ctrl.getSpecimenInfo();
  ctrl.setSpecimen(initInfo.index);

  const syncSpecimenUi = () => {
    const info = ctrl.getSpecimenInfo();
    elTitle.textContent = info.title;
    elDesc.textContent = info.description;
    btnSpec0.classList.toggle('is-active', info.index === 0);
    btnSpec0.setAttribute('aria-pressed', String(info.index === 0));
    btnSpec1.classList.toggle('is-active', info.index === 1);
    btnSpec1.setAttribute('aria-pressed', String(info.index === 1));
  };
  syncSpecimenUi();

  const selectSpecimen = (idx: number) => {
    ctrl.setSpecimen(idx);
    syncSpecimenUi();
  };

  btnSpec0.addEventListener('click', () => selectSpecimen(0));
  btnSpec1.addEventListener('click', () => selectSpecimen(1));
  btnPrev.addEventListener('click', () => selectSpecimen(ctrl.getSpecimenInfo().index - 1));
  btnNext.addEventListener('click', () => selectSpecimen(ctrl.getSpecimenInfo().index + 1));

  const setQualityUi = (high: boolean) => {
    ctrl.setQuality(high);
    elRig.textContent = high ? 'OVERCLOCK' : 'GHOST';
    btnHigh.classList.toggle('is-active', high);
    btnHigh.setAttribute('aria-pressed', String(high));
    btnLow.classList.toggle('is-active', !high);
    btnLow.setAttribute('aria-pressed', String(!high));
  };
  btnLow.addEventListener('click', () => setQualityUi(false));
  btnHigh.addEventListener('click', () => setQualityUi(true));

  let dofOn = true;
  const toggleDof = () => {
    dofOn = !dofOn;
    ctrl.setDofEnabled(dofOn);
    btnDof.classList.toggle('is-active', dofOn);
    btnDof.setAttribute('aria-pressed', String(dofOn));
  };
  btnDof.addEventListener('click', toggleDof);

  let macroOn = false;
  const toggleMacro = () => {
    macroOn = !macroOn;
    ctrl.setMacroMode(macroOn);
    btnMacro.classList.toggle('is-active', macroOn);
    btnMacro.setAttribute('aria-pressed', String(macroOn));
  };
  btnMacro.addEventListener('click', toggleMacro);

  let lightMode = new URLSearchParams(window.location.search).has('light');
  const syncBackdropUi = () => {
    ctrl.setStudioLight(lightMode);
    btnBackdrop.textContent = lightMode ? 'Lab' : 'Abyss';
    btnBackdrop.classList.toggle('is-active', lightMode);
    btnBackdrop.setAttribute('aria-pressed', String(lightMode));
  };
  syncBackdropUi();
  const toggleBackdrop = () => {
    lightMode = !lightMode;
    syncBackdropUi();
  };
  btnBackdrop.addEventListener('click', toggleBackdrop);

  let paused = false;
  const togglePause = () => {
    paused = !paused;
    ctrl.setPaused(paused);
    btnPause.textContent = paused ? 'Run' : 'Freeze';
    btnPause.classList.toggle('is-active', paused);
    btnPause.setAttribute('aria-pressed', String(paused));
  };
  btnPause.addEventListener('click', togglePause);

  btnReset.addEventListener('click', () => {
    macroOn = false;
    btnMacro.classList.remove('is-active');
    btnMacro.setAttribute('aria-pressed', 'false');
    ctrl.resetCamera();
  });

  // Direct phase scrubbing on the progress track
  let scrubbing = false;
  const scrubToEvent = (clientX: number) => {
    const rect = elPhaseTrack.getBoundingClientRect();
    const norm = (clientX - rect.left) / Math.max(1, rect.width);
    ctrl.setPhaseNorm(norm);
  };
  elPhaseTrack.addEventListener('pointerdown', (e) => {
    scrubbing = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    scrubToEvent(e.clientX);
  });
  elPhaseTrack.addEventListener('pointermove', (e) => {
    if (scrubbing) scrubToEvent(e.clientX);
  });
  elPhaseTrack.addEventListener('pointerup', () => {
    scrubbing = false;
  });

  // Hotkeys mirroring Shoal + Backlands Inspect conventions
  window.addEventListener('keydown', (e) => {
    if (e.key === '1') selectSpecimen(0);
    else if (e.key === '2') selectSpecimen(1);
    else if (e.key === 'ArrowRight') selectSpecimen(ctrl.getSpecimenInfo().index + 1);
    else if (e.key === 'ArrowLeft') selectSpecimen(ctrl.getSpecimenInfo().index - 1);
    else if (e.key === ' ') {
      e.preventDefault();
      togglePause();
    } else if (e.key.toLowerCase() === 'f') toggleDof();
    else if (e.key.toLowerCase() === 'm') toggleMacro();
    else if (e.key.toLowerCase() === 'd') toggleBackdrop();
    else if (e.key.toLowerCase() === 'r') {
      macroOn = false;
      btnMacro.classList.remove('is-active');
      ctrl.resetCamera();
    }
  });
}

void boot();
