// Turns a chunk of block ids into triangles. Only faces that touch open air are emitted, each shaded
// by its direction and darkened by neighbour occlusion (the soft corners where a wall meets a floor).
// Every vertex carries its tile layer and a glow flag so the shader can make bloom and crystal pulse.

import { AIR, BLOCKS, isOpaque } from './blocks.js';

export const STRIDE = 8; // x, y, z, u, v, tile, shade, glow

// Each face: normal, corner it starts at, the two edge vectors that span it, and which of the block's
// three tiles it wears. Winding is counter-clockwise seen from outside.
const FACES = [
  { n: [1, 0, 0], base: [1, 0, 1], t1: [0, 0, -1], t2: [0, 1, 0], tile: 1, shade: 0.8 },
  { n: [-1, 0, 0], base: [0, 0, 0], t1: [0, 0, 1], t2: [0, 1, 0], tile: 1, shade: 0.8 },
  { n: [0, 1, 0], base: [0, 1, 1], t1: [1, 0, 0], t2: [0, 0, -1], tile: 0, shade: 1.0 },
  { n: [0, -1, 0], base: [0, 0, 0], t1: [1, 0, 0], t2: [0, 0, 1], tile: 2, shade: 0.64 },
  { n: [0, 0, 1], base: [0, 0, 1], t1: [1, 0, 0], t2: [0, 1, 0], tile: 1, shade: 0.7 },
  { n: [0, 0, -1], base: [1, 0, 0], t1: [-1, 0, 0], t2: [0, 1, 0], tile: 1, shade: 0.7 },
];

const UV = [[0, 1], [1, 1], [1, 0], [0, 0]];
const AO_LEVELS = [0.55, 0.72, 0.87, 1.0];

function createBucket() {
  return { verts: [], indices: [], count: 0 };
}

function pushFace(bucket, x, y, z, face, tile, blockShade, world, glow, sunlit) {
  const [nx, ny, nz] = face.n;
  const [bx, by, bz] = face.base;
  const [t1x, t1y, t1z] = face.t1;
  const [t2x, t2y, t2z] = face.t2;
  const start = bucket.count;

  for (let corner = 0; corner < 4; corner++) {
    const i = corner === 0 || corner === 3 ? 0 : 1;
    const j = corner < 2 ? 0 : 1;
    const s1 = i === 1 ? 1 : -1;
    const s2 = j === 1 ? 1 : -1;

    let ao = 3;
    if (sunlit) {
      const ax = x + nx + t1x * s1;
      const ay = y + ny + t1y * s1;
      const az = z + nz + t1z * s1;
      const cx = x + nx + t2x * s2;
      const cy = y + ny + t2y * s2;
      const cz = z + nz + t2z * s2;
      const side1 = isOpaque(world.get(ax, ay, az)) ? 1 : 0;
      const side2 = isOpaque(world.get(cx, cy, cz)) ? 1 : 0;
      const cornerBlock = isOpaque(world.get(ax + t2x * s2, ay + t2y * s2, az + t2z * s2)) ? 1 : 0;
      ao = side1 && side2 ? 0 : 3 - (side1 + side2 + cornerBlock);
    }

    const shade = face.shade * AO_LEVELS[ao] * blockShade;
    const px = x + bx + t1x * i + t2x * j;
    const py = y + by + t1y * i + t2y * j;
    const pz = z + bz + t1z * i + t2z * j;
    const uv = UV[corner];

    bucket.verts.push(px, py, pz, uv[0], uv[1], tile, shade, glow ? 1 : 0);
    bucket.count += 1;
  }

  bucket.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
}

function finish(bucket) {
  if (bucket.count === 0) return null;
  return {
    vertices: new Float32Array(bucket.verts),
    indices: new Uint32Array(bucket.indices),
    count: bucket.indices.length,
  };
}

/** Mesh one chunk against the live world; returns null when the chunk has nothing to draw. */
export function meshChunk(world, chunk) {
  chunk.dirty = false;
  if (chunk.solid === 0) return null;

  const CH = world.chunk;
  const x0 = chunk.cx * CH;
  const z0 = chunk.cz * CH;
  const yStart = Math.max(0, chunk.minY - 1);
  const yEnd = Math.min(world.sy - 1, chunk.maxY + 1);
  const bucket = createBucket();

  for (let y = yStart; y <= yEnd; y++) {
    for (let z = z0; z < z0 + CH; z++) {
      for (let x = x0; x < x0 + CH; x++) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (def === undefined) continue;
        for (const face of FACES) {
          const neighbour = world.get(x + face.n[0], y + face.n[1], z + face.n[2]);
          if (isOpaque(neighbour)) continue;
          if (neighbour === id) continue;
          pushFace(bucket, x, y, z, face, def.tiles[face.tile], def.shade ?? 1, world, def.glow === true, !def.transparent);
        }
      }
    }
  }

  return finish(bucket);
}

/** The six faces of one block, used for the crack overlay on the block being mined. */
export function buildBlockFaces(x, y, z, tile, scale = 1.006) {
  const verts = [];
  const indices = [];
  let base = 0;
  const c = [x + 0.5, y + 0.5, z + 0.5];
  for (const face of FACES) {
    for (let corner = 0; corner < 4; corner++) {
      const i = corner === 0 || corner === 3 ? 0 : 1;
      const j = corner < 2 ? 0 : 1;
      const px = (x + face.base[0] + face.t1[0] * i + face.t2[0] * j - c[0]) * scale + c[0];
      const pyramidY = (y + face.base[1] + face.t1[1] * i + face.t2[1] * j - c[1]) * scale + c[1];
      const pz = (z + face.base[2] + face.t1[2] * i + face.t2[2] * j - c[2]) * scale + c[2];
      const uv = UV[corner];
      verts.push(px, pyramidY, pz, uv[0], uv[1], tile, 1, 0);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(indices), count: indices.length };
}

/** The twelve edges of a block, for the selection wireframe. */
export function buildBlockOutline(x, y, z, grow = 0.004) {
  const a = -grow;
  const b = 1 + grow;
  const corners = [
    [a, a, a], [b, a, a], [b, a, b], [a, a, b],
    [a, b, a], [b, b, a], [b, b, b], [a, b, b],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const verts = [];
  for (const [p, q] of edges) {
    verts.push(x + corners[p][0], y + corners[p][1], z + corners[p][2]);
    verts.push(x + corners[q][0], y + corners[q][1], z + corners[q][2]);
  }
  return new Float32Array(verts);
}
