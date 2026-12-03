/**
 * game.js — Switchback Grand Prix (v2). Race state machine:
 * menu → countdown → racing → finished.
 * v2: 3 tracks + difficulty select, follow camera, car-to-car
 * collisions, oil slicks / boost pads / coins, particles, screen
 * shake, live standings, full results with lap times, best times
 * saved per track + difficulty.
 * Laps only count when the car passes four checkpoints in order, so
 * cutting across the infield never counts. Nitro gates recharge one
 * boost charge each, once per lap.
 */
import { CONFIG, DIFFICULTY } from "./config.js";
import { buildTrack, TRACKS, wrapDelta } from "./track.js";
import { makeCar, stepCar, useNitro, resolveCollisions } from "./car.js";
import { aiInput, makeAi } from "./ai.js";
import { Sfx } from "./audio.js";
import { draw, makeTrees } from "./render.js";
import { mergedInput, takeNitro } from "./input.js";

const CHECKPOINTS = [0.25, 0.5, 0.75, 0.0]; // fractions; 0.0 = start line

const RIVALS = [
  { name: "VEX", color: "#2f7bff", dark: "#17407f", number: 3, skill: 0.97 },
  { name: "NOVA", color: "#a55eff", dark: "#5a2d99", number: 9, skill: 0.93 },
  { name: "BLITZ", color: "#ff4d6d", dark: "#8f2438", number: 5, skill: 0.9 },
];

