// The HUD: hearts, the crystal count, the pick you have earned, bloomseeds, the selected block, the
// gravity state and a compass line to the nearest shard. The title, victory and loss plates are plain
// DOM laid over the canvas so the type stays crisp at any window size.

import { RULES } from './config.js';
import { PLACEABLE, ITEM_NAMES } from './blocks.js';
import { countOf, currentPick, isPickUnlocked, selectedBlock } from './inventory.js';

const ICON = {
  1: 'icon-grass',
  2: 'icon-dirt',
  3: 'icon-stone',
  4: 'icon-skywood',
  5: 'icon-leaf',
  6: 'icon-bloom',
};

export function createHud() {
  const el = (id) => document.getElementById(id);
  const dom = {
    hud: el('hud'),
    hearts: el('hearts'),
    crystals: el('crystal-count'),
    tool: el('tool-name'),
    pips: el('tool-pips'),
    seeds: el('seed-count'),
    blockName: el('block-name'),
    blockCount: el('block-count'),
    blockBar: el('block-bar'),
    objective: el('objective'),
    gravity: el('gravity-state'),
    position: el('position'),
    compassNeedle: el('compass-needle'),
    compassTarget: el('compass-target'),
    compassDistance: el('compass-distance'),
    crosshair: el('crosshair'),
    meter: el('mine-meter'),
    fill: el('mine-fill'),
    flipBanner: el('flip-banner'),
    toast: el('toast'),
    hint: el('hint'),
    loading: el('loading'),
    loadingText: el('loading-text'),
    screens: {
      title: el('screen-title'),
      won: el('screen-won'),
      lost: el('screen-lost'),
      paused: el('screen-paused'),
    },
    wonStats: el('won-stats'),
    lostStats: el('lost-stats'),
    wonCopy: el('won-copy'),
    lostCopy: el('lost-copy'),
    best: el('title-best'),
  };

  for (let i = 0; i < RULES.hearts; i++) {
    const heart = document.createElement('div');
    heart.className = 'heart';
    dom.hearts.appendChild(heart);
  }
  for (let i = 0; i < 3; i++) {
    const pip = document.createElement('span');
    pip.className = 'pip';
    dom.pips.appendChild(pip);
  }

  const slots = [];
  PLACEABLE.forEach((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'bslot';
    slot.dataset.index = String(index);
    const swatch = document.createElement('span');
    swatch.className = `swatch ${ICON[id] ?? 'icon-stone'}`;
    const count = document.createElement('span');
    count.className = 'bslot-count';
    count.textContent = '0';
    slot.append(swatch, count);
    dom.blockBar.appendChild(slot);
    slots.push({ slot, count });
  });

  let toastTimer = 0;
  let bannerTimer = 0;
  let hintTimer = 0;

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
      toastTimer = seconds;
    },

    flipBanner(seconds = 1.4) {
      dom.flipBanner.classList.add('on');
      bannerTimer = seconds;
    },

    hint(message, seconds = 6) {
      if (message === '') {
        dom.hint.classList.remove('on');
        hintTimer = 0;
        return;
      }
      dom.hint.textContent = message;
      dom.hint.classList.add('on');
      hintTimer = seconds;
    },

    showEnd(kind, stats, copy) {
      const target = kind === 'won' ? dom.wonStats : dom.lostStats;
      if (kind === 'won') dom.wonCopy.textContent = copy;
      else dom.lostCopy.textContent = copy;
      target.innerHTML = '';
      for (const [value, label] of stats) {
        const wrap = document.createElement('div');
        wrap.className = 'stat';
        const v = document.createElement('span');
        v.className = 'stat-value';
        v.textContent = value;
        const l = document.createElement('span');
        l.className = 'stat-label';
        l.textContent = label;
        wrap.append(v, l);
        target.appendChild(wrap);
      }
      this.setScreen(kind);
    },

    /** Push the live game state into the panels, once a frame. */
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
      dom.pips.dataset.pick = String(inventory.pick);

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
        dom.compassNeedle.style.transform = `rotate(${(-bearing * 180) / Math.PI + roll}deg)`;
        dom.compassTarget.textContent = compass.label;
        dom.compassDistance.textContent = `${Math.round(compass.distance)} m`;
      }
      document.body.classList.toggle('inverted', gravity.sign === -1);
    },

    tick(dt) {
      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) dom.toast.classList.remove('on');
      }
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) dom.flipBanner.classList.remove('on');
      }
      if (hintTimer > 0) {
        hintTimer -= dt;
        if (hintTimer <= 0) dom.hint.classList.remove('on');
      }
    },

    flashHurt() {
      document.body.classList.remove('hurt');
      void document.body.offsetWidth;
      document.body.classList.add('hurt');
      window.setTimeout(() => document.body.classList.remove('hurt'), 480);
    },
  };
}
