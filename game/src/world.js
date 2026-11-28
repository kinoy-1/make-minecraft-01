// The world is one flat Uint8Array of block ids plus a grid of 16x16 column chunks. Chunks exist so
// the renderer can rebuild only what changed: mining a block marks its chunk, and its neighbours when
// the block sits on a seam.

import { WORLD } from './config.js';
import { AIR, isSolid } from './blocks.js';

export function createWorld() {
  const { x: SX, y: SY, z: SZ, chunk: CH } = WORLD;
  const data = new Uint8Array(SX * SY * SZ);
  const chunksX = Math.ceil(SX / CH);
  const chunksZ = Math.ceil(SZ / CH);
  const chunks = new Array(chunksX * chunksZ);

  for (let cz = 0; cz < chunksZ; cz++) {
    for (let cx = 0; cx < chunksX; cx++) {
      const index = cz * chunksX + cx;
      chunks[index] = {
        cx,
        cz,
        index,
        solid: 0,
        dirty: true,
        minY: SY,
        maxY: 0,
        setDirty() { this.dirty = true; },
      };
    }
  }

  const index = (x, y, z) => (y * SZ + z) * SX + x;

  const world = {
    data,
    sx: SX,
    sy: SY,
    sz: SZ,
    chunk: CH,
    chunksX,
    chunksZ,
    chunks,
    index,

    chunkAt(cx, cz) {
      if (cx < 0 || cz < 0 || cx >= chunksX || cz >= chunksZ) return null;
      return chunks[cz * chunksX + cx];
    },

    /** The block at a cell; AIR outside the world. */
    get(x, y, z) {
      if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return AIR;
      return data[index(x, y, z)];
    },

    /** Write during world building, with no bookkeeping. */
    put(x, y, z, id) {
      if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return;
      data[index(x, y, z)] = id;
    },

    /** A player edit: writes, counts and dirties the chunk and any neighbour on a seam. */
    set(x, y, z, id) {
      if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return false;
      const i = index(x, y, z);
      if (data[i] === id) return false;
      data[i] = id;
      const cx = (x / CH) | 0;
      const cz = (z / CH) | 0;
      const chunk = chunks[cz * chunksX + cx];
      chunk.dirty = true;
      if (y < chunk.minY) chunk.minY = y;
      if (y > chunk.maxY) chunk.maxY = y;
      const lx = x - cx * CH;
      const lz = z - cz * CH;
      if (lx === 0) world.chunkAt(cx - 1, cz)?.setDirty();
      if (lx === CH - 1) world.chunkAt(cx + 1, cz)?.setDirty();
      if (lz === 0) world.chunkAt(cx, cz - 1)?.setDirty();
      if (lz === CH - 1) world.chunkAt(cx, cz + 1)?.setDirty();
      return true;
    },

    /** Recompute every chunk's solid count and vertical reach after generation. */
    recount() {
      for (const chunk of chunks) {
        chunk.dirty = true;
        chunk.solid = 0;
        chunk.minY = SY;
        chunk.maxY = 0;
        const x0 = chunk.cx * CH;
        const z0 = chunk.cz * CH;
        for (let y = 0; y < SY; y++) {
          for (let z = z0; z < z0 + CH; z++) {
            for (let x = x0; x < x0 + CH; x++) {
              if (data[index(x, y, z)] === AIR) continue;
              chunk.solid += 1;
              if (y < chunk.minY) chunk.minY = y;
              if (y > chunk.maxY) chunk.maxY = y;
            }
          }
        }
      }
    },

    isSolidAt(x, y, z) {
      return isSolid(world.get(x, y, z));
    },

    /** Up to `max` chunks edited since the renderer last rebuilt them. */
    takeDirty(max = 3) {
      const out = [];
      for (const chunk of chunks) {
        if (!chunk.dirty) continue;
        out.push(chunk);
        if (out.length >= max) break;
      }
      return out;
    },

    /** Highest solid block in a column, or -1. Used to place things on the surface. */
    surfaceAt(x, z, fromY = SY - 1) {
      for (let y = Math.min(fromY, SY - 1); y >= 0; y--) {
        if (isSolid(world.get(x, y, z))) return y;
      }
      return -1;
    },
  };

  return world;
}
