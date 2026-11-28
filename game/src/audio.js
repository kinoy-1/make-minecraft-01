// Every sound in the isles is made here from oscillators and filtered noise at run time, with no
// audio files: the knock of a pick, the chime of a crystal, the long whoosh of a Skyflip, and a slow
// wind-and-pad bed that starts once the player has entered the world.

const NOTE = {
  A2: 110, C4: 261.6, E4: 329.6, G4: 392, A4: 440.5, C5: 523.3, D5: 587.3, E5: 659.3, G5: 784,
};

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let ambient = null;
  let muted = false;

  function ensure() {
    if (ctx !== null) return ctx;
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (Ctor === undefined) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    const length = Math.floor(ctx.sampleRate * 1.2);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + white * 0.18) * 0.96;
      data[i] = last;
    }
    return ctx;
  }

  function now() { return ctx.currentTime; }

  /** A pitched blip with an attack and a long tail. */
  function tone(freq, duration, { type = 'sine', gain = 0.2, slideTo = null, delay = 0, attack = 0.006 } = {}) {
    if (ctx === null || muted) return;
    const t0 = now() + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  /** A filtered burst of noise. */
  function noise(duration, { freq = 900, q = 1.2, gain = 0.25, delay = 0, type = 'bandpass', slideTo = null } = {}) {
    if (ctx === null || muted) return;
    const t0 = now() + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    if (slideTo !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(env).connect(master);
    src.start(t0);
    src.stop(t0 + duration + 0.03);
  }

  return {
    get muted() { return muted; },

    /** Browsers only allow audio after a gesture; call this from the first click. */
    unlock() {
      const c = ensure();
      if (c === null) return;
      if (c.state === 'suspended') c.resume().catch(() => {});
    },

    setMuted(value) {
      muted = value;
      if (master !== null) master.gain.value = muted ? 0 : 0.5;
    },

    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },

    startAmbient() {
      const c = ensure();
      if (c === null || ambient !== null) return;

      const windSrc = c.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;
      const windFilter = c.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 430;
      windFilter.Q.value = 0.6;
      const windGain = c.createGain();
      windGain.gain.value = 0.055;
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 0.028;
      lfo.connect(lfoGain).connect(windGain.gain);
      windSrc.connect(windFilter).connect(windGain).connect(master);
      windSrc.start();
      lfo.start();

      const padGain = c.createGain();
      padGain.gain.value = 0.032;
      padGain.connect(master);
      const padLfo = c.createOscillator();
      const padLfoGain = c.createGain();
      padLfo.frequency.value = 0.045;
      padLfoGain.gain.value = 0.02;
      padLfo.connect(padLfoGain).connect(padGain.gain);
      padLfo.start();
      for (const [freq, detune] of [[NOTE.A2, 0], [NOTE.E4, 6], [NOTE.C5, -8]]) {
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        osc.connect(padGain);
        osc.start();
      }
      ambient = { padGain };
    },

    setAmbientLift(amount) {
      if (ambient === null || ctx === null) return;
      ambient.padGain.gain.setTargetAtTime(0.032 + amount * 0.03, now(), 0.4);
    },

    mineTick(id) {
      noise(0.08, { freq: 600 + (id % 5) * 140, q: 3.5, gain: 0.11 });
    },

    mineBreak(id) {
      noise(0.22, { freq: 480 + (id % 4) * 180, q: 1.4, gain: 0.22, slideTo: 210 });
      tone(150 + (id % 3) * 40, 0.14, { type: 'triangle', gain: 0.1, slideTo: 80 });
    },

    place() {
      noise(0.1, { freq: 340, q: 2.2, gain: 0.15 });
      tone(210, 0.09, { type: 'triangle', gain: 0.08, slideTo: 165 });
    },

    footstep() {
      noise(0.07, { freq: 260, q: 1.1, gain: 0.06, type: 'lowpass' });
    },

    jump() {
      tone(300, 0.13, { type: 'triangle', gain: 0.06, slideTo: 430 });
    },

    crystal() {
      [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2].forEach((f, i) =>
        tone(f, 0.5, { type: 'sine', gain: 0.14, delay: i * 0.055, attack: 0.004 }));
      noise(0.5, { freq: 3200, q: 0.9, gain: 0.06, type: 'highpass' });
    },

    tierUp() {
      [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5].forEach((f, i) =>
        tone(f, 0.7, { type: 'triangle', gain: 0.1, delay: i * 0.09 }));
    },

    flip() {
      noise(0.7, { freq: 220, q: 0.8, gain: 0.19, slideTo: 2400 });
      tone(90, 0.5, { type: 'sine', gain: 0.17, slideTo: 260 });
      tone(140, 0.35, { type: 'triangle', gain: 0.08, slideTo: 420, delay: 0.05 });
    },

    plant() {
      tone(420, 0.12, { type: 'triangle', gain: 0.09, slideTo: 300 });
      noise(0.1, { freq: 700, q: 2, gain: 0.08 });
    },

    grow(step) {
      tone(320 + step * 90, 0.16, { type: 'sine', gain: 0.09, slideTo: 420 + step * 110 });
      noise(0.12, { freq: 900 + step * 260, q: 2.4, gain: 0.07 });
    },

    hurt() {
      noise(0.5, { freq: 240, q: 0.7, gain: 0.3, type: 'lowpass', slideTo: 70 });
      tone(130, 0.45, { type: 'sawtooth', gain: 0.12, slideTo: 55 });
    },

    win() {
      const chord = [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5, NOTE.E5];
      chord.forEach((f, i) => tone(f, 1.5, { type: 'sine', gain: 0.14, delay: i * 0.12, attack: 0.02 }));
      chord.forEach((f, i) => tone(f * 2, 1.1, { type: 'triangle', gain: 0.05, delay: 0.4 + i * 0.1 }));
    },

    lose() {
      [NOTE.A2, NOTE.C4, NOTE.E4].forEach((f, i) =>
        tone(f, 1.6, { type: 'sine', gain: 0.13, delay: i * 0.16, attack: 0.03 }));
      tone(70, 1.4, { type: 'sine', gain: 0.12, slideTo: 45 });
    },

    click() {
      tone(660, 0.06, { type: 'square', gain: 0.05 });
    },
  };
}
