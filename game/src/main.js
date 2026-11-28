// Skyfall Isles — game loop and wiring. Everything else in src/ is a module with one job; this file
// owns the run: title, play, mine, flip, lose, win, restart, plus the camera and screenshot staging.

import { CAMERA, PLAYER, RULES, PICKS, VIEW, SEED as WORLD_SEED } from './config.js';
import { createWorld } from './world.js';
import { generateWorld } from './worldgen.js';
import { createRandom } from './random.js';
import { createRenderer } from './renderer.js';
import {
  createParticles, chipBurst, sparkleBurst, flipBurst, bloomPuff, heartAura,
  ambientMotes, leafDrift, updateParticles,
} from './particles.js';
import { skyState } from './sky.js';
import { createSkyfarer, updateSkyfarer, buildSkyfarer } from './character.js';
import { createGravity, flipGravity, updateGravity, flipAmount } from './gravity.js';
import {
  createPlayer, updatePlayer, applyLook, forwardOf, eyeOf, raycast, respawnPlayer, collidesAt,
} from './player.js';
import {
  createInventory, addBlock, countOf, takeBlock, addSeeds, takeSeed, selectedBlock,
  cycleBlock, addCrystal, loseHeart, isDead, currentPick, isPickUnlocked,
} from './inventory.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { AIR, BLOOM, SEED as SEED_BLOCK, STONE, breakTime, dropOf } from './blocks.js';
import { multiply, normalize, perspective, rotateAround, viewMatrix } from './math.js';

// ---------------------------------------------------------------------------- boot
const canvas = document.getElementById('viewport');
const hud = createHud();
const audio = createAudio();

const world = createWorld();
const info = generateWorld(world, createRandom(WORLD_SEED));

hud.setLoading('Painting the isles…');
const renderer = createRenderer(canvas);
renderer.buildAll(world, (progress) => {
  if (progress < 1) hud.setLoading(`Raising the isles… ${Math.round(progress * 100)}%`);
});

const game = {
  mode: 'title',
  world,
  info,
  renderer,
  player: createPlayer(info.spawn),
  inv: createInventory(),
  gravity: createGravity(),
  particles: createParticles(),
  anim: createSkyfarer(),
  cameraMode: 'third',
  cameraUpOverride: null,
  cameraTune: null,
  time: 0,
  aim: null,
  aimScreen: null,
  mining: { block: null, progress: 0, tick: 0, held: false },
  growths: [],
  keys: new Set(),
  stats: { seconds: 0, flips: 0, mined: 0, placed: 0 },
  toastClock: 0,
  heartClock: 0,
  shot: null,
};

game.shot = new URLSearchParams(window.location.search).get('shot');

// ---------------------------------------------------------------------------- run lifecycle
function resetRun() {
  game.player = createPlayer(info.spawn);
  game.inv = createInventory();
  game.gravity = createGravity();
  game.particles = createParticles();
  game.anim = createSkyfarer();
  game.cameraMode = 'third';
  game.cameraUpOverride = null;
  game.cameraTune = null;
  game.time = 0;
  game.aim = null;
  game.aimScreen = null;
  game.mining = { block: null, progress: 0, tick: 0, held: false };
  game.growths = [];
  game.stats = { seconds: 0, flips: 0, mined: 0, placed: 0 };
  game.heartClock = 0;
  for (const shard of info.shards) shard.taken = false;
}

function startRun() {
  audio.unlock();
  audio.startAmbient();
  resetRun();
  game.mode = 'playing';
  hud.setScreen('none');
  hud.hint('F turns gravity over — try it from the rim of an isle', 7);
  if (game.shot === null) requestLock();
}

