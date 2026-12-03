/**
 * input.js — keyboard state. `drive` is an override object the headless
 * test (and only the test) writes through window.__race.drive; the game
 * merges real keys and the override so autopilot drives the same path
 * a human's keys take.
 */
export const keys = {
  up: false,
  down: false,
  left: false,
  right: false,
  nitro: false,
};

export const drive = {
  up: false,
  down: false,
  left: false,
  right: false,
  nitro: false,
};

export function mergedInput() {
  return {
    up: keys.up || drive.up,
    down: keys.down || drive.down,
    left: keys.left || drive.left,
    right: keys.right || drive.right,
    nitro: keys.nitro || drive.nitro,
  };
}

/** Consume the edge-triggered nitro press (space). */
export function takeNitro() {
  const n = keys.nitro || drive.nitro;
  keys.nitro = false;
  drive.nitro = false;
  return n;
}

const KEYMAP = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

export function initInput(handlers) {
  window.addEventListener("keydown", (e) => {
    const k = KEYMAP[e.code];
    if (k) {
      keys[k] = true;
      e.preventDefault();
      return;
    }
    if (e.code === "Space") {
      keys.nitro = true;
      e.preventDefault();
      return;
    }
    if (e.code === "Enter" && handlers.onEnter) handlers.onEnter();
    if (e.code === "KeyR" && handlers.onRestart) handlers.onRestart();
    if (e.code === "KeyP" && handlers.onPause) handlers.onPause();
    if (e.code === "KeyM" && handlers.onMute) handlers.onMute();
  });
  window.addEventListener("keyup", (e) => {
    const k = KEYMAP[e.code];
    if (k) keys[k] = false;
  });
  window.addEventListener("blur", () => {
    keys.up = keys.down = keys.left = keys.right = false;
  });
}
