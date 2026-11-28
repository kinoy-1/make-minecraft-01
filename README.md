# Skyfall Isles — a voxel sky sandbox

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/c/make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/kinoy-1/make-minecraft-01/rank.svg)](https://make.fun/c/make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/kinoy-1/make-minecraft-01/reward.svg)](https://make.fun/c/make-minecraft-01)

**Skyfall Isles** is a first-person voxel sandbox built for the
[make.fun Make Minecraft bounty](https://make.fun/c/make-minecraft-01). The sky is hollow:
floating islands hang above a mirror deck whose lawns grow on their **underside**, and the
only way to stand on that world is to turn gravity over.

The genre's one broken rule here is **up is down**. Press **F** to Skyflip: gravity reverses,
the camera rolls, and the mirrored isles overhead become your floor. The same law runs
through everything — blocks fall away from you, jump becomes drift, and four of the twelve
sky crystals can only be reached from underneath.

Mine with a tiered pick, build with what you gather, plant **bloomseeds** that grow into
stairways of living blocks, and collect all **12 sky crystals** to wake the Heart at
Havenrest. Fall into the void and you lose a heart; three hearts and the run ends.

![The floating isles of Skyfall](game/screenshots/2-isles.jpg)

## How to play

Serve the game over HTTP (it is plain static files with no build step and no network
requests) and open it in a desktop browser:

```sh
cd game
python3 -m http.server 8080
# then open http://localhost:8080
```

Any static file server works — `npx serve game`, `php -S`, or your own.

1. **Mine** with left click. Stone needs a Stone Pick; crystal veins need the Skyforged Pick.
   Picks unlock as you gather crystals.
2. **Build** with right click using the block you have selected. Press **B** to plant a
   bloomseed: it sprouts into three blocks over a couple of seconds, so you can build a
   stairway into thin air.
3. **Skyflip** with **F**. Gravity turns over, the view rolls, and the mirrored deck above
   becomes walkable ground. Four crystals hang only under the isles.
4. **Collect 12 sky crystals**, then reach the Heart at Havenrest to finish the run.
5. **Mind the void.** Falling off an isle costs a heart. Three hearts and the run ends;
   press **R** to fly again.

| Key | Action |
| --- | --- |
| W A S D | Walk |
| Mouse | Look, mine (left), place (right) |
| F | Skyflip gravity |
| 1 / 2 / 3 | Select pick tier |
| B | Plant bloomseed |
| Q / E or wheel | Choose block |
| Shift | Sprint |
| Space | Jump / drift while falling |
| R | Restart |
| M | Mute |
| Esc | Pause |

## What's in it

- **Two decks of procedural islands** — a 144 × 144 × 128 voxel world generated from a
  fixed seed, with an upper sky deck and a mirrored underside whose lawns face down.
- **A gravity law with real consequences** — the flip rewrites player physics, block
  collision, camera roll, particles and sky, not just a visual trick.
- **Tiered mining and a block inventory** — wood, stone and Skyforged picks; gathered
  blocks go straight into the build bar.
- **Bloomseed growth** — seeds rise block by block on a timer, giving you bridges and
  stairways wherever you plant them.
- **Crystals, hearts and a goal** — a compass points to the nearest crystal, the Heart waits
  at Havenrest, and the void keeps what it catches.
- **A day cycle, distance fog, synthesized audio and particles** — all original, no assets
  from any other game.

![The mirrored underworld](game/screenshots/3-underworld.jpg)

## Repository layout

```
game/
  index.html        browser entry point and HUD markup
  style.css         title, HUD and screen styling
  src/
    main.js         boot, screens, input and the run loop
    config.js       world size, physics, rules and shot staging
    world.js        voxel storage and block access
    worldgen.js     island generation for both decks
    blocks.js       block definitions and tiers
    gravity.js      the Skyflip gravity state
    player.js       movement, collision and mining reach
    inventory.js    picks, gathered blocks and seeds
    mesher.js       chunk mesh building
    renderer.js     WebGL renderer and shaders
    textures.js     procedurally painted block textures
    sky.js          sky dome and day cycle
    particles.js    mining, growth and void particles
    hud.js          hearts, compass, hotbar and toasts
    audio.js        synthesized sound effects and ambience
    random.js       seeded random numbers
    math.js         small vector and matrix helpers
  screenshots/      final in-game captures (title, isles, underworld, heart)
main.ts             structure validator and entry summary (Node 22+)
```

## Check the build

```sh
node main.ts
```

The script verifies that `game/` contains its entry point, stylesheet, all 17 game modules
and the four final screenshots, then prints a summary. It exits non-zero if anything is
missing.
