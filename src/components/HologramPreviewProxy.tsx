import { useEffect, useRef, useState } from 'react';
import type { ChapterId } from '../data/cv';
import type { WorldBuildProgress } from '../engine/asyncBuild';

interface HologramPreviewProxyProps {
  chapter: ChapterId;
  visible: boolean;
  inspectMode: boolean;
  progress?: WorldBuildProgress;
}

interface Vec3Node {
  x: number;
  y: number;
  z: number;
  r: number;
  color: string;
  alpha: number;
  phase: number;
  kind: 'core' | 'accent' | 'wire' | 'water';
}

interface WireEdge {
  a: number;
  b: number;
  color: string;
  alpha: number;
  width: number;
}

interface SilhouetteModel {
  nodes: Vec3Node[];
  edges: WireEdge[];
  glitchA: string;
  glitchB: string;
  haloColor: string;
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

function catmullRom(
  pts: Array<[number, number, number]>,
  t: number
): [number, number, number] {
  const n = pts.length - 1;
  const scaled = Math.max(0, Math.min(n - 0.0001, t * n));
  const i = Math.floor(scaled);
  const u = scaled - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(n, i + 1)];
  const p3 = pts[Math.min(n, i + 2)];
  const u2 = u * u;
  const u3 = u2 * u;
  const evalAxis = (k: 0 | 1 | 2) =>
    0.5 *
    (2 * p1[k] +
      (-p0[k] + p2[k]) * u +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
  return [evalAxis(0), evalAxis(1), evalAxis(2)];
}

function buildCurveRibbon(
  nodes: Vec3Node[],
  edges: WireEdge[],
  pts: Array<[number, number, number]>,
  steps: number,
  color: string,
  width: number,
  radius: number,
  alpha: number,
  kind: Vec3Node['kind'],
  rng: () => number,
  fuzzySpread = 0
) {
  let prev = -1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y, z] = catmullRom(pts, t);
    const idx = nodes.length;
    nodes.push({
      x,
      y,
      z,
      r: radius,
      color,
      alpha,
      phase: rng() * Math.PI * 2,
      kind,
    });
    if (prev >= 0) {
      edges.push({ a: prev, b: idx, color, alpha: alpha * 0.82, width });
    }
    prev = idx;

    if (fuzzySpread > 0 && i % 2 === 0) {
      for (let k = 0; k < 2; k++) {
        nodes.push({
          x: x + (rng() - 0.5) * fuzzySpread,
          y: y + (rng() - 0.5) * fuzzySpread,
          z: z + (rng() - 0.5) * fuzzySpread,
          r: radius * (0.65 + rng() * 0.55),
          color,
          alpha: alpha * 0.62,
          phase: rng() * Math.PI * 2,
          kind,
        });
      }
    }
  }
}

function buildWireCube(
  nodes: Vec3Node[],
  edges: WireEdge[],
  cx: number,
  cy: number,
  cz: number,
  half: number,
  rotY: number,
  rotX: number,
  color: string,
  rng: () => number
) {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);

  const transform = (lx: number, ly: number, lz: number): [number, number, number] => {
    const y1 = ly * cosX - lz * sinX;
    const z1 = ly * sinX + lz * cosX;
    const x2 = lx * cosY + z1 * sinY;
    const z2 = -lx * sinY + z1 * cosY;
    return [cx + x2, cy + y1, cz + z2];
  };

  const corners: number[] = [];
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        const [x, y, z] = transform(sx * half, sy * half, sz * half);
        corners.push(nodes.length);
        nodes.push({
          x,
          y,
          z,
          r: 2.0,
          color,
          alpha: 0.9,
          phase: rng() * Math.PI * 2,
          kind: 'accent',
        });
      }
    }
  }
  const pairs: Array<[number, number]> = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [a, b] of pairs) {
    edges.push({ a: corners[a], b: corners[b], color, alpha: 0.72, width: 1.25 });
  }
  // Fuzzy moss points across cube faces
  for (let i = 0; i < 36; i++) {
    const face = i % 6;
    let lx = (rng() * 2 - 1) * half;
    let ly = (rng() * 2 - 1) * half;
    let lz = (rng() * 2 - 1) * half;
    if (face === 0) lx = half;
    else if (face === 1) lx = -half;
    else if (face === 2) ly = half;
    else if (face === 3) ly = -half;
    else if (face === 4) lz = half;
    else lz = -half;
    const [x, y, z] = transform(lx, ly, lz);
    nodes.push({
      x,
      y,
      z,
      r: 1.3 + rng() * 1.1,
      color,
      alpha: 0.62 + rng() * 0.25,
      phase: rng() * Math.PI * 2,
      kind: 'accent',
    });
  }
}

function buildWireRing(
  nodes: Vec3Node[],
  edges: WireEdge[],
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  segs: number,
  color: string,
  alpha: number,
  tiltX: number,
  tiltY: number,
  rng: () => number
) {
  const start = nodes.length;
  const cxR = Math.cos(tiltX);
  const sxR = Math.sin(tiltX);
  const cyR = Math.cos(tiltY);
  const syR = Math.sin(tiltY);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const lx = Math.cos(a) * radius;
    const ly = Math.sin(a) * radius;
    const y1 = ly * cxR;
    const z1 = ly * sxR;
    const x2 = lx * cyR + z1 * syR;
    const z2 = -lx * syR + z1 * cyR;
    nodes.push({
      x: cx + x2,
      y: cy + y1,
      z: cz + z2,
      r: 1.2,
      color,
      alpha: alpha * 0.75,
      phase: rng() * Math.PI * 2,
      kind: 'wire',
    });
    if (i > 0) {
      edges.push({ a: start + i - 1, b: start + i, color, alpha, width: 1.0 });
    }
  }
  edges.push({ a: start + segs - 1, b: start, color, alpha, width: 1.0 });
}

