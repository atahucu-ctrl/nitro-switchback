/**
 * config.js — tuning constants for Nitro Switchback.
 * All original values, tuned by hand in this session.
 */
export const CONFIG = {
  W: 1280,
  H: 800,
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
  // Rival skill (fraction of player top speed)
  RIVAL_SKILL: [0.97, 0.93, 0.9],
};