function endRun(kind) {
  game.mode = kind;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  const secs = Math.max(0, game.stats.seconds) | 0;
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const stats = [
    [String(game.inv.crystals), 'crystals'],
    [clock, 'run time'],
    [String(game.stats.flips), 'skyflips'],
    [String(game.inv.hearts), 'hearts left'],
  ];
  if (kind === 'won') {
    audio.win();
    hud.showEnd('won', stats, 'Every isle remembers its light. The Heart is awake, and the sky is yours.');
  } else {
    audio.lose();
    hud.showEnd('lost', stats, `You kept ${game.inv.crystals} of ${RULES.crystalsToWin} crystals before the sky let go.`);
  }
}

// ---------------------------------------------------------------------------- pointer lock
function requestLock() {
  if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    if (game.mode === 'paused' || game.mode === 'playing') {
      game.mode = 'playing';
      hud.setScreen('none');
    }
  } else if (game.mode === 'playing' && game.shot === null) {
    game.mode = 'paused';
    hud.setScreen('paused');
    game.keys.clear();
  }
});

// ---------------------------------------------------------------------------- input
const HELD_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']);

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (HELD_KEYS.has(code)) event.preventDefault();
  game.keys.add(code);

  if (game.mode === 'playing') {
    if (code === 'KeyF') {
      if (flipGravity(game.gravity)) {
        audio.flip();
        hud.flipBanner();
        const p = game.player.pos;
        flipBurst(game.particles, p[0], p[1] + game.gravity.sign * 0.9, p[2], 40);
        game.stats.flips += 1;
      }
    } else if (code === 'KeyB') {
      plantSeed();
    } else if (code === 'KeyQ') {
      cycleBlock(game.inv, -1);
      audio.click();
    } else if (code === 'KeyE') {
      cycleBlock(game.inv, 1);
      audio.click();
    } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      const index = Number(code.slice(5)) - 1;
      if (isPickUnlocked(game.inv, index)) {
        game.inv.pick = index;
        hud.toast(PICKS[index].name, 1.2);
        audio.click();
      } else {
        hud.toast(`${PICKS[index].name} needs ${PICKS[index].unlockAt} crystals`, 1.8);
      }
    } else if (code === 'KeyM') {
      audio.toggleMute();
      hud.toast(audio.muted ? 'Sound off' : 'Sound on', 1.4);
    } else if (code === 'KeyV') {
      game.cameraMode = game.cameraMode === 'third' ? 'first' : 'third';
      hud.toast(game.cameraMode === 'third' ? 'Chase camera' : 'Eyes of the Skyfarer', 1.2);
      audio.click();
    } else if (code === 'KeyR') {
      startRun();
    }
  } else if ((game.mode === 'won' || game.mode === 'lost') && code === 'KeyR') {
    startRun();
  } else if (game.mode === 'paused' && code === 'Space') {
    requestLock();
  }
});

window.addEventListener('keyup', (event) => game.keys.delete(event.code));

window.addEventListener('mousedown', (event) => {
  if (game.mode !== 'playing') return;
  if (document.pointerLockElement !== canvas && game.shot === null) {
    requestLock();
    return;
  }
  if (event.button === 0 && game.shot === null) game.mining.held = true;
  if (event.button === 2) placeBlock();
});

window.addEventListener('mouseup', (event) => {
  if (event.button === 0) {
    game.mining.held = false;
    game.mining.progress = 0;
  }
});

window.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('mousemove', (event) => {
  if (game.mode !== 'playing' || document.pointerLockElement !== canvas) return;
  applyLook(game.player, event.movementX, event.movementY, game.gravity.sign);
});

window.addEventListener('wheel', (event) => {
  if (game.mode !== 'playing') return;
  cycleBlock(game.inv, event.deltaY > 0 ? 1 : -1);
}, { passive: true });

window.addEventListener('blur', () => game.keys.clear());

// ---------------------------------------------------------------------------- actions
function blockAim() {
  return raycast(world, eyeOf(game.player, game.gravity.sign), forwardOf(game.player));
}

