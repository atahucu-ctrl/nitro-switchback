/**
 * main.js — bootstrap: wire the canvas, HUD, buttons and keyboard, run
 * the loop. window.__race is a tiny read-only-ish debug hook the local
 * headless test uses to autopilot the car and speed up time; it changes
 * nothing about how the game plays for a human.
 */
import { Game } from "./game.js";
import { initInput, drive } from "./input.js";

const canvas = document.getElementById("game");
const ui = {
  lap: document.getElementById("hud-lap"),
  pos: document.getElementById("hud-pos"),
  time: document.getElementById("hud-time"),
  best: document.getElementById("hud-best"),
  speed: document.getElementById("hud-speed"),
  nitro: document.getElementById("hud-nitro"),
  toast: document.getElementById("toast"),
  menu: document.getElementById("menu"),
  finish: document.getElementById("finish"),
  paused: document.getElementById("paused"),
  resTitle: document.getElementById("res-title"),
  resPos: document.getElementById("res-pos"),
  resTime: document.getElementById("res-time"),
  resBest: document.getElementById("res-best"),
  resTop: document.getElementById("res-top"),
};

const game = new Game(canvas, ui);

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
document.getElementById("btn-menu").addEventListener("click", () => game.toMenu());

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
  state: () => ({
    state: game.state,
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
    raceTime: game.raceTime,
    rivals: game.cars.filter((c) => !c.isPlayer).map((c) => ({
      name: c.name,
      lap: c.lap,
      progress: Math.round(c.progress),
      finishTime: c.finishTime,
    })),
  }),
  setTimeScale: (v) => {
    timeScale = v;
  },
};