function buildSilhouette(chapter: ChapterId): SilhouetteModel {
  const nodes: Vec3Node[] = [];
  const edges: WireEdge[] = [];

  if (chapter === 'identity') {
    // Cobalt Obsidian silhouette: tall dark monolith core + royal cobalt velvet ribbons + cellophane dome + neon-lime whip tendrils
    const rng = makeRng(101);

    // 1. Tall obsidian monolith contour ribs
    for (let ring = 0; ring < 7; ring++) {
      const y = -1.35 + ring * 0.34;
      const rad = 0.72 * (1 - Math.abs(y + 0.35) * 0.36);
      buildWireRing(nodes, edges, 0.12, y, 0.0, Math.max(0.24, rad), 16, '#84b4ff', 0.32, Math.PI * 0.48, 0.2, rng);
    }
    // Vertical obsidian highlight spines
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2 + 0.3;
      const pts: Array<[number, number, number]> = [];
      for (let k = 0; k <= 5; k++) {
        const y = -1.4 + k * 0.44;
        const rad = Math.max(0.18, 0.72 * (1 - Math.abs(y + 0.3) * 0.38));
        pts.push([0.12 + Math.cos(ang) * rad, y, Math.sin(ang) * rad]);
      }
      buildCurveRibbon(nodes, edges, pts, 10, '#c6deff', 0.9, 1.4, 0.38, 'core', rng, 0);
    }

    // 2. Royal-cobalt velvet coral ribbons matching Cobalt Obsidian geometry
    buildCurveRibbon(
      nodes, edges,
      [[-0.08, -0.1, 0.38], [-0.36, 0.42, 0.32], [-0.88, 0.78, 0.16], [-1.42, 1.12, -0.04], [-1.72, 1.24, -0.14]],
      18, '#4a88ff', 2.0, 2.2, 0.9, 'accent', rng, 0.18
    );
    buildCurveRibbon(
      nodes, edges,
      [[-0.22, -0.52, 0.28], [-0.72, -0.44, 0.2], [-1.24, -0.48, 0.08], [-1.62, -0.78, -0.1]],
      15, '#3b7aff', 1.8, 2.0, 0.85, 'accent', rng, 0.16
    );
    buildCurveRibbon(
      nodes, edges,
      [[0.12, 0.25, 0.22], [0.68, 0.46, 0.28], [1.26, 0.36, 0.12], [1.56, -0.22, -0.06], [1.14, -0.84, 0.08]],
      18, '#4a88ff', 1.9, 2.1, 0.88, 'accent', rng, 0.18
    );
    buildCurveRibbon(
      nodes, edges,
      [[-0.45, -0.42, 0.42], [0.05, -0.62, 0.56], [0.58, -0.68, 0.48], [0.92, -0.88, 0.28]],
      14, '#5a9aff', 1.7, 1.9, 0.82, 'accent', rng, 0.14
    );

    // 3. Translucent holographic cellophane canopy dome at top center
    buildWireRing(nodes, edges, -0.18, 0.96, 0.08, 0.56, 20, '#d8b4ff', 0.48, 0.55, 0.4, rng);
    buildWireRing(nodes, edges, -0.14, 1.02, 0.06, 0.44, 18, '#7af0ff', 0.44, 1.15, -0.3, rng);

    // 4. Electric neon-lime silicone whip tendrils arching dramatically outward & upward
    const whips: Array<Array<[number, number, number]>> = [
      [[0.46, 0.05, 0.18], [0.56, 0.65, 0.14], [0.76, 1.38, -0.02], [0.92, 1.86, -0.12]],
      [[0.34, 0.18, 0.26], [0.18, 0.88, 0.22], [0.46, 1.54, 0.04], [0.62, 1.96, -0.08]],
      [[0.96, -0.95, 0.22], [1.34, -0.24, 0.28], [1.18, 0.72, 0.16], [0.96, 1.32, 0.02]],
      [[-0.58, -0.88, 0.34], [-0.94, -0.18, 0.36], [-1.32, 0.22, 0.22], [-1.84, 0.38, 0.04]],
      [[-0.36, -0.98, 0.24], [-0.52, -0.42, 0.42], [-0.96, -0.58, 0.34], [-1.22, -1.24, 0.16]],
    ];
    for (const whip of whips) {
      buildCurveRibbon(nodes, edges, whip, 14, '#aaf714', 1.55, 1.7, 0.94, 'accent', rng, 0);
      // Bright prism tip node
      const tip = whip[whip.length - 1];
      nodes.push({ x: tip[0], y: tip[1], z: tip[2], r: 3.1, color: '#e6ff8a', alpha: 1.0, phase: rng() * 6, kind: 'accent' });
    }

    return {
      nodes,
      edges,
      glitchA: '#4a88ff',
      glitchB: '#aaf714',
      haloColor: 'rgba(74, 136, 255, 0.14)',
    };
  }

  if (chapter === 'origin') {
    // Abyssal Jellyfish + full-width shifting waterline meniscus
    const rng = makeRng(202);

    // 1. Full-width waterline waves
    for (let row = 0; row < 3; row++) {
      const yBase = 1.04 + (row - 1) * 0.09;
      const zBase = (row - 1) * 0.45;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i <= 16; i++) {
        const u = (i / 16) * 2 - 1;
        pts.push([u * 3.8, yBase + Math.sin(u * 4.5 + row * 1.4) * 0.06, zBase]);
      }
      buildCurveRibbon(nodes, edges, pts, 24, row === 1 ? '#e8fbff' : '#7ae4f8', row === 1 ? 1.5 : 0.9, 1.2, row === 1 ? 0.72 : 0.38, 'water', rng, 0);
    }

    // 2. Layered refractive jellyfish bell rings + meridian ribs
    const bellRings = 6;
    const meridianCount = 12;
    const ringStarts: number[] = [];
    for (let r = 0; r < bellRings; r++) {
      const t = r / (bellRings - 1);
      const y = 0.62 - t * 0.72;
      const rad = Math.sin(t * Math.PI * 0.64 + 0.22) * 1.12;
      ringStarts.push(nodes.length);
      for (let m = 0; m < meridianCount; m++) {
        const a = (m / meridianCount) * Math.PI * 2;
        const flute = 1 + Math.sin(a * 6) * 0.07 * t;
        nodes.push({
          x: Math.cos(a) * rad * flute,
          y,
          z: Math.sin(a) * rad * flute,
          r: r === bellRings - 1 ? 1.8 : 1.35,
          color: r % 2 === 0 ? '#eefcff' : '#8cecff',
          alpha: 0.78 - t * 0.14,
          phase: a + r,
          kind: 'core',
        });
        if (m > 0) {
          edges.push({ a: ringStarts[r] + m - 1, b: ringStarts[r] + m, color: '#bdf4ff', alpha: 0.56, width: 1.05 });
        }
      }
      edges.push({ a: ringStarts[r] + meridianCount - 1, b: ringStarts[r], color: '#bdf4ff', alpha: 0.56, width: 1.05 });
    }
    for (let m = 0; m < meridianCount; m++) {
      for (let r = 0; r < bellRings - 1; r++) {
        edges.push({ a: ringStarts[r] + m, b: ringStarts[r + 1] + m, color: '#e6fbff', alpha: 0.42, width: 0.85 });
      }
    }

    // 3. Flowing vertical oral arms + luminous bubble dots
    for (let f = 0; f < 9; f++) {
      const ang = (f / 9) * Math.PI * 2;
      const baseR = 0.22 + (f % 3) * 0.22;
      const pts: Array<[number, number, number]> = [];
      for (let s = 0; s <= 6; s++) {
        const u = s / 6;
        pts.push([
          Math.cos(ang + u * 1.1) * (baseR + u * 0.12),
          -0.06 - u * 1.68,
          Math.sin(ang + u * 1.1) * (baseR + u * 0.12),
        ]);
      }
      buildCurveRibbon(nodes, edges, pts, 10, f % 2 === 0 ? '#e6fcff' : '#96eaff', 0.95, 1.35, 0.58, 'wire', rng, 0);
    }

    for (let b = 0; b < 42; b++) {
      nodes.push({
        x: (rng() - 0.5) * 2.4,
        y: -1.4 + rng() * 2.3,
        z: (rng() - 0.5) * 1.6,
        r: 1.2 + rng() * 1.9,
        color: rng() > 0.4 ? '#ffffff' : '#86f0ff',
        alpha: 0.45 + rng() * 0.4,
        phase: rng() * 6,
        kind: 'accent',
      });
    }

    return {
      nodes,
      edges,
      glitchA: '#78eeff',
      glitchB: '#e6c8ff',
      haloColor: 'rgba(122, 228, 248, 0.13)',
    };
  }

  if (chapter === 'lab') {
    // Chromatic Echo Matrix: electric cyan topographic wave contours + crimson receding echoes
    const rng = makeRng(303);
    const rows = 13;
    const cols = 16;
    const topo = (u: number, v: number): [number, number, number] => {
      const x = u * 1.38 + Math.sin(v * 2.4) * 0.24;
      const y = v * 1.44 + Math.cos(u * 1.8) * 0.16;
      const c1 = Math.exp(-((u - 0.18) ** 2 * 2.6 + (v - 0.24) ** 2 * 2.2)) * 1.05;
      const c2 = Math.exp(-((u + 0.36) ** 2 * 3.1 + (v + 0.34) ** 2 * 2.8)) * 0.78;
      const z = c1 - c2 * 0.52 + Math.sin(u * 4.2 + v * 2.6) * 0.15;
      return [x, y, z];
    };

    for (let r = 0; r < rows; r++) {
      const v = -1 + (r / (rows - 1)) * 2;
      let prev = -1;
      for (let c = 0; c < cols; c++) {
        const u = -1 + (c / (cols - 1)) * 2;
        const [x, y, z] = topo(u, v);
        const idx = nodes.length;
        nodes.push({ x, y, z, r: 1.4, color: '#00f0ff', alpha: 0.82, phase: u + v, kind: 'core' });
        if (prev >= 0) edges.push({ a: prev, b: idx, color: '#00f0ff', alpha: 0.62, width: 1.1 });
        prev = idx;
      }
    }
    // 2 fiery crimson receding echoes
    for (let echo = 1; echo <= 2; echo++) {
      for (let r = 0; r < 7; r++) {
        const v = -1 + (r / 6) * 2;
        let prev = -1;
        for (let c = 0; c < 11; c++) {
          const u = -1 + (c / 10) * 2;
          const [bx, by, bz] = topo(u, v);
          const idx = nodes.length;
          nodes.push({
            x: bx + echo * 0.28,
            y: by + echo * 0.1,
            z: bz - echo * 0.55,
            r: 1.3,
            color: '#ff1834',
            alpha: 0.68 - echo * 0.16,
            phase: rng() * 6,
            kind: 'accent',
          });
          if (prev >= 0) {
            edges.push({ a: prev, b: idx, color: '#ff1834', alpha: 0.52 - echo * 0.12, width: 1.0 });
          }
          prev = idx;
        }
      }
    }

    return {
      nodes,
      edges,
      glitchA: '#00f0ff',
      glitchB: '#ff1834',
      haloColor: 'rgba(0, 240, 255, 0.12)',
    };
  }

  if (chapter === 'ventures') {
    // Symbiotic Flora: gnarled branches + twin neon moss cubes + giant bubble ring + pink pearl clusters + lollipop orbs
    const rng = makeRng(404);

    // 1. Gnarled main branches
    buildCurveRibbon(
      nodes, edges,
      [[-1.65, -0.32, -0.1], [-0.92, -0.34, 0.05], [-0.12, -0.58, 0.12], [0.72, -0.84, 0.04], [1.62, -1.04, -0.14]],
      18, '#c89b6d', 1.8, 1.7, 0.72, 'core', rng, 0
    );
    buildCurveRibbon(
      nodes, edges,
      [[-1.34, 0.92, -0.05], [-0.88, 0.26, 0.06], [-0.52, -0.34, 0.08]],
      12, '#c89b6d', 1.6, 1.5, 0.68, 'core', rng, 0
    );
    buildCurveRibbon(
      nodes, edges,
      [[0.1, -0.24, 0.04], [0.58, 0.36, -0.02], [1.08, 1.05, -0.06], [1.46, 1.42, -0.12]],
      14, '#c89b6d', 1.6, 1.5, 0.68, 'core', rng, 0
    );

    // 2. Twin iconic moss cubes (upper-right & lower-right)
    buildWireCube(nodes, edges, 0.88, 1.02, 0.18, 0.38, 0.45, 0.32, '#aaf714', rng);
    buildWireCube(nodes, edges, 0.96, -0.46, 0.24, 0.4, -0.32, 0.22, '#96f228', rng);

    // 3. Giant iridescent stretchable bubble rings behind upper-right cube
    buildWireRing(nodes, edges, 0.56, 0.56, -0.22, 0.66, 26, '#84f4ff', 0.56, 0.25, 0.2, rng);
    buildWireRing(nodes, edges, 0.56, 0.56, -0.22, 0.62, 22, '#ff86dc', 0.44, 1.25, -0.35, rng);
    buildWireRing(nodes, edges, 0.14, -1.06, 0.26, 0.32, 18, '#84f4ff', 0.5, 0.4, 0.3, rng);

    // 4. Pink popping pearl clusters
    const clusters: Array<[number, number, number, number]> = [
      [-0.58, -0.06, 0.24, 0.34],
      [0.24, -0.22, 0.28, 0.36],
    ];
    for (const [cx, cy, cz, rad] of clusters) {
      for (let i = 0; i < 44; i++) {
        const a = rng() * Math.PI * 2;
        const u = rng() * 2 - 1;
        const rr = rad * Math.cbrt(rng());
        const rP = Math.sqrt(Math.max(0, 1 - u * u));
        nodes.push({
          x: cx + Math.cos(a) * rP * rr,
          y: cy + u * rr * 0.88,
          z: cz + Math.sin(a) * rP * rr,
          r: 1.7 + rng() * 1.4,
          color: rng() > 0.35 ? '#ff7ac6' : '#ffb8e4',
          alpha: 0.78 + rng() * 0.2,
          phase: rng() * 6,
          kind: 'accent',
        });
      }
    }

    // 5. Lollipop stems & marbled orbs
    const lollipops: Array<[[number, number, number], [number, number, number], string]> = [
      [[-0.56, 0.08, 0.2], [-0.42, 1.06, 0.14], '#aaf714'],
      [[-0.32, 0.02, 0.18], [-0.14, 0.94, 0.2], '#ff86c8'],
      [[0.04, -0.82, 0.28], [-0.08, -0.18, 0.42], '#b6ff44'],
      [[1.04, -0.42, 0.24], [1.46, 0.16, 0.22], '#9ef538'],
    ];
    for (const [base, head, col] of lollipops) {
      const a = nodes.length;
      nodes.push({ x: base[0], y: base[1], z: base[2], r: 1.4, color: '#dce6e0', alpha: 0.65, phase: 0, kind: 'wire' });
      const b = nodes.length;
      nodes.push({ x: head[0], y: head[1], z: head[2], r: 4.4, color: col, alpha: 0.96, phase: rng() * 6, kind: 'accent' });
      edges.push({ a, b, color: '#e2f0e8', alpha: 0.62, width: 1.15 });
    }

    return {
      nodes,
      edges,
      glitchA: '#aaf714',
      glitchB: '#ff7ac6',
      haloColor: 'rgba(170, 247, 20, 0.13)',
    };
  }

  if (chapter === 'fragments') {
    // Fibrous Glacial Ridge: wind-combed sculpted dome shifting glacier cyan -> violet -> hot magenta
    const rng = makeRng(505);
    const rings = 9;
    const segs = 22;
    const palette = (x: number) => {
      if (x < -0.35) return '#78dcff';
      if (x < 0.35) return '#b07cff';
      return '#ff2a8e';
    };
    const starts: number[] = [];
    for (let r = 0; r < rings; r++) {
      const lat = -0.82 + (r / (rings - 1)) * 1.64;
      const y = lat * 1.05;
      const rr = Math.sqrt(Math.max(0.08, 1 - lat * lat * 0.92)) * 1.38;
      starts.push(nodes.length);
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ridge = 1 + 0.16 * Math.sin(a * 3 + lat * 2.4) + 0.08 * Math.cos(a * 5);
        const x = Math.cos(a) * rr * ridge * 1.12;
        const z = Math.sin(a) * rr * ridge * 0.88;
        const col = palette(x);
        nodes.push({ x, y: y + Math.sin(x * 1.8) * 0.14, z, r: 1.45, color: col, alpha: 0.78, phase: a + r, kind: 'core' });
        if (s > 0) {
          edges.push({ a: starts[r] + s - 1, b: starts[r] + s, color: col, alpha: 0.5, width: 1.05 });
        }
      }
      edges.push({ a: starts[r] + segs - 1, b: starts[r], color: '#78dcff', alpha: 0.5, width: 1.05 });
    }
    // Wind-combed fur spike whiskers
    for (let i = 0; i < 65; i++) {
      const idx = Math.floor(rng() * nodes.length);
      const n = nodes[idx];
      const tipIdx = nodes.length;
      nodes.push({
        x: n.x * 1.18 + 0.16,
        y: n.y * 1.14 + 0.08,
        z: n.z * 1.14,
        r: 1.2,
        color: n.color,
        alpha: 0.65,
        phase: rng() * 6,
        kind: 'accent',
      });
      edges.push({ a: idx, b: tipIdx, color: n.color, alpha: 0.44, width: 0.85 });
    }

    return {
      nodes,
      edges,
      glitchA: '#78dcff',
      glitchB: '#ff2a8e',
      haloColor: 'rgba(120, 220, 255, 0.13)',
    };
  }

  // Connect — Liquid Mercury Fold: folded silver-ice & rose-copper chrome waves
  const rng = makeRng(606);
  const ribbons = 9;
  for (let r = 0; r < ribbons; r++) {
    const f = (r / (ribbons - 1)) * 2 - 1;
    const pts: Array<[number, number, number]> = [];
    for (let s = 0; s <= 18; s++) {
      const t = (s / 18) * Math.PI * 2;
      const x = f * 1.32 + Math.sin(t * 2 + f * 1.6) * 0.26;
      const y = Math.cos(t + f * 0.8) * (1.12 - Math.abs(f) * 0.18);
      const z = Math.sin(t - f * 1.1) * 0.78 + Math.cos(t * 2 + f) * 0.22;
      pts.push([x, y, z]);
    }
    const col = r % 3 === 0 ? '#ffab80' : r % 2 === 0 ? '#dff7ff' : '#8ce4ff';
    buildCurveRibbon(nodes, edges, pts, 24, col, r % 2 === 0 ? 1.45 : 1.05, 1.45, 0.78, 'core', rng, 0);
  }
  return {
    nodes,
    edges,
    glitchA: '#8ce4ff',
    glitchB: '#ff9a68',
    haloColor: 'rgba(140, 228, 255, 0.13)',
  };
}

