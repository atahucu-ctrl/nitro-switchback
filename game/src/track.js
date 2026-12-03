/**
 * track.js — the circuits. Three closed Catmull-Rom splines through
 * hand-placed control points, sampled into dense polylines. All lookups
 * (nearest sample, edges, curvature) run on the sampled polyline.
 * The world is ~2400x1600 per track; the camera follows the player.
 */

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

// v1 Switchback points, scaled x1.9 into the bigger world.
const S1 = [
  { x: 320, y: 680 },
  { x: 640, y: 712 },
  { x: 960, y: 680 },
  { x: 1120, y: 560 },
  { x: 1150, y: 380 },
  { x: 1030, y: 220 },
  { x: 820, y: 160 },
  { x: 600, y: 210 },
  { x: 420, y: 140 },
  { x: 220, y: 230 },
  { x: 150, y: 420 },
  { x: 210, y: 590 },
].map((p) => ({ x: Math.round(p.x * 1.9), y: Math.round(p.y * 1.9) }));

export const TRACKS = [
  {
    id: "switchback",
    name: "Switchback Circuit",
    desc: "Fast sweeper, twisty top, hairpin.",
    length: "4.2 km",
    difficulty: "Medium",
    points: S1,
    startHint: { x: 1216, y: 1353 }, // bottom straight, start/finish
  },
  {
    id: "harbor",
    name: "Harbor Loop",
    desc: "Long straights, wide fast corners.",
    length: "5.1 km",
    difficulty: "Easy",
    points: [
      { x: 400, y: 1300 },
      { x: 1100, y: 1420 },
      { x: 1800, y: 1350 },
      { x: 2150, y: 1100 },
      { x: 2200, y: 700 },
      { x: 1950, y: 350 },
      { x: 1400, y: 250 },
      { x: 800, y: 300 },
      { x: 450, y: 550 },
      { x: 350, y: 950 },
    ],
    startHint: { x: 1100, y: 1420 },
  },
  {
    id: "alpine",
    name: "Alpine Twist",
    desc: "Double hairpin, technical, no mercy.",
    length: "4.6 km",
    difficulty: "Hard",
    points: [
      { x: 600, y: 1250 },
      { x: 1200, y: 1400 },
      { x: 1900, y: 1250 },
      { x: 2200, y: 950 },
      { x: 2050, y: 650 },
      { x: 1700, y: 550 },
      { x: 1500, y: 850 },
      { x: 1200, y: 950 },
      { x: 1000, y: 600 },
      { x: 700, y: 450 },
      { x: 400, y: 700 },
      { x: 350, y: 1000 },
    ],
    startHint: { x: 1200, y: 1400 },
  },
];

// Backwards-compat: the old single-track export.
export const CONTROL_POINTS = TRACKS[0].points;

export function buildTrack(points, startHint, samplesPerSeg = 48) {
  const n = points.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < samplesPerSeg; s++) {
      pts.push(catmullRom(p0, p1, p2, p3, s / samplesPerSeg));
    }
  }
  const N = pts.length;
  // Cumulative length + per-sample heading + curvature.
  const cum = new Array(N + 1).fill(0);
  const heading = new Array(N);
  const curve = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % N];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    cum[i + 1] = cum[i] + Math.hypot(dx, dy);
    heading[i] = Math.atan2(dy, dx);
  }
  for (let i = 0; i < N; i++) {
    let d = heading[(i + 1) % N] - heading[i];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curve[i] = d;
  }
  const totalLen = cum[N];
  // Rotate samples so index 0 sits on the start line (nearest to the
  // hint) and cars run in increasing index order.
  const hint = startHint ?? { x: 640, y: 712 };
  let startIdx = 0;
  let best = Infinity;
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(pts[i].x - hint.x, pts[i].y - hint.y);
    if (d < best) {
      best = d;
      startIdx = i;
    }
  }
  const rot = (arr) => arr.slice(startIdx).concat(arr.slice(0, startIdx));
  const ptsR = rot(pts);
  const headR = rot(heading);
  const curveR = rot(curve);
  const cumR = new Array(N + 1).fill(0);
  for (let i = 0; i < N; i++) {
    const a = ptsR[i];
    const b = ptsR[(i + 1) % N];
    cumR[i + 1] = cumR[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  // Edge polylines (left/right of the direction of travel).
  const left = [];
  const right = [];
  for (let i = 0; i < N; i++) {
    const h = headR[i];
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    left.push({ x: ptsR[i].x + nx * 56, y: ptsR[i].y + ny * 56 });
    right.push({ x: ptsR[i].x - nx * 56, y: ptsR[i].y - ny * 56 });
  }
  // World bounds from the control points, with a margin.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const bounds = {
    x0: Math.max(0, minX - 160),
    y0: Math.max(0, minY - 160),
    x1: maxX + 160,
    y1: maxY + 160,
  };
  bounds.w = bounds.x1 - bounds.x0;
  bounds.h = bounds.y1 - bounds.y0;
  bounds.cx = (bounds.x0 + bounds.x1) / 2;
  bounds.cy = (bounds.y0 + bounds.y1) / 2;
  return {
    pts: ptsR,
    heading: headR,
    curve: curveR,
    cum: cumR,
    totalLen: cumR[N],
    N,
    left,
    right,
    bounds,
    pxPerSample: cumR[N] / N,
  };
}

/** Index of the sample nearest (x, y); searches the whole loop. */
export function nearestSample(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  const pts = track.pts;
  for (let i = 0; i < track.N; i++) {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { idx: best, dist: Math.sqrt(bestD) };
}

/** Signed forward step between two sample indices on the loop. */
export function wrapDelta(track, from, to) {
  let d = to - from;
  const N = track.N;
  if (d > N / 2) d -= N;
  if (d < -N / 2) d += N;
  return d;
}
