// The HUD is plain DOM over the canvas: hearts, crystal tally, pick rank, bloomseeds, the block
// selector, gravity state, compass bearing and the mining meter. Title, win, loss and pause plates
// live here too, so the type stays sharp at any window size.

import { RULES } from './config.js';
import { PLACEABLE, ITEM_NAMES } from './blocks.js';
import { countOf, currentPick, isPickUnlocked, selectedBlock } from './inventory.js';

const SWATCH = { 2: 'sw-dirt', 3: 'sw-stone', 4: 'sw-wood', 5: 'sw-leaf', 6: 'sw-bloom' };

export function createHud() {
  const byId = (id) => document.getElementById(id);
  const dom = {
    hud: byId('hud'),
    hearts: byId('hearts'),
    crystals: byId('crystal-count'),
    tool: byId('tool-name'),
    pips: byId('tool-pips'),
    seeds: byId('seed-count'),
    blockName: byId('block-name'),
    blockCount: byId('block-count'),
    blockBar: byId('block-bar'),
    objective: byId('objective'),
    gravity: byId('gravity-state'),
    position: byId('position'),
    needle: byId('compass-needle'),
    compassTarget: byId('compass-target'),
    compassDistance: byId('compass-distance'),
    crosshair: byId('crosshair'),
    meter: byId('mine-meter'),
    fill: byId('mine-fill'),
    banner: byId('flip-banner'),
    toast: byId('toast'),
    hint: byId('hint'),
    loading: byId('loading'),
    loadingText: byId('loading-text'),
    screens: {
      title: byId('screen-title'),
      won: byId('screen-won'),
      lost: byId('screen-lost'),
      paused: byId('screen-paused'),
    },
    wonStats: byId('won-stats'),
    lostStats: byId('lost-stats'),
    wonCopy: byId('won-copy'),
    lostCopy: byId('lost-copy'),
    best: byId('title-best'),
  };

  for (let i = 0; i < RULES.hearts; i++) {
    const heart = document.createElement('i');
    heart.className = 'heart';
    dom.hearts.appendChild(heart);
  }
  for (let i = 0; i < 3; i++) {
    const pip = document.createElement('b');
    pip.className = 'pip';
    dom.pips.appendChild(pip);
  }

  const slots = [];
  PLACEABLE.forEach((id) => {
    const slot = document.createElement('div');
    slot.className = 'bslot';
    const swatch = document.createElement('span');
    swatch.className = `swatch ${SWATCH[id] ?? 'sw-stone'}`;
    const count = document.createElement('span');
    count.className = 'bslot-count';
    count.textContent = '0';
    slot.append(swatch, count);
    dom.blockBar.appendChild(slot);
    slots.push({ slot, count });
  });

  let toastLeft = 0;
  let bannerLeft = 0;
  let hintLeft = 0;

  return {
    dom,

    setLoading(text) {
      dom.loadingText.textContent = text;
    },

    finishLoading() {
      dom.loading.classList.add('done');
    },

    setScreen(name) {
      for (const [key, node] of Object.entries(dom.screens)) {
        node.classList.toggle('show', key === name);
      }
      dom.hud.hidden = name !== 'none';
    },

    setBest(text) {
      dom.best.textContent = text;
    },

    toast(message, seconds = 2.3) {
      dom.toast.textContent = message;
      dom.toast.classList.add('on');
      toastLeft = seconds;
    },

    flipBanner(seconds = 1.4) {
      dom.banner.classList.add('on');
      bannerLeft = seconds;
    },

    hint(message, seconds = 6) {
      if (message === '') {
        dom.hint.classList.remove('on');
        hintLeft = 0;
        return;
      }
      dom.hint.textContent = message;
      dom.hint.classList.add('on');
      hintLeft = seconds;
    },

    showEnd(kind, stats, copy) {
      const target = kind === 'won' ? dom.wonStats : dom.lostStats;
      if (kind === 'won') dom.wonCopy.textContent = copy;
      else dom.lostCopy.textContent = copy;
      target.textContent = '';
      for (const [value, label] of stats) {
        const wrap = document.createElement('div');
        wrap.className = 'stat';
        const big = document.createElement('span');
        big.className = 'stat-value';
        big.textContent = value;
        const small = document.createElement('span');
        small.className = 'stat-label';
        small.textContent = label;
        wrap.append(big, small);
        target.appendChild(wrap);
      }
      this.setScreen(kind);
    },

    /** One call per frame pushes the whole game state into the panels. */
    update(state) {
      const { inventory, gravity, aim, objective, compass } = state;

      dom.crystals.textContent = String(inventory.crystals);
      dom.seeds.textContent = String(inventory.seeds);
      [...dom.hearts.children].forEach((heart, i) => {
        heart.classList.toggle('spent', i >= inventory.hearts);
      });

      const pick = currentPick(inventory);
      dom.tool.textContent = pick.name;
      [...dom.pips.children].forEach((pip, i) => pip.classList.toggle('on', isPickUnlocked(inventory, i)));

      const block = selectedBlock(inventory);
      dom.blockName.textContent = ITEM_NAMES[block] ?? 'Dirt';
      dom.blockCount.textContent = String(countOf(inventory, block));
      slots.forEach((entry, i) => {
        entry.slot.classList.toggle('active', i === inventory.slot);
        const n = countOf(inventory, PLACEABLE[i]);
        entry.count.textContent = String(n);
        entry.count.classList.toggle('empty', n === 0);
      });

      dom.gravity.textContent = gravity.sign === 1 ? 'GRAVITY ▼' : 'GRAVITY ▲';
      dom.gravity.classList.toggle('flipped', gravity.sign === -1);
      dom.objective.textContent = objective;
      dom.position.textContent = `${Math.round(state.position[0])} · ${Math.round(state.position[1])} · ${Math.round(state.position[2])}`;

      dom.crosshair.classList.toggle('hit', aim !== null);
      const spot = state.aimScreen;
      dom.crosshair.style.left = spot ? `${spot[0].toFixed(2)}%` : '50%';
      dom.crosshair.style.top = spot ? `${spot[1].toFixed(2)}%` : '50%';

      if (aim !== null && aim.progress > 0.02) {
        dom.meter.classList.add('on');
        dom.fill.style.width = `${Math.min(100, aim.progress * 100).toFixed(1)}%`;
      } else {
        dom.meter.classList.remove('on');
        dom.fill.style.width = '0%';
      }

      if (compass !== null) {
        const bearing = Math.atan2(compass.dx, compass.dz) - state.yaw;
        const roll = gravity.blend * 180;
        dom.needle.style.transform = `rotate(${(-bearing * 180) / Math.PI + roll}deg)`;
        dom.compassTarget.textContent = compass.label;
        dom.compassDistance.textContent = `${Math.round(compass.distance)} m`;
      }
      document.body.classList.toggle('inverted', gravity.sign === -1);
    },

    tick(dt) {
      if (toastLeft > 0 && (toastLeft -= dt) <= 0) dom.toast.classList.remove('on');
      if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) dom.banner.classList.remove('on');
      if (hintLeft > 0 && (hintLeft -= dt) <= 0) dom.hint.classList.remove('on');
    },

    flashHurt() {
      document.body.classList.remove('hurt');
      void document.body.offsetWidth;
      document.body.classList.add('hurt');
      window.setTimeout(() => document.body.classList.remove('hurt'), 480);
    },
  };
}
