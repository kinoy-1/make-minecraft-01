// Raises the isles. Each island is stamped out of noise: a lens of stone with a lawn on the side
// gravity pulls you toward, a ragged far side, veins of crystal, bloomwood groves and bloom vines
// spilling off the rim. The mirrored deck is generated the same way upside down, high enough that
// only a Skyflip can stand on its lawns. Returns everything the game needs to know about the world.

import { DECKS, RULES, WORLD } from './config.js';
import {
  AIR, BLOOM, CLOUD, CRYSTAL, DIRT, GRASS, HEARTSTONE, LEAF, SKYWOOD, STONE,
} from './blocks.js';
import { fbm2, islandName, noise2 } from './random.js';

const CENTRE = { x: Math.floor(WORLD.x / 2), z: Math.floor(WORLD.z / 2) };

/** A ring of island sites around the middle, jittered so no two seeds look alike. */
function ringSites(random, count, radius, spread) {
  const sites = [];
  const phase = random.range(0, Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const angle = phase + (i / count) * Math.PI * 2 + random.range(-spread, spread);
    const distance = radius + random.range(-spread * 1.8, spread * 1.8);
    sites.push({
      x: CENTRE.x + Math.cos(angle) * distance,
      z: CENTRE.z + Math.sin(angle) * distance,
      radius: random.range(8, 12.5),
      angle,
    });
  }
  return sites;
}

/**
 * Stamp one island. `flip` builds it upward from the lawn instead of downward, so the lawn becomes
 * the bottom face — the surface a flipped player walks on.
 */
function stampIsle(world, site, opts) {
  const { x: cx, z: cz, radius } = site;
  const { top, depth, flip, lawn, body, seed } = opts;
  const reach = Math.ceil(radius * 1.45);
  const columns = [];
  const wobble = seed * 0.37;

  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const x = Math.round(cx + dx);
      const z = Math.round(cz + dz);
      if (x < 2 || z < 2 || x >= world.sx - 2 || z >= world.sz - 2) continue;
      const dist = Math.hypot(dx, dz) / radius;
      const edge = dist + (fbm2((x + wobble) * 0.11, (z + wobble) * 0.11, 3) - 0.5) * 0.46;
      if (edge > 1) continue;

      const shore = Math.max(0, 1 - edge);
      const shelf = Math.pow(shore, 0.62);
      const thickness = Math.max(2.4, depth * (0.3 + shelf * 1.05) * (0.85 + noise2(x * 0.08 + 40, z * 0.08) * 0.35));
      const rise = flip ? 0 : Math.round((fbm2(x * 0.12, z * 0.12, 2) - 0.5) * 3.0 * shelf);
      const surface = top + rise;
      columns.push({ x, z, surface, thickness, shore, edge });
    }
  }

  for (const col of columns) {
    const { x, z, surface, thickness, shore, edge } = col;
    const layers = Math.max(1, Math.round(thickness));
    for (let i = 0; i < layers; i++) {
      const y = flip ? surface + i : surface - i;
      if (y < 1 || y >= world.sy - 1) continue;
      let id = body;
      if (i === 0) id = lawn;
      else if (i <= 2 && !flip && shore > 0.18) id = DIRT;
      else if (i === layers - 1) id = body;
      world.put(x, y, z, id);
    }

    // Roots and stalactites on the ragged far side of the lawn.
    if (!flip && shore > 0.2 && shore < 0.8 && noise2(x * 0.19 + 9, z * 0.19 + 3) > 0.68) {
      const spike = 2 + Math.floor(noise2(x * 0.31, z * 0.31) * 5);
      for (let i = 1; i <= spike; i++) {
        const y = surface - layers - i + 1;
        if (y > 0) world.put(x, y, z, body);
      }
    }

    // Crystal ore threaded through the stone body.
    if (noise2(x * 0.23 + 71, z * 0.23 + 17) > 0.87 && thickness > 4) {
      const depthIn = 2 + Math.floor(noise2(x * 0.41, z * 0.41) * (thickness - 3));
      for (let k = 0; k < 2; k++) {
        const y = flip ? surface + depthIn + k : surface - depthIn - k;
        if (y > 0 && y < world.sy - 1) world.put(x, y, z, CRYSTAL);
      }
    }

    // Bloom veins in the underside lawn of the mirrored deck.
    if (flip && shore > 0.25 && noise2(x * 0.27 + 5, z * 0.27 + 11) > 0.84) {
      world.put(x, surface, z, BLOOM);
    }

    // Leaf and bloom tufts hanging under the far rim, so the ceiling reads as a garden.
    if (flip && edge > 0.58 && noise2(x * 0.33 + 21, z * 0.33 + 4) > 0.6) {
      const tuft = 1 + Math.floor(noise2(x * 0.5, z * 0.5) * 3);
      for (let i = 1; i <= tuft; i++) {
        const y = surface - i;
        if (y < 2) break;
        if (world.get(x, y, z) !== AIR) break;
        world.put(x, y, z, i === tuft ? BLOOM : LEAF);
      }
    }
  }

  return columns;
}

