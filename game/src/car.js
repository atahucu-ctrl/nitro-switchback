/**
 * car.js — arcade car physics shared by the player and the rivals.
 * One scalar speed along the heading, steering scaled by speed, grass
 * that drags you down, and a nitro boost. v2 adds: oil-slip, bump
 * cooldowns, and car-to-car collision resolution (pure function, so the
 * headless test can hammer it directly).
 */
import { CONFIG } from "./config.js";
import { nearestSample, wrapDelta } from "./track.js";

export function makeCar(o) {
  return {
    name: o.name,
    color: o.color,
    dark: o.dark,
    number: o.number,
    isPlayer: !!o.isPlayer,
    skill: o.skill ?? 1,
    x: o.x,
    y: o.y,
    angle: o.angle,
    speed: 0,
    nitroCharges: 1, // everyone starts with one charge
    nitroTime: 0,
    sampleIdx: o.sampleIdx ?? 0,
    distToCenter: 0,
    offTrack: false,
    progress: 0, // continuous forward samples travelled
    lap: 1,
    lapStartTime: 0,
    bestLap: null,
    lastLap: null,
    lapTimes: [],
    finishTime: null,
    gatesHit: new Set(),
    topSpeed: 0,
    braking: false,
    boosting: false,
    drift: 0, // 0..1, how hard the car is sliding (skid marks)
    slip: 0, // seconds of oil-slick slip left
    bump: 0, // collision cooldown (s) — also the bump flash timer
    padCooldown: 0, // boost-pad re-arm timer
    coins: 0,
    ai: o.ai ?? null, // rival personality (null for the player)
  };
}

export function stepCar(car, input, dt, track, raceTime) {
  const boosting = car.nitroTime > 0;
  car.boosting = boosting;
  if (boosting) car.nitroTime -= dt;
  if (car.slip > 0) car.slip -= dt;
  if (car.bump > 0) car.bump -= dt;
  if (car.padCooldown > 0) car.padCooldown -= dt;

  let maxSpeed = CONFIG.MAX_SPEED * car.skill;
  let accel = CONFIG.ACCEL;
  if (boosting) {
    maxSpeed *= CONFIG.NITRO_SPEED;
    accel *= CONFIG.NITRO_ACCEL;
  }
  if (car.offTrack) maxSpeed *= CONFIG.OFFTRACK_MAX;

  car.braking = false;
  if (input.up) {
    if (car.speed < maxSpeed) car.speed += accel * dt;
  }
  if (input.down) {
    if (car.speed > 12) {
      car.speed -= CONFIG.BRAKE * dt;
      car.braking = true;
    } else {
      car.speed -= accel * 0.55 * dt; // reverse
      if (car.speed < -CONFIG.REVERSE_MAX) car.speed = -CONFIG.REVERSE_MAX;
    }
  }
  // Drag: rolling + coasting + grass.
  car.speed -= car.speed * CONFIG.DRAG * dt;
  if (!input.up && !input.down) car.speed -= car.speed * CONFIG.COAST_DRAG * dt;
  if (car.offTrack) car.speed -= car.speed * CONFIG.OFFTRACK_DRAG * dt;
  // Oil slip: grip gone, extra slide.
  if (car.slip > 0) car.speed -= car.speed * 0.9 * dt;
  if (car.speed > maxSpeed) car.speed -= (car.speed - maxSpeed) * 3 * dt;

  // Steering: needs motion, bites harder mid-speed, fades at the top.
  // Slipping kills most of the steering.
  const spd = Math.abs(car.speed);
  const grip = Math.min(1, spd / 130);
  const highFade = spd > 300 ? 0.75 : 1;
  const slipFactor = car.slip > 0 ? 0.35 : 1;
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.angle +=
    steer * CONFIG.TURN_RATE * grip * highFade * slipFactor * dt * Math.sign(car.speed || 1);
  if (car.slip > 0) {
    // Wobble while sliding on oil.
    car.angle += Math.sin((raceTime ?? 0) * 22 + car.number * 3) * 0.35 * dt;
  }

  // Drift factor: hard steering at speed lays rubber.
  const target_drift =
    Math.abs(steer) > 0 && spd > 200 ? Math.min(1, (spd - 200) / 140) : 0;
  car.drift += (target_drift - car.drift) * Math.min(1, dt * 6);

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Stay inside the world; soft bounce off the invisible fence.
  const b = track.bounds;
  const m = 14;
  if (car.x < b.x0 + m) {
    car.x = b.x0 + m;
    car.speed *= 0.6;
  }
  if (car.x > b.x1 - m) {
    car.x = b.x1 - m;
    car.speed *= 0.6;
  }
  if (car.y < b.y0 + m) {
    car.y = b.y0 + m;
    car.speed *= 0.6;
  }
  if (car.y > b.y1 - m) {
    car.y = b.y1 - m;
    car.speed *= 0.6;
  }

  // Where are we relative to the track?
  const near = nearestSample(track, car.x, car.y);
  const dIdx = wrapDelta(track, car.sampleIdx, near.idx);
  if (Math.abs(dIdx) < 120) {
    car.progress += Math.max(-6, dIdx);
    car.sampleIdx = near.idx;
  }
  car.distToCenter = near.dist;
  car.offTrack = near.dist > CONFIG.TRACK_HALF + 6;
  car.topSpeed = Math.max(car.topSpeed, spd);

  if (raceTime !== undefined) car._raceTime = raceTime;
}

/**
 * Resolve circle collisions between cars. Pushes overlapping cars apart
 * along the contact normal and bleeds speed off both. Returns the list
 * of pairs that actually bumped this step (respects the per-pair
 * cooldown stored on the cars). Pure: no rendering, no sound.
 * `onBump(a, b)` is called for each fresh bump (particles/sound hook).
 */
export function resolveCollisions(cars, onBump) {
  const r = CONFIG.CAR_RADIUS * 2;
  const bumped = [];
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // Positional separation, split evenly.
      const overlap = (r - d) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      // Fresh bump only if both cars are out of cooldown.
      if (a.bump <= 0 && b.bump <= 0) {
        a.speed *= CONFIG.COLLISION_SPEED_KEEP;
        b.speed *= CONFIG.COLLISION_SPEED_KEEP;
        a.bump = CONFIG.COLLISION_COOLDOWN;
        b.bump = CONFIG.COLLISION_COOLDOWN;
        bumped.push([a, b]);
        if (onBump) onBump(a, b);
      }
    }
  }
  return bumped;
}

/** Spend one nitro charge; returns true if a boost started. */
export function useNitro(car) {
  if (car.nitroCharges <= 0 || car.nitroTime > 0) return false;
  car.nitroCharges -= 1;
  car.nitroTime = CONFIG.NITRO_TIME;
  return true;
}
