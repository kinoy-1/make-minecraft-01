// Particles are all quads drawn in one pass: debris when a block breaks, a glitter burst for a
// crystal, a grit ring for a Skyflip, a puff when a bloomseed climbs, plus the dust motes and drifting
// leaves that keep the air over the isles alive.

const TINT = {
  1: [0.41, 0.85, 0.6],
  2: [0.48, 0.35, 0.27],
  3: [0.55, 0.62, 0.74],
  4: [0.74, 0.53, 0.31],
  5: [0.3, 0.78, 0.53],
  6: [0.72, 1.0, 0.88],
  7: [0.55, 0.95, 1.0],
  8: [1.0, 0.68, 0.77],
  9: [0.87, 0.91, 0.98],
};

const LIMIT = 700;

export function createParticles() {
  return { list: [], moteClock: 0, leafClock: 0 };
}

function push(particles, p) {
  if (particles.list.length >= LIMIT) particles.list.shift();
  particles.list.push(p);
}

function spawn(particles, x, y, z, vx, vy, vz, ttl, size, color, gravity, drag, mote = false) {
  push(particles, { x, y, z, vx, vy, vz, life: 0, ttl, size, color, gravity, drag, mote });
}

/** Shards of the block that just gave way. */
export function chipBurst(particles, x, y, z, blockId, count = 13) {
  const tint = TINT[blockId] ?? [0.8, 0.85, 0.95];
  for (let i = 0; i < count; i++) {
    spawn(
      particles,
      x + Math.random(), y + Math.random(), z + Math.random(),
      (Math.random() - 0.5) * 3.7,
      Math.random() * 3.2 + 0.7,
      (Math.random() - 0.5) * 3.7,
      0.5 + Math.random() * 0.5,
      0.06 + Math.random() * 0.07,
      tint, 17, 1.4,
    );
  }
}

/** Slow upward glitter, for a collected crystal. */
export function sparkleBurst(particles, x, y, z, count = 30, tint = [0.55, 0.95, 1]) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.7 + Math.random() * 2.3;
    spawn(
      particles, x, y, z,
      Math.cos(angle) * speed,
      (Math.random() - 0.3) * 2.6,
      Math.sin(angle) * speed,
      0.8 + Math.random() * 0.9,
      0.05 + Math.random() * 0.08,
      tint, -1.2, 2.1,
    );
  }
}

/** The flat ring of grit that snaps out when gravity turns over. */
export function flipBurst(particles, x, y, z, count = 38) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const speed = 2.5 + Math.random() * 2.8;
    spawn(
      particles, x, y, z,
      Math.cos(angle) * speed,
      (Math.random() - 0.5) * 1.3,
      Math.sin(angle) * speed,
      0.55 + Math.random() * 0.5,
      0.07 + Math.random() * 0.06,
      [0.68, 0.56, 1.0], 0, 2.8,
    );
  }
}

/** A soft puff as a bloomseed sends up its first block. */
export function bloomPuff(particles, x, y, z, dir) {
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 1.6;
    spawn(
      particles,
      x + 0.5 + (Math.random() - 0.5) * 0.6,
      y + 0.5,
      z + 0.5 + (Math.random() - 0.5) * 0.6,
      Math.cos(angle) * speed,
      dir * (0.6 + Math.random() * 1.4),
      Math.sin(angle) * speed,
      0.6 + Math.random() * 0.7,
      0.05 + Math.random() * 0.07,
      [0.72, 1.0, 0.9], 0, 1.8,
    );
  }
}

/** Faint aura around the Heart Crystal, warmer once it wakes. */
export function heartAura(particles, x, y, z, awake) {
  const angle = Math.random() * Math.PI * 2;
  const r = 0.7 + Math.random() * 1.1;
  spawn(
    particles,
    x + Math.cos(angle) * r,
    y + (Math.random() - 0.5) * 1.2,
    z + Math.sin(angle) * r,
    -Math.cos(angle) * 0.5,
    0.5 + Math.random() * 0.5,
    -Math.sin(angle) * 0.5,
    1.1 + Math.random() * 0.8,
    0.05 + Math.random() * 0.06,
    awake ? [1.0, 0.86, 0.6] : [1.0, 0.62, 0.72], 0, 0.8,
  );
}

/** Dust hanging in the light near the camera. */
export function ambientMotes(particles, camera, dt, rate = 5) {
  particles.moteClock += dt * rate;
  while (particles.moteClock >= 1) {
    particles.moteClock -= 1;
    const angle = Math.random() * Math.PI * 2;
    const distance = 4 + Math.random() * 16;
    spawn(
      particles,
      camera[0] + Math.cos(angle) * distance,
      camera[1] + (Math.random() - 0.4) * 10,
      camera[2] + Math.sin(angle) * distance,
      (Math.random() - 0.5) * 0.25,
      0.1 + Math.random() * 0.22,
      (Math.random() - 0.5) * 0.25,
      3.4 + Math.random() * 3,
      0.03 + Math.random() * 0.045,
      [0.75, 0.9, 1], 0, 0.1, true,
    );
  }
}

/** A leaf slipping off the nearest canopy every so often. */
export function leafDrift(particles, canopies, camera, dt, rate = 4) {
  if (canopies.length === 0) return;
  particles.leafClock += dt * rate;
  while (particles.leafClock >= 1) {
    particles.leafClock -= 1;
    let nearest = null;
    let best = Infinity;
    for (const c of canopies) {
      const d = Math.hypot(c.x - camera[0], c.z - camera[2]);
      if (d < best) { best = d; nearest = c; }
    }
    if (nearest === null || best > 34) continue;
    spawn(
      particles,
      nearest.x + (Math.random() - 0.5) * 4,
      nearest.y - 1 + (Math.random() - 0.5) * 1.5,
      nearest.z + (Math.random() - 0.5) * 4,
      (Math.random() - 0.5) * 0.5,
      -0.5 - Math.random() * 0.4,
      (Math.random() - 0.5) * 0.5,
      3 + Math.random() * 2.5,
      0.06 + Math.random() * 0.05,
      [0.42, 0.88, 0.62], 0.4, 0.6,
    );
  }
}

export function updateParticles(particles, dt) {
  const list = particles.list;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.ttl) {
      list.splice(i, 1);
      continue;
    }
    const damp = Math.exp(-p.drag * dt);
    p.vx *= damp;
    p.vz *= damp;
    p.vy = p.vy * damp - p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
}
