// Skyflip. Gravity is a single sign: +1 pulls you down onto the upper isles, -1 pulls you up onto the
// mirrored lawns. The camera rolls all the way over in half a second, which is the feeling of the
// move; the physics code just reads the sign.

import { RULES } from './config.js';
import { smoothstep } from './math.js';

const ROLL_SECONDS = 0.55;

export function createGravity() {
  return {
    sign: 1,
    cooldown: 0,
    blend: 0,   // 0 upright, 1 fully rolled over
    target: 0,
    hang: 0,    // seconds of weightlessness a flip grants
    flips: 0,
  };
}

export function flipGravity(gravity) {
  if (gravity.cooldown > 0) return false;
  gravity.sign = gravity.sign === 1 ? -1 : 1;
  gravity.target = gravity.sign === 1 ? 0 : 1;
  gravity.cooldown = RULES.flipCooldown;
  gravity.hang = RULES.flipHang;
  gravity.flips += 1;
  return true;
}

export function updateGravity(gravity, dt) {
  gravity.cooldown = Math.max(0, gravity.cooldown - dt);
  gravity.hang = Math.max(0, gravity.hang - dt);
  const step = dt / ROLL_SECONDS;
  const gap = gravity.target - gravity.blend;
  gravity.blend += Math.abs(gap) <= step ? gap : Math.sign(gap) * step;
  gravity.blend = Math.max(0, Math.min(1, gravity.blend));
}

/** 0 upright .. 1 fully inverted, eased — the angle the camera rolls through, in turns. */
export function flipAmount(gravity) {
  return smoothstep(0, 1, gravity.blend);
}

export function isFlipped(gravity) {
  return gravity.sign === -1;
}
