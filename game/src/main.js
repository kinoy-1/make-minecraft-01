// Skyfall Isles — the game loop and all the wiring between the world, the player, the renderer, the
// HUD and the sound. This is the only file that knows what a "run" is: start it, mine and build in
// it, flip it, lose it, win it, restart it.

import { PLAYER, RULES, PICKS, SKY, VIEW, SEED as WORLD_SEED } from './config.js';
import { createWorld } from './world.js';
import { generateWorld } from './worldgen.js';
import { createRandom } from './random.js';
import { createRenderer } from './renderer.js';
import {
  createParticles, chipBurst, sparkleBurst, flipBurst, bloomPuff, heartAura,
  ambientMotes, leafDrift, updateParticles,
} from './particles.js';
import { skyState, advancePhase } from './sky.js';
import { createGravity, flipGravity, updateGravity, flipAmount } from './gravity.js';
import {
  createPlayer, updatePlayer, applyLook, forwardOf, raycast, respawnPlayer, collidesAt,
} from './player.js';
import {
  createInventory, addBlock, countOf, takeBlock, addSeeds, takeSeed, selectedBlock,
  cycleBlock, addCrystal, loseHeart, isDead, currentPick, isPickUnlocked,
} from './inventory.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import {
  AIR, BLOOM, CLOUD, LEAF, SEED as SEED_BLOCK, breakTime, dropOf, isSolid, PLACEABLE,
} from './blocks.js';
import { clamp, normalize, rotateAround } from './math.js';

// ------------------------------------------------------------------ setup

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
  time: 0,
  phase: SKY.startPhase,
  aim: null,
  mining: { block: null, progress: 0, tick: 0 },
  growths: [],
  keys: new Set(),
  running: false,
  paused: false,
  stats: { seconds: 0, flips: 0, mined: 0, placed: 0, start: performance.now() },
  toastClock: 0,
  heartClock: 0,
  shot: null,
};

const params = new URLSearchParams(window.location.search);
game.shot = params.get('shot');

// ------------------------------------------------------------------ run lifecycle

function resetRun() {
  game.player = createPlayer(info.spawn);
  game.inv = createInventory();
  game.gravity = createGravity();
  game.particles = createParticles();
  game.time = 0;
  game.phase = SKY.startPhase;
  game.aim = null;
  game.mining = { block: null, progress: 0, tick: 0 };
  game.growths = [];
  game.stats = { seconds: 0, flips: 0, mined: 0, placed: 0, start: performance.now() };
  game.heartClock = 0;
  for (const shard of info.shards) shard.taken = false;
  for (const isle of info.isles) isle.seen = false;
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
  const end = Math.max(0, game.stats.seconds) | 0;
  const time = `${Math.floor(end / 60)}:${String(Math.floor(end % 60)).padStart(2, '0')}`;
  const stats = [
    [String(game.inv.crystals), 'crystals'],
    [time, 'run time'],
    [String(game.stats.flips), 'skyflips'],
    [String(game.inv.hearts), 'hearts left'],
  ];
  if (kind === 'won') {
    audio.win();
    hud.showEnd('won', stats, 'Every isle remembers its light. The Heart is awake, and the sky is yours.');
  } else {
    audio.lose();
    hud.showEnd('lost', stats, `You kept ${game.inv.crystals} of 12 crystals before the sky let go.`);
  }
}

// ------------------------------------------------------------------ pointer lock and pause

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
    game.running = false;
  }
});

// ------------------------------------------------------------------ input

const blockKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']);

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (blockKeys.has(code)) event.preventDefault();
  game.keys.add(code);

  if (game.mode === 'playing') {
    if (code === 'KeyF') {
      if (flipGravity(game.gravity)) {
        audio.flip();
        hud.flipBanner();
        particlesFlip();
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
    } else if (code === 'KeyR') {
      startRun();
    }
  } else if ((game.mode === 'won' || game.mode === 'lost') && code === 'KeyR') {
    startRun();
  } else if (game.mode === 'paused' && code === 'Space') {
    requestLock();
  }
});

window.addEventListener('keyup', (event) => {
  game.keys.delete(event.code);
});

window.addEventListener('mousedown', (event) => {
  if (game.mode !== 'playing') return;
  if (document.pointerLockElement !== canvas && game.shot === null) {
    requestLock();
    return;
  }
  if (event.button === 0) game.mining.held = true;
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
  if (game.mode !== 'playing') return;
  if (document.pointerLockElement !== canvas) return;
  applyLook(game.player, event.movementX, event.movementY, game.gravity.sign);
});

window.addEventListener('wheel', (event) => {
  if (game.mode !== 'playing') return;
  cycleBlock(game.inv, event.deltaY > 0 ? 1 : -1);
}, { passive: true });

