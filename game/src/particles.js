// Particles: chips when you mine, a burst of light when a crystal is taken, a ring of sparks on a
// Skyflip, a puff when a bloomseed rises, and the slow motes and leaves that keep the sky alive.

export const BLOCK_COLORS = {
  1: [0.44, 0.86, 0.62],   // grass
  2: [0.49, 0.36, 0.28],   // dirt
  3: [0.55, 0.62, 0.74],   // stone
  4: [0.75, 0.54, 0.32],   // skywood
  5: [0.31, 0.79, 0.54],   // leaf
  6: [0.72, 1.0, 0.89],    // bloom
  7: [0.56, 0.96, 1.0],    // crystal
  8: [1.0, 0.69, 0.78],    // heartstone
  9: [0.86, 0.9, 0.97],    // cloud
};

const MAX = 640;

export function createParticles() {
  return { list: [], moteClock: 0, leafClock: 0 };
}

function add(particles, p) {
  if (particles.list.length >= MAX) particles.list.shift();
  particles.list.push(p);
}

/** Broken-block debris. */
export function chipBurst(particles, x, y, z, blockId, count = 12) {
  const base = BLOCK_COLORS[blockId] ?? [0.8, 0.85, 0.95];
  for (let i = 0; i < count; i++) {
    add(particles, {
      x: x + Math.random(), y: y + Math.random(), z: z + Math.random(),
      vx: (Math.random() - 0.5) * 3.6,
      vy: Math.random() * 3.2 + 0.7,
      vz: (Math.random() - 0.5) * 3.6,
      life: 0, ttl: 0.5 + Math.random() * 0.5,
      size: 0.06 + Math.random() * 0.07,
      color: base, gravity: 17, drag: 1.4, mote: false,
    });
  }
}

/** A bright, slow rise — used when a sky crystal is collected. */
export function sparkleBurst(particles, x, y, z, count = 28, tint = [0.55, 0.95, 1]) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.7 + Math.random() * 2.3;
    add(particles, {
      x, y, z,
      vx: Math.cos(angle) * speed,
      vy: (Math.random() - 0.3) * 2.6,
      vz: Math.sin(angle) * speed,
      life: 0, ttl: 0.8 + Math.random() * 0.9,
      size: 0.05 + Math.random() * 0.08,
      color: tint, gravity: -1.2, drag: 2.1, mote: false,
    });
  }
}

/** The ring of grit that snaps outward when gravity turns over. */
export function flipBurst(particles, x, y, z, count = 36) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const speed = 2.5 + Math.random() * 2.8;
    add(particles, {
      x, y, z,
      vx: Math.cos(angle) * speed,
      vy: (Math.random() - 0.5) * 1.3,
      vz: Math.sin(angle) * speed,
      life: 0, ttl: 0.55 + Math.random() * 0.5,
      size: 0.07 + Math.random() * 0.06,
      color: [0.68, 0.56, 1.0], gravity: 0, drag: 2.8, mote: false,
    });
  }
}

/** A soft upward puff as one bloom block rises out of a seed. */
export function bloomPuff(particles, x, y, z, dir) {
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 1.6;
    add(particles, {
      x: x + 0.5 + (Math.random() - 0.5) * 0.6,
      y: y + 0.5,
      z: z + 0.5 + (Math.random() - 0.5) * 0.6,
      vx: Math.cos(angle) * speed,
      vy: dir * (0.6 + Math.random() * 1.4),
      vz: Math.sin(angle) * speed,
      life: 0, ttl: 0.6 + Math.random() * 0.7,
      size: 0.05 + Math.random() * 0.07,
      color: [0.72, 1.0, 0.9], gravity: 0, drag: 1.8, mote: false,
    });
  }
}

/** Faint golden aura around the Heart Crystal while it waits. */
export function heartAura(particles, x, y, z, awake) {
  const angle = Math.random() * Math.PI * 2;
  const r = 0.7 + Math.random() * 1.1;
  add(particles, {
    x: x + Math.cos(angle) * r,
    y: y + (Math.random() - 0.5) * 1.2,
    z: z + Math.sin(angle) * r,
    vx: -Math.cos(angle) * 0.5,
    vy: 0.5 + Math.random() * 0.5,
    vz: -Math.sin(angle) * 0.5,
    life: 0, ttl: 1.1 + Math.random() * 0.8,
    size: 0.05 + Math.random() * 0.06,
    color: awake ? [1.0, 0.86, 0.6] : [1.0, 0.62, 0.72],
    gravity: 0, drag: 0.8, mote: false,
  });
}

/** Slow dust motes that hang in the light around the camera. */
export function ambientMotes(particles, camera, dt, rate = 5) {
  particles.moteClock += dt * rate;
  while (particles.moteClock >= 1) {
    particles.moteClock -= 1;
    const angle = Math.random() * Math.PI * 2;
    const distance = 4 + Math.random() * 16;
    add(particles, {
      x: camera[0] + Math.cos(angle) * distance,
      y: camera[1] + (Math.random() - 0.4) * 10,
      z: camera[2] + Math.sin(angle) * distance,
      vx: (Math.random() - 0.5) * 0.25,
      vy: 0.1 + Math.random() * 0.22,
      vz: (Math.random() - 0.5) * 0.25,
      life: 0, ttl: 3.4 + Math.random() * 3,
      size: 0.03 + Math.random() * 0.045,
      color: [0.75, 0.9, 1], gravity: 0, drag: 0.1, mote: true,
    });
  }
}

/** Leaves slipping off a canopy, one every so often per nearby tree. */
export function leafDrift(particles, canopies, camera, dt, rate = 4) {
  if (canopies.length === 0) return;
  particles.leafClock += dt * rate;
  while (particles.leafClock >= 1) {
    particles.leafClock -= 1;
    let best = null;
    let bestD = Infinity;
    for (const c of canopies) {
      const d = Math.hypot(c.x - camera[0], c.z - camera[2]);
      if (d < bestD) { bestD = d; best = c; }
    }
    if (best === null || bestD > 34) continue;
    add(particles, {
      x: best.x + (Math.random() - 0.5) * 4,
      y: best.y - 1 + (Math.random() - 0.5) * 1.5,
      z: best.z + (Math.random() - 0.5) * 4,
      vx: (Math.random() - 0.5) * 0.5,
      vy: -0.5 - Math.random() * 0.4,
      vz: (Math.random() - 0.5) * 0.5,
      life: 0, ttl: 3 + Math.random() * 2.5,
      size: 0.06 + Math.random() * 0.05,
      color: [0.42, 0.88, 0.62], gravity: 0.4, drag: 0.6, mote: false,
    });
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
