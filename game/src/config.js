// Skyfall Isles — every number the isles are tuned by lives here: the size of the sky, how heavy
// the player feels, how long a bloomseed takes to rise, and how far the void is from the lawn.

export const SEED = 20261128;

export const WORLD = {
  x: 144,
  z: 144,
  y: 128,
  chunk: 16,
};

// The two decks. The upper deck is where a run begins. The mirrored deck hangs high overhead with
// its lawns on the underside, so only a Skyflip can stand on it.
export const DECKS = {
  upperTop: 46,
  underBed: 94,
};

export const PLAYER = {
  eye: 1.62,
  height: 1.78,
  width: 0.6,
  walk: 5.0,
  sprint: 7.8,
  accel: 36,
  airAccel: 13,
  jump: 9.2,
  gravity: 26,
  terminal: 54,
  drift: 8.5,        // capped fall speed while holding jump
  reach: 5.6,
  stepUp: 0.6,
};

export const RULES = {
  crystalsToWin: 12,
  hearts: 3,
  flipCooldown: 0.5,
  flipHang: 0.12,      // seconds of weightlessness after a Skyflip
  seedGrow: 2.2,       // seconds for one bloomseed to rise
  seedBlocks: 3,       // how many bloom blocks one seed grows into
  seedsAtStart: 6,
  seedDropChance: 0.35,
  crystalPickup: 1.7,
  heartPickup: 2.6,
  voidLow: 3,
  voidHigh: 122,
  respawnInvuln: 1.2,
};

// Mining tiers. `tier` is both the pick's rank and the hardness class of block it can cut.
export const PICKS = [
  { name: 'Wood Pick', power: 1.0, tier: 0, unlockAt: 0 },
  { name: 'Stone Pick', power: 2.0, tier: 1, unlockAt: 3 },
  { name: 'Skyforged Pick', power: 3.6, tier: 2, unlockAt: 7 },
];

export const SKY = {
  dayLength: 360,
  startPhase: 0.3,
  fogNear: 42,
  fogFar: 165,
};

export const VIEW = {
  fov: 1.3,
  near: 0.08,
  far: 400,
};

// Staging for the real in-game screenshots: one seed, a moment of day and a camera pose each.
export const SHOT_SCENES = {
  title: { seed: SEED, phase: 0.27 },
  day: { seed: SEED, phase: 0.3 },
  under: { seed: SEED, phase: 0.72 },
  heart: { seed: SEED, phase: 0.34 },
};