window.addEventListener('blur', () => game.keys.clear());

// ------------------------------------------------------------------ actions

function particlesFlip() {
  const p = game.player.pos;
  const g = game.gravity.sign;
  flipBurst(game.particles, p[0], p[1] + g * 0.9, p[2], 40);
  game.stats.flips += 1;
}

function blockAim() {
  const cam = cameraFor();
  return raycast(world, cam.eye, cam.fwd);
}

/** Place the selected block against the face the player is looking at. */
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
    hud.toast(`No ${id === BLOOM ? 'bloom' : 'blocks'} left — mine some first`, 1.6);
    return;
  }
  if (isSolid(world.get(tx, ty, tz))) return;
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

/** Plant a bloomseed against the aimed face; it climbs outward over a couple of seconds. */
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
  if (isSolid(world.get(tx, ty, tz))) return;
  takeSeed(game.inv);
  world.set(tx, ty, tz, SEED_BLOCK);
  audio.plant();

  const now = game.time;
  for (let i = 0; i < RULES.seedBlocks; i++) {
    const x = tx + hit.normal[0] * i;
    const y = ty + hit.normal[1] * i;
    const z = tz + hit.normal[2] * i;
    if (y < 1 || y >= world.sy - 1) break;
    const existing = world.get(x, y, z);
    if (existing !== AIR && existing !== SEED_BLOCK) break;
    game.growths.push({ x, y, z, at: now + RULES.seedGrow * (i + 1), step: i + 1 });
  }
  hud.toast('Bloomseed planted — it grows in a moment', 1.6);
}

function updateGrowths(dt) {
  const now = game.time;
  for (let i = game.growths.length - 1; i >= 0; i--) {
    const g = game.growths[i];
    if (now < g.at) continue;
    if (world.get(g.x, g.y, g.z) === AIR || world.get(g.x, g.y, g.z) === SEED_BLOCK) {
      world.set(g.x, g.y, g.z, BLOOM);
      bloomPuff(game.particles, g.x, g.y, g.z, 1);
      audio.grow(Math.min(2, g.step));
    }
    game.growths.splice(i, 1);
  }
}

function breakTarget(target) {
  const id = world.get(target[0], target[1], target[2]);
  if (id === AIR) return;
  world.set(target[0], target[1], target[2], AIR);
  chipBurst(game.particles, target[0], target[1], target[2], id, 14);
  audio.mineBreak(id);
  game.stats.mined += 1;
  const drop = dropOf(id);
  if (drop !== AIR) addBlock(game.inv, drop, 1);
  if (id === LEAF && Math.random() < RULES.seedDropChance) addSeeds(game.inv, 1);
  game.mining.block = null;
  game.mining.progress = 0;
}

