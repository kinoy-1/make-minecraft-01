// The renderer: one WebGL2 context, a texture array of hand-painted tiles, and six small programs —
// terrain (with a glow pulse), sky, crystal bodies, soft cloud billboards, particles and the wire
// outline of the block you are about to mine.

import { SKY, VIEW } from './config.js';
import { TILE, createTileTexture } from './textures.js';
import { STRIDE, buildBlockFaces, buildBlockOutline, meshChunk } from './mesher.js';
import { cross, multiply, normalize, perspective, modelMatrix, viewMatrix } from './math.js';

const BILLBOARD_STRIDE = 9;
const PARTICLE_STRIDE = 8;
const UNIT = STRIDE * 4;

const TERRAIN_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in float aTile;
layout(location = 3) in float aShade;
layout(location = 4) in float aGlow;
uniform mat4 uVP;
uniform vec3 uCam;
out vec2 vUV;
out float vTile;
out float vShade;
out float vFog;
out float vGlow;
void main() {
  vUV = aUV;
  vTile = aTile;
  vShade = aShade;
  vGlow = aGlow;
  vFog = length(aPos - uCam);
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vUV;
in float vTile;
in float vShade;
in float vFog;
in float vGlow;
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
  float shade = vShade * uLight + 0.05;
  if (vGlow > 0.5) {
    shade = max(shade, 0.82) * (0.93 + 0.07 * sin(uTime * 2.1 + vFog * 0.3));
  }
  vec3 color = texel.rgb * shade;
  float fog = clamp((vFog - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  color = mix(color, uFogColor, fog * fog);
  outColor = vec4(color, texel.a * (vGlow > 0.5 ? 1.0 : 1.0));
}`;

const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aClip;
out vec2 vClip;
void main() {
  vClip = aClip;
  gl_Position = vec4(aClip, 1.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vClip;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uWorldUp;
uniform float uTanFov;
uniform float uAspect;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform float uNight;
out vec4 outColor;

float hash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

void main() {
  vec3 dir = normalize(uFwd + uRight * (vClip.x * uTanFov * uAspect) + uUp * (vClip.y * uTanFov));
  float h = dot(dir, uWorldUp);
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
  color += vec3(0.4, 0.5, 0.9) * pow(md, 26.0) * 0.12 * uNight;

  if (uNight > 0.02 && h > -0.1) {
    vec3 cell = floor(dir * 330.0);
    float star = step(0.9976, hash(cell));
    float twinkle = 0.55 + 0.45 * sin(hash(cell + 3.1) * 40.0);
    color += vec3(0.86, 0.92, 1.0) * star * twinkle * uNight * clamp(h + 0.2, 0.0, 1.0);
  }

  outColor = vec4(color, 1.0);
}`;

const ENTITY_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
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
  float band = clamp(vHeight * 1.6 + 0.5, 0.0, 1.0);
  vec3 color = mix(uColorA, uColorB, band);
  color += rim * uColorB * 1.2;
  color *= 0.88 + 0.22 * uLight + 0.1 * uPulse;
  outColor = vec4(color, 1.0);
}`;

const BILLBOARD_VS = `#version 300 es
layout(location = 0) in vec3 aCenter;
layout(location = 1) in vec2 aCorner;
layout(location = 2) in float aScale;
layout(location = 3) in vec3 aTint;
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vCorner;
out vec3 vTint;
out float vFog;
void main() {
  vec3 world = aCenter + (uRight * aCorner.x + uUp * aCorner.y) * aScale;
  vCorner = aCorner;
  vTint = aTint;
  vFog = length(world - uCam);
  gl_Position = uVP * vec4(world, 1.0);
}`;

const BILLBOARD_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vCorner;
in vec3 vTint;
in float vFog;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlpha;
uniform float uLight;
out vec4 outColor;
void main() {
  vec2 uv = vCorner * 0.5 + 0.5;
  vec4 texel = texture(uAtlas, vec3(uv, 16.0));
  if (texel.a < 0.01) discard;
  float fog = clamp((vFog - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  vec3 color = texel.rgb * vTint * (0.75 + 0.35 * uLight);
  color = mix(color, uFogColor, fog * 0.9);
  outColor = vec4(color, texel.a * uAlpha);
}`;

const POINT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aAlpha;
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
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float falloff = smoothstep(1.0, 0.05, r);
  outColor = vec4(vColor, falloff * vAlpha);
}`;

const LINE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uVP;
void main() {
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() {
  outColor = uColor;
}`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`Skyfall shader failed: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function buildProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Skyfall program failed: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info !== null) uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

/** A flat-shaded octahedron stretched into a shard: the body of every sky crystal. */
function shardGeometry() {
  const tips = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  const faces = [
    [0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2],
    [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5],
  ];
  const verts = [];
  for (const [a, b, c] of faces) {
    const pa = tips[a];
    const pb = tips[b];
    const pc = tips[c];
    const n = normalize(cross(
      [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]],
      [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]],
    ));
    for (const p of [pa, pb, pc]) verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
  }
  return new Float32Array(verts);
}

/** Distant clouds: slow, big and soft, drifting across a wide band of sky. */
function createCloudField(random) {
  const clouds = [];
  for (let i = 0; i < 38; i++) {
    clouds.push({
      x: random() * 430 - 70,
      y: random() < 0.5 ? 12 + random() * 12 : 112 + random() * 14,
      z: random() * 430 - 70,
      size: 9 + random() * 17,
      speed: 0.4 + random() * 1.0,
      tint: [1, 1, 1],
    });
  }
  return clouds;
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (gl === null) throw new Error('Skyfall Isles needs WebGL2, which this browser did not provide.');

  const atlas = createTileTexture(gl);
  const terrain = buildProgram(gl, TERRAIN_VS, TERRAIN_FS);
  const sky = buildProgram(gl, SKY_VS, SKY_FS);
  const entity = buildProgram(gl, ENTITY_VS, ENTITY_FS);
  const billboard = buildProgram(gl, BILLBOARD_VS, BILLBOARD_FS);
  const points = buildProgram(gl, POINT_VS, POINT_FS);
  const line = buildProgram(gl, LINE_VS, LINE_FS);

  // ---------------------------------------------------------------- static buffers
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const shardVertexData = shardGeometry();
  const shardVao = gl.createVertexArray();
  gl.bindVertexArray(shardVao);
  const shardVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, shardVbo);
  gl.bufferData(gl.ARRAY_BUFFER, shardVertexData, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  const shardCount = shardVertexData.length / 6;

  const billboardVao = gl.createVertexArray();
  const billboardVbo = gl.createBuffer();
  gl.bindVertexArray(billboardVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, billboardVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 512 * 6 * BILLBOARD_STRIDE * 4, gl.DYNAMIC_DRAW);
  const strideB = BILLBOARD_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, strideB, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, strideB, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, strideB, 20);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, strideB, 24);
  gl.bindVertexArray(null);

  const particleVao = gl.createVertexArray();
  const particleVbo = gl.createBuffer();
  gl.bindVertexArray(particleVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, particleVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 1400 * PARTICLE_STRIDE * 4, gl.DYNAMIC_DRAW);
  const strideP = PARTICLE_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, strideP, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, strideP, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, strideP, 16);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, strideP, 28);
  gl.bindVertexArray(null);

  const lineVao = gl.createVertexArray();
  const lineVbo = gl.createBuffer();
  gl.bindVertexArray(lineVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
  gl.bufferData(gl.ARRAY_BUFFER, 72 * 3 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(null);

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
    chunkGpu: new Map(),
    cloudField: createCloudField(() => Math.random()),
    billboardScratch: new Float32Array(512 * 6 * BILLBOARD_STRIDE),
    particleScratch: new Float32Array(1400 * PARTICLE_STRIDE),
    meshCount: 0,
    meshedChunks: 0,
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (width === state.width && height === state.height) return;
    canvas.width = width;
    canvas.height = height;
    state.width = width;
    state.height = height;
  }

  function uploadBuffer(target, data) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  }

  function makeTerrainVao(vbo, ibo) {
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

  function releaseChunk(chunk) {
    const gpu = state.chunkGpu.get(chunk.index);
    if (gpu === undefined) return;
    gl.deleteBuffer(gpu.vbo);
    gl.deleteBuffer(gpu.ibo);
    gl.deleteVertexArray(gpu.vao);
    state.chunkGpu.delete(chunk.index);
  }

  function uploadChunk(world, chunk) {
    const mesh = meshChunk(world, chunk);
    releaseChunk(chunk);
    if (mesh === null) return;
    const vbo = uploadBuffer(gl.ARRAY_BUFFER, mesh.vertices);
    const ibo = uploadBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    state.chunkGpu.set(chunk.index, {
      vao: makeTerrainVao(vbo, ibo),
      vbo,
      ibo,
      count: mesh.count,
      cx: chunk.cx,
      cz: chunk.cz,
      minY: chunk.minY,
      maxY: chunk.maxY,
    });
  }

  /** Mesh every chunk once, calling back so the loading screen can breathe. */
  function buildAll(world, onProgress) {
    state.world = world;
    const total = world.chunks.length;
    for (let i = 0; i < total; i++) {
      uploadChunk(world, world.chunks[i]);
      if (onProgress !== undefined && (i % 5 === 0 || i === total - 1)) onProgress((i + 1) / total);
    }
    state.meshedChunks = total;
  }

  /** Rebuild the handful of chunks the player edited this frame. */
  function updateDirty(world, budget = 4) {
    const dirty = world.takeDirty(budget);
    for (const chunk of dirty) uploadChunk(world, chunk);
    return dirty.length;
  }

  // ---------------------------------------------------------------- culling
  function frustumPlanes(vp) {
    const row = (i) => [vp[i], vp[4 + i], vp[8 + i], vp[12 + i]];
    const r0 = row(0); const r1 = row(1); const r2 = row(2); const r3 = row(3);
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
    return [add(r3, r0), sub(r3, r0), add(r3, r1), sub(r3, r1), add(r3, r2), sub(r3, r2)]
      .map((p) => {
        const l = Math.hypot(p[0], p[1], p[2]) || 1;
        return [p[0] / l, p[1] / l, p[2] / l, p[3] / l];
      });
  }

  function sphereVisible(planes, cx, cy, cz, radius) {
    for (const p of planes) {
      if (p[0] * cx + p[1] * cy + p[2] * cz + p[3] < -radius) return false;
    }
    return true;
  }

  function bindAtlas() {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  }

  // ---------------------------------------------------------------- draw passes
  function drawSky(camera, skyState, time) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const u = sky.uniforms;
    gl.useProgram(sky.program);
    gl.uniform3fv(u.uFwd, camera.fwd);
    gl.uniform3fv(u.uRight, camera.right);
    gl.uniform3fv(u.uUp, camera.up);
    gl.uniform3fv(u.uWorldUp, [0, 1, 0]);
    gl.uniform1f(u.uTanFov, Math.tan(camera.fov / 2));
    gl.uniform1f(u.uAspect, camera.aspect);
    gl.uniform3fv(u.uZenith, skyState.zenith);
    gl.uniform3fv(u.uHorizon, skyState.horizon);
    gl.uniform3fv(u.uSunDir, skyState.sunDir);
    gl.uniform3fv(u.uMoonDir, skyState.moonDir);
    gl.uniform3fv(u.uSunColor, skyState.sunColor);
    gl.uniform1f(u.uNight, skyState.night);
    gl.bindVertexArray(skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  function drawTerrain(planes, camera, skyState, time) {
    const u = terrain.uniforms;
    gl.useProgram(terrain.program);
    bindAtlas();
    gl.uniform1i(u.uAtlas, 0);
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform3fv(u.uFogColor, skyState.fog);
    gl.uniform1f(u.uFogNear, SKY.fogNear);
    gl.uniform1f(u.uFogFar, SKY.fogFar);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uLight, skyState.light);

    const CH = state.world.chunk;
    for (const [index, gpu] of state.chunkGpu) {
      const chunk = state.world.chunks[index];
      if (chunk === undefined) continue;
      const cx = (chunk.cx + 0.5) * CH;
      const cz = (chunk.cz + 0.5) * CH;
      const cy = (gpu.minY + gpu.maxY) * 0.5;
      const radius = Math.hypot(CH * 0.72, (gpu.maxY - gpu.minY) * 0.5 + 1, CH * 0.72);
      if (!sphereVisible(planes, cx, cy, cz, radius)) continue;
      gl.bindVertexArray(gpu.vao);
      gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  function drawBillboards(camera, skyState, time) {
    const scratch = state.billboardScratch;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    let cursor = 0;
    let quads = 0;
    for (const cloud of state.cloudField) {
      let x = cloud.x + time * cloud.speed;
      const span = 430;
      x = (((x + 70) % span) + span) % span - 70;
      const bob = Math.sin(time * 0.16 + cloud.z * 0.02) * 1.4;
      for (const [cx, cy] of corners) {
        scratch[cursor++] = x;
        scratch[cursor++] = cloud.y + bob;
        scratch[cursor++] = cloud.z;
        scratch[cursor++] = cx;
        scratch[cursor++] = cy;
        scratch[cursor++] = cloud.size;
        scratch[cursor++] = cloud.tint[0];
        scratch[cursor++] = cloud.tint[1];
        scratch[cursor++] = cloud.tint[2];
      }
      quads += 1;
      if (quads >= 512) break;
    }
    if (quads === 0) return;

    gl.bindVertexArray(billboardVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, billboardVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, scratch.subarray(0, quads * 6 * BILLBOARD_STRIDE));

    gl.useProgram(billboard.program);
    const u = billboard.uniforms;
    bindAtlas();
    gl.uniform1i(u.uAtlas, 0);
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform3fv(u.uRight, camera.right);
    gl.uniform3fv(u.uUp, camera.up);
    gl.uniform3fv(u.uFogColor, skyState.fog);
    gl.uniform1f(u.uFogNear, SKY.fogNear);
    gl.uniform1f(u.uFogFar, SKY.fogFar);
    gl.uniform1f(u.uLight, skyState.light);
    gl.uniform1f(u.uAlpha, 0.6);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, quads * 6);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawParticles(camera, particleList) {
    if (particleList.length === 0) return;
    const scratch = state.particleScratch;
    let cursor = 0;
    let count = 0;
    for (const p of particleList) {
      const fade = 1 - Math.min(1, p.life / p.ttl);
      scratch[cursor++] = p.x;
      scratch[cursor++] = p.y;
      scratch[cursor++] = p.z;
      scratch[cursor++] = p.size;
      scratch[cursor++] = p.color[0];
      scratch[cursor++] = p.color[1];
      scratch[cursor++] = p.color[2];
      scratch[cursor++] = fade * fade * (p.mote ? 0.5 : 0.9);
      count += 1;
      if (count >= 1400) break;
    }

    gl.bindVertexArray(particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, scratch.subarray(0, count * PARTICLE_STRIDE));

    gl.useProgram(points.program);
    const u = points.uniforms;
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

  function drawShards(camera, shards, heart, time, skyState, awake) {
    const u = entity.uniforms;
    gl.useProgram(entity.program);
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform1f(u.uLight, skyState.light);
    gl.uniform1f(u.uPulse, Math.sin(time * 2.4) * 0.5 + 0.5);
    gl.bindVertexArray(shardVao);

    for (const shard of shards) {
      if (shard.taken) continue;
      const bob = Math.sin(time * 1.6 + shard.phase) * 0.16;
      const spin = time * 0.9 + shard.phase;
      gl.uniformMatrix4fv(u.uModel, false, modelMatrix([shard.x, shard.y + bob, shard.z], 0.44, spin));
      gl.uniform3fv(u.uColorA, [0.3, 0.86, 0.98]);
      gl.uniform3fv(u.uColorB, [0.78, 1.0, 1.0]);
      gl.drawArrays(gl.TRIANGLES, 0, shardCount);
    }

    if (heart !== null) {
      const pulse = 1 + Math.sin(time * 1.7) * 0.07;
      const model = modelMatrix([heart.x, heart.y + Math.sin(time * 1.2) * 0.18, heart.z], 1.4 * pulse, time * 0.5);
      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniform3fv(u.uColorA, awake ? [1.0, 0.55, 0.35] : [0.92, 0.32, 0.52]);
      gl.uniform3fv(u.uColorB, awake ? [1.0, 0.95, 0.7] : [1.0, 0.82, 0.6]);
      gl.drawArrays(gl.TRIANGLES, 0, shardCount);
    }
    gl.bindVertexArray(null);
  }

  function drawOutline(camera, block) {
    const verts = buildBlockOutline(block[0], block[1], block[2]);
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
    gl.useProgram(line.program);
    gl.uniformMatrix4fv(line.uniforms.uVP, false, camera.vp);
    gl.uniform4fv(line.uniforms.uColor, [0.62, 0.93, 1.0, 0.6]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, verts.length / 3);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function drawCrack(camera, block, stage, skyState, time) {
    const tile = TILE.CRACK0 + Math.min(3, Math.max(0, stage));
    const mesh = buildBlockFaces(block[0], block[1], block[2], tile, 1.006);
    gl.bindVertexArray(overlayVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, overlayVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, overlayIbo);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, mesh.indices);
    const u = terrain.uniforms;
    gl.useProgram(terrain.program);
    bindAtlas();
    gl.uniform1i(u.uAtlas, 0);
    gl.uniformMatrix4fv(u.uVP, false, camera.vp);
    gl.uniform3fv(u.uCam, camera.eye);
    gl.uniform3fv(u.uFogColor, skyState.fog);
    gl.uniform1f(u.uFogNear, SKY.fogNear);
    gl.uniform1f(u.uFogFar, SKY.fogFar);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uLight, 1.2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /**
   * Draw one frame. `frame` carries the camera, the current sky, the aim and everything else the
   * scene needs; the renderer keeps no game state of its own beyond GPU buffers.
   */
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
    const proj = perspective(camera.fov, camera.aspect, VIEW.near, VIEW.far);
    const view = viewMatrix(camera.eye, camera.fwd, camera.up);
    camera.vp = multiply(proj, view);
    camera.right = normalize(cross(camera.fwd, camera.up));
    camera.viewUp = normalize(cross(camera.right, camera.fwd));

    drawSky(camera, frame.sky, frame.time);

    const planes = frustumPlanes(camera.vp);
    gl.disable(gl.BLEND);
    drawTerrain(planes, camera, frame.sky, frame.time);

    if (frame.aim !== null) {
      drawOutline(camera, frame.aim.block);
      if (frame.aim.stage >= 0) drawCrack(camera, frame.aim.block, frame.aim.stage, frame.sky, frame.time);
    }

    drawShards(camera, frame.shards ?? [], frame.heart, frame.time, frame.sky, frame.heartAwake === true);
    drawBillboards(camera, frame.sky, frame.time);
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
