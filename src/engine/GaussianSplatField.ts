export interface SplatVolumeData {
  count: number;
  positions: Float32Array;
  scales: Float32Array;
  colors: Float32Array;
  opacities: Float32Array;
  phases: Float32Array;
}

const DEFAULT_SPLAT_COUNT = 18000;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Parses a standard 32-byte-per-splat Antimatter15 `.splat` binary buffer
 * and normalizes it into the Backlands stage radius.
 */
export function parseStandardSplatBuffer(
  buffer: ArrayBuffer,
  maxSplats = DEFAULT_SPLAT_COUNT
): SplatVolumeData {
  const stride = 32;
  const total = Math.floor(buffer.byteLength / stride);
  if (total <= 0) {
    throw new Error('Empty or invalid .splat file');
  }
  const view = new DataView(buffer);
  const step = Math.max(1, Math.floor(total / maxSplats));
  const count = Math.min(maxSplats, Math.ceil(total / step));

  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  const opacities = new Float32Array(count);
  const phases = new Float32Array(count);

  let cx = 0;
  let cy = 0;
  let cz = 0;
  let out = 0;

  for (let i = 0; i < total && out < count; i += step) {
    const off = i * stride;
    const x = view.getFloat32(off, true);
    const y = -view.getFloat32(off + 4, true);
    const z = -view.getFloat32(off + 8, true);

    const sx = view.getFloat32(off + 12, true);
    const sy = view.getFloat32(off + 16, true);

    const r = view.getUint8(off + 24) / 255;
    const g = view.getUint8(off + 25) / 255;
    const b = view.getUint8(off + 26) / 255;
    const a = view.getUint8(off + 27) / 255;

    positions[out * 3] = x;
    positions[out * 3 + 1] = y;
    positions[out * 3 + 2] = z;
    cx += x;
    cy += y;
    cz += z;

    scales[out * 2] = clamp01(Math.abs(sx) * 1.4) * 0.1 + 0.012;
    scales[out * 2 + 1] = clamp01(Math.abs(sy) * 1.4) * 0.1 + 0.012;

    colors[out * 3] = Math.pow(r, 2.2);
    colors[out * 3 + 1] = Math.pow(g, 2.2);
    colors[out * 3 + 2] = Math.pow(b, 2.2);
    opacities[out] = clamp01(a * 0.85);
    phases[out] = (out * 0.6180339) % (Math.PI * 2);
    out++;
  }

  cx /= Math.max(1, out);
  cy /= Math.max(1, out);
  cz /= Math.max(1, out);

  let maxR = 0.001;
  for (let i = 0; i < out; i++) {
    const dx = positions[i * 3] - cx;
    const dy = positions[i * 3 + 1] - cy;
    const dz = positions[i * 3 + 2] - cz;
    const r = Math.hypot(dx, dy, dz);
    if (r > maxR && Number.isFinite(r)) maxR = r;
  }
  const norm = 3.2 / maxR;
  for (let i = 0; i < out; i++) {
    positions[i * 3] = (positions[i * 3] - cx) * norm;
    positions[i * 3 + 1] = (positions[i * 3 + 1] - cy) * norm;
    positions[i * 3 + 2] = (positions[i * 3 + 2] - cz) * norm;
  }

  return { count: out, positions, scales, colors, opacities, phases };
}
