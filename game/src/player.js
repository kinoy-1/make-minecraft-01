// The player: a box that walks, jumps and falls, collides with blocks one axis at a time, and can
// step up a single block without stopping. Gravity's sign is passed in, so the same code walks on a
// ceiling as happily as it walks on a lawn.

import { PLAYER } from './config.js';
import { isSolid } from './blocks.js';

const EPS = 1e-3;
const REACH = PLAYER.reach;

export function createPlayer(spawn) {
  return {
    pos: [spawn.x, spawn.y, spawn.z],
    vel: [0, 0, 0],
    yaw: 0.5,
    pitch: -0.14,
    onGround: false,
    lastSafe: [spawn.x, spawn.y, spawn.z],
    safeTimer: 0,
    walkCycle: 0,
    bob: 0,
    airborneFor: 0,
    stepSoundIn: 0,
    hurtTimer: 0,
  };
}

/** Mouse look. The pitch and yaw both follow the camera's roll so the mouse never feels upside down. */
export function applyLook(player, dx, dy, gSign, sensitivity = 0.0023) {
  player.yaw -= dx * sensitivity * gSign;
  player.pitch -= dy * sensitivity * gSign;
  const limit = Math.PI / 2 - 0.02;
  if (player.pitch > limit) player.pitch = limit;
  if (player.pitch < -limit) player.pitch = -limit;
  if (player.yaw > Math.PI) player.yaw -= Math.PI * 2;
  if (player.yaw < -Math.PI) player.yaw += Math.PI * 2;
}

export function eyeOf(player, gSign, bob = player.bob) {
  return [player.pos[0], player.pos[1] + (PLAYER.eye + bob) * gSign, player.pos[2]];
}

export function forwardOf(player) {
  const cp = Math.cos(player.pitch);
  return [Math.sin(player.yaw) * cp, Math.sin(player.pitch), Math.cos(player.yaw) * cp];
}

function bodySpan(posY, gSign) {
  return gSign > 0
    ? [posY + EPS, posY + PLAYER.height - EPS]
    : [posY - PLAYER.height + EPS, posY - EPS];
}

/** Does the player's box at `pos` overlap any solid block? */
export function collidesAt(world, pos, gSign) {
  const half = PLAYER.width / 2 - EPS;
  const [y0, y1] = bodySpan(pos[1], gSign);
  const x0 = Math.floor(pos[0] - half);
  const x1 = Math.floor(pos[0] + half);
  const ya = Math.floor(y0);
  const yb = Math.floor(y1);
  const z0 = Math.floor(pos[2] - half);
  const z1 = Math.floor(pos[2] + half);
  for (let y = ya; y <= yb; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (isSolid(world.get(x, y, z))) return true;
      }
    }
  }
  return false;
}

/** Move one axis, then push back out of anything solid. Returns true on a hit. */
function moveAxis(world, player, axis, delta, gSign) {
  if (delta === 0) return false;
  player.pos[axis] += delta;
  const pos = player.pos;
  const half = PLAYER.width / 2;
  const [y0, y1] = bodySpan(pos[1], gSign);
  const x0 = Math.floor(pos[0] - half + EPS);
  const x1 = Math.floor(pos[0] + half - EPS);
  const ya = Math.floor(y0);
  const yb = Math.floor(y1);
  const z0 = Math.floor(pos[2] - half + EPS);
  const z1 = Math.floor(pos[2] + half - EPS);

  for (let y = ya; y <= yb; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (!isSolid(world.get(x, y, z))) continue;
        if (axis === 0) pos[0] = delta > 0 ? x - half - EPS : x + 1 + half + EPS;
        else if (axis === 2) pos[2] = delta > 0 ? z - half - EPS : z + 1 + half + EPS;
        else if (gSign > 0) pos[1] = delta > 0 ? y - PLAYER.height - EPS : y + 1 + EPS;
        else pos[1] = delta > 0 ? y - EPS : y + 1 + PLAYER.height + EPS;
        player.vel[axis] = 0;
        return true;
      }
    }
  }
  return false;
}

/**
 * Advance the player by `dt`. `intent` is { forward, strafe, jump, sprint } in -1..1; `gSign` is +1
 * when gravity pulls down and -1 when a Skyflip has turned it up. Returns a small report the caller
 * turns into sound and particles.
 */
