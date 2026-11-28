// All of the game's art is painted here, pixel by pixel, on a 16x16 grid at load time, then handed
// to WebGL as one texture array: a layer per block face. Nothing is loaded from disk.

export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SKYWOOD_SIDE: 4,
  SKYWOOD_TOP: 5,
  LEAF: 6,
  BLOOM: 7,
  CRYSTAL: 8,
  HEARTSTONE: 9,
  CLOUD: 10,
  SEED: 11,
  CRACK0: 12,
  CRACK1: 13,
  CRACK2: 14,
  CRACK3: 15,
  PUFF: 16,
};

export const TILE_COUNT = 17;
const SIZE = 16;

/** A stable tiny hash so speckles never dance between visits. */
function speckle(x, y, salt) {
  let h = Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(salt + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rgb(hex) {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/** A painter for one tile: fills, bands, speckles, blobs, streaks, facets and cracks. */
function createPainter() {
  const px = new Array(SIZE * SIZE);
  const set = (x, y, color, alpha = 255) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    px[y * SIZE + x] = [color[0], color[1], color[2], alpha];
  };
  return {
    fill(hex) {
      const c = rgb(hex);
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) set(x, y, c);
      return this;
    },
    clear() {
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) set(x, y, [0, 0, 0], 0);
      return this;
    },
    band(y0, y1, hex, alpha = 255) {
      const c = rgb(hex);
      for (let y = y0; y < y1; y++) for (let x = 0; x < SIZE; x++) set(x, y, c, alpha);
      return this;
    },
    speckle(hex, density, salt, alpha = 255) {
      const c = rgb(hex);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) if (speckle(x, y, salt) < density) set(x, y, c, alpha);
      }
      return this;
    },
    blobs(hex, count, radius, salt, alpha = 255) {
      const c = rgb(hex);
      for (let i = 0; i < count; i++) {
        const cx = Math.floor(speckle(i, 1, salt) * SIZE);
        const cy = Math.floor(speckle(i, 2, salt) * SIZE);
        const r = radius * (0.55 + speckle(i, 3, salt) * 0.9);
        for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) {
          for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) {
            if (x * x + y * y > r * r) continue;
            set((cx + x + SIZE) % SIZE, (cy + y + SIZE) % SIZE, c, alpha);
          }
        }
      }
      return this;
    },
    streaks(hex, salt, density = 0.45, alpha = 255) {
      const c = rgb(hex);
      for (let x = 0; x < SIZE; x++) {
        const column = speckle(x, 0, salt);
        for (let y = 0; y < SIZE; y++) {
          if (speckle(x, y, salt + 3) < density * (0.5 + column)) set(x, y, c, alpha);
        }
      }
      return this;
    },
    facet(cx, cy, r, bodyHex, edgeHex) {
      const body = rgb(bodyHex);
      const edge = rgb(edgeHex);
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          if (Math.abs(x) + Math.abs(y) > r) continue;
          set(cx + x, cy + y, Math.abs(x) + Math.abs(y) >= r - 1 ? edge : body);
        }
      }
      return this;
    },
    /** A little arc of stem-and-leaves, used for the planted seed. */
    sprout(stemHex, leafHex) {
      const stem = rgb(stemHex);
      const leaf = rgb(leafHex);
      for (let y = 6; y < 16; y++) set(8, y, stem);
      for (const [x, y] of [[7, 9], [6, 9], [9, 7], [10, 7], [5, 8], [11, 6], [4, 8], [12, 6]]) {
        set(x, y, leaf);
        set(x, y - 1, leaf);
      }
      return this;
    },
    crack(points) {
      for (const [x, y] of points) set(x, y, [18, 20, 32], 220);
      return this;
    },
    puff() {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const dx = (x + 0.5) / SIZE - 0.5;
          const dy = (y + 0.5) / SIZE - 0.5;
          const d = Math.hypot(dx, dy) * 2;
          const wobble = (speckle(x, y, 91) - 0.5) * 0.15;
          const a = Math.max(0, Math.min(1, 1 - d + wobble));
          set(x, y, [255, 255, 255], Math.round(a * a * a * 225));
        }
      }
      return this;
    },
    bytes() {
      const out = new Uint8Array(SIZE * SIZE * 4);
      for (let i = 0; i < px.length; i++) {
        const v = px[i] ?? [0, 0, 0, 0];
        out[i * 4] = v[0];
        out[i * 4 + 1] = v[1];
        out[i * 4 + 2] = v[2];
        out[i * 4 + 3] = v[3];
      }
      return out;
    },
  };
}

const P = {
  grass: '#66d39a',
  grassLight: '#a4eec0',
  grassDark: '#469c72',
  dirt: '#7d5c48',
  dirtDark: '#5b4032',
  dirtLight: '#9a7861',
  stone: '#8d9dbd',
  stoneDark: '#69789a',
  stoneLight: '#b6c3dc',
  bark: '#c08a52',
  barkDark: '#8a5c33',
  barkLight: '#e2b57c',
  leaf: '#4fc98a',
  leafLight: '#9df3bd',
  leafDark: '#2f9463',
  bloom: '#8df0c0',
  bloomLight: '#dcffef',
  bloomCore: '#3fc48c',
  crystal: '#8ff4ff',
  crystalDeep: '#2c9fc4',
  heart: '#ffb0c8',
  heartGold: '#ffe0a8',
  cloud: '#eef5ff',
  cloudDark: '#c6d7ee',
  cloudLight: '#ffffff',
};