function placeBlock() {
  const hit = blockAim();
  if (hit === null) return;
  const id = selectedBlock(game.inv);
  const tx = hit.block[0] + hit.normal[0];
  const ty = hit.block[1] + hit.normal[1];
  const tz = hit.block[2] + hit.normal[2];
  if (ty < 0 || ty >= world.sy || tx < 0 || tx >= world.sx || tz < 0 || tz >= world.sz) return;
  if (world.get(tx, ty, tz) !== AIR) return;
  if (countOf(game.inv, id) <= 0) {
    hud.toast('None of those left — mine some first', 1.6);
    return;
  }
  world.set(tx, ty, tz, id);
  if (collidesAt(world, game.player.pos, game.gravity.sign)) {
    world.set(tx, ty, tz, AIR);
    return;
  }
  takeBlock(game.inv, id);
  game.stats.placed += 1;
  audio.place();
  chipBurst(game.particles, tx, ty, tz, id, 4);
}

function plantSeed() {
  const hit = blockAim();
  if (hit === null) return;
  if (game.inv.seeds <= 0) {
    hud.toast('No bloomseed left — leaves sometimes drop one', 1.8);
    return;
  }
  const tx = hit.block[0] + hit.normal[0];
  const ty = hit.block[1] + hit.normal[1];
  const tz = hit.block[2] + hit.normal[2];
  if (world.get(tx, ty, tz) !== AIR) return;
  takeSeed(game.inv);
  world.set(tx, ty, tz, SEED_BLOCK);
  audio.plant();
  for (let i = 0; i < RULES.seedBlocks; i++) {
    const x = tx + hit.normal[0] * i;
    const y = ty + hit.normal[1] * i;
    const z = tz + hit.normal[2] * i;
    if (y < 1 || y >= world.sy - 1) break;
    const existing = world.get(x, y, z);
    if (existing !== AIR && existing !== SEED_BLOCK) break;
    game.growths.push({ x, y, z, at: game.time + RULES.seedGrow * (i + 1), step: i + 1 });
  }
  hud.toast('Bloomseed planted — it grows in a moment', 1.6);
}

function updateGrowths() {
  for (let i = game.growths.length - 1; i >= 0; i--) {
    const g = game.growths[i];
    if (game.time < g.at) continue;
    const id = world.get(g.x, g.y, g.z);
    if (id === AIR || id === SEED_BLOCK) {
      world.set(g.x, g.y, g.z, BLOOM);
      bloomPuff(game.particles, g.x, g.y, g.z, 1);
      audio.grow(Math.min(2, g.step));
    }
    game.growths.splice(i, 1);
  }
}

function breakTarget(block) {
  const id = world.get(block[0], block[1], block[2]);
  if (id === AIR) return;
  world.set(block[0], block[1], block[2], AIR);
  chipBurst(game.particles, block[0], block[1], block[2], id, 14);
  audio.mineBreak(id);
  game.stats.mined += 1;
  const drop = dropOf(id);
  if (drop !== AIR) addBlock(game.inv, drop, 1);
  if (id === 5 && Math.random() < RULES.seedDropChance) addSeeds(game.inv, 1);
  game.mining.block = null;
  game.mining.progress = 0;
}

// ---------------------------------------------------------------------------- simulation
function updateMining(dt, hit) {
  const mining = game.mining;
  if (hit === null || mining.held !== true) {
    mining.progress = Math.max(0, mining.progress - dt * 3);
    if (mining.held !== true) mining.block = null;
    return;
  }
  const key = hit.block.join(',');
  if (mining.block !== key) {
    mining.block = key;
    mining.progress = 0;
    mining.tick = 0;
  }
  const pick = currentPick(game.inv);
  const seconds = breakTime(hit.id, pick.power, pick.tier);
  if (!Number.isFinite(seconds)) {
    mining.progress = 0;
    if (game.toastClock <= 0 && game.shot === null) {
      const next = game.inv.crystals < 3 ? 3 : 7;
      hud.toast(`Too hard for a ${pick.name} — ${next} crystals earn a stronger pick`, 2.2);
      game.toastClock = 2.4;
    }
    return;
  }
  mining.progress += dt / seconds;
  mining.tick -= dt;
  if (mining.tick <= 0) {
    audio.mineTick(hit.id);
    mining.tick = 0.2;
  }
  if (mining.progress >= 1) {
    breakTarget(hit.block);
    mining.held = false;
  }
}