export function updatePlayer(world, player, intent, dt, gSign) {
  const report = { landed: false, jumped: false, stepped: false, footstep: false, speed: 0 };

  // ---------------------------------------------------------------- movement in the yaw plane
  const fwd = [Math.sin(player.yaw), 0, Math.cos(player.yaw)];
  const right = [-Math.cos(player.yaw) * gSign, 0, Math.sin(player.yaw) * gSign];
  let wishX = fwd[0] * intent.forward + right[0] * intent.strafe;
  let wishZ = fwd[2] * intent.forward + right[2] * intent.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 0) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  const targetSpeed = (intent.sprint ? PLAYER.sprint : PLAYER.walk) * Math.min(1, wishLen);
  const accel = (player.onGround ? PLAYER.accel : PLAYER.airAccel) * dt;
  const desiredX = wishX * targetSpeed;
  const desiredZ = wishZ * targetSpeed;
  player.vel[0] += Math.max(-accel, Math.min(accel, desiredX - player.vel[0]));
  player.vel[2] += Math.max(-accel, Math.min(accel, desiredZ - player.vel[2]));
  if (wishLen === 0 && player.onGround) {
    const damp = Math.exp(-13 * dt);
    player.vel[0] *= damp;
    player.vel[2] *= damp;
  }

  // ---------------------------------------------------------------- gravity, jump, drift
  player.vel[1] -= PLAYER.gravity * gSign * dt;
  if (intent.jump && player.onGround) {
    player.vel[1] = PLAYER.jump * gSign;
    player.onGround = false;
    report.jumped = true;
  }

  const falling = player.vel[1] * gSign > 0;
  if (falling && intent.jump && Math.abs(player.vel[1]) > PLAYER.drift) {
    player.vel[1] = PLAYER.drift * gSign;
  }
  if (Math.abs(player.vel[1]) > PLAYER.terminal) {
    player.vel[1] = PLAYER.terminal * Math.sign(player.vel[1]);
  }

  // ---------------------------------------------------------------- integrate one axis at a time
  const wasGround = player.onGround;
  const dy = player.vel[1] * dt;
  moveAxis(world, player, 1, dy, gSign);

  const dx = player.vel[0] * dt;
  const dz = player.vel[2] * dt;
  const beforeX = player.pos[0];
  const beforeZ = player.pos[2];
  const hitX = moveAxis(world, player, 0, dx, gSign);
  const hitZ = moveAxis(world, player, 2, dz, gSign);

  // Step up onto a single block instead of stopping dead against it.
  if ((hitX || hitZ) && (wasGround || player.onGround)) {
    const lift = PLAYER.stepUp * gSign;
    const lifted = [player.pos[0], player.pos[1] + lift, player.pos[2]];
    if (!collidesAt(world, lifted, gSign)) {
      const forward = [player.pos[0] + dx, player.pos[1] + lift, player.pos[2] + dz];
      if (!collidesAt(world, forward, gSign)) {
        player.pos[0] += dx;
        player.pos[1] += lift;
        player.pos[2] += dz;
        report.stepped = true;
      }
    }
  }

  // ---------------------------------------------------------------- ground check
  const probe = [player.pos[0], player.pos[1] - 0.06 * gSign, player.pos[2]];
  player.onGround = collidesAt(world, probe, gSign) && player.vel[1] * gSign <= 1.0;
  if (player.onGround && !wasGround) report.landed = true;

  player.airborneFor = player.onGround ? 0 : player.airborneFor + dt;
  if (player.onGround) {
    player.safeTimer += dt;
    if (player.safeTimer > 0.35) {
      player.lastSafe = [player.pos[0], player.pos[1], player.pos[2]];
      player.safeTimer = 0.36;
    }
  } else {
    player.safeTimer = 0;
  }

  // ---------------------------------------------------------------- bob and footsteps
  const speed = Math.hypot(player.vel[0], player.vel[2]);
  report.speed = speed;
  if (player.onGround && speed > 0.6) {
    player.walkCycle += speed * dt * 1.9;
    player.stepSoundIn -= speed * dt;
    player.bob = Math.sin(player.walkCycle * 2) * 0.03;
    if (player.stepSoundIn <= 0) {
      player.stepSoundIn = 2.3;
      report.footstep = true;
    }
  } else {
    player.bob *= Math.exp(-6 * dt);
  }

  return report;
}

/** Put the player back on solid ground, e.g. after a fall into the void. */
export function respawnPlayer(player, spot) {
  player.pos = [spot[0], spot[1] + 0.4, spot[2]];
  player.vel = [0, 0, 0];
  player.onGround = false;
  player.safeTimer = 0;
  player.bob = 0;
}

/**
 * Walk the aim ray through the voxel grid. Returns { block, normal, id, distance } for the first
 * solid block within reach, or null. Air and clouds are passed through.
 */
export function raycast(world, eye, dir) {
  let x = Math.floor(eye[0]);
  let y = Math.floor(eye[1]);
  let z = Math.floor(eye[2]);
  const stepX = dir[0] > 0 ? 1 : -1;
  const stepY = dir[1] > 0 ? 1 : -1;
  const stepZ = dir[2] > 0 ? 1 : -1;
  const tDeltaX = Math.abs(1 / (dir[0] || 1e-9));
  const tDeltaY = Math.abs(1 / (dir[1] || 1e-9));
  const tDeltaZ = Math.abs(1 / (dir[2] || 1e-9));
  const nextX = stepX > 0 ? x + 1 - eye[0] : eye[0] - x;
  const nextY = stepY > 0 ? y + 1 - eye[1] : eye[1] - y;
  const nextZ = stepZ > 0 ? z + 1 - eye[2] : eye[2] - z;
  let tMaxX = tDeltaX * nextX;
  let tMaxY = tDeltaY * nextY;
  let tMaxZ = tDeltaZ * nextZ;
  let normal = [0, 0, 0];
  let t = 0;

  for (let i = 0; i < 128; i++) {
    const id = world.get(x, y, z);
    if (id !== 0 && isSolid(id)) {
      return { block: [x, y, z], normal, id, distance: t };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }
    if (t > REACH) break;
    if (y < -2 || y > world.sy + 2) break;
  }
  return null;
}

export { REACH, EPS };
