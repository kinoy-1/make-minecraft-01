// The Skyfarer, built from boxes. A tall amber field-helm with a crest, a teal tunic, canvas trousers,
// a satchel and a lit sky crystal in the pack. Character space puts the origin at the feet, +z forward
// and +y up; the renderer turns the whole rig by the player's yaw and rolls it half a turn when the
// world is upside down, so the same walk cycle works on a ceiling.

import { clamp } from './math.js';

export const SKIN = '#e6b189';
export const SKIN_SHADE = '#c48f68';

const TEAL = '#2f9c93';
const TEAL_DEEP = '#1c6b66';
const TEAL_LIGHT = '#5cc7b8';
const CANVAS = '#6c4b33';
const CANVAS_DARK = '#4c3323';
const BOOT = '#372418';
const STRAP = '#5b3c26';
const STRAP_LIGHT = '#8b5f3b';
const AMBER = '#efa63a';
const AMBER_LIGHT = '#ffd178';
const BRASS = '#c17922';
const VISOR = '#132433';
const LENS = '#8ff2ff';
const SCARF = '#e05f3e';

const PICK_HEADS = {
  wood: { color: '#b98a55', rim: '#e2bb88', glow: 0 },
  stone: { color: '#9fb2cf', rim: '#e4efff', glow: 0 },
  skyforged: { color: '#5fe4ff', rim: '#daffff', glow: 1 },
};

export function createSkyfarer() {
  return { walk: 0, swingPhase: 0, swingBlend: 0, lean: 0 };
}

/**
 * Tick the walk cycle and the mining swing. `speed` is horizontal blocks/second; `mining` is true
 * while the pick is in motion. Every value eases toward its target so the rig settles instead of
 * snapping when the button is released.
 */
export function updateSkyfarer(anim, dt, speed, mining) {
  anim.walk += dt * (2.4 + speed * 1.35);
  const wantSwing = mining ? 1 : 0;
  anim.swingBlend += (wantSwing - anim.swingBlend) * Math.min(1, dt * 10);
  anim.swingPhase += dt * (mining ? 9.5 : 2.2);
  anim.lean += (clamp(speed / 7.8, 0, 1) - anim.lean) * Math.min(1, dt * 6);
  return clamp(speed / 4.4, 0, 1);
}

function piece(cx, cy, cz, sx, sy, sz, color, extra = {}) {
  return {
    c: [cx, cy, cz],
    s: [sx, sy, sz],
    color,
    glow: extra.glow ?? 0,
    alpha: extra.alpha ?? 1,
    rotX: extra.rotX ?? 0,
    pivot: extra.pivot ?? null,
  };
}

/**
 * Assemble the explorer. `pick` selects the head on the tool; `gSign` only decides whether the whole
 * rig is rolled half a turn. Feet sit at player.pos, so the renderer can place the root directly.
 */
