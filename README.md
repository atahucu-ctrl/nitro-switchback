# nitro-switchback — Switchback Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/atahucu-ctrl/nitro-switchback/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/atahucu-ctrl/nitro-switchback/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Switchback Grand Prix — a top-down 3-lap circuit racer with a follow camera. You are car #7 against three AI rivals with their own racing lines, mistakes, and tempers. Pick from **3 tracks** (Switchback Circuit, Harbor Loop, Alpine Twist) and **3 difficulties** (Rookie / Pro / Champion).

The twist: glowing **nitro gates** sit on the racing line — drive through one to charge a nitro boost, and gates re-arm every lap. **Boost pads** give a free boost, **coins** (10 = a free nitro) reward the racing line, and **oil slicks** punish it. And **bumping is on** — cars collide now, so trade paint carefully: every hit costs speed.

## Run it

```sh
python3 -m http.server --directory game 8000
```

Then open http://localhost:8000/ in a desktop browser. No install, no network — all files are local.

## How to play

- **↑ / W** accelerate · **↓ / S** brake / reverse · **← → / A D** steer · **SPACE** burn nitro.
- Drive through glowing **NITRO gates** to charge a boost (max 3). Gates re-arm each lap.
- Grass slows you hard; skid marks mean you are pushing. Laps only count if you pass all four checkpoints in order — cutting the infield never counts.
- Live standings show your position and the gap to every rival; the minimap tracks all four cars. Best times are saved per track + difficulty.
- 3 laps, 4 cars. **R** restart · **P** pause · **M** mute · **Enter** start.

## Layout

- `game/` — the game itself, static files only: `index.html`, `styles.css`, `src/` (one file per job: config, track, car, ai, audio, game, render, input, main).
- `screenshots/` — 3 real renders: a race in progress (cover), the track-select menu, the full results screen.
- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` to the output dir and writes `dossier.json` with the house `buildDossier` library.

---
