/**
 * render.js — draws the whole scene on one canvas: grass, track ribbon
 * with curbs and a checkered start line, glowing nitro gates, oil
 * slicks, boost pads, coins, cars with skid marks and nitro flames,
 * particles, floating pickup text, countdown. v2: a follow camera
 * (the world is bigger than the viewport), a minimap, speed lines
 * while boosting, and screen shake on bumps.
 */
import { CONFIG } from "./config.js";

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic decoration: trees kept well clear of the asphalt. */
export function makeTrees(track) {
  const rnd = mulberry32(20261203);
  const trees = [];
  const b = track.bounds;
  let guard = 0;
  while (trees.length < 30 && guard++ < 600) {
    const x = b.x0 + 40 + rnd() * (b.w - 80);
    const y = b.y0 + 40 + rnd() * (b.h - 80);
    let clear = true;
    for (let i = 0; i < track.N; i += 6) {
      const dx = track.pts[i].x - x;
      const dy = track.pts[i].y - y;
      if (dx * dx + dy * dy < (CONFIG.TRACK_HALF + 52) ** 2) {
        clear = false;
        break;
      }
    }
    if (clear) trees.push({ x, y, r: 9 + rnd() * 9 });
  }
  return trees;
}

function tracePath(ctx, pts, close = true) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (close) ctx.closePath();
}

function strokePoly(ctx, pts, width, color, dash = null) {
  ctx.save();
  if (dash) ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  tracePath(ctx, pts);
  ctx.stroke();
  ctx.restore();
}

