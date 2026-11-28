// One WebGL2 context draws the whole scene: a tile array of hand-painted textures for the terrain,
// a procedural sky dome, glowing crystal bodies, blocky cloud banks, the Skyfarer rig, particles and
// the crack overlay on whatever block is being mined.

import { SKY, VIEW } from './config.js';
import { TILE, createTileTexture } from './textures.js';
import { STRIDE, buildBlockFaces, buildBlockOutline, meshChunk } from './mesher.js';
import { cross, multiply, normalize, perspective, modelMatrix, viewMatrix } from './math.js';

const UNIT = STRIDE * 4;
const PART_STRIDE = 8;
const BOX_STRIDE = 11;

// --------------------------------------------------------------------------------------- shaders
const TERRAIN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in float aTile;
layout(location=3) in float aShade;
layout(location=4) in float aGlow;
uniform mat4 uVP;
uniform vec3 uCam;
out vec2 vUV;
out float vTile;
out float vShade;
out float vGlow;
out float vDist;
void main() {
  vUV = aUV; vTile = aTile; vShade = aShade; vGlow = aGlow;
  vDist = length(aPos - uCam);
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vUV;
in float vTile;
in float vShade;
in float vGlow;
in float vDist;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTime;
uniform float uLight;
out vec4 outColor;
void main() {
  vec4 texel = texture(uAtlas, vec3(vUV, vTile));
  if (texel.a < 0.04) discard;
  float shade = clamp(vShade * (0.44 + 0.7 * uLight) + 0.01, 0.0, 1.3);
  if (vGlow > 0.5) shade = max(shade, 0.9) * (0.95 + 0.05 * sin(uTime * 2.1 + vDist * 0.3));
  vec3 color = texel.rgb * shade;
  color = mix(color, color * color * 1.1, 0.22);
  float fog = clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  outColor = vec4(mix(color, uFogColor, fog * fog), texel.a);
}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aClip;
out vec2 vClip;
void main() { vClip = aClip; gl_Position = vec4(aClip, 1.0, 1.0); }`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vClip;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uMoonDir;
uniform float uNight;
uniform float uTanFov;
uniform float uAspect;
out vec4 outColor;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec3 dir = normalize(uFwd + uRight * (vClip.x * uTanFov * uAspect) + uUp * (vClip.y * uTanFov));
  float h = dir.y;
  float rise = pow(clamp(h, 0.0, 1.0), 0.62);
  vec3 color = mix(uHorizon, uZenith, rise);
  if (h < 0.0) {
    vec3 deep = uHorizon * 0.15 + uZenith * 0.24;
    color = mix(uHorizon, deep, clamp(-h * 1.6, 0.0, 1.0));
  }
  float sd = max(dot(dir, uSunDir), 0.0);
  color += uSunColor * pow(sd, 420.0) * 2.4;
  color += uSunColor * pow(sd, 16.0) * 0.2;
  color += uSunColor * pow(sd, 3.0) * 0.05;
  float md = max(dot(dir, uMoonDir), 0.0);
  color += vec3(0.74, 0.82, 1.0) * pow(md, 900.0) * 1.6 * uNight;
  if (uNight > 0.02 && h > -0.1) {
    vec3 cell = floor(dir * 330.0);
    float star = step(0.9976, hash(cell));
    color += vec3(0.86, 0.92, 1.0) * star * uNight * clamp(h + 0.2, 0.0, 1.0);
  }
  outColor = vec4(color, 1.0);
}`;

const ENTITY_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uVP;
uniform mat4 uModel;
out vec3 vNormal;
out vec3 vWorld;
out float vHeight;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uModel) * aNormal;
  vHeight = aPos.y;
  gl_Position = uVP * world;
}`;

const ENTITY_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in float vHeight;
uniform vec3 uCam;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uLight;
uniform float uPulse;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 view = normalize(uCam - vWorld);
  float rim = pow(1.0 - abs(dot(n, view)), 1.7);
  vec3 color = mix(uColorA, uColorB, clamp(vHeight * 1.6 + 0.5, 0.0, 1.0));
  color += rim * uColorB * 1.2;
  color *= 0.88 + 0.22 * uLight + 0.1 * uPulse;
  outColor = vec4(color, 1.0);
}`;