function ordinal(n) {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

export function fmtTime(s) {
  if (s === null || s === undefined || !isFinite(s)) return "--:--.--";
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(2).padStart(5, "0")}`;
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadBest(trackId, diff) {
  try {
    const raw = window.localStorage.getItem(`sgp_best_${trackId}_${diff}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveBest(trackId, diff, rec) {
  try {
    window.localStorage.setItem(`sgp_best_${trackId}_${diff}`, JSON.stringify(rec));
  } catch {
    /* storage unavailable — best times just don't persist */
  }
}

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.ui = ui;
    this.sfx = new Sfx();
    this.trackIdx = 0;
    this.difficulty = "pro";
    this.raceCount = 0;
    this.loadTrack(0);
    this.time = 0;
    this.state = "menu";
    this.paused = false;
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownBeat = "3";
    this.skids = [];
    this.floaters = [];
    this.particles = [];
    this.toastTimer = null;
    this.results = null;
    this.cam = { x: 0, y: 0 };
    this.shake = 0;
    this.stats = { collisions: 0, coins: 0 };
    this.standingsTick = -1;
    this.resetGrid();
    this.snapCamera();
  }

  loadTrack(idx) {
    this.trackIdx = idx;
    this.trackDef = TRACKS[idx];
    this.track = buildTrack(this.trackDef.points, this.trackDef.startHint);
    this.trees = makeTrees(this.track);
    this.gates = CONFIG.GATE_FRACTIONS.map((f, i) => ({
      idx: i,
      sampleIdx: Math.round(f * this.track.N) % this.track.N,
    }));
  }

  switchTrack(idx) {
    if (idx === this.trackIdx) return;
    this.loadTrack(idx);
    this.resetGrid();
    this.snapCamera();
  }

  setDifficulty(diff) {
    if (!DIFFICULTY[diff]) return;
    this.difficulty = diff;
    this.resetGrid();
  }

  getBests() {
    const out = {};
    for (const t of TRACKS) out[t.id] = loadBest(t.id, this.difficulty);
    return out;
  }

  snapCamera() {
    const p = this.player ?? this.cars?.[0];
    if (!p) return;
    const b = this.track.bounds;
    const tx = p.x - CONFIG.W / 2;
    const ty = p.y - CONFIG.H / 2;
    const loX = Math.min(b.x0, b.x1 - CONFIG.W);
    const hiX = Math.max(b.x0, b.x1 - CONFIG.W);
    const loY = Math.min(b.y0, b.y1 - CONFIG.H);
    const hiY = Math.max(b.y0, b.y1 - CONFIG.H);
    this.cam.x = Math.max(loX, Math.min(hiX, tx));
    this.cam.y = Math.max(loY, Math.min(hiY, ty));
  }

  updateCamera(dt) {
    const p = this.player;
    const b = this.track.bounds;
    const look = CONFIG.CAM_LOOKAHEAD;
    const tx = p.x + Math.cos(p.angle) * p.speed * look - CONFIG.W / 2;
    const ty = p.y + Math.sin(p.angle) * p.speed * look - CONFIG.H / 2;
    const k = Math.min(1, dt * CONFIG.CAM_SMOOTH);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    const loX = Math.min(b.x0, b.x1 - CONFIG.W);
    const hiX = Math.max(b.x0, b.x1 - CONFIG.W);
    const loY = Math.min(b.y0, b.y1 - CONFIG.H);
    const hiY = Math.max(b.y0, b.y1 - CONFIG.H);
    this.cam.x = Math.max(loX, Math.min(hiX, this.cam.x));
    this.cam.y = Math.max(loY, Math.min(hiY, this.cam.y));
    this.shake *= Math.exp(-dt * 5);
    if (this.shake < 0.2) this.shake = 0;
  }

  addShake(v) {
    this.shake = Math.min(14, Math.max(this.shake, v));
  }

  spawnSparks(x, y, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        ttl: 0.35 + Math.random() * 0.3,
        max: 0.65,
        color: Math.random() < 0.5 ? "#ffd23d" : "#ff7a1a",
        size: 2 + Math.random() * 2.5,
      });
    }
    if (this.particles.length > 320) this.particles.splice(0, this.particles.length - 320);
  }

  spawnDust(x, y) {
    this.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 40,
      vy: (Math.random() - 0.5) * 40 - 20,
      ttl: 0.5 + Math.random() * 0.4,
      max: 0.9,
      color: "#c9b18a",
      size: 3 + Math.random() * 3,
    });
    if (this.particles.length > 320) this.particles.splice(0, this.particles.length - 320);
  }

  /** Hazards + coins for this race, seeded so a race is reproducible. */
  buildHazards() {
    const diff = DIFFICULTY[this.difficulty];
    const rng = mulberry32(this.trackIdx * 100003 + 7 + this.raceCount * 7919);
    const N = this.track.N;
    const at = (frac, lateral) => {
      const idx = Math.round(frac * N) % N;
      const p = this.track.pts[idx];
      const h = this.track.heading[idx];
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      return { x: p.x + nx * lateral, y: p.y + ny * lateral, sampleIdx: idx };
    };
    // Shuffle a spread of fractions, take what the difficulty asks for.
    const spread = (list) => {
      const a = [...list];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const oilFracs = spread([0.12, 0.2, 0.3, 0.38, 0.48, 0.55, 0.65, 0.72, 0.82, 0.9]);
    const padFracs = spread([0.06, 0.22, 0.36, 0.52, 0.68, 0.84]);
    // Oil sits just OFF the racing line (25-45 px to either side): a clean
    // line avoids it, a mistake or a shove puts you in it.
    this.oil = oilFracs.slice(0, diff.oil).map((f) => at(f, (rng() < 0.5 ? -1 : 1) * (25 + rng() * 20)));
    this.pads = padFracs.slice(0, diff.pads).map((f) => at(f, (rng() - 0.5) * 30));
    this.coins = [];
    for (let i = 0; i < CONFIG.COINS_PER_RACE; i++) {
      const f = 0.05 + i * 0.09 + (rng() - 0.5) * 0.02;
      const c = at(f, (i % 2 === 0 ? 1 : -1) * 28);
      c.taken = false;
      this.coins.push(c);
    }
  }

  resetGrid() {
    const N = this.track.N;
    const skillMul = DIFFICULTY[this.difficulty].skillMul;
    const defs = [
      { name: "YOU", color: "#ff7a1a", dark: "#8a3d00", number: 7, isPlayer: true, skill: 1 },
      ...RIVALS.map((r, i) => ({
        ...r,
        skill: r.skill * skillMul,
        ai: makeAi(i + 1),
      })),
    ];
    const backs = [46, 58, 70, 82]; // samples behind the start line
    const sides = [-24, 24, -24, 24];
    this.cars = defs.map((d, i) => {
      const idx = (((N - backs[i]) % N) + N) % N;
      const p = this.track.pts[idx];
      const h = this.track.heading[idx];
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      const car = makeCar({
        ...d,
        x: p.x + nx * sides[i],
        y: p.y + ny * sides[i],
        angle: h,
        sampleIdx: idx,
      });
      car.progress = -backs[i];
      car.cpIdx = 0;
      car.lap = 1;
      car.lapStartTime = 0;
      car.bestLap = null;
      car.lastLap = null;
      car.lapTimes = [];
      car.finishTime = null;
      car.gatesHit = new Set();
      car.nitroCharges = 1;
      car.nitroTime = 0;
      car.topSpeed = 0;
      car.coins = 0;
      return car;
    });
    this.player = this.cars[0];
    this.raceTime = 0;
    this.skids = [];
    this.floaters = [];
    this.particles = [];
    this.stats = { collisions: 0, coins: 0 };
    this.standingsTick = -1;
  }

  startRace() {
    this.raceCount += 1;
    this.buildHazards();
    this.resetGrid();
    this.state = "countdown";
    this.paused = false;
    this.countdownT = CONFIG.COUNTDOWN_STEP * 4;
    this.countdownBeat = "3";
    this.sfx.ensure();
    this.ui.menu.classList.add("hidden");
    this.ui.finish.classList.add("hidden");
    this.ui.paused.classList.add("hidden");
    this.snapCamera();
  }

  toMenu() {
    this.resetGrid();
    this.state = "menu";
    this.paused = false;
    this.ui.menu.classList.remove("hidden");
    this.ui.finish.classList.add("hidden");
    this.ui.paused.classList.add("hidden");
    this.sfx.setEngine(0, false);
    this.snapCamera();
  }

  togglePause() {
    if (this.state !== "racing" && this.state !== "countdown") return;
    this.paused = !this.paused;
    this.ui.paused.classList.toggle("hidden", !this.paused);
    this.sfx.setEngine(0, false);
  }

  toast(msg) {
    this.ui.toast.textContent = msg;
    this.ui.toast.classList.remove("hidden");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.ui.toast.classList.add("hidden"), 1600);
  }

  racePosition() {
    const sorted = [...this.cars].sort((a, b) => b.progress - a.progress);
    return sorted.indexOf(this.player) + 1;
  }

  standings() {
    const sorted = [...this.cars].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.progress - a.progress;
    });
    const leader = sorted[0];
    return sorted.map((c, i) => {
      let gap = "";
      if (i > 0) {
        if (c.finishTime !== null && leader.finishTime !== null) {
          gap = `+${(c.finishTime - leader.finishTime).toFixed(2)}s`;
        } else {
          const px = (leader.progress - c.progress) * this.track.pxPerSample;
          gap = `+${Math.max(0, px / 300).toFixed(1)}s`;
        }
      }
      return { pos: i + 1, name: c.name, color: c.color, gap, finished: c.finishTime !== null, isPlayer: c.isPlayer };
    });
  }

  update(dt) {
    this.time += dt;
    for (const s of this.skids) s.alpha -= dt * 0.22;
    this.skids = this.skids.filter((s) => s.alpha > 0);
    for (const f of this.floaters) {
      f.ttl -= dt * 0.8;
      f.y -= 26 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.ttl > 0);
    for (const p of this.particles) {
      p.ttl -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.2 * dt;
      p.vy *= 1 - 2.2 * dt;
    }
    this.particles = this.particles.filter((p) => p.ttl > 0);

    if (this.state === "menu") {
      this.updateCamera(dt * 0.2); // slow drift so the menu scene feels alive
      this.updateHud();
      return;
    }
    if (this.paused) return;

    if (this.state === "countdown") {
      this.countdownT -= dt;
      const beats = ["3", "2", "1", "GO"];
      const elapsed = CONFIG.COUNTDOWN_STEP * 4 - this.countdownT;
      const beat = beats[Math.min(3, Math.max(0, Math.floor(elapsed / CONFIG.COUNTDOWN_STEP)))];
      if (beat !== this.countdownBeat) {
        this.countdownBeat = beat;
        this.sfx.count(beat === "GO");
      }
      if (this.countdownT <= 0) {
        this.state = "racing";
        this.raceTime = 0;
        for (const c of this.cars) c.lapStartTime = 0;
        this.toast("GO!");
      }
      this.updateHud();
      return;
    }
    if (this.state !== "racing" && this.state !== "finished") return;

    if (this.state === "racing") this.raceTime += dt;
    this.updateCamera(dt);

    // --- player ---
    const p = this.player;
    if (this.state === "racing") {
      if (takeNitro() && useNitro(p)) this.sfx.nitro();
      stepCar(p, mergedInput(), dt, this.track, this.raceTime);
    } else {
      stepCar(p, { up: false, down: false, left: false, right: false }, dt, this.track);
    }

    // --- rivals keep racing their line even after finishing ---
    for (const car of this.cars) {
      if (car.isPlayer) continue;
      const { input, wantNitro } = aiInput(car, this.track, p.progress, dt);
      if (wantNitro) useNitro(car);
      stepCar(car, input, dt, this.track, this.raceTime);
    }

    // --- car-to-car collisions ---
    resolveCollisions(this.cars, (a, b) => {
      this.stats.collisions += 1;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      this.spawnSparks(mx, my, 10);
      this.sfx.thud();
      if (a.isPlayer || b.isPlayer) this.addShake(7);
    });

    // --- hazards + coins ---
    for (const car of this.cars) this.checkHazards(car);

    // --- dust when sliding off-track ---
    for (const car of this.cars) {
      if (car.offTrack && Math.abs(car.speed) > 150 && Math.random() < dt * 18) {
        const bx = car.x - Math.cos(car.angle) * 14;
        const by = car.y - Math.sin(car.angle) * 14;
        this.spawnDust(bx, by);
      }
    }

    // --- skid marks from hard cornering ---
    for (const car of this.cars) {
      if (car.drift > 0.45 && Math.abs(car.speed) > 150) {
        const bx = car.x - Math.cos(car.angle) * 14;
        const by = car.y - Math.sin(car.angle) * 14;
        const nx = -Math.sin(car.angle);
        const ny = Math.cos(car.angle);
        const vx = Math.cos(car.angle) * car.speed * dt;
        const vy = Math.sin(car.angle) * car.speed * dt;
        this.skids.push(
          { x1: bx + nx * 7, y1: by + ny * 7, x2: bx + nx * 7 - vx, y2: by + ny * 7 - vy, alpha: 1 },
          { x1: bx - nx * 7, y1: by - ny * 7, x2: bx - nx * 7 - vx, y2: by - ny * 7 - vy, alpha: 1 },
        );
        if (this.skids.length > 360) this.skids.splice(0, this.skids.length - 360);
      }
    }

    // --- gates, checkpoints, laps ---
    for (const car of this.cars) this.checkCarProgress(car);

    this.sfx.setEngine(
      Math.min(1, Math.abs(p.speed) / CONFIG.MAX_SPEED),
      this.state === "racing",
    );
    this.updateHud();
  }

  checkHazards(car) {
    if (!this.oil) return;
    // Oil slicks: slip + wobble.
    for (const o of this.oil) {
      if (car.slip <= 0 && Math.hypot(o.x - car.x, o.y - car.y) < CONFIG.OIL_RADIUS) {
        car.slip = 0.9;
        if (car.isPlayer) {
          this.sfx.slip();
          this.floaters.push({ x: car.x, y: car.y - 32, text: "OIL!", ttl: 1, color: "#c9a0ff" });
        }
      }
    }
    // Boost pads: free 1.2 s boost, re-arms after 1 s.
    for (const pad of this.pads) {
      if (car.padCooldown <= 0 && Math.hypot(pad.x - car.x, pad.y - car.y) < CONFIG.PAD_RADIUS) {
        car.padCooldown = 1.0;
        car.nitroTime = Math.max(car.nitroTime, 1.2);
        if (car.isPlayer) {
          this.sfx.nitro();
          this.addShake(3);
          this.floaters.push({ x: car.x, y: car.y - 32, text: "BOOST!", ttl: 1, color: "#7df3ff" });
        }
      }
    }
    // Coins: player only. 10 coins = one free nitro charge.
    if (car.isPlayer) {
      for (const c of this.coins) {
        if (c.taken) continue;
        if (Math.hypot(c.x - car.x, c.y - car.y) < CONFIG.COIN_RADIUS) {
          c.taken = true;
          car.coins += 1;
          this.stats.coins += 1;
          this.sfx.coin();
          if (car.coins % CONFIG.COINS_PER_NITRO === 0 && car.nitroCharges < CONFIG.MAX_CHARGES) {
            car.nitroCharges += 1;
            this.floaters.push({ x: car.x, y: car.y - 32, text: "+1 NITRO!", ttl: 1, color: "#ffd23d" });
          } else {
            this.floaters.push({ x: car.x, y: car.y - 32, text: "+1 COIN", ttl: 1, color: "#ffd23d" });
          }
        }
      }
    }
  }

  checkCarProgress(car) {
    // Nitro gates: one charge each, once per lap.
    for (const g of this.gates) {
      if (car.gatesHit.has(g.idx)) continue;
      const gp = this.track.pts[g.sampleIdx];
      if (Math.hypot(gp.x - car.x, gp.y - car.y) < CONFIG.GATE_RADIUS) {
        car.gatesHit.add(g.idx);
        if (car.nitroCharges < CONFIG.MAX_CHARGES) car.nitroCharges += 1;
        if (car.isPlayer) {
          this.sfx.chime();
          this.floaters.push({ x: car.x, y: car.y - 32, text: "+NITRO", ttl: 1, color: "#7df3ff" });
        }
      }
    }
    if (car.finishTime !== null) return;
    // Checkpoints in order; only then does the start line count a lap.
    const N = this.track.N;
    const cpSample = Math.round(CHECKPOINTS[car.cpIdx] * N) % N;
    if (Math.abs(wrapDelta(this.track, car.sampleIdx, cpSample)) < 28) {
      car.cpIdx += 1;
      if (car.cpIdx >= CHECKPOINTS.length) {
        car.cpIdx = 0;
        const lapTime = this.raceTime - car.lapStartTime;
        car.lastLap = lapTime;
        car.lapTimes.push(lapTime);
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapStartTime = this.raceTime;
        car.gatesHit = new Set();
        car.lap += 1;
        if (car.isPlayer) {
          if (car.lap > CONFIG.LAPS) this.finishRace();
          else this.toast(car.lap === CONFIG.LAPS ? "FINAL LAP!" : `LAP ${car.lap}/${CONFIG.LAPS}`);
        } else if (car.lap > CONFIG.LAPS) {
          car.finishTime = this.raceTime;
        }
      }
    }
  }

  finishRace() {
    const p = this.player;
    p.finishTime = this.raceTime;
    this.state = "finished";
    this.sfx.fanfare();
    this.sfx.setEngine(0, false);
    const order = [...this.cars].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.progress - a.progress;
    });
    const pos = order.indexOf(p) + 1;
    const prevBest = loadBest(this.trackDef.id, this.difficulty);
    const isNewBest = !prevBest || p.finishTime < prevBest.total;
    if (isNewBest) {
      saveBest(this.trackDef.id, this.difficulty, { total: p.finishTime, bestLap: p.bestLap });
    }
    this.results = {
      pos,
      total: p.finishTime,
      best: p.bestLap,
      topSpeedKmh: Math.round(p.topSpeed * 0.55),
      coins: p.coins,
      lapTimes: [...p.lapTimes],
      collisions: this.stats.collisions,
      trackName: this.trackDef.name,
      difficulty: DIFFICULTY[this.difficulty].label,
      isNewBest,
      prevBest: prevBest ? prevBest.total : null,
      order: order.map((c) => ({
        name: c.name,
        color: c.color,
        isPlayer: c.isPlayer,
        total: c.finishTime,
        bestLap: c.bestLap,
      })),
    };
    const r = this.results;
    this.ui.resTitle.textContent =
      pos === 1 ? "🏆 YOU WIN!" : pos === 2 ? "2nd — so close!" : `${ordinal(pos)} — good race!`;
    this.ui.resPos.textContent = `${ordinal(pos)} of 4`;
    this.ui.resTime.textContent = fmtTime(p.finishTime);
    this.ui.resBest.textContent = fmtTime(p.bestLap);
    this.ui.resTop.textContent = `${r.topSpeedKmh} km/h`;
    this.ui.resCoins.textContent = `${p.coins} / ${CONFIG.COINS_PER_RACE}`;
    this.ui.resTrack.textContent = `${this.trackDef.name} · ${DIFFICULTY[this.difficulty].label}`;
    this.ui.resLaps.innerHTML = r.lapTimes
      .map((t, i) => `<tr><td>Lap ${i + 1}</td><td>${fmtTime(t)}</td></tr>`)
      .join("");
    this.ui.resStandings.innerHTML = r.order
      .map(
        (c, i) =>
          `<tr><td>${ordinal(i + 1)}</td><td><span class="dot" style="background:${c.color}"></span>${c.name}${c.isPlayer ? " (YOU)" : ""}</td><td>${c.total !== null ? fmtTime(c.total) : "—"}</td><td>${c.bestLap ? fmtTime(c.bestLap) : "—"}</td></tr>`,
      )
      .join("");
    this.ui.resBestSaved.textContent = isNewBest
      ? "★ New best time for this track + difficulty!"
      : prevBest
        ? `Best on this track: ${fmtTime(prevBest)}`
        : "";
    this.ui.finish.classList.remove("hidden");
  }

  updateHud() {
    const h = this.ui;
    const p = this.player;
    const pos = this.state === "menu" ? null : this.racePosition();
    h.lap.textContent = `LAP ${Math.min(p.lap, CONFIG.LAPS)}/${CONFIG.LAPS}`;
    h.pos.textContent = pos === null ? "–" : ordinal(pos);
    h.pos.classList.toggle("first", pos === 1);
    h.time.textContent = fmtTime(
      this.state === "racing" || this.state === "finished" ? this.raceTime : 0,
    );
    h.best.textContent = p.bestLap ? fmtTime(p.bestLap) : "--:--.--";
    h.speed.textContent = String(Math.round(Math.abs(p.speed) * 0.55));
    h.coins.textContent = `${p.coins}`;
    h.nitro.textContent =
      "●".repeat(p.nitroCharges) + "○".repeat(CONFIG.MAX_CHARGES - p.nitroCharges);
    h.nitro.classList.toggle("full", p.nitroCharges === CONFIG.MAX_CHARGES);
    // Live standings, throttled to 4 Hz.
    if (h.standings && (this.state === "racing" || this.state === "finished")) {
      const tick = Math.floor(this.raceTime * 4);
      if (tick !== this.standingsTick) {
        this.standingsTick = tick;
        h.standings.innerHTML = this.standings()
          .map(
            (s) =>
              `<div class="st-row${s.isPlayer ? " me" : ""}"><span class="st-pos">${s.pos}</span><span class="dot" style="background:${s.color}"></span><span class="st-name">${s.name}</span><span class="st-gap">${s.gap}</span></div>`,
          )
          .join("");
      }
    }
  }

  render() {
    draw(this.ctx, this);
  }
}
