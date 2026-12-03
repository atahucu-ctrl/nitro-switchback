/**
 * ai.js — rival drivers. Each one chases a look-ahead point on the racing
 * line, brakes for corners, and burns nitro on the straights when a gate
 * is coming up. Slightly different skill per driver, tiny rubber-banding
 * so the pack stays a race instead of a parade.
 */
import { CONFIG } from "./config.js";

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function aiInput(car, track, playerProgress) {
  const N = track.N;
  const spd = Math.abs(car.speed);
  // Look further ahead the faster we go.
  const look = Math.round(10 + spd * 0.055);
  const target = track.pts[(car.sampleIdx + look) % N];
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const diff = angDiff(desired, car.angle);

  // Corner ahead? Ease off: average curvature over the next stretch.
  let curveAhead = 0;
  for (let i = 0; i < 26; i++) {
    curveAhead += Math.abs(track.curve[(car.sampleIdx + i) % N]);
  }
  const corner = curveAhead > 0.55;
  const rubber =
    playerProgress !== undefined
      ? Math.max(-0.04, Math.min(0.05, (playerProgress - car.progress) * 0.000004))
      : 0;
  const targetSpeed =
    CONFIG.MAX_SPEED * car.skill * (corner ? 0.6 : 1) * (1 + rubber);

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
  const wantNitro = !corner && car.nitroCharges > 0 && car.nitroTime <= 0 && spd > 200;
  return { input, wantNitro };
}