export function HologramPreviewProxy({
  chapter,
  visible,
  inspectMode,
  progress,
}: HologramPreviewProxyProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(visible);
  const inspectRef = useRef(inspectMode);
  const progressRef = useRef<WorldBuildProgress | undefined>(progress);
  const [mounted, setMounted] = useState(visible);

  visibleRef.current = visible;
  inspectRef.current = inspectMode;
  progressRef.current = progress;

  useEffect(() => {
    if (visible) {
      setMounted(true);
    }
  }, [visible]);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const model = buildSilhouette(chapter);
    const nodeCount = model.nodes.length;
    const projX = new Float32Array(nodeCount);
    const projY = new Float32Array(nodeCount);
    const projZ = new Float32Array(nodeCount);
    const projScale = new Float32Array(nodeCount);

    let w = window.innerWidth;
    let h = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, w < 740 ? 1.5 : 2);

    const resize = () => {
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, w < 740 ? 1.5 : 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };
    resize();

    // Pointer + click interactivity (active immediately at t=0ms!)
    let ptrX = w * 0.68;
    let ptrY = h * 0.5;
    let ptrNormX = 0;
    let ptrNormY = 0;
    let ptrActive = false;
    let dragging = false;
    let lastDragX = 0;
    let lastDragY = 0;
    let orbitYaw = 0;
    let orbitPitch = 0;
    let pulseAge = 10;
    let pulseScreenX = w * 0.68;
    let pulseScreenY = h * 0.5;
    let glitchBurst = 0.65; // opening holographic lock-in glitch!
    let nextGlitchAt = 0.25;

    const onPointerMove = (e: PointerEvent) => {
      ptrActive = true;
      ptrX = e.clientX;
      ptrY = e.clientY;
      ptrNormX = (e.clientX / Math.max(1, w)) * 2 - 1;
      ptrNormY = -((e.clientY / Math.max(1, h)) * 2 - 1);
      if (dragging) {
        orbitYaw += (e.clientX - lastDragX) * 0.0075;
        orbitPitch = Math.max(-0.7, Math.min(0.7, orbitPitch + (e.clientY - lastDragY) * 0.006));
        lastDragX = e.clientX;
        lastDragY = e.clientY;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input, [data-ui-interactive="true"]')) return;
      dragging = true;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      pulseScreenX = e.clientX;
      pulseScreenY = e.clientY;
      pulseAge = 0;
      glitchBurst = 1.0;
    };

    const onPointerUp = () => {
      dragging = false;
    };

    const onPointerLeave = () => {
      ptrActive = false;
      dragging = false;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });

    let rafId = 0;
    let lastMs = performance.now();
    let elapsed = 0;
    let opacity = 0.05;
    let dissolveTimer = 0;
    let displayPct = Math.max(2, progressRef.current?.percent ?? 4);

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      elapsed += dt;
      pulseAge = Math.min(10, pulseAge + dt);

      const isVisible = visibleRef.current;
      if (isVisible) {
        dissolveTimer = 0;
        opacity = Math.min(1, opacity + dt * 5.2);
      } else {
        dissolveTimer += dt;
        // Brief energetic glitch-dissolve surge over 420ms as full WebGPU sculpture reveals beneath
        if (dissolveTimer < 0.14) {
          glitchBurst = Math.max(glitchBurst, 0.92);
        }
        opacity = Math.max(0, 1 - dissolveTimer / 0.42);
        if (opacity <= 0.005) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          setMounted(false);
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);

      if (!dragging) {
        orbitYaw *= Math.exp(-dt * 1.1);
        orbitPitch *= Math.exp(-dt * 1.1);
      }

      // Periodic randomized digital glitch spikes
      glitchBurst *= Math.exp(-dt * 6.5);
      if (elapsed >= nextGlitchAt) {
        glitchBurst = Math.max(glitchBurst, 0.35 + Math.random() * 0.65);
        nextGlitchAt = elapsed + 0.36 + Math.random() * 0.85;
      }

      const isStacked = w < 740 || w / Math.max(1, h) < 1.12;
      const isCompactLandscape = !isStacked && (w < 1100 || h < 680);
      const inspect = inspectRef.current;

      const stageX = inspect ? w * 0.5 : isStacked ? w * 0.5 : w * (isCompactLandscape ? 0.71 : 0.685);
      const stageY = inspect
        ? h * 0.5
        : isStacked
          ? h * 0.255
          : chapter === 'origin'
            ? h * 0.52
            : h * 0.505;
      const unitScale = inspect
        ? Math.min(w, h) * 0.27
        : isStacked
          ? Math.min(w, h) * 0.165
          : Math.min(w, h) * (isCompactLandscape ? 0.21 : 0.245);

      const yaw =
        orbitYaw +
        (chapter === 'origin'
          ? ptrNormX * 0.08 + Math.sin(elapsed * 0.55) * 0.04
          : Math.sin(elapsed * 0.48) * 0.22 + elapsed * 0.14 + ptrNormX * 0.32);
      const pitch =
        orbitPitch +
        (chapter === 'origin'
          ? 0.05 + ptrNormY * 0.06
          : 0.1 + Math.cos(elapsed * 0.42) * 0.07 + ptrNormY * 0.22);

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      // Materialization scale ease
      const matScale = isVisible ? 0.96 + 0.04 * Math.min(1, elapsed * 2.5) : 1 + dissolveTimer * 0.12;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = opacity;

      // 1. Subtle holographic stage halo centered behind the preview silhouette
      const haloR = unitScale * 2.15;
      const haloGrad = ctx.createRadialGradient(stageX, stageY, 0, stageX, stageY, haloR);
      haloGrad.addColorStop(0, model.haloColor);
      haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = haloGrad;
      ctx.fillRect(stageX - haloR, stageY - haloR, haloR * 2, haloR * 2);

      // 2. Project all 3D silhouette nodes with live motion, cursor magnetic wake & click shockwave
      const fov = 5.4;
      const rippleRadius = pulseAge * 520;
      const rippleEnv = Math.exp(-pulseAge * 3.0);

      for (let i = 0; i < nodeCount; i++) {
        const n = model.nodes[i];
        let lx = n.x;
        let ly = n.y;
        let lz = n.z;

        // Organic breathing + subtle per-node digital micro-jitter during glitch bursts
        const breathe = Math.sin(elapsed * 1.9 + n.phase) * (n.kind === 'water' ? 0.032 : 0.024);
        ly += breathe;
        if (glitchBurst > 0.18 && ((i + Math.floor(elapsed * 24)) % 13 === 0)) {
          lx += (Math.sin(i * 19.7 + elapsed * 60) * 0.12) * glitchBurst;
        }

        // Rotate around Y then X
        const rx = lx * cosY + lz * sinY;
        const rz0 = -lx * sinY + lz * cosY;
        const ry = ly * cosX - rz0 * sinX;
        const rz = ly * sinX + rz0 * cosX;

        const persp = fov / (fov - rz * 0.55);
        let sx = stageX + rx * unitScale * matScale * persp;
        let sy = stageY - ry * unitScale * matScale * persp;

        // Live pointer magnetic repulsion wake
        if (ptrActive) {
          const dx = sx - ptrX;
          const dy = sy - ptrY;
          const dist2 = dx * dx + dy * dy;
          const rad2 = 165 * 165;
          if (dist2 < rad2 && dist2 > 1) {
            const d = Math.sqrt(dist2);
            const push = (1 - d / 165) * (1 - d / 165) * 26;
            sx += (dx / d) * push;
            sy += (dy / d) * push;
          }
        }

        // Expanding radial click shockwave
        if (rippleEnv > 0.02) {
          const dx = sx - pulseScreenX;
          const dy = sy - pulseScreenY;
          const d = Math.hypot(dx, dy) || 1;
          const ringDist = Math.abs(d - rippleRadius);
          if (ringDist < 95) {
            const wave = Math.cos((ringDist / 95) * Math.PI * 0.5) * 24 * rippleEnv;
            sx += (dx / d) * wave;
            sy += (dy / d) * wave;
          }
        }

        projX[i] = sx;
        projY[i] = sy;
        projZ[i] = rz;
        projScale[i] = persp;
      }

      // 3. Draw chromatic RGB glitch echo wireframe pass (offset left/right during glitch spikes)
      const rgbShift = 2.2 + glitchBurst * 11.5;
      ctx.globalCompositeOperation = 'lighter';

      const drawEdgesPass = (offsetX: number, offsetY: number, overrideColor: string | null, alphaMult: number) => {
        for (let i = 0; i < model.edges.length; i++) {
          const e = model.edges[i];
          const depthA = 0.45 + Math.max(0, Math.min(0.55, (projZ[e.a] + 1.5) * 0.22));
          ctx.beginPath();
          ctx.moveTo(projX[e.a] + offsetX, projY[e.a] + offsetY);
          ctx.lineTo(projX[e.b] + offsetX, projY[e.b] + offsetY);
          ctx.strokeStyle = overrideColor ?? e.color;
          ctx.globalAlpha = opacity * e.alpha * depthA * alphaMult;
          ctx.lineWidth = e.width;
          ctx.stroke();
        }
      };

      if (glitchBurst > 0.12) {
        drawEdgesPass(-rgbShift, 0.5, model.glitchA, 0.34 * Math.min(1, glitchBurst * 1.4));
        drawEdgesPass(rgbShift, -0.5, model.glitchB, 0.3 * Math.min(1, glitchBurst * 1.4));
      }

      // Primary crisp wireframe silhouette
      drawEdgesPass(0, 0, null, 0.92);

      // 4. Draw luminous 3D point-cloud nodes (bokeh glints + cursor proximity excitation)
      for (let i = 0; i < nodeCount; i++) {
        const n = model.nodes[i];
        const sx = projX[i];
        const sy = projY[i];
        const depthNorm = Math.max(0.28, Math.min(1.15, (projZ[i] + 1.8) * 0.34));
        let rad = n.r * projScale[i] * (0.78 + depthNorm * 0.28);
        let alpha = n.alpha * depthNorm * opacity;

        if (ptrActive) {
          const d2 = (sx - ptrX) ** 2 + (sy - ptrY) ** 2;
          if (d2 < 140 * 140) {
            const excite = 1 - Math.sqrt(d2) / 140;
            rad += excite * 1.6;
            alpha = Math.min(1, alpha + excite * 0.4);
          }
        }

        ctx.fillStyle = n.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.8, rad), 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Horizontal holographic scan-line tear & digital slice glitching across the object bounding zone
      // Skip self-drawImage readback on narrow/mobile canvases (iOS Safari stalls on GPU->CPU->GPU canvas copies)
      if (glitchBurst > 0.16 && w >= 740) {
        const sliceCount = glitchBurst > 0.55 ? 7 : 3;
        const zoneTop = Math.max(0, Math.floor((stageY - unitScale * 1.65) * dpr));
        const zoneHeight = Math.min(canvas.height - zoneTop, Math.ceil(unitScale * 3.3 * dpr));
        const zoneLeft = Math.max(0, Math.floor((stageX - unitScale * 1.85) * dpr));
        const zoneWidth = Math.min(canvas.width - zoneLeft, Math.ceil(unitScale * 3.7 * dpr));

        if (zoneWidth > 16 && zoneHeight > 16) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = opacity * (0.72 + glitchBurst * 0.25);

          for (let s = 0; s < sliceCount; s++) {
            const seed = Math.sin(elapsed * 47.3 + s * 13.7);
            const bandY = zoneTop + Math.floor(((seed * 0.5 + 0.5) * zoneHeight));
            const bandH = Math.max(3, Math.floor((4 + ((s * 7) % 16)) * dpr));
            const shiftX = Math.round(Math.cos(elapsed * 63.1 + s * 9.1) * (14 + glitchBurst * 34) * dpr);
            if (bandY + bandH < canvas.height) {
              ctx.drawImage(
                canvas,
                zoneLeft,
                bandY,
                zoneWidth,
                bandH,
                zoneLeft + shiftX,
                bandY,
                zoneWidth,
                bandH
              );
              // Subtle neon digital scanline accent on sharpest glitch bands
              if (s % 2 === 0) {
                ctx.fillStyle = s === 0 ? model.glitchB : model.glitchA;
                ctx.globalAlpha = opacity * 0.18 * glitchBurst;
                ctx.fillRect(zoneLeft + shiftX, bandY, zoneWidth, Math.max(1, dpr));
                ctx.globalAlpha = opacity * (0.72 + glitchBurst * 0.25);
              }
            }
          }
        }
      }

      // 6. Subtle sweeping holographic vertical scan beam (signals "materializing live into 3D")
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      const scanPhase = (elapsed * 0.55) % 1;
      const scanY = stageY - unitScale * 1.5 + scanPhase * unitScale * 3.0;
      const scanW = unitScale * 2.8;
      const scanGrad = ctx.createLinearGradient(stageX - scanW * 0.5, scanY, stageX + scanW * 0.5, scanY);
      scanGrad.addColorStop(0, 'rgba(0,0,0,0)');
      scanGrad.addColorStop(0.25, model.glitchA);
      scanGrad.addColorStop(0.5, '#ffffff');
      scanGrad.addColorStop(0.75, model.glitchB);
      scanGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = opacity * (0.16 + glitchBurst * 0.18) * Math.sin(scanPhase * Math.PI);
      ctx.fillStyle = scanGrad;
      ctx.fillRect(stageX - scanW * 0.5, scanY, scanW, 1.5);

      // 7. Live synthesis counter right beneath the holographic wireframe so visitors always see active, honest progress
      const prog = progressRef.current;
      if (prog) {
        ctx.globalCompositeOperation = 'source-over';
        const targetPct = isVisible ? Math.max(0, Math.min(100, prog.percent)) : 100;
        // Bounded sub-phase drift ceilings so long async phases (chunk fetch / WGSL shader compile) feel visibly alive without faking completion
        const phaseCeiling =
          !isVisible || prog.phase === 'ready'
            ? 100
            : prog.phase === 'warmup'
              ? 99
              : prog.phase === 'shaders'
                ? 94
                : prog.phase === 'geometry'
                  ? Math.min(80, Math.max(targetPct + 4, 30))
                  : prog.phase === 'loading'
                    ? 23
                    : 11;

        if (targetPct > displayPct) {
          // Catch up briskly to real reported progress
          const catchupRate = !isVisible || prog.phase === 'ready' ? 18.0 : 9.5;
          displayPct += (targetPct - displayPct) * (1 - Math.exp(-dt * catchupRate));
          if (targetPct - displayPct < 0.35) displayPct = targetPct;
        } else if (isVisible && displayPct < phaseCeiling) {
          // Gentle asymptotic creep toward current phase ceiling while waiting on async I/O or GPU shader compilation
          const creepRate = prog.phase === 'shaders' ? 0.55 : prog.phase === 'loading' ? 0.85 : 0.45;
          displayPct += (phaseCeiling - displayPct) * (1 - Math.exp(-dt * creepRate));
        }

        const pct = Math.max(0, Math.min(100, Math.round(displayPct)));
        const countStr =
          !isVisible || prog.phase === 'ready'
            ? `100%  ·  READY`
            : prog.phase === 'warmup'
              ? `${String(pct).padStart(2, '0')}%  ·  WARMING PIPELINE`
              : prog.phase === 'shaders'
                ? `${String(pct).padStart(2, '0')}%  ·  COMPILING SHADERS`
                : prog.phase === 'loading'
                  ? `${String(pct).padStart(2, '0')}%  ·  LOADING SCENE`
                  : prog.phase === 'geometry' && prog.total > 100
                    ? `${String(pct).padStart(2, '0')}%  ·  SYNTHESIZING ${prog.current.toLocaleString()} / ${prog.total.toLocaleString()}`
                    : `${String(pct).padStart(2, '0')}%  ·  INITIALIZING`;

        const pillY = Math.min(h - 92, stageY + unitScale * 1.38);
        const barW = 168;
        const barX = stageX - barW * 0.5;
        const fillW = (barW * Math.min(100, displayPct)) / 100;

        // Hairline progress track
        ctx.globalAlpha = opacity * 0.24;
        ctx.fillStyle = '#f1f5f0';
        ctx.fillRect(barX, pillY, barW, 2);

        // Bio-Neon Chartreuse live fill
        ctx.globalAlpha = opacity * 0.94;
        ctx.fillStyle = '#aaf714';
        ctx.fillRect(barX, pillY, fillW, 2);

        // Subtle traveling specular pulse inside the filled bar while active so it feels alive
        if (isVisible && pct < 100 && fillW > 10) {
          const pulsePos = ((elapsed * 1.15) % 1) * fillW;
          const pulseGrad = ctx.createLinearGradient(barX + pulsePos - 18, pillY, barX + pulsePos + 18, pillY);
          pulseGrad.addColorStop(0, 'rgba(255,255,255,0)');
          pulseGrad.addColorStop(0.5, 'rgba(255,255,255,0.85)');
          pulseGrad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = pulseGrad;
          ctx.globalAlpha = opacity * 0.85;
          ctx.fillRect(barX, pillY, fillW, 2);
        }

        // Tabular monospace live counter label
        ctx.font = "500 10.5px 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#d6e2d9';
        ctx.globalAlpha = opacity * 0.88;
        ctx.fillText(countStr, stageX, pillY + 8);
      }

      ctx.restore();
    };

    let paused = document.hidden;
    const onVisibilityChange = () => {
      if (document.hidden) {
        paused = true;
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (paused) {
        paused = false;
        lastMs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!paused) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [chapter, mounted]);

  if (!mounted) return null;

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[4] pointer-events-none"
      aria-hidden="true"
    />
  );
}
