// Seeded randomness and noise. The isles are raised from one number, so the same seed always grows
// the same archipelago — which is also how the screenshots stay stable between runs.

/** mulberry32: small, fast, well distributed. */
export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (list) => list[Math.min(list.length - 1, Math.floor(next() * list.length))],
    chance: (p) => next() < p,
    signed: () => (next() + next() + next() - 1.5) / 1.5,
  };
}

function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t) => t * t * (3 - 2 * t);

/** Trilinear value noise on a unit lattice. */
export function noise3(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const tx = fade(x - xi);
  const ty = fade(y - yi);
  const tz = fade(z - zi);
  const c000 = hash3(xi, yi, zi);
  const c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi);
  const c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1);
  const c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1);
  const c111 = hash3(xi + 1, yi + 1, zi + 1);
  const x00 = c000 + (c100 - c000) * tx;
  const x10 = c010 + (c110 - c010) * tx;
  const x01 = c001 + (c101 - c001) * tx;
  const x11 = c011 + (c111 - c011) * tx;
  const y0 = x00 + (x10 - x00) * ty;
  const y1 = x01 + (x11 - x01) * ty;
  return y0 + (y1 - y0) * tz;
}

export function noise2(x, z) {
  return noise3(x, 0.5, z);
}

export function fbm2(x, z, octaves = 3, lacunarity = 2.05, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(fx, fz) * amp;
    norm += amp;
    amp *= gain;
    fx *= lacunarity;
    fz *= lacunarity;
  }
  return sum / norm;
}

const ISLE_HEADS = ['Vell', 'Ember', 'Caer', 'Nim', 'Ossa', 'Thal', 'Quill', 'Brae', 'Sable', 'Mor',
  'Lune', 'Ith', 'Har', 'Pell', 'Cinder', 'Wren', 'Aster', 'Orin'];
const ISLE_TAILS = ['moor', 'reach', 'hollow', 'spire', 'shelf', 'wake', 'drift', 'cradle', 'rest',
  'crown', 'gate', 'fall', 'yard', 'rime'];

/** A two-part island name that reads like a place rather than a seed. */
export function islandName(random) {
  return `${random.pick(ISLE_HEADS)}${random.pick(ISLE_TAILS)}`;
}
