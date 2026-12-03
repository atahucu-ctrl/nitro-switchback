/**
 * config.js — tuning constants for Switchback Grand Prix (v2).
 * Viewport stays 1280x800; the world is bigger now and the camera
 * follows the player. Difficulty scales rival skill + hazard count.
 */
export const CONFIG = {
  W: 1280, // viewport width (canvas)
  H: 800, // viewport height (canvas)
  LAPS: 3,
  TRACK_HALF: 56, // half-width of the asphalt in px
  // Player physics (px, seconds)
  ACCEL: 470,
  BRAKE: 820,
  REVERSE_MAX: 150,
  MAX_SPEED: 320,
  DRAG: 0.22, // rolling drag per second
  COAST_DRAG: 0.55, // extra drag with no throttle
  OFFTRACK_MAX: 0.48, // max-speed factor on grass
  OFFTRACK_DRAG: 1.4,
  TURN_RATE: 2.9, // rad/s at full lock, scaled by speed
  NITRO_TIME: 1.6, // seconds of boost per charge
  NITRO_SPEED: 1.45, // max-speed multiplier while boosting
  NITRO_ACCEL: 1.9,
  MAX_CHARGES: 3,
  // Nitro gates sit at these fractions around the lap
  GATE_FRACTIONS: [0.1, 0.27, 0.44, 0.6, 0.76, 0.92],
  GATE_RADIUS: 85,
  COUNTDOWN_STEP: 0.7, // seconds per 3-2-1-GO beat
  // Rival base skill (fraction of player top speed)
  RIVAL_SKILL: [0.97, 0.93, 0.9],
  // Car-to-car collision
  CAR_RADIUS: 17,
  COLLISION_SPEED_KEEP: 0.78, // speed kept after a bump
  COLLISION_COOLDOWN: 0.5, // seconds before the same pair can bump again
  // Hazards / pickups
  OIL_RADIUS: 26,
  PAD_RADIUS: 30,
  COIN_RADIUS: 24,
  COINS_PER_RACE: 10,
  COINS_PER_NITRO: 10, // coins for one free nitro charge
  // Camera
  CAM_SMOOTH: 5, // 1/s lerp rate toward the target
  CAM_LOOKAHEAD: 0.28, // seconds of velocity look-ahead
};

// Difficulty: rival skill multiplier + hazard counts.
export const DIFFICULTY = {
  rookie: { label: "Rookie", skillMul: 0.92, oil: 2, pads: 3, tag: "Relaxed rivals, few hazards" },
  pro: { label: "Pro", skillMul: 1.0, oil: 3, pads: 3, tag: "Even fight, fair hazards" },
  champion: { label: "Champion", skillMul: 1.05, oil: 5, pads: 2, tag: "Faster rivals, oil everywhere" },
};
export const DIFFICULTY_ORDER = ["rookie", "pro", "champion"];
