export interface WorldBuildProgress {
  /** 0..100 overall build completion */
  percent: number;
  /** Live synthesized element / vertex counter */
  current: number;
  /** Target element / vertex count for current world */
  total: number;
  /** Current stage label */
  phase: 'boot' | 'geometry' | 'shaders' | 'ready';
}

export type WorldBuildProgressCallback = (progress: WorldBuildProgress) => void;

/**
 * Cooperative yield back to the browser event loop + paint cycle so page typography,
 * buttons, navigation, and HologramPreviewProxy stay silky-smooth at 60fps while heavy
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
 * Helper to track elapsed main-thread slice time and yield automatically whenever a
 * synthesis loop exceeds `budgetMs` (default 6ms -> guaranteed <16ms frame budget).
 */
export function createSliceYielder(budgetMs = 6) {
  let sliceStart = performance.now();
  return async () => {
    if (performance.now() - sliceStart >= budgetMs) {
      await yieldToMain();
      sliceStart = performance.now();
    }
  };
}