function updateCrystals() {
  const p = game.player.pos;
  for (const shard of info.shards) {
    if (shard.taken) continue;
    if (Math.hypot(shard.x - p[0], shard.y - p[1], shard.z - p[2]) < 40 && Math.random() < 0.06) {
      sparkleBurst(game.particles, shard.x, shard.y, shard.z, 1, [0.72, 1, 1]);
    }
  }
  for (const shard of info.shards) {
    if (shard.taken) continue;
    const d = Math.hypot(shard.x - p[0], shard.y - (p[1] + 0.9), shard.z - p[2]);
    if (d > RULES.crystalPickup) continue;
    shard.taken = true;
    const before = game.inv.crystals;
    addCrystal(game.inv);
    const forged = game.inv.crystals >= 7 && before < 7 ? 'Skyforged' : (game.inv.crystals >= 3 && before < 3 ? 'Stone' : null);
    audio.crystal();
    sparkleBurst(game.particles, shard.x, shard.y, shard.z, 30);
    if (forged !== null) {
      audio.tierUp();
      hud.toast(`${forged} pick forged — press ${forged === 'Stone' ? '2' : '3'}`, 3);
    } else {
      hud.toast(`Sky crystal ${game.inv.crystals} of ${RULES.crystalsToWin}`, 2.2);
    }
    if (game.inv.crystals === RULES.crystalsToWin) {
      hud.toast('The Heart is awake. Return to Havenrest.', 4);
      hud.flipBanner();
    }
  }
}

function updateHeart() {
  const heart = info.heart;
  if (heart === null) return;
  const p = game.player.pos;
  const d = Math.hypot(heart.x - p[0], heart.y - (p[1] + 0.9), heart.z - p[2]);
  game.heartClock = Math.max(0, game.heartClock - 0.016);
  if (d < 4.5 && Math.random() < 0.5) heartAura(game.particles, heart.x, heart.y, heart.z, game.inv.crystals >= RULES.crystalsToWin);
  if (d > RULES.heartPickup) return;
  if (game.inv.crystals >= RULES.crystalsToWin) {
    if (game.mode === 'playing') endRun('won');
  } else if (game.heartClock <= 0) {
    const left = RULES.crystalsToWin - game.inv.crystals;
    hud.toast(`The Heart sleeps — ${left} more sky ${left === 1 ? 'crystal' : 'crystals'}`, 2.6);
    game.heartClock = 3;
  }
}

function hurt() {
  if (game.mode !== 'playing') return;
  loseHeart(game.inv);
  hud.flashHurt();
  audio.hurt();
  const p = game.player.pos;
  sparkleBurst(game.particles, p[0], p[1] + 0.5, p[2], 18, [1, 0.45, 0.6]);
  if (isDead(game.inv)) {
    endRun('lost');
    return;
  }
  hud.toast(`${game.inv.hearts} ${game.inv.hearts === 1 ? 'heart' : 'hearts'} left`, 2.4);
  const spawn = info.spawn;
  respawnPlayer(game.player, [spawn.x, spawn.y + 1.5, spawn.z]);
  game.gravity.sign = 1;
  game.gravity.blend = 0;
  game.gravity.target = 0;
  game.gravity.cooldown = 0;
}

function checkVoid() {
  const y = game.player.pos[1];
  if (y < RULES.voidLow || y > RULES.voidHigh) hurt();
}

function projectPoint(cam, point) {
  const m = multiply(perspective(cam.fov, cam.aspect, VIEW.near, VIEW.far), viewMatrix(cam.eye, cam.fwd, cam.up));
  const w = m[3] * point[0] + m[7] * point[1] + m[11] * point[2] + m[15];
  if (w <= 0.01) return null;
  const sx = (m[0] * point[0] + m[4] * point[1] + m[8] * point[2] + m[12]) / w;
  const sy = (m[1] * point[0] + m[5] * point[1] + m[9] * point[2] + m[13]) / w;
  if (sx < -1.1 || sx > 1.1 || sy < -1.1 || sy > 1.1) return null;
  return [(sx * 0.5 + 0.5) * 100, (1 - (sy * 0.5 + 0.5)) * 100];
}

