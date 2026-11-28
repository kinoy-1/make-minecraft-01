// What the player carries: block stacks, bloomseeds, hearts and the pick the sky crystals have bought
// them. The pick tier is the run's visible progress bar, so it is derived from the crystal count and
// never stored twice.

import { PICKS, RULES } from './config.js';
import { AIR, PLACEABLE } from './blocks.js';

export function createInventory() {
  const items = {};
  for (const id of PLACEABLE) items[id] = 0;
  return {
    crystals: 0,
    hearts: RULES.hearts,
    seeds: RULES.seedsAtStart,
    items,
    slot: 0,
    pick: 0,
    flips: 0,
  };
}

/** How many pick ranks the crystal count has opened. */
export function unlockedPicks(crystals) {
  let count = 1;
  for (let i = 0; i < PICKS.length; i++) if (crystals >= PICKS[i].unlockAt) count = i + 1;
  return count;
}

export function currentPick(inv) {
  const best = unlockedPicks(inv.crystals) - 1;
  const index = Math.min(inv.pick, best);
  return PICKS[index];
}

export function isPickUnlocked(inv, index) {
  return index < unlockedPicks(inv.crystals);
}

/** The blocks that pick rank still has to break before it opens, or 0 when it is open. */
export function crystalsUntilNextPick(crystals) {
  for (const pick of PICKS) {
    if (crystals < pick.unlockAt) return pick.unlockAt - crystals;
  }
  return 0;
}

export function addBlock(inv, id, count = 1) {
  if (id === AIR) return 0;
  if (inv.items[id] === undefined) return 0;
  inv.items[id] += count;
  return count;
}

export function countOf(inv, id) {
  return inv.items[id] ?? 0;
}

export function takeBlock(inv, id) {
  if ((inv.items[id] ?? 0) <= 0) return false;
  inv.items[id] -= 1;
  return true;
}

export function addSeeds(inv, count = 1) {
  inv.seeds += count;
}

export function takeSeed(inv) {
  if (inv.seeds <= 0) return false;
  inv.seeds -= 1;
  return true;
}

export function selectedBlock(inv) {
  return PLACEABLE[inv.slot] ?? PLACEABLE[0];
}

export function cycleBlock(inv, delta) {
  const n = PLACEABLE.length;
  inv.slot = (inv.slot + delta + n) % n;
  return inv.slot;
}

export function addCrystal(inv) {
  if (inv.crystals >= RULES.crystalsToWin) return false;
  inv.crystals += 1;
  return true;
}

export function loseHeart(inv) {
  if (inv.hearts <= 0) return 0;
  inv.hearts -= 1;
  return inv.hearts;
}

export function isDead(inv) {
  return inv.hearts <= 0;
}