export function buildSkyfarer(player, anim, pick = 'wood', gSign = 1) {
  const pace = clamp(Math.hypot(player.vel[0], player.vel[2]) / 4.4, 0, 1);
  const stride = Math.sin(anim.walk) * 0.62 * pace;
  const bob = Math.sin(anim.walk * 0.55) * 0.012;
  const mining = anim.swingBlend;

  // The swing travels from a raised shoulder to a low follow-through; positive rotX pitches the arm
  // forward, which keeps the pick head out where the chase camera can see it.
  const swing = 0.35 + (0.5 + 0.5 * Math.cos(anim.swingPhase)) * 1.35;
  const armR = swing * mining + (1 - mining) * stride * 0.85;
  const armL = -stride * 0.85 * (1 - mining * 0.7);
  const headPitch = clamp(player.pitch * 0.35, -0.3, 0.3);
  const lean = anim.lean * 0.06;

  const hipL = [-0.115, 0.74, 0];
  const hipR = [0.115, 0.74, 0];
  const shoulderL = [-0.32, 1.235, 0];
  const shoulderR = [0.32, 1.235, 0];
  const boxes = [];
  const B = boxes.push.bind(boxes);

  // ------------------------------------------------------------------------------- legs and boots
  for (const [hip, angle, side] of [[hipL, -stride, -1], [hipR, stride, 1]]) {
    B(piece(hip[0], 0.45 + bob, 0, 0.185, 0.6, 0.21, CANVAS, { rotX: angle, pivot: hip }));
    B(piece(hip[0], 0.19 + bob, 0, 0.195, 0.2, 0.22, CANVAS_DARK, { rotX: angle, pivot: hip }));
    B(piece(hip[0], 0.08 + bob, 0.03, 0.215, 0.16, 0.29, BOOT, { rotX: angle, pivot: hip }));
    B(piece(hip[0], 0.15 + bob, 0.16, 0.19, 0.05, 0.06, STRAP_LIGHT, { rotX: angle, pivot: hip }));
    B(piece(hip[0] + side * 0.005, 0.72 + bob, 0, 0.2, 0.08, 0.24, STRAP, { rotX: angle, pivot: hip }));
  }

  // ------------------------------------------------------------------------------ torso and belt
  B(piece(0, 1.0 + bob, 0, 0.44, 0.52, 0.27, TEAL, { rotX: lean }));
  B(piece(0, 1.24 + bob, 0, 0.46, 0.08, 0.28, TEAL_LIGHT, { rotX: lean }));
  B(piece(0, 0.78 + bob, 0, 0.48, 0.1, 0.3, TEAL_DEEP, { rotX: lean }));
  B(piece(0, 0.72 + bob, 0, 0.47, 0.09, 0.29, STRAP, { rotX: lean }));
  B(piece(0.03, 0.72 + bob, 0.152, 0.09, 0.07, 0.02, BRASS));
  B(piece(0, 1.02 + bob, 0.14, 0.035, 0.44, 0.02, TEAL_DEEP, { rotX: lean }));
  // Chest strap and the satchel on the left hip.
  B(piece(-0.09, 1.04 + bob, 0.148, 0.075, 0.44, 0.02, STRAP_LIGHT, { rotX: lean }));
  B(piece(-0.25, 0.79 + bob, 0.03, 0.14, 0.17, 0.2, STRAP));
  B(piece(-0.25, 0.86 + bob, 0.13, 0.1, 0.05, 0.02, BRASS));

  // -------------------------------------------------------------------------- shoulders and arms
  B(piece(-0.3, 1.26 + bob, 0, 0.19, 0.12, 0.28, AMBER));
  B(piece(0.3, 1.26 + bob, 0, 0.19, 0.12, 0.28, AMBER));
  for (const [x, pivot, angle] of [[-0.325, shoulderL, armL], [0.325, shoulderR, armR]]) {
    B(piece(x, 1.05 + bob, 0, 0.16, 0.36, 0.18, TEAL_LIGHT, { rotX: angle, pivot }));
    B(piece(x, 0.83 + bob, 0, 0.155, 0.14, 0.175, TEAL, { rotX: angle, pivot }));
    B(piece(x, 0.72 + bob, 0, 0.15, 0.13, 0.17, SKIN, { rotX: angle, pivot }));
    B(piece(x, 0.775 + bob, 0, 0.16, 0.035, 0.18, STRAP_LIGHT, { rotX: angle, pivot }));
  }

  // --------------------------------------------------------------------------- head, helm, visor
  B(piece(0, 1.28 + bob, 0, 0.15, 0.08, 0.15, SKIN_SHADE, { rotX: lean }));
  B(piece(0, 1.47 + bob, 0, 0.32, 0.32, 0.3, SKIN, { rotX: headPitch }));
  B(piece(0, 1.45 + bob, 0.152, 0.26, 0.09, 0.02, VISOR, { rotX: headPitch }));
  B(piece(-0.07, 1.455 + bob, 0.168, 0.05, 0.05, 0.02, LENS, { glow: 0.9, rotX: headPitch }));
  B(piece(0.07, 1.455 + bob, 0.168, 0.05, 0.05, 0.02, LENS, { glow: 0.9, rotX: headPitch }));
  B(piece(0.06, 1.36 + bob, 0.165, 0.05, 0.03, 0.01, SKIN_SHADE, { rotX: headPitch }));
  B(piece(0, 1.65 + bob, 0, 0.38, 0.1, 0.36, AMBER));
  B(piece(0, 1.6 + bob, 0, 0.36, 0.06, 0.34, BRASS));
  B(piece(0, 1.73 + bob, 0, 0.3, 0.1, 0.3, AMBER));
  B(piece(0, 1.7 + bob, 0.175, 0.4, 0.05, 0.06, AMBER_LIGHT));
  B(piece(0, 1.78 + bob, 0, 0.06, 0.16, 0.26, AMBER_LIGHT));
  B(piece(0, 1.86 + bob, -0.02, 0.05, 0.06, 0.16, BRASS));
  B(piece(-0.2, 1.5 + bob, 0, 0.06, 0.14, 0.24, AMBER));
  B(piece(0.2, 1.5 + bob, 0, 0.06, 0.14, 0.24, AMBER));

  // ---------------------------------------------------------------------- field pack, crystal, scarf
  B(piece(0, 1.03 + bob, -0.21, 0.34, 0.42, 0.18, STRAP));
  B(piece(0, 1.2 + bob, -0.22, 0.36, 0.1, 0.2, STRAP_LIGHT));
  B(piece(-0.16, 1.0 + bob, -0.31, 0.05, 0.28, 0.03, STRAP_LIGHT));
  B(piece(0.16, 1.0 + bob, -0.31, 0.05, 0.28, 0.03, STRAP_LIGHT));
  B(piece(0, 1.06 + bob, -0.32, 0.12, 0.12, 0.1, '#6ef0ff', { glow: 1 }));
  B(piece(0, 1.14 + bob, -0.32, 0.16, 0.04, 0.12, BRASS));
  B(piece(0, 1.36 + bob, -0.24, 0.035, 0.22, 0.035, AMBER));
  B(piece(0, 1.47 + bob, -0.24, 0.06, 0.04, 0.06, AMBER_LIGHT, { glow: 0.6 }));
  B(piece(0, 1.27 + bob, -0.1, 0.24, 0.08, 0.16, SCARF));
  B(piece(0.1, 1.16 + bob, -0.18, 0.12, 0.18, 0.04, SCARF));
  B(piece(0.14, 1.05 + bob, -0.22, 0.08, 0.1, 0.035, '#b8442f'));

  // ------------------------------------------------------------------------- the pick in the hand
  // A long haft held outboard of the right shoulder, with a wide head so it reads clearly from the
  // chase camera even at the top of a swing. The whole tool shares the arm's pivot.
  const head = PICK_HEADS[pick] ?? PICK_HEADS.wood;
  const pickRot = armR;
  const pickPivot = shoulderR;
  const grip = 0.46;
  const headY = 1.72;
  B(piece(grip, 1.2 + bob, 0.215, 0.07, 1.04, 0.07, '#8a5a34', { rotX: pickRot, pivot: pickPivot }));
  B(piece(grip, 0.7 + bob, 0.215, 0.1, 0.14, 0.1, BRASS, { rotX: pickRot, pivot: pickPivot }));
  B(piece(grip, headY - 0.11 + bob, 0.215, 0.1, 0.13, 0.13, BRASS, { rotX: pickRot, pivot: pickPivot }));
  B(piece(grip, headY + bob, 0.215, 0.54, 0.13, 0.13, head.color, { glow: head.glow, rotX: pickRot, pivot: pickPivot }));
  B(piece(grip, headY + bob, 0.215, 0.6, 0.04, 0.09, head.rim, { glow: head.glow, rotX: pickRot, pivot: pickPivot }));
  B(piece(grip + 0.28, headY + bob, 0.215, 0.09, 0.2, 0.09, head.rim, { glow: head.glow, rotX: pickRot, pivot: pickPivot }));
  B(piece(grip - 0.28, headY + bob, 0.215, 0.09, 0.16, 0.09, head.rim, { glow: head.glow * 0.6, rotX: pickRot, pivot: pickPivot }));

  return {
    root: [player.pos[0], player.pos[1], player.pos[2]],
    yaw: player.yaw,
    flip: gSign < 0,
    boxes,
  };
}