function objectiveText() {
  if (game.inv.crystals >= RULES.crystalsToWin) return 'Heart awake · return to Havenrest';
  return `${game.inv.crystals} of ${RULES.crystalsToWin} sky crystals · ${RULES.crystalsToWin - game.inv.crystals} left`;
}

function compassFor() {
  const p = game.player.pos;
  if (game.inv.crystals >= RULES.crystalsToWin) {
    const h = info.heart;
    if (h === null) return null;
    return { dx: h.x - p[0], dz: h.z - p[2], distance: Math.hypot(h.x - p[0], h.z - p[2]), label: 'Heart Crystal' };
  }
  let best = null;
  let bestD = Infinity;
  for (const s of info.shards) {
    if (s.taken) continue;
    const d = Math.hypot(s.x - p[0], s.z - p[2]);
    if (d < bestD) { bestD = d; best = s; }
  }
  if (best === null) return null;
  return {
    dx: best.x - p[0],
    dz: best.z - p[2],
    distance: Math.hypot(best.x - p[0], best.y - p[1], best.z - p[2]),
    label: best.deck === 'under' ? 'Crystal · under the sky' : 'Sky Crystal',
  };
}

// ---------------------------------------------------------------------------- cameras
function cameraUp() {
  if (game.cameraUpOverride !== null && game.cameraUpOverride !== undefined) return game.cameraUpOverride;
  const roll = flipAmount(game.gravity) * Math.PI;
  if (roll <= 1e-4) return [0, 1, 0];
  return normalize(rotateAround([0, 1, 0], normalize(forwardOf(game.player)), roll));
}

function chaseCamera(aspect) {
  const player = game.player;
  const aim = forwardOf(player);
  const up = cameraUp();
  const tune = game.cameraTune ?? {};
  const back = tune.back ?? CAMERA.back;
  const lift = tune.lift ?? CAMERA.lift;
  const shoulder = tune.shoulder ?? CAMERA.shoulder;
  const overridden = game.cameraUpOverride !== null && game.cameraUpOverride !== undefined;
  const rise = overridden ? lift * game.gravity.sign : lift;
  const head = [player.pos[0], player.pos[1] + game.gravity.sign * CAMERA.lookHeight, player.pos[2]];
  const right = normalize([
    aim[1] * up[2] - aim[2] * up[1],
    aim[2] * up[0] - aim[0] * up[2],
    aim[0] * up[1] - aim[1] * up[0],
  ]);
  const offset = [
    right[0] * shoulder - aim[0] * back + up[0] * rise,
    right[1] * shoulder - aim[1] * back + up[1] * rise,
    right[2] * shoulder - aim[2] * back + up[2] * rise,
  ];
  const span = Math.hypot(offset[0], offset[1], offset[2]) || 1;
  const dir = [offset[0] / span, offset[1] / span, offset[2] / span];
  const hit = raycast(world, head, dir);
  const length = hit === null ? span : Math.max(CAMERA.minBack, Math.min(span, hit.distance - 0.35));
  const eye = [head[0] + dir[0] * length, head[1] + dir[1] * length, head[2] + dir[2] * length];
  const look = [head[0] + aim[0] * 9, head[1] + aim[1] * 9, head[2] + aim[2] * 9];
  return {
    eye,
    fwd: normalize([look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]]),
    up,
    fov: VIEW.fov,
    aspect,
  };
}