const BOX_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in float aGlow;
uniform mat4 uVP;
uniform vec3 uCam;
out vec3 vNormal;
out vec3 vWorld;
out vec4 vColor;
out float vGlow;
out float vDist;
void main() {
  vNormal = aNormal; vWorld = aPos; vColor = aColor; vGlow = aGlow;
  vDist = length(aPos - uCam);
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const BOX_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
in vec4 vColor;
in float vGlow;
in float vDist;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uLight;
uniform vec3 uSunDir;
uniform float uAlphaMul;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float sun = max(dot(n, uSunDir), 0.0);
  float shade = (0.62 + 0.4 * sun) * (0.75 + 0.35 * uLight);
  shade = min(shade, 1.18);
  vec3 color = vColor.rgb * shade;
  if (vGlow > 0.01) color = mix(color, vColor.rgb * 1.18 + 0.1, vGlow);
  float fog = clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  outColor = vec4(mix(color, uFogColor, fog * fog * 0.85), vColor.a * uAlphaMul);
}`;

const POINT_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aSize;
layout(location=2) in vec3 aColor;
layout(location=3) in float aAlpha;
uniform mat4 uVP;
uniform float uPixelScale;
out vec3 vColor;
out float vAlpha;
void main() {
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPixelScale / max(0.2, clip.w), 1.0, 64.0);
  vColor = aColor;
  vAlpha = aAlpha;
}`;

const POINT_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  outColor = vec4(vColor, smoothstep(1.0, 0.05, r) * vAlpha);
}`;

const LINE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
void main() { gl_Position = uVP * vec4(aPos, 1.0); }`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() { outColor = uColor; }`;

function makeShader(gl, kind, src) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function makeProgram(gl, vs, fs) {
  const program = gl.createProgram();
  gl.attachShader(program, makeShader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(program, makeShader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`program link: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < total; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info !== null) uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

// A stretched octahedron: the body of each sky crystal and of the Heart.
function shardMesh() {
  const tips = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  const faces = [
    [0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2],
    [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5],
  ];
  const out = [];
  for (const [a, b, c] of faces) {
    const pa = tips[a];
    const pb = tips[b];
    const pc = tips[c];
    const n = normalize(cross(
      [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]],
      [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]],
    ));
    for (const p of [pa, pb, pc]) out.push(p[0], p[1], p[2], n[0], n[1], n[2]);
  }
  return new Float32Array(out);
}

/** Loose banks of white cubes, split above and below the isles so both decks have cloud cover. */
function cloudBanks(rand) {
  const banks = [];
  for (let i = 0; i < 30; i++) {
    const high = i % 3 !== 0;
    const bank = {
      x: rand() * 560 - 208,
      y: high ? 106 + rand() * 30 : 20 + rand() * 15,
      z: rand() * 560 - 208,
      speed: 0.5 + rand() * 1.1,
      cubes: [],
    };
    const parts = 2 + Math.floor(rand() * 4);
    for (let b = 0; b < parts; b++) {
      bank.cubes.push({
        dx: (rand() - 0.5) * 22,
        dy: (rand() - 0.5) * 3.2,
        dz: (rand() - 0.5) * 16,
        sx: 7 + rand() * 13,
        sy: 2.6 + rand() * 2.4,
        sz: 5 + rand() * 9,
      });
    }
    banks.push(bank);
  }
  return banks;
}

