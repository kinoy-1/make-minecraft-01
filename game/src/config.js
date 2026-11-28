// Skyfall Isles — tuning table. One place for every number that shapes the archipelago: how big the
// sky box is, how heavy the Skyfarer feels, how long a bloomseed takes to climb, and where the void
// begins on either side of the world.

export const SEED = 20261128;

export const WORLD = {
  x: 144,
  z: 144,
  y: 128,
  chunk: 16,
};

// Two decks of islands. The upper deck is the lawn you start on. The mirrored deck hangs near the
// ceiling with its lawns facing down — reachable only after a Skyflip.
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
  drift: 8.5,        // falling speed is capped at this while jump is held
  reach: 5.6,
  stepUp: 0.6,
};

export const RULES = {
  crystalsToWin: 12,
  hearts: 3,
  flipCooldown: 0.5,
  flipHang: 0.12,      // brief weightlessness granted by a Skyflip
  seedGrow: 2.2,       // seconds per bloom block as a seed rises
  seedBlocks: 3,
  seedsAtStart: 6,
  seedDropChance: 0.35,
  crystalPickup: 1.7,
  heartPickup: 2.6,
  voidLow: 3,
  voidHigh: 122,
};

// Pick tiers double as the run's progress bar: crystal count opens ranks 2 and 3.
export const PICKS = [
  { name: 'Wood Pick', power: 1.0, tier: 0, unlockAt: 0 },
  { name: 'Stone Pick', power: 2.0, tier: 1, unlockAt: 3 },
  { name: 'Skyforged Pick', power: 3.6, tier: 2, unlockAt: 7 },
];

export const SKY = {
  fogNear: 52,
  fogFar: 210,
};

export const VIEW = {
  fov: 1.24,
  near: 0.08,
  far: 400,
};

// Chase camera geometry. `back` is the distance behind the Skyfarer, `lift` the rise above their
// head, and the look target sits at chest height so the body lands in the lower third of the frame.
export const CAMERA = {
  back: 4.3,
  lift: 1.1,
  shoulder: 0.8,
  lookHeight: 1.28,
  minBack: 1.7,
  titleBack: 3.8,
  titleLift: 1.35,
};