function titleCamera(aspect) {
  const player = game.player;
  const yaw = player.yaw - 0.5;
  const eye = [
    player.pos[0] - Math.sin(yaw) * CAMERA.titleBack,
    player.pos[1] + CAMERA.titleLift,
    player.pos[2] - Math.cos(yaw) * CAMERA.titleBack,
  ];
  const look = [
    player.pos[0] + Math.sin(player.yaw) * 2.3 - Math.cos(player.yaw) * 1.7,
    player.pos[1] + 1.4,
    player.pos[2] + Math.cos(player.yaw) * 2.3 + Math.sin(player.yaw) * 1.7,
  ];
  return {
    eye,
    fwd: normalize([look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]]),
    up: [0, 1, 0],
    fov: VIEW.fov,
    aspect,
  };
}

function cameraFor() {
  const aspect = Math.max(0.4, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  if (game.mode === 'title' || game.mode === 'loading') return titleCamera(aspect);
  if (game.cameraMode === 'third') return chaseCamera(aspect);

  const blend = game.gravity.blend;
  const player = game.player;
  const eye = [player.pos[0], player.pos[1] + (PLAYER.eye + player.bob) * Math.cos(Math.PI * blend), player.pos[2]];
  const fwd = forwardOf(player);
  const roll = flipAmount(game.gravity) * Math.PI;
  let up = [0, 1, 0];
  if (roll > 1e-4) up = normalize(rotateAround([0, 1, 0], normalize(fwd), roll));
  return { eye, fwd, up, fov: VIEW.fov, aspect };
}

// ---------------------------------------------------------------------------- frame
function step(dt) {
  game.time += dt;

  if (game.mode === 'playing' || game.mode === 'won' || game.mode === 'lost') {
    updateGravity(game.gravity, dt);
  }
  if (game.mode !== 'playing') {
    updateSkyfarer(game.anim, dt, 0, false);
    hud.tick(dt);
    game.toastClock = Math.max(0, game.toastClock - dt);
    updateParticles(game.particles, dt);
    return;
  }

  game.stats.seconds += dt;
  game.toastClock = Math.max(0, game.toastClock - dt);

  const keys = game.keys;
  const intent = {
    forward: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
    strafe: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0),
    jump: keys.has('Space'),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };

  const report = updatePlayer(world, game.player, intent, dt, game.gravity.sign);
  if (report.jumped) audio.jump();
  if (report.footstep) audio.footstep();
  if (report.landed && game.gravity.sign === 1) {
    chipBurst(game.particles, game.player.pos[0], game.player.pos[1] + 0.05, game.player.pos[2], 1, 4);
  }

  const cam = cameraFor();
  const hit = blockAim();
  game.aim = hit;
  updateMining(dt, hit);

  // The staged mining capture holds one swing and one crack stage so both read in a still frame.
  if (game.shot === 'mining' && hit !== null) {
    game.mining.block = hit.block.join(',');
    game.mining.progress = 0.62;
    game.anim.swingBlend = 1;
    game.anim.swingPhase = 1.95;
  }

  game.aimScreen = hit === null ? null : projectPoint(cam, [hit.block[0] + 0.5, hit.block[1] + 0.5, hit.block[2] + 0.5]);
  updateSkyfarer(game.anim, dt, Math.hypot(game.player.vel[0], game.player.vel[2]), game.mining.held === true);
  updateGrowths();
  updateCrystals();
  updateHeart();
  checkVoid();

  if (cam.eye[1] < -4 || cam.eye[1] > world.sy + 6) hurt();

  updateParticles(game.particles, dt);
  ambientMotes(game.particles, cam.eye, dt, 5);
  leafDrift(game.particles, info.canopies, cam.eye, dt, 2.5);

  hud.tick(dt);
  hud.update({
    inventory: game.inv,
    gravity: game.gravity,
    aim: hit === null ? null : { block: hit.block, progress: game.mining.block === hit.block.join(',') ? game.mining.progress : 0 },
    objective: objectiveText(),
    position: game.player.pos,
    yaw: game.player.yaw,
    compass: compassFor(),
    aimScreen: game.aimScreen,
  });

  audio.setAmbientLift(game.gravity.sign === -1 ? 1 : 0);
  renderer.updateDirty(world);
}