/** A bloomwood tree; on the mirrored deck it hangs downward, crown and all. */
function plantTree(world, x, surface, z, dir, random) {
  const trunk = random.int(4, 6);
  for (let i = 1; i <= trunk; i++) {
    const y = surface + dir * i;
    if (y < 2 || y >= world.sy - 2) return null;
    world.put(x, y, z, SKYWOOD);
  }
  const crownY = surface + dir * (trunk + 1);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dz) + Math.abs(dy) * 1.15;
        if (d > 2.5) continue;
        if (d > 1.9 && random.chance(0.45)) continue;
        const y = crownY + dir * dy;
        if (y < 2 || y >= world.sy - 2) continue;
        if (world.get(x + dx, y, z + dz) !== AIR) continue;
        world.put(x + dx, y, z + dz, LEAF);
      }
    }
  }
  return { x, y: crownY, z };
}

/** A rope of bloom hanging off an island's rim: nature's first ladder. */
function hangVine(world, x, surface, z, length) {
  for (let i = 1; i <= length; i++) {
    const y = surface - i;
    if (y < 2) return;
    if (world.get(x, y, z) !== AIR) continue;
    world.put(x, y, z, BLOOM);
  }
}

/** A living bloom bridge between two isles: a sagging walkway one block above the lawn. */
function bloomBridge(world, from, to, random) {
  const ax = from.x;
  const az = from.z;
  const bx = to.x;
  const bz = to.z;
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 8) return false;
  const steps = Math.ceil(dist);
  // Scan down from just under the mirrored deck, never from the world ceiling, or the bridge would
  // hang off the underside islands instead of the lawns it is meant to join.
  const scanFrom = DECKS.upperTop + 10;
  const startY = world.surfaceAt(Math.round(ax), Math.round(az), scanFrom) + 1;
  const endY = world.surfaceAt(Math.round(bx), Math.round(bz), scanFrom) + 1;
  if (startY < 2 || endY < 2) return false;
  const sag = 1.4 + random.range(0, 1.6);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(ax + (bx - ax) * t);
    const z = Math.round(az + (bz - az) * t);
    const y = Math.round(startY + (endY - startY) * t - Math.sin(t * Math.PI) * sag);
    if (y < 2 || y >= world.sy - 1) continue;
    for (let w = -1; w <= 1; w += 2) {
      const wx = x + (Math.abs(bz - az) > Math.abs(bx - ax) ? w : 0);
      const wz = z + (Math.abs(bz - az) > Math.abs(bx - ax) ? 0 : w);
      if (world.get(wx, y, wz) === AIR) world.put(wx, y, wz, BLOOM);
    }
    if (i % 5 === 0) {
      const hang = 1 + Math.floor(random.range(0, 2.9));
      for (let k = 1; k <= hang; k++) {
        if (world.get(x, y - k, z) === AIR) world.put(x, y - k, z, BLOOM);
      }
    }
  }
  return true;
}

/** Puffy cloud clusters: scattered through the air, never inside an island. */
function scatterClouds(world, random) {
  const puffs = [];
  for (let c = 0; c < 18; c++) {
    const cx = random.range(12, world.sx - 12);
    const cz = random.range(12, world.sz - 12);
    const cy = random.chance(0.65) ? random.range(58, 84) : random.range(16, 28);
    let clear = true;
    for (let dy = -1; dy <= 1 && clear; dy++) {
      for (let dz = -2; dz <= 2 && clear; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (world.get(Math.round(cx + dx), Math.round(cy + dy), Math.round(cz + dz)) !== AIR) {
            clear = false;
            break;
          }
        }
      }
    }
    if (!clear) continue;
    const size = random.int(1, 2);
    for (let dz = -size; dz <= size; dz++) {
      for (let dx = -size; dx <= size; dx++) {
        const d = Math.hypot(dx, dz);
        if (d > size + 0.3) continue;
        if (d > size - 1 && random.chance(0.5)) continue;
        world.put(Math.round(cx + dx), Math.round(cy + (d > size - 1.2 ? 1 : 0)), Math.round(cz + dz), CLOUD);
      }
    }
    puffs.push({ x: cx, y: cy, z: cz, size });
  }
  return puffs;
}

