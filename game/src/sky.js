// The sky, always noon-blue with a bright horizon and crisp white cloud blocks. A Skyflip tints it
// violet, so turning over changes the light as well as the ground under your feet. No night, no
// clock: the isles live in permanent daylight.

import { clamp, mixColor } from './math.js';

const DAY = {
  zenith: [0.16, 0.47, 0.9],
  horizon: [0.72, 0.9, 1.0],
  fog: [0.7, 0.87, 1.0],
};
const UNDER = {
  zenith: [0.18, 0.08, 0.35],
  horizon: [0.5, 0.28, 0.68],
  fog: [0.33, 0.2, 0.5],
};

const SUN = [0.34, 0.86, 0.32];

/**
 * Sky colours and light for the current Skyflip blend: 0 is upright noon, 1 is the violet underside.
 */
export function skyState(flip = 0) {
  const underAmount = clamp(flip, 0, 1) * 0.86;
  const zenith = mixColor(DAY.zenith, UNDER.zenith, underAmount);
  const horizon = mixColor(DAY.horizon, UNDER.horizon, underAmount);
  const fog = mixColor(DAY.fog, UNDER.fog, underAmount);

  const len = Math.hypot(SUN[0], SUN[1], SUN[2]);
  const sunDir = [SUN[0] / len, SUN[1] / len, SUN[2] / len];

  return {
    zenith,
    horizon,
    fog,
    sunDir,
    sunUp: sunDir[1],
    light: 1.0 - underAmount * 0.2,
    night: 0,
    duskiness: underAmount,
    sunColor: [1.0, 0.96, 0.84],
    moonDir: [-sunDir[0], -sunDir[1], -sunDir[2]],
  };
}
