# nitro-switchback

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/atahucu-ctrl/nitro-switchback/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/atahucu-ctrl/nitro-switchback/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Nitro Switchback — a top-down 3-lap circuit racer. You are car #7 against three AI rivals on the Switchback Circuit. The twist: glowing **nitro gates** sit on the racing line — drive through one to charge a nitro boost, and gates re-arm every lap. The fastest line is the one that threads the gates; cut a corner and you arrive with an empty tank.

## Run it

```sh
python3 -m http.server --directory game 8000
```

Then open http://localhost:8000/ in a desktop browser. No install, no network — all files are local.

## How to play

- **↑ / W** accelerate · **↓ / S** brake / reverse · **← → / A D** steer · **SPACE** burn nitro.
- Drive through glowing **NITRO gates** to charge a boost (max 3). Gates re-arm each lap.
- Grass slows you hard; skid marks mean you are pushing. Laps only count if you pass all four checkpoints in order — cutting the infield never counts.
- 3 laps, 4 cars. **R** restart · **P** pause · **M** mute · **Enter** start.

## Layout

- `game/` — the game itself, static files only: `index.html`, `styles.css`, `src/` (one file per job: config, track, car, ai, audio, game, render, input, main).
- `screenshots/` — 3 real renders: a race in progress (cover), the how-to-play screen, the results screen.
- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` to the output dir and writes `dossier.json` with the house `buildDossier` library.

---
