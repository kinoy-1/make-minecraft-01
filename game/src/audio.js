// All sound is synthesized at run time with oscillators and a single noise buffer — no audio files.
// The bed is a low wind loop under a slow pad; on top sit the pick knocks, crystal chimes, the long
// Skyflip whoosh and the win/lose chords.

const HZ = {
  A2: 110, C4: 261.6, D5: 587.3, E4: 329.6, E5: 659.3, G4: 392, G5: 784, A4: 440.5, C5: 523.3,
};

function note(freq, at, length, shape, level) {
  return { freq, at, length, shape, level };
}

export function createAudio() {
  let ctx = null;
  let out = null;
  let noiseBuffer = null;
  let pad = null;
  let silent = false;

  function boot() {
    if (ctx !== null) return ctx;
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (Ctor === undefined) return null;
    ctx = new Ctor();
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);

    // Brown-ish noise: integrate white noise and leak it, which sounds like wind rather than hiss.
    const frames = Math.floor(ctx.sampleRate * 1.2);
    noiseBuffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let acc = 0;
    for (let i = 0; i < frames; i++) {
      acc = (acc + (Math.random() * 2 - 1) * 0.18) * 0.96;
      data[i] = acc;
    }
    return ctx;
  }

  function blip(freq, length, opts = {}) {
    if (ctx === null || silent) return;
    const { shape = 'sine', level = 0.2, to = null, delay = 0, attack = 0.006 } = opts;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = shape;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + length + 0.03);
  }

  function hiss(length, opts = {}) {
    if (ctx === null || silent) return;
    const { freq = 900, q = 1.2, level = 0.25, delay = 0, shape = 'bandpass', to = null } = opts;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = shape;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    if (to !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(env).connect(out);
    src.start(t);
    src.stop(t + length + 0.03);
  }

  return {
    get muted() { return silent; },

    /** Browsers need a gesture before audio starts; call from the first click. */
    unlock() {
      const c = boot();
      if (c !== null && c.state === 'suspended') c.resume().catch(() => {});
    },

    setMuted(value) {
      silent = value;
      if (out !== null) out.gain.value = silent ? 0 : 0.5;
    },

    toggleMute() {
      this.setMuted(!silent);
      return silent;
    },

    startAmbient() {
      const c = boot();
      if (c === null || pad !== null) return;

      // Wind: looping noise, low-passed, slowly swollen by an LFO.
      const wind = c.createBufferSource();
      wind.buffer = noiseBuffer;
      wind.loop = true;
      const windFilter = c.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 430;
      windFilter.Q.value = 0.6;
      const windGain = c.createGain();
      windGain.gain.value = 0.055;
      const gust = c.createOscillator();
      const gustDepth = c.createGain();
      gust.frequency.value = 0.07;
      gustDepth.gain.value = 0.028;
      gust.connect(gustDepth).connect(windGain.gain);
      wind.connect(windFilter).connect(windGain).connect(out);
      wind.start();
      gust.start();

      // Pad: three detuned sines that breathe with a very slow amplitude swing.
      const padGain = c.createGain();
      padGain.gain.value = 0.032;
      padGain.connect(out);
      const breathe = c.createOscillator();
      const breatheDepth = c.createGain();
      breathe.frequency.value = 0.045;
      breatheDepth.gain.value = 0.02;
      breathe.connect(breatheDepth).connect(padGain.gain);
      breathe.start();
      for (const [freq, detune] of [[HZ.A2, 0], [HZ.E4, 6], [HZ.C5, -8]]) {
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        osc.connect(padGain);
        osc.start();
      }
      pad = { padGain };
    },

    /** Lift the pad a little when the Heart wakes. */
    setAmbientLift(amount) {
      if (pad === null || ctx === null) return;
      pad.padGain.gain.setTargetAtTime(0.032 + amount * 0.03, ctx.currentTime, 0.4);
    },

    mineTick(id) {
      hiss(0.08, { freq: 600 + (id % 5) * 140, q: 3.5, level: 0.11 });
    },

    mineBreak(id) {
      hiss(0.22, { freq: 480 + (id % 4) * 180, q: 1.4, level: 0.22, to: 210 });
      blip(150 + (id % 3) * 40, 0.14, { shape: 'triangle', level: 0.1, to: 80 });
    },

    place() {
      hiss(0.1, { freq: 340, q: 2.2, level: 0.15 });
      blip(210, 0.09, { shape: 'triangle', level: 0.08, to: 165 });
    },

    footstep() {
      hiss(0.07, { freq: 260, q: 1.1, level: 0.06, shape: 'lowpass' });
    },

    jump() {
      blip(300, 0.13, { shape: 'triangle', level: 0.06, to: 430 });
    },

    crystal() {
      const arp = [HZ.C5, HZ.E5, HZ.G5, HZ.C5 * 2];
      arp.forEach((f, i) => blip(f, 0.5, { level: 0.14, delay: i * 0.055, attack: 0.004 }));
      hiss(0.5, { freq: 3200, q: 0.9, level: 0.06, shape: 'highpass' });
    },

    tierUp() {
      [HZ.C4, HZ.E4, HZ.G4, HZ.C5].forEach((f, i) =>
        blip(f, 0.7, { shape: 'triangle', level: 0.1, delay: i * 0.09 }));
    },

    flip() {
      hiss(0.7, { freq: 220, q: 0.8, level: 0.19, to: 2400 });
      blip(90, 0.5, { level: 0.17, to: 260 });
      blip(140, 0.35, { shape: 'triangle', level: 0.08, to: 420, delay: 0.05 });
    },

    plant() {
      blip(420, 0.12, { shape: 'triangle', level: 0.09, to: 300 });
      hiss(0.1, { freq: 700, q: 2, level: 0.08 });
    },

    grow(step) {
      blip(320 + step * 90, 0.16, { level: 0.09, to: 420 + step * 110 });
      hiss(0.12, { freq: 900 + step * 260, q: 2.4, level: 0.07 });
    },

    hurt() {
      hiss(0.5, { freq: 240, q: 0.7, level: 0.3, shape: 'lowpass', to: 70 });
      blip(130, 0.45, { shape: 'sawtooth', level: 0.12, to: 55 });
    },

    win() {
      const chord = [HZ.C4, HZ.E4, HZ.G4, HZ.C5, HZ.E5];
      chord.forEach((f, i) => blip(f, 1.5, { level: 0.14, delay: i * 0.12, attack: 0.02 }));
      chord.forEach((f, i) => blip(f * 2, 1.1, { shape: 'triangle', level: 0.05, delay: 0.4 + i * 0.1 }));
    },

    lose() {
      [HZ.A2, HZ.C4, HZ.E4].forEach((f, i) =>
        blip(f, 1.6, { level: 0.13, delay: i * 0.16, attack: 0.03 }));
      blip(70, 1.4, { level: 0.12, to: 45 });
    },

    click() {
      blip(660, 0.06, { shape: 'square', level: 0.05 });
    },
  };
}

export { note };