function draw() {
  const cam = cameraFor();
  const aim = game.mode === 'playing' && game.aim !== null
    ? {
        block: game.aim.block,
        stage: game.mining.block === game.aim.block.join(',') && game.mining.progress > 0.04
          ? Math.min(3, Math.floor(game.mining.progress * 4))
          : -1,
      }
    : null;
  const showCharacter = game.mode !== 'playing' || game.cameraMode === 'third';
  const pick = currentPick(game.inv);
  const pickKey = pick.tier >= 2 ? 'skyforged' : pick.tier >= 1 ? 'stone' : 'wood';

  renderer.render({
    camera: cam,
    sky: skyState(flipAmount(game.gravity)),
    time: game.time,
    aim,
    shards: info.shards,
    heart: info.heart,
    heartAwake: game.inv.crystals >= RULES.crystalsToWin,
    particles: game.particles,
    character: showCharacter ? buildSkyfarer(game.player, game.anim, pickKey, game.gravity.sign) : null,
    beam: info.heart === null ? null : {
      x: info.heart.x,
      y: info.heart.y - 2.2,
      z: info.heart.z,
      awake: game.inv.crystals >= RULES.crystalsToWin,
    },
  });
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
  last = now;
  step(dt);
  draw();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------- buttons
document.getElementById('play-button').addEventListener('click', startRun);
document.getElementById('again-button').addEventListener('click', startRun);
document.getElementById('retry-button').addEventListener('click', startRun);
document.getElementById('resume-button').addEventListener('click', () => requestLock());
document.getElementById('screen-paused').addEventListener('click', () => requestLock());
canvas.addEventListener('click', () => {
  if (game.mode === 'playing' && document.pointerLockElement !== canvas && game.shot === null) requestLock();
});

// ---------------------------------------------------------------------------- staging
function placeAt(x, y, z, yaw, pitch) {
  game.player.pos = [x, y, z];
  game.player.vel = [0, 0, 0];
  game.player.lastSafe = [x, y, z];
  game.player.yaw = yaw;
  game.player.pitch = pitch;
  game.player.onGround = true;
}

function pushHud() {
  hud.update({
    inventory: game.inv,
    gravity: game.gravity,
    aim: null,
    objective: objectiveText(),
    position: game.player.pos,
    yaw: game.player.yaw,
    compass: compassFor(),
  });
}

/**
 * Stage a genuine in-game moment for a still: the same world, camera and explorer the player sees.
 * ?shot=title | mining | skyflip | heart
 */
function stageShot(name) {
  resetRun();

  if (name === 'title') {
    game.mode = 'title';
    hud.setScreen('title');
    const home = info.isles[0];
    const tx = Math.round(home.x + 2);
    const tz = Math.round(home.z + 4);
    const ground = world.surfaceAt(tx, tz, 70);
    const heart = info.heart;
    const yaw = heart === null ? 0 : Math.atan2(heart.x - tx - 0.5, heart.z - tz - 0.5);
    placeAt(tx + 0.5, ground + 1.02, tz + 0.5, yaw, -0.02);
    pushHud();
    return;
  }

  game.mode = 'playing';
  hud.setScreen('none');

  if (name === 'mining') {
    // A Skyforged pick (bright cyan head) on a crystal face at chest height, three blocks ahead, so
    // the tool, the crack stages and the third-person body all read in one still.
    game.inv.crystals = 7;
    game.inv.pick = 2;
    const outcrop = info.landmarks?.outcrop ?? null;
    const ox = outcrop !== null ? outcrop[0] : Math.round(info.spawn.x + 7);
    const oz = outcrop !== null ? outcrop[1] : Math.round(info.spawn.z - 4);
    const dx = info.spawn.x - ox;
    const dz = info.spawn.z - oz;
    const flat = Math.hypot(dx, dz) || 1;
    const px = ox + (dx / flat) * 4.4;
    const pz = oz + (dz / flat) * 4.4;
    const py = world.surfaceAt(Math.round(px), Math.round(pz), 90) + 1.02;
    const yaw = Math.atan2(ox - px, oz - pz);
    placeAt(px, py, pz, yaw, 0);

    // Raise a short stone face on the lawn, offset to the explorer's right so the swinging pick and
    // the cracked block never sit on top of each other.
    const fx = Math.round(px + Math.sin(yaw) * 3.0 + Math.cos(yaw) * 1.2);
    const fz = Math.round(pz + Math.cos(yaw) * 3.0 - Math.sin(yaw) * 1.2);
    const base = Math.floor(py) - 2;
    for (let h = 0; h < 4; h++) world.set(fx, base + h, fz, STONE);
    const eyeY = py + PLAYER.eye;
    const horiz = Math.hypot(fx + 0.5 - px, fz + 0.5 - pz) || 1;
    game.player.yaw = Math.atan2(fx + 0.5 - px, fz + 0.5 - pz);
    game.player.pitch = Math.atan2(base + 3.5 - eyeY, horiz);
    game.mining.held = true;
    game.cameraTune = { back: 4.4, lift: 1.75, shoulder: 0.95 };
  } else if (name === 'skyflip') {
    game.cameraTune = { back: 4.0, lift: 1.3, shoulder: 0.8 };
    game.cameraUpOverride = [0, 1, 0];
    const isle = info.underIsles[0];
    let px = isle.x + 5;
    let pz = isle.z + 5;
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const cx = Math.round(isle.x + Math.cos(angle) * isle.radius * 0.5);
      const cz = Math.round(isle.z + Math.sin(angle) * isle.radius * 0.5);
      const bed = isle.bed;
      let clear = world.get(cx, bed, cz) !== AIR;
      for (let k = 1; k <= 4; k++) {
        if (world.get(cx, bed - k, cz) !== AIR) clear = false;
        if (world.get(Math.round(cx + 1.5), bed - k, cz) !== AIR) clear = false;
      }
      if (!clear) continue;
      px = cx + 0.5;
      pz = cz + 0.5;
      break;
    }
    game.gravity.sign = -1;
    game.gravity.target = 1;
    game.gravity.blend = 1;
    placeAt(px, isle.bed + 0.03, pz, Math.atan2(isle.x - px, isle.z - pz) + 0.25, 0.05);
  } else if (name === 'heart') {
    game.inv.crystals = RULES.crystalsToWin;
    game.cameraTune = { back: 4.6, lift: 2.5, shoulder: 0.9 };
    const heart = info.heart;
    const px = heart.x - 4.2;
    const pz = heart.z + 4.6;
    const py = world.surfaceAt(Math.round(px), Math.round(pz), 90) + 1.02;
    const eyeY = py + PLAYER.eye;
    const horiz = Math.hypot(heart.x - px, heart.z - pz) || 1;
    placeAt(px, py, pz, Math.atan2(heart.x - px, heart.z - pz), Math.atan2(heart.y - eyeY, horiz));
  }
  pushHud();
}

window.skyfall = {
  game,
  world,
  info,
  start: startRun,
  stageShot,
  place: placeBlock,
  plant: plantSeed,
  hurt,
  grantCrystals(n = 12) {
    for (const shard of info.shards) {
      if (game.inv.crystals >= n) break;
      if (!shard.taken) {
        shard.taken = true;
        addCrystal(game.inv);
      }
    }
  },
  teleport(x, y, z, yaw = 0, pitch = 0) {
    placeAt(x, y, z, yaw, pitch);
  },
  setGravity(sign) {
    game.gravity.sign = sign;
    game.gravity.target = sign === 1 ? 0 : 1;
    game.gravity.blend = sign === 1 ? 0 : 1;
  },
};

// ---------------------------------------------------------------------------- go
hud.finishLoading();
hud.setScreen('title');
stageShot(game.shot === null ? 'title' : game.shot);
requestAnimationFrame(frame);