function paintTiles() {
  const tiles = new Map();
  const p = () => createPainter();

  tiles.set(TILE.GRASS_TOP, p()
    .fill(P.grass)
    .speckle(P.grassLight, 0.09, 1)
    .speckle(P.grassDark, 0.08, 2)
    .blobs(P.grassDark, 3, 1.3, 5, 90)
    .bytes());

  tiles.set(TILE.GRASS_SIDE, p()
    .fill(P.dirt)
    .blobs(P.dirtDark, 5, 1.8, 3)
    .blobs(P.dirtLight, 4, 1.4, 8, 170)
    .band(0, 4, P.grass)
    .band(4, 6, P.grassDark)
    .speckle(P.grassLight, 0.2, 9, 220)
    .bytes());

  tiles.set(TILE.DIRT, p()
    .fill(P.dirt)
    .blobs(P.dirtDark, 6, 1.9, 11)
    .blobs(P.dirtLight, 5, 1.5, 12, 160)
    .speckle(P.dirtLight, 0.08, 13)
    .bytes());

  tiles.set(TILE.STONE, p()
    .fill(P.stone)
    .blobs(P.stoneLight, 6, 1.9, 21)
    .blobs(P.stoneDark, 6, 1.6, 22, 190)
    .speckle(P.stoneLight, 0.06, 23)
    .bytes());

  tiles.set(TILE.SKYWOOD_SIDE, p()
    .fill(P.bark)
    .streaks(P.barkDark, 31, 0.5)
    .streaks(P.barkLight, 32, 0.18)
    .bytes());

  tiles.set(TILE.SKYWOOD_TOP, p()
    .fill(P.bark)
    .blobs(P.barkDark, 3, 2.2, 33, 175)
    .blobs(P.barkLight, 3, 1.4, 34, 200)
    .facet(8, 8, 2, P.barkLight, P.barkDark)
    .bytes());

  tiles.set(TILE.LEAF, p()
    .fill(P.leaf)
    .speckle(P.leafLight, 0.22, 41)
    .speckle(P.leafDark, 0.18, 42)
    .blobs(P.leafLight, 3, 1.6, 43, 170)
    .bytes());

  tiles.set(TILE.BLOOM, p()
    .fill(P.bloom)
    .blobs(P.bloomCore, 5, 1.9, 51, 190)
    .speckle(P.bloomLight, 0.08, 52)
    .facet(5, 5, 2, P.bloomLight, P.bloomCore)
    .facet(11, 11, 2, P.bloomLight, P.bloomCore)
    .bytes());

  tiles.set(TILE.CRYSTAL, p()
    .fill(P.stone)
    .blobs(P.stoneDark, 4, 1.6, 61, 150)
    .facet(4, 11, 3, P.crystal, P.crystalDeep)
    .facet(11, 6, 3, P.crystal, P.crystalDeep)
    .facet(9, 13, 2, P.crystal, P.crystalDeep)
    .speckle('#ffffff', 0.05, 62)
    .bytes());

  tiles.set(TILE.HEARTSTONE, p()
    .fill(P.dirtDark)
    .blobs(P.heart, 4, 2, 71, 150)
    .facet(8, 8, 5, P.heartGold, '#ffffff')
    .speckle('#ffffff', 0.07, 72)
    .bytes());

  tiles.set(TILE.CLOUD, p()
    .fill(P.cloud)
    .blobs(P.cloudLight, 7, 2.2, 81)
    .blobs(P.cloudDark, 4, 1.5, 82, 130)
    .speckle(P.cloudLight, 0.1, 83)
    .bytes());

  tiles.set(TILE.SEED, p()
    .clear()
    .sprout(P.leafDark, P.leafLight)
    .bytes());

  tiles.set(TILE.PUFF, p().puff().bytes());

  const lines = [
    [[8, 0], [8, 2], [7, 3], [7, 5]],
    [[8, 5], [6, 7], [5, 8], [5, 11]],
    [[8, 2], [10, 3], [10, 5], [12, 6]],
    [[5, 11], [6, 13], [5, 15]],
    [[10, 5], [13, 8], [12, 11]],
    [[6, 7], [3, 8], [1, 9]],
    [[12, 6], [14, 4], [15, 3]],
    [[5, 11], [2, 12], [0, 13]],
  ];
  for (let stage = 0; stage < 4; stage++) {
    const painter = p().clear();
    const upto = [2, 4, 6, 8][stage];
    for (let i = 0; i < upto; i++) painter.crack(lines[i]);
    tiles.set(TILE.CRACK0 + stage, painter.bytes());
  }

  return tiles;
}

/** Upload every tile into a TEXTURE_2D_ARRAY; layers never bleed, so pixel edges stay crisp. */
export function createTileTexture(gl) {
  const tiles = paintTiles();
  const pixels = new Uint8Array(SIZE * SIZE * 4 * TILE_COUNT);
  for (let layer = 0; layer < TILE_COUNT; layer++) {
    const bytes = tiles.get(layer) ?? new Uint8Array(SIZE * SIZE * 4);
    pixels.set(bytes, layer * SIZE * SIZE * 4);
  }

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, SIZE, SIZE, TILE_COUNT, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}
