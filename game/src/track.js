/**
 * track.js — the circuit. A closed Catmull-Rom spline through hand-placed
 * control points, sampled into a dense polyline. All lookups (nearest
 * sample, edges, curvature) run on the sampled polyline.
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

// Hand-drawn circuit: long bottom straight (start/finish), fast right
// sweeper, twisty top with a dip, tight left hairpin.
export const CONTROL_POINTS = [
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
];

export function buildTrack(points, samplesPerSeg = 48) {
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
  // Rotate samples so index 0 sits on the start line (bottom straight,
  // nearest to x=640, y=712) and cars run in increasing index order.
  let startIdx = 0;
  let best = Infinity;
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(pts[i].x - 640, pts[i].y - 712);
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
  return {
    pts: ptsR,
    heading: headR,
    curve: curveR,
    cum: cumR,
    totalLen: cumR[N],
    N,
    left,
    right,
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