// ------------------------------------------------------------------ simulation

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
    if (game.toastClock <= 0) {
      const needed = Math.min(2, Math.max(0, game.inv.crystals < 3 ? 3 : 7));
      hud.toast(`Too hard for a ${pick.name} — ${needed} crystals earn a stronger pick`, 2.2);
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
  // A faint drifting aura so a crystal catches the eye from across an isle.
  for (const shard of game.info.shards) {
    if (shard.taken) continue;
    if (Math.hypot(shard.x - p[0], shard.y - p[1], shard.z - p[2]) < 40 && Math.random() < 0.06) {
      sparkleBurst(game.particles, shard.x, shard.y, shard.z, 1, [0.72, 1, 1]);
    }
  }
  for (const shard of game.info.shards) {
    if (shard.taken) continue;
    const d = Math.hypot(shard.x - p[0], shard.y - (p[1] + 0.9) , shard.z - p[2]);
    if (d > RULES.crystalPickup) continue;
    shard.taken = true;
    const before = game.inv.crystals;
    addCrystal(game.inv);
    const awakened = game.inv.crystals >= 3 && before < 3 ? 'Stone' : (game.inv.crystals >= 7 && before < 7 ? 'Skyforged' : null);
    audio.crystal();
    sparkleBurst(game.particles, shard.x, shard.y, shard.z, 30);
    if (awakened !== null) {
      audio.tierUp();
      hud.toast(`${awakened} pick forged — press ${awakened === 'Stone' ? '2' : '3'}`, 3);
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
  const heart = game.info.heart;
  if (heart === null) return;
  const p = game.player.pos;
  const d = Math.hypot(heart.x - p[0], heart.y - (p[1] + 0.9), heart.z - p[2]);
  game.heartClock = Math.max(0, game.heartClock - 0.016);
  if (d < 4.5 && Math.random() < 0.5) heartAura(game.particles, heart.x, heart.y, heart.z, game.inv.crystals >= 12);
  if (d > RULES.heartPickup) return;
  if (game.inv.crystals >= RULES.crystalsToWin) {
    if (game.mode === 'playing') {
      game.mode = 'won';
      endRun('won');
    }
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
  sparkleBurst(game.particles, game.player.pos[0], game.player.pos[1] + 0.5, game.player.pos[2], 18, [1, 0.45, 0.6]);
  if (isDead(game.inv)) {
    game.mode = 'lost';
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

function objectiveText() {
  if (game.inv.crystals >= RULES.crystalsToWin) return 'Heart awake · return to Havenrest';
  const left = RULES.crystalsToWin - game.inv.crystals;
  return `${game.inv.crystals} of ${RULES.crystalsToWin} sky crystals · ${left} left`;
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

// ------------------------------------------------------------------ camera

const TITLE_CENTER = [72, 58, 72];

function cameraFor() {
  const aspect = Math.max(0.4, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  if (game.mode === 'title' || game.mode === 'loading') {
    const t = game.time * 0.055;
    const eye = [
      TITLE_CENTER[0] + Math.cos(t) * 66,
      TITLE_CENTER[1] + 16 + Math.sin(t * 0.7) * 5,
      TITLE_CENTER[2] + Math.sin(t) * 66,
    ];
    const fwd = normalize([TITLE_CENTER[0] - eye[0], TITLE_CENTER[1] - eye[1] - 4, TITLE_CENTER[2] - eye[2]]);
    return { eye, fwd, up: [0, 1, 0], fov: VIEW.fov, aspect };
  }

  const player = game.player;
  const blend = game.gravity.blend;
  const eye = [
    player.pos[0],
    player.pos[1] + (PLAYER.eye + player.bob) * Math.cos(Math.PI * blend),
    player.pos[2],
  ];
  const fwd = forwardOf(player);
  const roll = flipAmount(game.gravity) * Math.PI;
  let up = [0, 1, 0];
  if (roll > 1e-4) up = normalize(rotateAround([0, 1, 0], normalize(fwd), roll));
  return { eye, fwd, up, fov: VIEW.fov, aspect };
}

// ------------------------------------------------------------------ per-frame

function step(dt) {
  game.time += dt;

  if (game.mode === 'playing' || game.mode === 'won' || game.mode === 'lost') {
    updateGravity(game.gravity, dt);
  }
  if (game.mode !== 'playing') {
    hud.tick(dt);
    game.toastClock = Math.max(0, game.toastClock - dt);
    updateParticles(game.particles, dt);
    return;
  }

  game.stats.seconds += dt;
  game.phase = advancePhase(game.phase, dt, SKY.dayLength);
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

  const hit = blockAim();
  game.aim = hit;
  updateMining(dt, hit);
  updateGrowths(dt);
  updateCrystals();
  updateHeart();
  checkVoid();

  const cam = cameraFor();
  const visible = cam.eye[1] > -4 && cam.eye[1] < world.sy + 6;
  if (!visible) hurt();

  updateParticles(game.particles, dt);
  ambientMotes(game.particles, cam.eye, dt, 5);
  leafDrift(game.particles, info.canopies, cam.eye, dt, 2.5);

  hud.tick(dt);
  hud.update({
    inventory: game.inv,
    gravity: game.gravity,
    aim: hit === null ? null : {
      block: hit.block,
      progress: game.mining.block === hit.block.join(',') ? game.mining.progress : 0,
    },
    objective: objectiveText(),
    position: game.player.pos,
    yaw: game.player.yaw,
    compass: compassFor(),
  });

  audio.setAmbientLift(game.gravity.sign === -1 ? 1 : 0);
  renderer.updateDirty(world);
}

function draw() {
  const cam = cameraFor();
  const sky = skyState(game.phase, flipAmount(game.gravity));
  const aim = game.mode === 'playing' && game.aim !== null
    ? {
        block: game.aim.block,
        stage: game.mining.block === game.aim.block.join(',') && game.mining.progress > 0.04
          ? Math.min(3, Math.floor(game.mining.progress * 4))
          : -1,
      }
    : null;

  renderer.render({
    camera: cam,
    sky,
    time: game.time,
    aim,
    shards: info.shards,
    heart: info.heart,
    heartAwake: game.inv.crystals >= RULES.crystalsToWin,
    particles: game.particles,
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

// ------------------------------------------------------------------ buttons

document.getElementById('play-button').addEventListener('click', startRun);
document.getElementById('again-button').addEventListener('click', startRun);
document.getElementById('retry-button').addEventListener('click', startRun);
document.getElementById('resume-button').addEventListener('click', () => requestLock());
document.getElementById('screen-paused').addEventListener('click', () => requestLock());
canvas.addEventListener('click', () => {
  if (game.mode === 'playing' && document.pointerLockElement !== canvas && game.shot === null) requestLock();
});

// ------------------------------------------------------------------ screenshots and debugging

/**
 * Stage a real in-game scene for a screenshot: every shot is the game's own camera and world.
 * ?shot=day | under | heart, plus ?shot=title (the title plate over the orbit camera).
 */
function stageShot(name) {
  const place = (x, y, z, yaw, pitch) => {
    game.player.pos = [x, y, z];
    game.player.vel = [0, 0, 0];
    game.player.yaw = yaw;
    game.player.pitch = pitch;
    game.player.onGround = true;
  };
  if (name === 'title') {
    game.mode = 'title';
    hud.setScreen('title');
    return;
  }
  resetRun();
  game.mode = 'playing';
  hud.setScreen('none');

  if (name === 'day') {
    const shard = info.isles[1].shard ?? info.shards[0];
    // Walk a ring around the crystal until there is a clear, tree-free line of sight to it.
    let spot = { x: shard.x + 4.5, z: shard.z + 4.5, y: world.surfaceAt(Math.round(shard.x + 4.5), Math.round(shard.z + 4.5), 60) };
    for (let step = 0; step < 12; step++) {
      const angle = (step / 12) * Math.PI * 2;
      const x = Math.round(shard.x + Math.cos(angle) * 5);
      const z = Math.round(shard.z + Math.sin(angle) * 5);
      const y = world.surfaceAt(x, z, 60);
      if (y < 2) continue;
      const eyeY = y + 1 + PLAYER.eye;
      let clear = true;
      // Keep the camera itself out of a trunk or canopy, not just the sightline.
      for (let ox = -2; ox <= 2; ox++) {
        for (let oz = -2; oz <= 2; oz++) {
          for (let oy = 0; oy <= 1; oy++) {
            if (world.get(x + ox, Math.round(eyeY) + oy, z + oz) !== AIR) clear = false;
          }
        }
      }
      for (let t = 0.15; t < 0.95; t += 0.1) {
        const sx = Math.round(x + (shard.x - x) * t);
        const sz = Math.round(z + (shard.z - z) * t);
        if (world.get(sx, Math.round(eyeY), sz) !== AIR || world.get(sx, Math.round(eyeY) + 1, sz) !== AIR) clear = false;
      }
      if (clear) { spot = { x, z, y }; break; }
    }
    const eyeY = spot.y + 1 + PLAYER.eye;
    const horizontal = Math.hypot(shard.x - spot.x, shard.z - spot.z) || 1;
    place(spot.x + 0.5, spot.y + 1, spot.z + 0.5, Math.atan2(shard.x - spot.x, shard.z - spot.z), Math.atan2(shard.y - eyeY + 0.2, horizontal));
    game.phase = 0.28;
  } else if (name === 'under') {
    const shard = info.shards.find((s) => s.deck === 'under');
    const isle = info.underIsles.find((i) => Math.hypot(i.x - shard.x, i.z - shard.z) < 2) ?? info.underIsles[0];
    game.gravity.sign = -1;
    game.gravity.blend = 1;
    game.gravity.target = 1;
    const px = shard.x + 4;
    const pz = shard.z + 4;
    const eyeY = isle.bed - PLAYER.eye;
    const horizontal = Math.hypot(shard.x - px, shard.z - pz);
    place(px, isle.bed - 0.02, pz, Math.atan2(shard.x - px, shard.z - pz), Math.atan2(shard.y - eyeY, horizontal) + 0.14);
    game.phase = 0.32;
  } else if (name === 'heart') {
    game.inv.crystals = 12;
    const heart = info.heart;
    const px = heart.x + 5.5;
    const pz = heart.z - 3.5;
    const base = world.surfaceAt(Math.round(px), Math.round(pz), 60);
    const eyeY = base + 1 + PLAYER.eye;
    const horizontal = Math.hypot(heart.x - px, heart.z - pz);
    place(px, base + 1, pz, Math.atan2(heart.x - px, heart.z - pz), Math.atan2(heart.y - eyeY, horizontal));
    game.phase = 0.32;
  }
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

window.skyfall = {
  game,
  world,
  info,
  start: startRun,
  stageShot,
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
    game.player.pos = [x, y, z];
    game.player.vel = [0, 0, 0];
    game.player.yaw = yaw;
    game.player.pitch = pitch;
  },
  setGravity(sign) {
    game.gravity.sign = sign;
    game.gravity.target = sign === 1 ? 0 : 1;
    game.gravity.blend = sign === 1 ? 0 : 1;
  },
};

// ------------------------------------------------------------------ go

hud.finishLoading();
hud.setScreen('title');
if (game.shot !== null) {
  stageShot(game.shot === 'title' ? 'title' : game.shot);
} else {
  stageShot('title');
}
requestAnimationFrame(frame);