/** The Heart on the home isle: a low bloom dais, a heartstone core and a tall crystal beacon. */
function buildHeart(world, home) {
  const hx = Math.round(home.x + 5);
  const hz = Math.round(home.z - 4);
  const base = world.surfaceAt(hx, hz, DECKS.upperTop + 10);
  if (base < 2) return null;

  for (let dy = 1; dy <= 2; dy++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 1) continue;
        world.put(hx + dx, base + dy, hz + dz, dy === 2 ? BLOOM : STONE);
      }
    }
  }
  world.put(hx, base + 3, hz, HEARTSTONE);

  // Bloom petals around the dais.
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.hypot(dx, dz);
      if (d < 1.6 || d > 2.4 || world.get(hx + dx, base + 1, hz + dz) !== AIR) continue;
      world.put(hx + dx, base + 1, hz + dz, BLOOM);
    }
  }

  // A beacon of crystal behind it, visible from every isle.
  const bx = hx - 2;
  const bz = hz + 1;
  for (let i = 1; i <= 15; i++) {
    if (world.get(bx, base + i, bz) === AIR) world.put(bx, base + i, bz, CRYSTAL);
  }
  world.put(bx, base + 16, bz, BLOOM);

  return { x: hx + 0.5, y: base + 4.2, z: hz + 0.5, baseY: base + 4.2 };
}

/** A crystal hovering over a spot, or hanging under a mirrored lawn. */
function makeShard(x, y, z, seedPhase, deck) {
  return { x, y, z, baseY: y, phase: seedPhase, taken: false, deck };
}

