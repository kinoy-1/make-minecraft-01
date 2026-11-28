// The block kinds of the isles: what each looks like, how long it takes to break, which pick tier it
// needs, what it leaves behind and whether you can stand on it. One table, read by the world, the
// mesher, the renderer, the HUD and the player.

import { TILE } from './textures.js';

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SKYWOOD = 4;
export const LEAF = 5;
export const BLOOM = 6;
export const CRYSTAL = 7;
export const HEARTSTONE = 8;
export const CLOUD = 9;
export const SEED = 10;

/** `hardness` is seconds of mining with a wood pick; the pick's power divides it. `tier` is the
    lowest pick rank that can cut it. `tiles` is [top, side, bottom]. */
export const BLOCKS = {
  [GRASS]: { name: 'Grass', solid: true, hardness: 0.36, tier: 0, drop: DIRT, tiles: [TILE.GRASS_TOP, TILE.GRASS_SIDE, TILE.DIRT], shade: 1 },
  [DIRT]: { name: 'Dirt', solid: true, hardness: 0.42, tier: 0, drop: DIRT, tiles: [TILE.DIRT, TILE.DIRT, TILE.DIRT], shade: 1 },
  [STONE]: { name: 'Stone', solid: true, hardness: 1.25, tier: 1, drop: STONE, tiles: [TILE.STONE, TILE.STONE, TILE.STONE], shade: 1 },
  [SKYWOOD]: { name: 'Skywood', solid: true, hardness: 0.9, tier: 0, drop: SKYWOOD, tiles: [TILE.SKYWOOD_TOP, TILE.SKYWOOD_SIDE, TILE.SKYWOOD_TOP], shade: 0.96 },
  [LEAF]: { name: 'Leaf', solid: true, hardness: 0.2, tier: 0, drop: LEAF, tiles: [TILE.LEAF, TILE.LEAF, TILE.LEAF], shade: 0.94 },
  [BLOOM]: { name: 'Bloom', solid: true, hardness: 0.3, tier: 0, drop: BLOOM, tiles: [TILE.BLOOM, TILE.BLOOM, TILE.BLOOM], shade: 1, glow: true },
  [CRYSTAL]: { name: 'Crystal', solid: true, hardness: 1.7, tier: 2, drop: CRYSTAL, tiles: [TILE.CRYSTAL, TILE.CRYSTAL, TILE.CRYSTAL], shade: 1, glow: true },
  [HEARTSTONE]: { name: 'Heartstone', solid: true, hardness: Infinity, tier: 3, drop: AIR, tiles: [TILE.HEARTSTONE, TILE.HEARTSTONE, TILE.HEARTSTONE], shade: 1, glow: true },
  [CLOUD]: { name: 'Cloud', solid: false, hardness: 0.55, tier: 0, drop: CLOUD, tiles: [TILE.CLOUD, TILE.CLOUD, TILE.CLOUD], shade: 1 },
  [SEED]: { name: 'Bloomseed', solid: false, hardness: Infinity, tier: 3, drop: AIR, tiles: [TILE.SEED, TILE.SEED, TILE.SEED], shade: 1, glow: true, transparent: true },
};

export function blockDef(id) {
  return BLOCKS[id] ?? { name: 'Air', solid: false, hardness: Infinity, drop: AIR, tiles: [0, 0, 0] };
}

export function isSolid(id) {
  return id !== AIR && BLOCKS[id]?.solid === true;
}

/** Solid enough to hide the face of the block behind it. */
export function isOpaque(id) {
  if (id === AIR) return false;
  const def = BLOCKS[id];
  if (def === undefined) return false;
  return def.solid === true && def.transparent !== true;
}

export function dropOf(id) {
  return BLOCKS[id]?.drop ?? AIR;
}

/** Seconds to break `id` with a pick of the given power, or Infinity when this pick is too weak. */
export function breakTime(id, power, pickTier) {
  const def = BLOCKS[id];
  if (def === undefined) return Infinity;
  if (!Number.isFinite(def.hardness)) return Infinity;
  if (pickTier < (def.tier ?? 0)) return Infinity;
  return def.hardness / power;
}

/** The blocks the player can carry and place, in wheel order. */
export const PLACEABLE = [DIRT, STONE, SKYWOOD, LEAF, BLOOM];

export const ITEM_NAMES = {
  [AIR]: 'Nothing',
  [GRASS]: 'Grass',
  [DIRT]: 'Dirt',
  [STONE]: 'Stone',
  [SKYWOOD]: 'Skywood',
  [LEAF]: 'Leaf',
  [BLOOM]: 'Bloom',
  [CRYSTAL]: 'Crystal',
  [CLOUD]: 'Cloud',
  [SEED]: 'Bloomseed',
};
