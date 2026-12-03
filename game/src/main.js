/**
 * main.js — bootstrap: wire the canvas, HUD, buttons and keyboard, run
 * the loop. window.__race is a tiny read-only-ish debug hook the local
 * headless test uses to autopilot the car and speed up time; it changes
 * nothing about how the game plays for a human.
 */
import { Game, fmtTime } from "./game.js";
import { TRACKS } from "./track.js";
import { DIFFICULTY_ORDER, DIFFICULTY } from "./config.js";
import { aiInput } from "./ai.js";
import { initInput, drive } from "./input.js";

const canvas = document.getElementById("game");
const ui = {
  lap: document.getElementById("hud-lap"),
  pos: document.getElementById("hud-pos"),
  time: document.getElementById("hud-time"),
  best: document.getElementById("hud-best"),
  speed: document.getElementById("hud-speed"),
  coins: document.getElementById("hud-coins"),
  nitro: document.getElementById("hud-nitro"),
  toast: document.getElementById("toast"),
  menu: document.getElementById("menu"),
  finish: document.getElementById("finish"),
  paused: document.getElementById("paused"),
  standings: document.getElementById("standings"),
  resTitle: document.getElementById("res-title"),
  resPos: document.getElementById("res-pos"),
  resTime: document.getElementById("res-time"),
  resBest: document.getElementById("res-best"),
  resTop: document.getElementById("res-top"),
  resCoins: document.getElementById("res-coins"),
  resTrack: document.getElementById("res-track"),
  resLaps: document.getElementById("res-laps"),
  resStandings: document.getElementById("res-standings"),
  resBestSaved: document.getElementById("res-best-saved"),
};

const game = new Game(canvas, ui);

// --- menu: track cards + difficulty ---
const trackList = document.getElementById("track-list");
const diffRow = document.getElementById("diff-row");

function refreshMenu() {
  const bests = game.getBests();
  trackList.innerHTML = TRACKS.map((t, i) => {
    const best = bests[t.id];
    return `<button class="track-card${i === game.trackIdx ? " selected" : ""}" data-track="${i}">
      <span class="tc-name">${t.name}</span>
      <span class="tc-meta">${t.length} · ${t.difficulty}</span>
      <span class="tc-desc">${t.desc}</span>
      <span class="tc-best">${best ? `★ Best: ${fmtTime(best.total)}` : "No best time yet"}</span>
    </button>`;
  }).join("");
  diffRow.innerHTML = DIFFICULTY_ORDER.map(
    (d) =>
      `<button class="diff-btn${d === game.difficulty ? " selected" : ""}" data-diff="${d}" title="${DIFFICULTY[d].tag}">${DIFFICULTY[d].label}</button>`,
  ).join("");
  trackList.querySelectorAll("[data-track]").forEach((el) => {
    el.addEventListener("click", () => {
      game.switchTrack(Number(el.dataset.track));
      refreshMenu();
    });
  });
  diffRow.querySelectorAll("[data-diff]").forEach((el) => {
    el.addEventListener("click", () => {
      game.setDifficulty(el.dataset.diff);
      refreshMenu();
    });
  });
}
refreshMenu();

initInput({
  onEnter: () => {
    if (game.state === "menu" || game.state === "finished") game.startRace();
  },
  onRestart: () => {
    if (game.state !== "menu") game.startRace();
  },
  onPause: () => game.togglePause(),
  onMute: () => {
    game.sfx.muted = !game.sfx.muted;
  },
});

document.getElementById("btn-start").addEventListener("click", () => game.startRace());
document.getElementById("btn-again").addEventListener("click", () => game.startRace());
document.getElementById("btn-menu").addEventListener("click", () => {
  game.toMenu();
  refreshMenu();
});

let last = performance.now();
let timeScale = 1;
function loop(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // Substep so physics stays stable even at high timeScale (test only).
  const dt = rawDt * timeScale;
  const steps = Math.max(1, Math.ceil(dt / (1 / 30)));
  for (let i = 0; i < steps; i++) game.update(dt / steps);
  game.render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__race = {
  game,
  drive,
  aiInput,
  state: () => ({
    state: game.state,
    track: game.trackDef.id,
    difficulty: game.difficulty,
    lap: game.player.lap,
    pos: game.racePosition(),
    progress: Math.round(game.player.progress),
    speed: Math.round(game.player.speed),
    x: Math.round(game.player.x),
    y: Math.round(game.player.y),
    angle: game.player.angle,
    sampleIdx: game.player.sampleIdx,
    dist: Math.round(game.player.distToCenter),
    offTrack: game.player.offTrack,
    nitro: game.player.nitroCharges,
    coins: game.player.coins,
    collisions: game.stats.collisions,
    raceTime: game.raceTime,
    results: game.results,
    cam: { x: Math.round(game.cam.x), y: Math.round(game.cam.y) },
    rivals: game.cars.filter((c) => !c.isPlayer).map((c) => ({
      name: c.name,
      lap: c.lap,
      progress: Math.round(c.progress),
      finishTime: c.finishTime,
    })),
  }),
  selectTrack: (i) => {
    game.switchTrack(i);
    refreshMenu();
  },
  selectDifficulty: (d) => {
    game.setDifficulty(d);
    refreshMenu();
  },
  setTimeScale: (v) => {
    timeScale = v;
  },
};
