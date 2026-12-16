export interface WorldBuildProgress {
  /** 0..100 overall build completion */
  percent: number;
  /** Live synthesized element / vertex counter */
  current: number;
  /** Target element / vertex count for current world */
  total: number;
  /** Current stage label */
  phase: 'boot' | 'loading' | 'geometry' | 'shaders' | 'warmup' | 'ready';
}

export type WorldBuildProgressCallback = (progress: WorldBuildProgress) => void;

/**
 * Cooperative yield back to the browser event loop so page typography,
 * buttons, navigation, and HologramPreviewProxy stay responsive while heavy
 * 3D geometry & instanced buffers synthesize incrementally.
 */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    const win = window as Window & {
      scheduler?: { yield?: () => Promise<void> };
    };
    if (typeof win.scheduler?.yield === 'function') {
      void win.scheduler.yield().then(resolve, () => window.setTimeout(resolve, 0));
      return;
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(resolve, 0);
    });
  });
}

/**
 * Yields across a real browser animation/paint boundary so progress milestones
 * (e.g. module loaded, geometry chunk built, shader compilation starting) are
 * guaranteed to render onto the HologramPreviewProxy canvas before the next
 * heavy synchronous or GPU step begins.
 */
export function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof document !== 'undefined' && document.hidden) {
      window.setTimeout(resolve, 0);
      return;
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(resolve, 0);
    });
  });
}

/**
 * Helper to track elapsed main-thread slice time and yield automatically whenever a
 * synthesis loop exceeds `budgetMs` (default 8ms -> guaranteed <16ms frame budget).
 * Every third yield crosses a paint frame so the live progress bar visibly advances.
 */
export function createSliceYielder(budgetMs = 8) {
  let sliceStart = performance.now();
  let yields = 0;
  return async () => {
    if (performance.now() - sliceStart >= budgetMs) {
      yields++;
      if (yields % 2 === 0) {
        await yieldToPaint();
      } else {
        await yieldToMain();
      }
      sliceStart = performance.now();
    }
  };
}
