/**
 * game.js — race state machine: menu → countdown → racing → finished.
 * Laps only count when the car passes four checkpoints in order, so
 * cutting across the infield never counts. Nitro gates recharge one
 * boost charge each, once per lap.
 */
import { CONFIG } from "./config.js";
import { buildTrack, CONTROL_POINTS, wrapDelta } from "./track.js";
import { makeCar, stepCar, useNitro } from "./car.js";
import { aiInput } from "./ai.js";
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

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.ui = ui;
    this.sfx = new Sfx();
    this.track = buildTrack(CONTROL_POINTS);
    this.trees = makeTrees(this.track);
    this.gates = CONFIG.GATE_FRACTIONS.map((f, idx) => ({
      idx,
      sampleIdx: Math.round(f * this.track.N) % this.track.N,
    }));
    this.time = 0;
    this.state = "menu";
    this.paused = false;
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownBeat = "3";
    this.skids = [];
    this.floaters = [];
    this.toastTimer = null;
    this.results = null;
    this.resetGrid();
  }

  resetGrid() {
    const N = this.track.N;
    const defs = [
      { name: "YOU", color: "#ff7a1a", dark: "#8a3d00", number: 7, isPlayer: true, skill: 1 },
      ...RIVALS,
    ];
    const backs = [46, 62, 78, 94]; // samples behind the start line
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
      car.finishTime = null;
      car.gatesHit = new Set();
      car.nitroCharges = 1;
      car.nitroTime = 0;
      car.topSpeed = 0;
      return car;
    });
    this.player = this.cars[0];
    this.raceTime = 0;
    this.skids = [];
    this.floaters = [];
  }

  startRace() {
    this.resetGrid();
    this.state = "countdown";
    this.paused = false;
    this.countdownT = CONFIG.COUNTDOWN_STEP * 4;
    this.countdownBeat = "3";
    this.sfx.ensure();
    this.ui.menu.classList.add("hidden");
    this.ui.finish.classList.add("hidden");
    this.ui.paused.classList.add("hidden");
  }

  toMenu() {
    this.resetGrid();
    this.state = "menu";
    this.paused = false;
    this.ui.menu.classList.remove("hidden");
    this.ui.finish.classList.add("hidden");
    this.ui.paused.classList.add("hidden");
    this.sfx.setEngine(0, false);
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

  update(dt) {
    this.time += dt;
    for (const s of this.skids) s.alpha -= dt * 0.22;
    this.skids = this.skids.filter((s) => s.alpha > 0);
    for (const f of this.floaters) {
      f.ttl -= dt * 0.8;
      f.y -= 26 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.ttl > 0);

    if (this.state === "menu") {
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
      const { input, wantNitro } = aiInput(car, this.track, p.progress);
      if (wantNitro) useNitro(car);
      stepCar(car, input, dt, this.track, this.raceTime);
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
    const ahead = this.cars.filter(
      (c) => !c.isPlayer && c.finishTime !== null && c.finishTime < p.finishTime,
    ).length;
    const pos = ahead + 1;
    this.results = {
      pos,
      total: p.finishTime,
      best: p.bestLap,
      topSpeedKmh: Math.round(p.topSpeed * 0.55),
    };
    this.ui.resPos.textContent = `${ordinal(pos)} of 4`;
    this.ui.resTime.textContent = fmtTime(p.finishTime);
    this.ui.resBest.textContent = fmtTime(p.bestLap);
    this.ui.resTop.textContent = `${this.results.topSpeedKmh} km/h`;
    this.ui.resTitle.textContent =
      pos === 1 ? "🏆 YOU WIN!" : pos === 2 ? "2nd — so close!" : `${ordinal(pos)} — good race!`;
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
    h.nitro.textContent =
      "●".repeat(p.nitroCharges) + "○".repeat(CONFIG.MAX_CHARGES - p.nitroCharges);
    h.nitro.classList.toggle("full", p.nitroCharges === CONFIG.MAX_CHARGES);
  }

  render() {
    draw(this.ctx, this);
  }
}