/** Raise the whole world. */
export function generateWorld(world, random) {
  const isles = [];
  const canopies = [];
  const cloudPuffs = [];

  // ------------------------------------------------------------------ upper deck
  const upperSites = [
    { x: CENTRE.x, z: CENTRE.z, radius: 15.5, home: true, angle: 0 },
  ].concat(ringSites(random, 7, 33, 0.16));

  upperSites.forEach((site, i) => {
    const name = site.home ? 'Havenrest' : islandName(random);
    const top = Math.round(DECKS.upperTop + random.range(-3, 3));
    const depth = site.radius * random.range(0.55, 0.78);
    const columns = stampIsle(world, site, {
      top, depth, flip: false, lawn: GRASS, body: STONE, seed: random.range(0, 100),
    });
    const isle = { name, x: site.x, z: site.z, top, radius: site.radius, deck: 'upper', columns, home: site.home === true, angle: site.angle };
    isles.push(isle);

    if (columns.length === 0) return;

    // Groves, kept off the very middle of the home isle so there is a clearing to land in.
    const trees = random.int(1, site.home ? 2 : 4);
    for (let t = 0; t < trees; t++) {
      const angle = random.range(0, Math.PI * 2);
      const r = random.range(site.home ? 7 : 2.5, site.radius * 0.7);
      const tx = Math.round(site.x + Math.cos(angle) * r);
      const tz = Math.round(site.z + Math.sin(angle) * r);
      const surface = world.surfaceAt(tx, tz, top + 8);
      if (surface < 2) continue;
      if (world.get(tx, surface, tz) !== GRASS) continue;
      const canopy = plantTree(world, tx, surface, tz, 1, random);
      if (canopy !== null) canopies.push(canopy);
    }

    // A boulder or two to break the lawn up.
    if (random.chance(0.7)) {
      const angle = random.range(0, Math.PI * 2);
      const r = random.range(3, site.radius * 0.7);
      const bx = Math.round(site.x + Math.cos(angle) * r);
      const bz = Math.round(site.z + Math.sin(angle) * r);
      const size = random.int(1, 2);
      const by = world.surfaceAt(bx, bz, top + 6) + 1;
      for (let dy = 0; dy <= size; dy++) {
        for (let dz = -size; dz <= size; dz++) {
          for (let dx = -size; dx <= size; dx++) {
            if (Math.hypot(dx, dz) > size + 0.4) continue;
            if (world.get(bx + dx, by + dy, bz + dz) === AIR) world.put(bx + dx, by + dy, bz + dz, STONE);
          }
        }
      }
    }

    // Bloom vines off the rim.
    const rim = columns.filter((c) => c.edge > 0.72 && c.edge < 0.95);
    for (let v = 0; v < 3 && rim.length > 0; v++) {
      const pick = rim[Math.floor(random.next() * rim.length)];
      hangVine(world, pick.x, pick.surface - 2, pick.z, random.int(3, 7));
    }
  });

  // Two living bridges from the home isle to its neighbours.
  const home = isles[0];
  const byAngle = [...isles.slice(1)].sort((a, b) => {
    const da = Math.abs(Math.atan2(a.z - home.z, a.x - home.x));
    const db = Math.abs(Math.atan2(b.z - home.z, b.x - home.x));
    return da - db;
  });
  const bridged = new Set();
  for (const isle of byAngle) {
    if (bridged.size >= 2) break;
    if (isle.radius < 8) continue;
    const from = {
      x: home.x + Math.cos(isle.angle) * home.radius * 0.82,
      z: home.z + Math.sin(isle.angle) * home.radius * 0.82,
    };
    const to = {
      x: isle.x - Math.cos(isle.angle) * isle.radius * 0.72,
      z: isle.z - Math.sin(isle.angle) * isle.radius * 0.72,
    };
    if (bloomBridge(world, from, to, random)) bridged.add(isle.name);
  }

  // ------------------------------------------------------------------ mirrored deck
  const underSites = [{ x: CENTRE.x, z: CENTRE.z, radius: 16.5 }]
    .concat(upperSites.slice(1).map((s) => ({ x: s.x, z: s.z, radius: s.radius + 0.5 })));

  const underIsles = [];
  underSites.forEach((site) => {
    const bed = Math.round(DECKS.underBed + random.range(-1.5, 1.5));
    const depth = site.radius * random.range(0.5, 0.7);
    const columns = stampIsle(world, site, {
      top: bed, depth, flip: true, lawn: LEAF, body: STONE, seed: random.range(0, 100),
    });
    const isle = { name: islandName(random), x: site.x, z: site.z, top: bed, bed, radius: site.radius, deck: 'under', columns };
    underIsles.push(isle);
    if (columns.length === 0) return;

    // Hanging groves.
    if (random.chance(0.85)) {
      const angle = random.range(0, Math.PI * 2);
      const r = random.range(2, site.radius * 0.6);
      const tx = Math.round(site.x + Math.cos(angle) * r);
      const tz = Math.round(site.z + Math.sin(angle) * r);
      if (world.get(tx, bed, tz) === LEAF || world.get(tx, bed, tz) === BLOOM) {
        const canopy = plantTree(world, tx, bed, tz, -1, random);
        if (canopy !== null) canopies.push(canopy);
      }
    }

    // Crystal teeth under the rim, catching the under-light.
    for (let i = 0; i < 3; i++) {
      const angle = random.range(0, Math.PI * 2);
      const r = random.range(3, site.radius * 0.7);
      const tx = Math.round(site.x + Math.cos(angle) * r);
      const tz = Math.round(site.z + Math.sin(angle) * r);
      if (world.get(tx, bed, tz) === AIR) continue;
      const len = random.int(2, 4);
      for (let k = 1; k <= len; k++) {
        const y = bed - k;
        if (y < 2) break;
        if (world.get(tx, y, tz) === AIR) world.put(tx, y, tz, k === len ? CRYSTAL : BLOOM);
      }
    }
  });

  cloudPuffs.push(...scatterClouds(world, random));

  // ------------------------------------------------------------------ the Heart
  const heart = buildHeart(world, home);

  // ------------------------------------------------------------------ the twelve crystals
  const shards = [];
  const sparkleSeed = (i) => i * 1.7 + 0.4;

  const homeTop = world.surfaceAt(CENTRE.x, CENTRE.z, DECKS.upperTop + 8);
  shards.push(makeShard(CENTRE.x - 2.5, homeTop + 2.4, CENTRE.z + 4.5, sparkleSeed(1), 'upper'));

  isles.slice(1).forEach((isle, i) => {
    const top = world.surfaceAt(Math.round(isle.x), Math.round(isle.z), DECKS.upperTop + 10);
    shards.push(makeShard(isle.x + 0.5, top + 2.2, isle.z + 0.5, sparkleSeed(i + 2), 'upper'));
    // Keep the compass honest: remember where each shard floats.
    isle.shard = shards[shards.length - 1];
  });

  underIsles.slice(0, 4).forEach((isle, i) => {
    shards.push(makeShard(isle.x + 0.5, isle.bed - 1.6, isle.z + 0.5, sparkleSeed(i + 12), 'under'));
  });

  world.recount();

  const spawn = {
    x: CENTRE.x + 0.5,
    y: homeTop + 1.2,
    z: CENTRE.z + 0.5,
  };

  return {
    isles,
    underIsles,
    shards: shards.slice(0, RULES.crystalsToWin),
    heart,
    spawn,
    canopies,
    cloudPuffs,
  };
}