const BOX_FACES = [
  { n: [1, 0, 0], c: [[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]] },
  { n: [-1, 0, 0], c: [[-1, -1, 1], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1]] },
  { n: [0, 1, 0], c: [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, -1, 0], c: [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]] },
  { n: [0, 0, 1], c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

function hexRgb(hex) {
  const v = Number.parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function quad(out, corners, normal, color, alpha, glow) {
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const p = corners[i];
    out.push(p[0], p[1], p[2], normal[0], normal[1], normal[2], color[0], color[1], color[2], alpha, glow);
  }
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (gl === null) throw new Error('This browser did not give us WebGL2.');

  const atlas = createTileTexture(gl);
  const terrain = makeProgram(gl, TERRAIN_VS, TERRAIN_FS);
  const sky = makeProgram(gl, SKY_VS, SKY_FS);
  const entity = makeProgram(gl, ENTITY_VS, ENTITY_FS);
  const boxes = makeProgram(gl, BOX_VS, BOX_FS);
  const dots = makeProgram(gl, POINT_VS, POINT_FS);
  const lines = makeProgram(gl, LINE_VS, LINE_FS);

  // Fullscreen triangle for the sky.
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const shardVerts = shardMesh();
  const shardVao = gl.createVertexArray();
  gl.bindVertexArray(shardVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, shardVerts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  const shardCount = shardVerts.length / 6;

  const boxVao = gl.createVertexArray();
  const boxVbo = gl.createBuffer();
  gl.bindVertexArray(boxVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, boxVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 12000 * BOX_STRIDE * 4, gl.DYNAMIC_DRAW);
  const bs = BOX_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bs, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, bs, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, bs, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, bs, 40);

  const dotVao = gl.createVertexArray();
  const dotVbo = gl.createBuffer();
  gl.bindVertexArray(dotVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 1400 * PART_STRIDE * 4, gl.DYNAMIC_DRAW);
  const ps = PART_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, ps, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, ps, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, ps, 16);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, ps, 28);

  const lineVao = gl.createVertexArray();
  const lineVbo = gl.createBuffer();
  gl.bindVertexArray(lineVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 72 * 3 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);

  const overlayVao = gl.createVertexArray();
  const overlayVbo = gl.createBuffer();
  const overlayIbo = gl.createBuffer();
  gl.bindVertexArray(overlayVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, overlayVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 24 * UNIT, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, overlayIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 36 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, UNIT, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, UNIT, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, UNIT, 20);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, UNIT, 24);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 1, gl.FLOAT, false, UNIT, 28);
  gl.bindVertexArray(null);

  const state = {
    gl,
    width: 1,
    height: 1,
    world: null,
    gpu: new Map(),
    clouds: cloudBanks(() => Math.random()),
    scratch: new Float32Array(1400 * PART_STRIDE),
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (w === state.width && h === state.height) return;
    canvas.width = w;
    canvas.height = h;
    state.width = w;
    state.height = h;
  }

  function terrainVao(vbo, ibo) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, UNIT, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, UNIT, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, UNIT, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, UNIT, 24);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, UNIT, 28);
    gl.bindVertexArray(null);
    return vao;
  }

  function upload(world, chunk) {
    const mesh = meshChunk(world, chunk);
    const old = state.gpu.get(chunk.index);
    if (old !== undefined) {
      gl.deleteBuffer(old.vbo);
      gl.deleteBuffer(old.ibo);
      gl.deleteVertexArray(old.vao);
      state.gpu.delete(chunk.index);
    }
    if (mesh === null) return;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    state.gpu.set(chunk.index, {
      vao: terrainVao(vbo, ibo),
      vbo,
      ibo,
      count: mesh.count,
      minY: chunk.minY,
      maxY: chunk.maxY,
    });
  }

  /** Mesh the whole world once, reporting progress so the loading line can update. */
  function buildAll(world, onProgress) {
    state.world = world;
    const chunks = world.chunks;
    for (let i = 0; i < chunks.length; i++) {
      upload(world, chunks[i]);
      if (onProgress !== undefined && (i % 4 === 0 || i === chunks.length - 1)) {
        onProgress((i + 1) / chunks.length);
      }
    }
  }

  /** Remesh the few chunks touched since the last frame. */
  function updateDirty(world, budget = 4) {
    const dirty = world.takeDirty(budget);
    for (const chunk of dirty) upload(world, chunk);
    return dirty.length;
  }

  // ------------------------------------------------------------------------ frustum test
  function planesOf(vp) {
    const row = (i) => [vp[i], vp[4 + i], vp[8 + i], vp[12 + i]];
    const [r0, r1, r2, r3] = [row(0), row(1), row(2), row(3)];
    const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
    const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
    return [plus(r3, r0), minus(r3, r0), plus(r3, r1), minus(r3, r1), plus(r3, r2), minus(r3, r2)]
      .map((p) => {
        const len = Math.hypot(p[0], p[1], p[2]) || 1;
        return [p[0] / len, p[1] / len, p[2] / len, p[3] / len];
      });
  }

  function inView(planes, x, y, z, radius) {
    for (const p of planes) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -radius) return false;
    return true;
  }

  function bindAtlas() {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  }

  // ------------------------------------------------------------------------ passes
  function drawSky(camera, current) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const u = sky.uniforms;
    gl.useProgram(sky.program);
    gl.uniform3fv(u.uFwd, camera.fwd);
    gl.uniform3fv(u.uRight, camera.right);
    gl.uniform3fv(u.uUp, camera.up);
    gl.uniform1f(u.uTanFov, Math.tan(camera.fov / 2));
    gl.uniform1f(u.uAspect, camera.aspect);
    gl.uniform3fv(u.uZenith, current.zenith);
    gl.uniform3fv(u.uHorizon, current.horizon);
    gl.uniform3fv(u.uSunDir, current.sunDir);
    gl.uniform3fv(u.uSunColor, current.sunColor);
    gl.uniform3fv(u.uMoonDir, current.moonDir);
    gl.uniform1f(u.uNight, current.night);
    gl.bindVertexArray(skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  function useTerrain(camera, current, light, time) {
    const u = terrain.uniforms;
    gl.useProgram(terrain.program);
    bindAtlas();
    gl.uniform1i(u.uAtlas, 0);
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform3fv(u.uFogColor, current.fog);
    gl.uniform1f(u.uFogNear, SKY.fogNear);
    gl.uniform1f(u.uFogFar, SKY.fogFar);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uLight, light);
  }

  function drawTerrain(vp, camera, current, time) {
    useTerrain(camera, current, current.light, time);
    const planes = planesOf(vp);
    const CH = state.world.chunk;
    for (const [index, gpu] of state.gpu) {
      const chunk = state.world.chunks[index];
      if (chunk === undefined) continue;
      const cx = (chunk.cx + 0.5) * CH;
      const cz = (chunk.cz + 0.5) * CH;
      const cy = (gpu.minY + gpu.maxY) * 0.5;
      const radius = Math.hypot(CH * 0.72, (gpu.maxY - gpu.minY) * 0.5 + 1, CH * 0.72);
      if (!inView(planes, cx, cy, cz, radius)) continue;
      gl.bindVertexArray(gpu.vao);
      gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  // ------------------------------------------------------------------------ boxes
  function spinX(p, pivot, angle) {
    if (angle === 0) return p;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const dy = p[1] - pivot[1];
    const dz = p[2] - pivot[2];
    return [p[0], pivot[1] + dy * c - dz * s, pivot[2] + dy * s + dz * c];
  }

  function spinNormal(n, angle) {
    if (angle === 0) return n;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [n[0], n[1] * c - n[2] * s, n[1] * s + n[2] * c];
  }

  function toWorld(p, root, yaw, flip) {
    let x = p[0];
    let y = p[1];
    if (flip) { x = -x; y = -y; }
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [root[0] + x * c + p[2] * s, root[1] + y, root[2] - x * s + p[2] * c];
  }

  function normalToWorld(n, yaw, flip) {
    let x = n[0];
    let y = n[1];
    if (flip) { x = -x; y = -y; }
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [x * c + n[2] * s, y, -x * s + n[2] * c];
  }

  function pushRigBox(out, b, character) {
    const color = hexRgb(b.color);
    for (const face of BOX_FACES) {
      const normal = normalToWorld(spinNormal(face.n, b.rotX), character.yaw, character.flip);
      const corners = face.c.map((c) => {
        let p = [b.c[0] + c[0] * b.s[0] / 2, b.c[1] + c[1] * b.s[1] / 2, b.c[2] + c[2] * b.s[2] / 2];
        if (b.rotX !== 0) p = spinX(p, b.pivot ?? b.c, b.rotX);
        return toWorld(p, character.root, character.yaw, character.flip);
      });
      quad(out, corners, normal, color, b.alpha, b.glow);
    }
  }

  function pushCube(out, cx, cy, cz, sx, sy, sz, color, alpha, glow) {
    for (const face of BOX_FACES) {
      const corners = face.c.map((c) => [cx + c[0] * sx / 2, cy + c[1] * sy / 2, cz + c[2] * sz / 2]);
      quad(out, corners, face.n, color, alpha, glow);
    }
  }

  function drawBoxVerts(verts, camera, current, alphaMul, additive) {
    if (verts.length === 0) return;
    const u = boxes.uniforms;
    gl.useProgram(boxes.program);
    gl.bindVertexArray(boxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, boxVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(verts));
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform3fv(u.uFogColor, current.fog);
    gl.uniform1f(u.uFogNear, SKY.fogNear);
    gl.uniform1f(u.uFogFar, SKY.fogFar);
    gl.uniform1f(u.uLight, current.light);
    gl.uniform3fv(u.uSunDir, current.sunDir);
    gl.uniform1f(u.uAlphaMul, alphaMul);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    if (additive) gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, verts.length / BOX_STRIDE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawWorldBoxes(camera, current, time, frame) {
    const verts = [];
    const white = hexRgb('#f6faff');
    for (const bank of state.clouds) {
      const span = 620;
      let x = bank.x + time * bank.speed + 208;
      x = ((x % span) + span) % span - 208;
      for (const b of bank.cubes) {
        pushCube(verts, x + b.dx, bank.y + b.dy, bank.z + b.dz, b.sx, b.sy, b.sz, white, 1, 0);
      }
    }

    const character = frame.character;
    if (character !== null && character !== undefined) {
      for (const b of character.boxes) pushRigBox(verts, b, character);
      pushCube(
        verts, character.root[0], character.root[1] + (character.flip ? -0.035 : 0.035), character.root[2] + 0.06,
        0.95, 0.02, 0.7, [0.05, 0.09, 0.14], 0.26, 0,
      );
    }

    gl.disable(gl.CULL_FACE);
    drawBoxVerts(verts, camera, current, 1, false);

    if (frame.beam !== null && frame.beam !== undefined) {
      const beam = frame.beam;
      const tint = beam.awake ? [1.0, 0.82, 0.5] : [0.7, 0.95, 1.0];
      const shaft = [];
      const wide = 1.1;
      const high = 15;
      const shape = [[-wide, 0], [wide, 0], [wide * 0.35, high], [-wide * 0.35, high]];
      const alphas = [0.34, 0.34, 0.0, 0.0];
      for (const angle of [0, Math.PI / 2]) {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const normal = [-Math.sin(angle), 0, Math.cos(angle)];
        const corners = shape.map(([x, y]) => [beam.x + x * c, beam.y + y, beam.z + x * s]);
        for (const i of [0, 1, 2, 0, 2, 3]) {
          const p = corners[i];
          shaft.push(p[0], p[1], p[2], normal[0], normal[1], normal[2], tint[0], tint[1], tint[2], alphas[i], 1);
        }
      }
      drawBoxVerts(shaft, camera, current, 1, true);
    }
    gl.enable(gl.CULL_FACE);
  }

  function drawParticles(camera, list) {
    if (list.length === 0) return;
    const scratch = state.scratch;
    let n = 0;
    for (const p of list) {
      const fade = 1 - Math.min(1, p.life / p.ttl);
      scratch[n++] = p.x;
      scratch[n++] = p.y;
      scratch[n++] = p.z;
      scratch[n++] = p.size;
      scratch[n++] = p.color[0];
      scratch[n++] = p.color[1];
      scratch[n++] = p.color[2];
      scratch[n++] = fade * fade * (p.mote ? 0.5 : 0.9);
      if (n >= scratch.length) break;
    }
    const count = n / PART_STRIDE;
    const u = dots.uniforms;
    gl.useProgram(dots.program);
    gl.bindVertexArray(dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, scratch.subarray(0, n));
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform1f(u.uPixelScale, state.height / (2 * Math.tan(camera.fov / 2)));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawCrystalBodies(camera, shards, heart, time, current, awake) {
    const u = entity.uniforms;
    gl.useProgram(entity.program);
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform1f(u.uLight, current.light);
    gl.uniform1f(u.uPulse, Math.sin(time * 2.4) * 0.5 + 0.5);
    gl.bindVertexArray(shardVao);
    for (const shard of shards) {
      if (shard.taken) continue;
      const bob = Math.sin(time * 1.6 + shard.phase) * 0.16;
      gl.uniformMatrix4fv(u.uModel, false, modelMatrix([shard.x, shard.y + bob, shard.z], 0.44, time * 0.9 + shard.phase));
      gl.uniform3fv(u.uColorA, [0.3, 0.86, 0.98]);
      gl.uniform3fv(u.uColorB, [0.78, 1.0, 1.0]);
      gl.drawArrays(gl.TRIANGLES, 0, shardCount);
    }
    if (heart !== null) {
      const pulse = 1 + Math.sin(time * 1.7) * 0.07;
      gl.uniformMatrix4fv(u.uModel, false, modelMatrix(
        [heart.x, heart.y + Math.sin(time * 1.2) * 0.18, heart.z], 1.4 * pulse, time * 0.5,
      ));
      gl.uniform3fv(u.uColorA, awake ? [1.0, 0.55, 0.35] : [0.92, 0.32, 0.52]);
      gl.uniform3fv(u.uColorB, awake ? [1.0, 0.95, 0.7] : [1.0, 0.82, 0.6]);
      gl.drawArrays(gl.TRIANGLES, 0, shardCount);
    }
    gl.bindVertexArray(null);
  }

  function drawSelection(camera, block) {
    const verts = buildBlockOutline(block[0], block[1], block[2]);
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
    gl.useProgram(lines.program);
    gl.uniformMatrix4fv(lines.uniforms.uVP, false, camera.vp);
    gl.uniform4fv(lines.uniforms.uColor, [0.62, 0.93, 1.0, 0.6]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, verts.length / 3);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawCracks(camera, block, stage, current, time) {
    const tile = TILE.CRACK0 + Math.min(3, Math.max(0, stage));
    const mesh = buildBlockFaces(block[0], block[1], block[2], tile, 1.006);
    gl.bindVertexArray(overlayVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, overlayVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, overlayIbo);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, mesh.indices);
    useTerrain(camera, current, 1.2, time);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Draw a single frame from the values main.js hands over. */
  function render(frame) {
    resize();
    gl.viewport(0, 0, state.width, state.height);
    gl.clearColor(frame.sky.fog[0], frame.sky.fog[1], frame.sky.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    const camera = frame.camera;
    camera.vp = multiply(
      perspective(camera.fov, camera.aspect, VIEW.near, VIEW.far),
      viewMatrix(camera.eye, camera.fwd, camera.up),
    );
    camera.right = normalize(cross(camera.fwd, camera.up));

    drawSky(camera, frame.sky);
    gl.disable(gl.BLEND);
    drawTerrain(camera.vp, camera, frame.sky, frame.time);

    if (frame.aim !== null && frame.aim !== undefined) {
      drawSelection(camera, frame.aim.block);
      if (frame.aim.stage >= 0) drawCracks(camera, frame.aim.block, frame.aim.stage, frame.sky, frame.time);
    }

    drawCrystalBodies(camera, frame.shards ?? [], frame.heart, frame.time, frame.sky, frame.heartAwake === true);
    drawWorldBoxes(camera, frame.sky, frame.time, frame);
    drawParticles(camera, frame.particles?.list ?? []);
    gl.bindVertexArray(null);
  }

  return {
    gl,
    state,
    buildAll,
    updateDirty,
    render,
    get width() { return state.width; },
    get height() { return state.height; },
  };
}