export function draw(ctx, game) {
  const { track } = game;
  const t = game.time;
  const b = track.bounds;
  const shX = game.shake ? (Math.random() - 0.5) * game.shake : 0;
  const shY = game.shake ? (Math.random() - 0.5) * game.shake : 0;

  ctx.save();
  ctx.translate(-game.cam.x + shX, -game.cam.y + shY);

  // --- grass ---
  const g = ctx.createLinearGradient(0, b.y0, 0, b.y1);
  g.addColorStop(0, "#4c9a4c");
  g.addColorStop(1, "#3d8340");
  ctx.fillStyle = g;
  ctx.fillRect(b.x0, b.y0, b.w, b.h);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  for (let x = b.x0; x < b.x1; x += 160) ctx.fillRect(x, b.y0, 80, b.h);

  // --- trees ---
  for (const tr of game.trees) {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(tr.x + 3, tr.y + 4, tr.r, tr.r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2c6e31";
    ctx.beginPath();
    ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a8a3e";
    ctx.beginPath();
    ctx.arc(tr.x - tr.r * 0.25, tr.y - tr.r * 0.25, tr.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- grandstand on the bottom-left edge (keeps clear of the HUD) ---
  {
    const gx = b.x0 + 40;
    const gy = b.y1 - 64;
    ctx.fillStyle = "#5a6068";
    ctx.fillRect(gx, gy, 300, 46);
    ctx.fillStyle = "#79808a";
    ctx.fillRect(gx, gy, 300, 10);
    const seatColors = ["#e74c3c", "#f1c40f", "#3498db", "#ecf0f1"];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 24; c++) {
        ctx.fillStyle = seatColors[(r * 24 + c) % 4];
        ctx.fillRect(gx + 8 + c * 12, gy + 14 + r * 10, 8, 7);
      }
    }
    ctx.fillStyle = "#20242a";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SWITCHBACK GRANDSTAND", b.cx, gy + 58);
  }

  // --- skid marks ---
  for (const s of game.skids) {
    ctx.strokeStyle = `rgba(15,15,15,${s.alpha * 0.5})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }

  // --- asphalt ribbon ---
  strokePoly(ctx, track.pts, CONFIG.TRACK_HALF * 2, "#33373f");
  strokePoly(ctx, track.pts, CONFIG.TRACK_HALF * 2 - 8, "#3d424c");
  strokePoly(ctx, track.pts, 3, "rgba(255,255,255,0.16)", [26, 34]);
  strokePoly(ctx, track.left, 4, "#f2f2f2");
  strokePoly(ctx, track.right, 4, "#f2f2f2");

  // --- red/white curbs on the outside of corners ---
  for (let i = 0; i < track.N; i += 2) {
    const c = track.curve[i];
    if (Math.abs(c) < 0.011) continue;
    const edge = c > 0 ? track.left : track.right;
    const j = (i + 2) % track.N;
    ctx.strokeStyle = Math.floor(i / 6) % 2 === 0 ? "#e23b3b" : "#f5f5f5";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(edge[i].x, edge[i].y);
    ctx.lineTo(edge[j].x, edge[j].y);
    ctx.stroke();
  }

  // --- checkered start/finish line at sample 0 ---
  {
    const p = track.pts[0];
    const h = track.heading[0];
    const px = Math.cos(h);
    const py = Math.sin(h);
    const nx = -py;
    const ny = px;
    const sq = 13;
    for (let row = -2; row < 2; row++) {
      for (let col = -4; col < 4; col++) {
        const cx = p.x + px * (row * sq + sq / 2) + nx * (col * sq + sq / 2);
        const cy = p.y + py * (row * sq + sq / 2) + ny * (col * sq + sq / 2);
        ctx.fillStyle = (row + col) % 2 === 0 ? "#111" : "#fff";
        ctx.fillRect(cx - sq / 2, cy - sq / 2, sq, sq);
      }
    }
  }

  // --- oil slicks ---
  if (game.oil) {
    for (const o of game.oil) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 3 + o.x * 0.01);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "#1a1030";
      ctx.beginPath();
      ctx.ellipse(o.x, o.y, 24, 16, o.x * 0.001, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7b5cff";
      ctx.globalAlpha = pulse * 0.5;
      ctx.beginPath();
      ctx.ellipse(o.x - 5, o.y - 3, 12, 7, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // --- boost pads ---
  if (game.pads) {
    for (const pad of game.pads) {
      const pulse = 0.6 + 0.4 * Math.sin(t * 5 + pad.y * 0.01);
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.5 * pulse;
      ctx.fillStyle = "#39ff6a";
      ctx.shadowColor = "#39ff6a";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#0a2a12";
      ctx.font = "bold 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("▲", pad.x, pad.y + 5);
      ctx.restore();
    }
  }

  // --- coins ---
  if (game.coins) {
    for (const c of game.coins) {
      if (c.taken) continue;
      const bob = Math.sin(t * 4 + c.x * 0.02) * 2;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      ctx.fillStyle = "#ffd23d";
      ctx.shadowColor = "#ffd23d";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#8a6d00";
      ctx.font = "bold 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("C", 0, 4);
      ctx.restore();
    }
  }

  // --- nitro gates ---
  for (const gate of game.gates) {
    const p = track.pts[gate.sampleIdx];
    const h = track.heading[gate.sampleIdx];
    const px = Math.cos(h);
    const py = Math.sin(h);
    const nx = -py;
    const ny = px;
    const taken = game.player.gatesHit.has(gate.idx);
    const pulse = 0.6 + 0.4 * Math.sin(t * 4 + gate.idx * 1.7);
    ctx.save();
    ctx.globalAlpha = taken ? 0.18 : 0.55 + 0.45 * pulse;
    ctx.strokeStyle = "#22e6ff";
    ctx.shadowColor = "#22e6ff";
    ctx.shadowBlur = 18;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.x - nx * 56, p.y - ny * 56);
    ctx.lineTo(p.x + nx * 56, p.y + ny * 56);
    ctx.stroke();
    // chevrons pointing along the track
    ctx.fillStyle = "#bffcff";
    ctx.shadowBlur = 0;
    for (let k = -1; k <= 1; k++) {
      const cx = p.x + px * (k * 16);
      const cy = p.y + py * (k * 16);
      ctx.beginPath();
      ctx.moveTo(cx + px * 10, cy + py * 10);
      ctx.lineTo(cx - px * 6 + nx * 9, cy - py * 6 + ny * 9);
      ctx.lineTo(cx - px * 6 - nx * 9, cy - py * 6 - ny * 9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (!taken) {
      // Label on the infield side of the gate so it never clips the edge.
      const toCenterX = b.cx - p.x;
      const toCenterY = b.cy - p.y;
      const side = nx * toCenterX + ny * toCenterY >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(p.x + nx * 74 * side, p.y + ny * 74 * side);
      // Keep the text upright: flip it when the track runs right-to-left.
      ctx.rotate(Math.cos(h) < 0 ? h + Math.PI : h);
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#aef4ff";
      ctx.shadowColor = "#22e6ff";
      ctx.shadowBlur = 8;
      ctx.fillText("NITRO", 0, 4);
      ctx.restore();
    }
  }

  // --- particles (dust, sparks) ---
  for (const pt of game.particles) {
    ctx.globalAlpha = Math.max(0, pt.ttl / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // --- cars (rivals first, player on top) ---
  const order = [...game.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of order) drawCar(ctx, car, t);

  // --- floating pickup texts ---
  ctx.textAlign = "center";
  for (const f of game.floaters) {
    ctx.globalAlpha = Math.max(0, f.ttl);
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore(); // end of world space

  // ============ screen space ============
  // --- speed lines while boosting ---
  const pl = game.player;
  if (pl.boosting && game.state === "racing") {
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const y = Math.random() * CONFIG.H;
      const len = 60 + Math.random() * 120;
      const fromLeft = Math.random() < 0.5;
      const x0 = fromLeft ? -20 : CONFIG.W + 20;
      const x1 = fromLeft ? x0 + len : x0 - len;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- minimap (bottom-right) ---
  drawMinimap(ctx, game);

  // --- countdown ---
  if (game.state === "countdown") {
    ctx.fillStyle = "rgba(10,14,20,0.45)";
    ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
    ctx.font = "bold 150px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = game.countdownBeat === "GO" ? "#39ff6a" : "#fff";
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 24;
    ctx.fillText(game.countdownBeat, CONFIG.W / 2, CONFIG.H / 2 + 55);
    ctx.shadowBlur = 0;
  }
}

function drawMinimap(ctx, game) {
  const { track } = game;
  const b = track.bounds;
  const mw = 200;
  const mh = 132;
  const mx = CONFIG.W - mw - 14;
  const my = CONFIG.H - mh - 14;
  const s = Math.min(mw / b.w, mh / b.h);
  const ox = mx + (mw - b.w * s) / 2;
  const oy = my + (mh - b.h * s) / 2;
  ctx.save();
  ctx.fillStyle = "rgba(10,14,20,0.72)";
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx - 6, my - 6, mw + 12, mh + 12, 8);
  ctx.fill();
  ctx.stroke();
  // track outline
  ctx.strokeStyle = "#8a93a3";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i < track.N; i += 4) {
    const x = ox + (track.pts[i].x - b.x0) * s;
    const y = oy + (track.pts[i].y - b.y0) * s;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  // cars
  for (const car of game.cars) {
    const x = ox + (car.x - b.x0) * s;
    const y = oy + (car.y - b.y0) * s;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(x, y, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCar(ctx, car, t) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(2, 4, 19, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  // nitro flame
  if (car.boosting) {
    const fl = 16 + Math.sin(t * 40) * 6 + Math.random() * 6;
    ctx.fillStyle = "#ff9d00";
    ctx.beginPath();
    ctx.moveTo(-17, -6);
    ctx.lineTo(-17 - fl, 0);
    ctx.lineTo(-17, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffe14d";
    ctx.beginPath();
    ctx.moveTo(-17, -3.5);
    ctx.lineTo(-17 - fl * 0.55, 0);
    ctx.lineTo(-17, 3.5);
    ctx.closePath();
    ctx.fill();
  }
  // body
  ctx.fillStyle = car.dark;
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(-18, -10, 36, 20, 6);
    ctx.fill();
  } else {
    ctx.fillRect(-18, -10, 36, 20);
  }
  ctx.fillStyle = car.color;
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(-17, -9, 34, 18, 5);
    ctx.fill();
  } else {
    ctx.fillRect(-17, -9, 34, 18);
  }
  // nose stripe
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(8, -9, 4, 18);
  // windshield + roof
  ctx.fillStyle = "#16222e";
  ctx.fillRect(2, -7, 7, 14);
  ctx.fillStyle = car.dark;
  ctx.fillRect(-6, -7, 7, 14);
  // rear wing
  ctx.fillStyle = car.dark;
  ctx.fillRect(-20, -12, 4, 24);
  // number
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-1, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111";
  ctx.font = "bold 8px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(car.number), -1, 3);
  // brake lights
  if (car.braking) {
    ctx.fillStyle = "#ff2222";
    ctx.shadowColor = "#ff2222";
    ctx.shadowBlur = 10;
    ctx.fillRect(-19, -8, 3, 4);
    ctx.fillRect(-19, 4, 3, 4);
    ctx.shadowBlur = 0;
  }
  // headlights
  ctx.fillStyle = "#fff7ae";
  ctx.fillRect(16, -7, 2, 3);
  ctx.fillRect(16, 4, 2, 3);
  // bump flash ring right after a collision
  if (car.bump > 0.3) {
    ctx.strokeStyle = `rgba(255,255,255,${(car.bump - 0.3) * 3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
