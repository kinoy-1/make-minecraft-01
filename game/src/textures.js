// Every pixel of the isles is painted here at load time on a 16x16 grid, then uploaded as one
// texture array with a layer per face. Nothing comes from disk. The palette is cool teal turf against
// cold blue slate, warm umber wood and a bright amber Heart — strong light/dark pairs so block edges
// stay readable from across an isle.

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

/** A stable hash: speckles never dance between visits. */
function grain(x, y, salt) {
  let h = Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(salt + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rgb(hex) {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Pixel painter used to compose each tile. */
function createPainter() {
  const px = new Array(SIZE * SIZE);
  const put = (x, y, color, alpha = 255) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    px[y * SIZE + x] = [color[0], color[1], color[2], alpha];
  };
  return {
    fill(hex) {
      const c = rgb(hex);
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) put(x, y, c);
      return this;
    },
    clear() {
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) put(x, y, [0, 0, 0], 0);
      return this;
    },
    /** fn(x, y) -> hex or null (leave the pixel alone). */
    each(fn) {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const hex = fn(x, y);
          if (hex !== null && hex !== undefined) put(x, y, rgb(hex));
        }
      }
      return this;
    },
    dot(x, y, hex, alpha = 255) {
      put(x, y, rgb(hex), alpha);
      return this;
    },
    rect(x0, y0, w, h, hex) {
      const c = rgb(hex);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, c);
      return this;
    },
    band(y0, y1, hex) {
      return this.rect(0, y0, SIZE, y1 - y0, hex);
    },
    speckle(hex, density, salt) {
      const c = rgb(hex);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) if (grain(x, y, salt) < density) put(x, y, c);
      }
      return this;
    },
    /** Scattered 2x1 dashes, so a surface reads as laid material instead of uniform noise. */
    weave(hex, salt, density) {
      const c = rgb(hex);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          if (grain(x, y, salt) < density && grain(x, y, salt + 11) < 0.62) {
            put(x, y, c);
            put(x + 1, y, c);
          }
        }
      }
      return this;
    },
    /** Short upright blades — turf that reads as turf. */
    blades(hex, salt, count) {
      const c = rgb(hex);
      for (let i = 0; i < count; i++) {
        const x = Math.floor(grain(i, 3, salt) * SIZE);
        const y = Math.floor(grain(i, 9, salt) * (SIZE - 4));
        const h = 2 + Math.floor(grain(i, 5, salt) * 3);
        for (let k = 0; k < h; k++) put(x, y + k, c);
      }
      return this;
    },
    blobs(hex, count, radius, salt, alpha = 255) {
      const c = rgb(hex);
      for (let i = 0; i < count; i++) {
        const cx = Math.floor(grain(i, 1, salt) * SIZE);
        const cy = Math.floor(grain(i, 2, salt) * SIZE);
        const r = radius * (0.55 + grain(i, 3, salt) * 0.9);
        for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) {
          for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) {
            if (x * x + y * y > r * r) continue;
            put((cx + x + SIZE) % SIZE, (cy + y + SIZE) % SIZE, c, alpha);
          }
        }
      }
      return this;
    },
    streak(hex, salt, density = 0.45) {
      const c = rgb(hex);
      for (let x = 0; x < SIZE; x++) {
        const column = grain(x, 0, salt);
        for (let y = 0; y < SIZE; y++) {
          if (grain(x, y, salt + 3) < density * (0.5 + column)) put(x, y, c);
        }
      }
      return this;
    },
    line(from, to, hex, width = 0) {
      const c = rgb(hex);
      const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
      for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 0 : i / steps;
        const x = Math.round(from[0] + (to[0] - from[0]) * t);
        const y = Math.round(from[1] + (to[1] - from[1]) * t);
        put(x, y, c);
        for (let w = 1; w <= width; w++) put(x + w, y, c);
      }
      return this;
    },
    /** A diamond shard: dark edge, bright rim, flat body. */
    facet(cx, cy, r, bodyHex, edgeHex, rimHex) {
      const body = rgb(bodyHex);
      const edge = rgb(edgeHex);
      const rim = rgb(rimHex);
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          const d = Math.abs(x) + Math.abs(y);
          if (d > r) continue;
          if (d >= r - 1) put(cx + x, cy + y, edge);
          else if (d >= r - 2) put(cx + x, cy + y, rim);
          else put(cx + x, cy + y, body);
        }
      }
      return this;
    },
    /** Stem and leaves for the planted bloomseed. */
    sprout(stemHex, leafHex, seedHex) {
      const stem = rgb(stemHex);
      const leaf = rgb(leafHex);
      const seed = rgb(seedHex);
      for (let y = 7; y < 15; y++) put(8, y, stem);
      for (const [x, y] of [[7, 9], [6, 9], [9, 7], [10, 7], [5, 8], [11, 6], [4, 8], [12, 6]]) {
        put(x, y, leaf);
        put(x, y - 1, leaf);
      }
      for (const [x, y] of [[7, 14], [9, 14], [8, 15]]) put(x, y, seed);
      return this;
    },
    crack(points, salt = 0) {
      for (const [x, y] of points) {
        put(x, y, [8, 10, 18], 250);
        put(x + 1, y, [236, 248, 255], 225);
        if (salt > 0) put(x, y + 1, [20, 26, 40], 210);
        if (salt > 2) put(x + 1, y + 1, [8, 10, 18], 220);
      }
      return this;
    },
    puff() {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const dx = (x + 0.5) / SIZE - 0.5;
          const dy = (y + 0.5) / SIZE - 0.5;
          const d = Math.hypot(dx, dy) * 2;
          const wobble = (grain(x, y, 91) - 0.5) * 0.15;
          const a = Math.max(0, Math.min(1, 1 - d + wobble));
          put(x, y, [255, 255, 255], Math.round(a * a * a * 225));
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
  turf: '#25996f',
  turfMid: '#43c493',
  turfLight: '#8cf2c2',
  turfDark: '#176a50',
  turfDeep: '#0d4b39',
  dirt: '#6b4735',
  dirtDark: '#452c21',
  dirtLight: '#9a6c4d',
  pebble: '#c08f63',
  stone: '#5a6a8c',
  stoneDark: '#333f5b',
  stoneDeep: '#1f2739',
  stoneLight: '#93a8cc',
  stonePale: '#cfe0f5',
  bark: '#8a5a33',
  barkDark: '#51301d',
  barkDeep: '#341f12',
  barkLight: '#d29257',
  leaf: '#279a63',
  leafLight: '#7de8ad',
  leafDark: '#13603f',
  leafDeep: '#0a402b',
  bloom: '#2fe0a4',
  bloomLight: '#c2ffe8',
  bloomDeep: '#075244',
  crystal: '#4fe8ff',
  crystalLight: '#e4ffff',
  crystalDeep: '#137a9c',
  heart: '#ffb45e',
  heartLight: '#fff2c9',
  heartDeep: '#76371a',
  cloud: '#f3f9ff',
  cloudShade: '#c2d8f0',
  cloudLight: '#ffffff',
};

