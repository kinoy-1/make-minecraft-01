# Skyfall Isles — a voxel sky sandbox

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/c/make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/kinoy-1/make-minecraft-01/rank.svg)](https://make.fun/c/make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/kinoy-1/make-minecraft-01/reward.svg)](https://make.fun/c/make-minecraft-01)

**Skyfall Isles** is a third-person voxel sandbox made for the
[make.fun Make Minecraft bounty](https://make.fun/c/make-minecraft-01). You play as the
**Skyfarer**, an original blocky explorer with an amber field-helm, a teal tunic and a lit sky
crystal in their pack. The camera hangs behind their shoulder, so the walk cycle, the pick
and every swing are part of the view.

The sky is hollow. A second deck of islands hangs overhead with its lawns growing on the
**underside**, and the only way to stand there is to turn gravity over. Press **F** to
Skyflip: gravity reverses, the camera rolls a half turn, and the mirrored isles become your
floor. Blocks fall away from you, jump turns into drift, and four of the twelve sky crystals
can only be reached from underneath.

Mine with a tiered pick, build with what you gather, plant **bloomseeds** that grow into
stairways of living blocks, and collect all **12 sky crystals** to wake the Heart at
Havenrest. Fall into the void and you lose a heart; three hearts and the run ends.

![The floating isles of Skyfall, seen behind the Skyfarer](game/screenshots/1-title.jpg)

## How to play

The game is plain static files: no build step, no network requests. Serve the folder over
HTTP and open it in a desktop browser.

```sh
cd game
python3 -m http.server 8080
# then open http://localhost:8080
```

Any static server works — `npx serve game`, `php -S`, or your own.

1. **Mine** with left click. Stone wants a Stone Pick; crystal teeth want the Skyforged Pick.
   Picks open up as crystals come in.
2. **Build** with right click using the selected block. Press **B** to plant a bloomseed: it
   climbs into three blocks over a couple of seconds, so you can grow a stairway into open air.
3. **Skyflip** with **F**. Gravity turns, the horizon rolls, and the mirrored deck above turns
   into walkable ground. Four crystals hang only under the isles.
4. **Collect 12 sky crystals**, then reach the Heart at Havenrest to finish the run.
5. **Mind the void.** A fall costs a heart. Three hearts and the run ends; **R** flies again.

| Key | Action |
| --- | --- |
| W A S D | Walk |
| Mouse | Look, mine (left), place (right) |
| F | Skyflip gravity |
| V | Chase camera / first person |
| 1 / 2 / 3 | Select pick tier |
| B | Plant bloomseed |
| Q / E or wheel | Choose block |
| Shift | Sprint |
| Space | Jump / drift while falling |
| R | Restart |
| M | Mute |
| Esc | Pause |

## What's in it

- **Two decks of procedural islands** — a 144 × 144 × 128 voxel world from a fixed seed, with
  a dense home isle around the spawn, a ring of outer isles, and a mirrored deck overhead whose
  lawns face down.
- **A gravity law with real consequences** — the flip rewrites player physics, collision,
  camera roll, sky colour, particles and the walk cycle, not just a visual trick.
- **An original third-person explorer** — the Skyfarer is built from boxes in code: helm,
  visor, scarf, satchel and a wide-headed pick that changes material as you earn tiers.
- **Tiered mining and a block inventory** — wood, stone and Skyforged picks; mined blocks go
  straight into the build bar.
- **Bloomseed growth** — seeds rise block by block on a timer, giving bridges and stairways
  wherever you plant them.
- **Crystals, hearts and a goal** — a compass points at the nearest crystal, the Heart's beam
  marks Havenrest, and the void keeps what it catches.
- **Hand-painted textures, blocky cloud banks, distance fog and synthesized audio** — all
  generated in code, with no assets from any other game.

![Mining a crystal outcrop in third person](game/screenshots/2-mining.jpg)

## Repository layout

```
game/
  index.html        browser entry point and HUD markup
  style.css         title, HUD and screen styling
  src/
    main.js         boot, screens, input, cameras and the run loop
    config.js       world size, physics, rules and camera tuning
    world.js        voxel storage and block access
    worldgen.js     island generation for both decks
    blocks.js       block definitions, hardness and pick tiers
    character.js    the Skyfarer rig and the tiered pick
    gravity.js      the Skyflip gravity state
    player.js       movement, collision and mining reach
    inventory.js    picks, gathered blocks and seeds
    mesher.js       chunk mesh building and crack overlays
    renderer.js     WebGL2 renderer and shaders
    textures.js     procedurally painted block textures
    sky.js          noon sky colours and light
    particles.js    mining, growth, flip and ambient particles
    hud.js          hearts, compass, hotbar and toasts
    audio.js        synthesized sound effects and ambience
    random.js       seeded random numbers
    math.js         small vector and matrix helpers
  screenshots/      final in-game captures (title, mining, skyflip, heart)
main.ts             structure validator and entry summary (Node 22+)
```

## Check the build

```sh
node main.ts
```

The script verifies that `game/` contains its entry point, stylesheet, all eighteen game
modules and the four final screenshots, then prints a summary. It exits non-zero if anything
is missing.
