/**
 * car.js — arcade car physics shared by the player and the rivals.
 * One scalar speed along the heading, steering scaled by speed, grass
 * that drags you down, and a nitro boost.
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
    finishTime: null,
    gatesHit: new Set(),
    topSpeed: 0,
    braking: false,
    boosting: false,
    drift: 0, // 0..1, how hard the car is sliding (skid marks)
  };
}

export function stepCar(car, input, dt, track, raceTime) {
  const boosting = car.nitroTime > 0;
  car.boosting = boosting;
  if (boosting) car.nitroTime -= dt;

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
  if (car.speed > maxSpeed) car.speed -= (car.speed - maxSpeed) * 3 * dt;

  // Steering: needs motion, bites harder mid-speed, fades at the top.
  const spd = Math.abs(car.speed);
  const grip = Math.min(1, spd / 130);
  const highFade = spd > 300 ? 0.75 : 1;
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.angle +=
    steer * CONFIG.TURN_RATE * grip * highFade * dt * Math.sign(car.speed || 1);

  // Drift factor: hard steering at speed lays rubber.
  const target_drift =
    Math.abs(steer) > 0 && spd > 200 ? Math.min(1, (spd - 200) / 140) : 0;
  car.drift += (target_drift - car.drift) * Math.min(1, dt * 6);

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Stay inside the arena; soft bounce off the invisible fence.
  const m = 14;
  if (car.x < m) {
    car.x = m;
    car.speed *= 0.6;
  }
  if (car.x > CONFIG.W - m) {
    car.x = CONFIG.W - m;
    car.speed *= 0.6;
  }
  if (car.y < m) {
    car.y = m;
    car.speed *= 0.6;
  }
  if (car.y > CONFIG.H - m) {
    car.y = CONFIG.H - m;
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

/** Spend one nitro charge; returns true if a boost started. */
export function useNitro(car) {
  if (car.nitroCharges <= 0 || car.nitroTime > 0) return false;
  car.nitroCharges -= 1;
  car.nitroTime = CONFIG.NITRO_TIME;
  return true;
}