function paintTiles() {
  const tiles = new Map();
  const p = () => createPainter();

  // ------------------------------------------------------------------ turf and soil
  tiles.set(TILE.GRASS_TOP, p()
    .fill(P.turf)
    .blobs(P.turfMid, 5, 1.9, 3)
    .blobs(P.turfDark, 3, 1.4, 5, 220)
    .blobs(P.turfLight, 2, 1.2, 9, 150)
    .blades(P.turfLight, 7, 10)
    .blades(P.turfDeep, 12, 7)
    .bytes());

  // A ragged turf lip over ridged soil, so the side of an isle reads as a cut-away slab.
  tiles.set(TILE.GRASS_SIDE, p()
    .fill(P.dirt)
    .each((x, y) => {
      if (y > 6 && grain(x, y, 21) < 0.1) return P.dirtDark;
      if (y > 8 && (x * 3 + y) % 11 === 0) return P.dirtLight;
      return null;
    })
    .band(0, 3, P.turf)
    .rect(0, 3, SIZE, 1, P.turfDark)
    .each((x, y) => {
      const lip = 4 + Math.floor(grain(x, 0, 31) * 3);
      if (y >= lip) return null;
      if (y === lip - 1) return P.turfMid;
      if (y === 0) return P.turfLight;
      return null;
    })
    .each((x, y) => {
      const lip = 4 + Math.floor(grain(x, 0, 31) * 3);
      if (y === lip) return P.turfDeep;
      if (y === lip + 1 && x % 3 === 0) return P.dirtDark;
      return null;
    })
    .blobs(P.dirtDark, 4, 1.6, 27)
    .blobs(P.pebble, 4, 1.1, 29, 200)
    .speckle(P.dirtLight, 0.06, 33)
    .bytes());

  tiles.set(TILE.DIRT, p()
    .fill(P.dirt)
    .blobs(P.dirtDark, 6, 1.9, 11)
    .blobs(P.pebble, 5, 1.2, 12, 210)
    .speckle(P.dirtLight, 0.1, 13)
    .each((x, y) => (y % 5 === 2 && grain(x, y, 17) < 0.3 ? P.dirtDark : null))
    .bytes());

  // ------------------------------------------------------------------ faceted slate
  tiles.set(TILE.STONE, p()
    .fill(P.stone)
    .line([0, 12], [15, 4], P.stoneLight, 0)
    .line([0, 13], [15, 5], P.stoneDark, 0)
    .line([2, 15], [14, 2], P.stoneDark, 0)
    .line([3, 0], [13, 12], P.stoneLight, 0)
    .each((x, y) => {
      const n = grain(x, y, 41);
      if (n > 0.975) return P.stonePale;
      if (n < 0.025) return P.stoneDeep;
      return null;
    })
    .blobs(P.stoneDark, 3, 1.7, 43, 150)
    .blobs(P.stonePale, 2, 1.2, 47, 160)
    .bytes());

  // ------------------------------------------------------------------ ridged skywood
  tiles.set(TILE.SKYWOOD_SIDE, p()
    .fill(P.bark)
    .each((x, y) => {
      const col = x % 4;
      if (col === 0) return P.barkLight;
      if (col === 1) return null;
      if (col === 3) return P.barkDark;
      return null;
    })
    .each((x, y) => {
      const n = grain(x, y, 51);
      if (n < 0.1) return P.barkDark;
      if (n > 0.95) return P.barkLight;
      return null;
    })
    .rect(6, 4, 2, 3, P.barkDeep)
    .dot(7, 4, P.barkLight)
    .rect(1, 11, 2, 4, P.barkDeep)
    .dot(2, 11, P.barkLight)
    .bytes());

  tiles.set(TILE.SKYWOOD_TOP, p()
    .fill(P.bark)
    .each((x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const ring = Math.floor(d) % 3;
      if (ring === 0) return P.barkDark;
      if (ring === 1) return P.barkLight;
      return null;
    })
    .rect(7, 0, 2, SIZE, P.barkDeep)
    .rect(0, 7, SIZE, 2, P.barkDeep)
    .facet(8, 8, 2, P.barkLight, P.barkDeep, P.bark)
    .bytes());

  // ------------------------------------------------------------------ foliage
  tiles.set(TILE.LEAF, p()
    .fill(P.leaf)
    .blobs(P.leafDark, 5, 2.1, 61, 235)
    .blobs(P.leafLight, 5, 1.6, 62, 225)
    .blobs(P.leafDeep, 3, 1.1, 63, 210)
    .blades(P.leafLight, 65, 6)
    .bytes());

  tiles.set(TILE.BLOOM, p()
    .fill(P.bloomDeep)
    .line([0, 3], [12, 15], P.bloom)
    .line([3, 0], [15, 12], P.bloom)
    .line([0, 12], [12, 0], P.bloom)
    .line([3, 15], [15, 3], P.bloom)
    .each((x, y) => {
      if (x % 4 === 2 && y % 4 === 2) return P.bloomLight;
      if (x % 4 === 2 && y % 4 === 0) return P.bloom;
      return null;
    })
    .blobs(P.bloom, 3, 1.4, 67, 200)
    .dot(7, 7, P.bloomLight).dot(8, 8, P.bloomLight)
    .bytes());

  // ------------------------------------------------------------------ crystal and heartstone
  tiles.set(TILE.CRYSTAL, p()
    .fill(P.stone)
    .blobs(P.stoneDark, 4, 1.7, 71, 220)
    .line([0, 9], [15, 4], P.stoneDeep)
    .facet(4, 10, 4, P.crystal, P.crystalDeep, P.crystalLight)
    .facet(11, 7, 4, P.crystal, P.crystalDeep, P.crystalLight)
    .facet(8, 14, 2, P.crystalLight, P.crystalDeep, P.crystalLight)
    .dot(3, 9, '#ffffff').dot(10, 6, '#ffffff')
    .bytes());

  tiles.set(TILE.HEARTSTONE, p()
    .fill(P.stoneDeep)
    .each((x, y) => {
      const d = Math.hypot(x - 7.5, y - 7.5);
      const ring = Math.floor(d) % 3;
      if (ring === 0) return P.heartDeep;
      if (ring === 1) return P.stone;
      return null;
    })
    .facet(8, 8, 4, P.heart, P.heartDeep, P.heartLight)
    .dot(7, 7, '#ffffff').dot(8, 8, P.heartLight)
    .speckle(P.heart, 0.05, 73)
    .bytes());

  tiles.set(TILE.CLOUD, p()
    .fill(P.cloud)
    .band(0, 3, P.cloudLight)
    .each((x, y) => {
      if (y > 10 && (x + y) % 3 === 0) return P.cloudShade;
      if (y === 15) return P.cloudShade;
      return null;
    })
    .blobs(P.cloudShade, 3, 1.2, 81, 120)
    .speckle(P.cloudLight, 0.08, 83)
    .bytes());

  tiles.set(TILE.SEED, p()
    .clear()
    .sprout(P.leafDark, P.leafLight, P.dirtDark)
    .bytes());

  tiles.set(TILE.PUFF, p().puff().bytes());

  // Four stages of cracking, each a wider web with a bright lip so damage reads at a glance.
  const cracks = [
    [[8, 0], [8, 2], [7, 3], [7, 5]],
    [[8, 5], [6, 7], [5, 8], [5, 11]],
    [[8, 2], [10, 3], [10, 5], [12, 6]],
    [[5, 11], [6, 13], [5, 15]],
    [[10, 5], [13, 8], [12, 11]],
    [[6, 7], [3, 8], [1, 9]],
    [[12, 6], [14, 4], [15, 3]],
    [[5, 11], [2, 12], [0, 13]],
    [[12, 11], [14, 13], [15, 14]],
    [[2, 3], [4, 4], [6, 3]],
  ];
  for (let stage = 0; stage < 4; stage++) {
    const painter = p().clear();
    const upto = [3, 5, 8, 10][stage];
    for (let i = 0; i < upto; i++) painter.crack(cracks[i], stage);
    tiles.set(TILE.CRACK0 + stage, painter.bytes());
  }

  return tiles;
}

/** Upload all tiles as a TEXTURE_2D_ARRAY. Layers never bleed, so pixel edges stay crisp. */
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
  // Nearest on both filters, with no mip chain: texels stay crisp, and the thin alpha in the crack
  // overlay is never averaged away into the fragment shader's discard threshold.
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}
