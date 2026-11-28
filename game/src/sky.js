// The sky's mood over a day: dawn rose, noon blue, dusk copper, and a night of deep indigo with a
// cold moon. A Skyflip tints the whole sky violet, so turning over changes the light as well as the
// ground under your feet.

import { clamp, mixColor, smoothstep } from './math.js';

const DAY = { zenith: [0.14, 0.4, 0.78], horizon: [0.7, 0.87, 0.99], fog: [0.66, 0.83, 0.96] };
const DUSK = { zenith: [0.19, 0.15, 0.36], horizon: [0.99, 0.55, 0.36], fog: [0.82, 0.54, 0.44] };
const NIGHT = { zenith: [0.02, 0.035, 0.11], horizon: [0.08, 0.12, 0.26], fog: [0.07, 0.1, 0.2] };
const UNDER = { zenith: [0.16, 0.07, 0.32], horizon: [0.44, 0.22, 0.62], fog: [0.3, 0.17, 0.46] };

/**
 * The sky for a moment of the day. `phase` runs 0 (sunrise) through 0.25 (noon) and 0.5 (sunset) to
 * 0.75 (midnight). `flip` is the current Skyflip blend, 0 upright to 1 fully over.
 */
export function skyState(phase, flip = 0) {
  const theta = (phase - 0.25) * Math.PI * 2;
  const sunY = Math.cos(theta);
  const sunDir = [Math.sin(theta) * 0.72, sunY, 0.42];
  const len = Math.hypot(sunDir[0], sunDir[1], sunDir[2]);
  sunDir[0] /= len; sunDir[1] /= len; sunDir[2] /= len;

  const daylight = smoothstep(-0.08, 0.42, sunY);
  const duskiness = clamp(1 - Math.abs(sunY) / 0.34, 0, 1);

  let zenith = mixColor(NIGHT.zenith, DAY.zenith, daylight);
  let horizon = mixColor(NIGHT.horizon, DAY.horizon, daylight);
  let fog = mixColor(NIGHT.fog, DAY.fog, daylight);

  zenith = mixColor(zenith, DUSK.zenith, duskiness * 0.6);
  horizon = mixColor(horizon, DUSK.horizon, duskiness * 0.8);
  fog = mixColor(fog, DUSK.fog, duskiness * 0.7);

  const underAmount = clamp(flip, 0, 1) * 0.8;
  zenith = mixColor(zenith, UNDER.zenith, underAmount);
  horizon = mixColor(horizon, UNDER.horizon, underAmount);
  fog = mixColor(fog, UNDER.fog, underAmount);

  const light = 0.3 + daylight * 0.78;
  const night = 1 - daylight;

  return {
    zenith,
    horizon,
    fog,
    sunDir,
    sunUp: sunY,
    light,
    night,
    duskiness,
    sunColor: mixColor([1.0, 0.7, 0.4], [1.0, 0.98, 0.9], smoothstep(0, 0.4, sunY)),
    moonDir: [-sunDir[0], -sunDir[1], -sunDir[2]],
  };
}

export function advancePhase(phase, dt, dayLength) {
  const next = phase + dt / dayLength;
  return next >= 1 ? next - 1 : next;
}
