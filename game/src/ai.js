/**
 * ai.js — rival drivers with personalities. Each one chases a look-ahead
 * point on its own offset racing line, brakes for corners, and burns
 * nitro on the straights. Aggression sets how hard they push and how
 * often they burn nitro; every rival occasionally runs wide in a corner
 * (a mistake) so overtakes happen and the pack never feels scripted.
 * A little rubber-banding keeps it a race instead of a parade.
 */
import { CONFIG } from "./config.js";

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Fresh personality state for one rival. */
export function makeAi(seed) {
  return {
    offset: (seed - 1) * 18, // lateral line offset in px (-18/0/+18)
    aggression: 0.92 + seed * 0.05, // 0.97 / 1.02 / 1.07
    mistakeT: 0, // seconds of "running wide" left
    mistakeIn: 6 + seed * 4, // seconds until the next possible mistake
  };
}

export function aiInput(car, track, playerProgress, dt = 1 / 60) {
  const N = track.N;
  const spd = Math.abs(car.speed);
  const ai = car.ai ?? { offset: 0, aggression: 1, mistakeT: 0, mistakeIn: 99 };

  // Mistakes: occasionally run wide for a moment.
  if (ai.mistakeT > 0) {
    ai.mistakeT -= dt;
  } else {
    ai.mistakeIn -= dt;
    if (ai.mistakeIn <= 0) {
      ai.mistakeT = 0.5 + Math.random() * 0.9;
      ai.mistakeIn = 9 + Math.random() * 12;
    }
  }
  const wide = ai.mistakeT > 0 ? 2.2 : 1;

  // Look further ahead the faster we go; aim at our own offset line.
  const look = Math.round(10 + spd * 0.055);
  const ti = (car.sampleIdx + look) % N;
  const target = track.pts[ti];
  const h = track.heading[ti];
  const nx = -Math.sin(h);
  const ny = Math.cos(h);
  const off = ai.offset * wide;
  const tx = target.x + nx * off;
  const ty = target.y + ny * off;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = angDiff(desired, car.angle);

  // Corner ahead? Ease off: average curvature over the next stretch.
  let curveAhead = 0;
  for (let i = 0; i < 26; i++) {
    curveAhead += Math.abs(track.curve[(car.sampleIdx + i) % N]);
  }
  const corner = curveAhead > 0.55;
  const rubber =
    playerProgress !== undefined
      ? Math.max(-0.04, Math.min(0.04, (playerProgress - car.progress) * 0.000004))
      : 0;
  const targetSpeed =
    CONFIG.MAX_SPEED *
    car.skill *
    ai.aggression *
    (corner ? 0.58 : 1) *
    (1 + rubber);

  const input = { up: false, down: false, left: false, right: false };
  if (Math.abs(diff) > 1.35 && spd > 210) {
    input.down = true; // too sideways: brake, don't plough on
  } else if (spd < targetSpeed) {
    input.up = true;
  } else if (spd > targetSpeed + 40) {
    input.down = true;
  } else {
    input.up = true;
  }
  if (diff > 0.06) input.right = true;
  else if (diff < -0.06) input.left = true;

  // Nitro on a straight: the AI plays the same game as the player.
  // Aggressive drivers burn it more often.
  const wantNitro =
    !corner &&
    car.nitroCharges > 0 &&
    car.nitroTime <= 0 &&
    spd > 200 &&
    Math.random() < ai.aggression;
  return { input, wantNitro };
}
