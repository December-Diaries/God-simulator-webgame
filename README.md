# Small Gods — *the clearing*

A cozy, painterly god-sim in the browser: **Tiny Glade's warm diorama look**, with the
seed of **WorldBox-style emergent little societies** growing inside it.

This repo currently contains **one vertical slice**: one hand-built shrine, a dozen
villagers, a player-controlled pilgrim, and the atmosphere around them. Nothing more — on purpose.

> **The Kindly Watcher** — a hooded stone idol holding a living ember — stands in a sunlit
> forest clearing. Twelve villagers wander the meadow, sit in the wildflowers, and every so
> often drift together into a ring around the plinth to pray. As they pray, the ember and
> the golden runes brighten, the air warms, and soft chimes answer each one.
>
> You can watch it all from the god's-eye orbit, or step down into the clearing as a small
> golden knight and walk among the faithful.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

Built with **Vite 8** and **three.js 0.188**. No physics or game engine — just three.js.

## Controls

| Input | God's-eye view | On foot (the pilgrim) |
| --- | --- | --- |
| `Tab` / mode pill | Walk the meadow | Return to the sky |
| `W` `A` `S` `D` / arrows | — | Walk, relative to the camera |
| `Shift` | — | Run |
| `Space` | — | Hop |
| Drag | Orbit around the clearing | Orbit the follow camera around the pilgrim |
| Scroll / pinch | Move closer or further away | Zoom the follow camera |
| Sound button | Mute / unmute the procedural soundscape | same |

Leave the god camera alone for a few seconds and it begins to drift slowly on its own. The
follow camera drifts back behind the pilgrim when you walk forward without touching it for
a moment; backing up or strafing keeps the camera where you put it.

Switching views blooms a soft cream flash and plays a two-note chime (rising when you step
down, a single low bell when you return to the sky). `Tab` is yours in-game and never
scrolls the page.

## What's in this slice

- **The idol** — a bespoke sculpt (`tools/blender/build_idol.py` → `public/models/idol/idol.glb`,
  ~132k tris) re-shaded at runtime:
  - triplanar mossy PBR stone (Poly Haven `rock_boulder_dry`, blended with procedural moss,
    rain streaks, sun-bleach drift and height-based moss creep),
  - procedural molten-ember shader for the offering-bowl flame and four plinth embers
    (scrolling noise, fresnel rim, flicker), plus a warm point light and rising sparks,
  - pulsing emissive gold inlay for the halo runes, stole sigils and plinth runes.
  - **The idol never changes form** in this build. It only glows.
- **The clearing** — fully procedural in three.js; there are no environment models:
  - gradient/cloud sky dome → also baked into the PMREM environment map,
  - vertex-coloured rolling meadow terrain, a ring of low hills, drifting pollen motes,
  - ~60k instanced wind-blown grass blades, instanced wildflowers with petal geometry,
  - ~52k instanced leaves across 10 near trees, 6 bushes and a 36-tree misty backdrop ring;
    merged tube-geometry trunks and branches,
  - 13 slab stepping-stones leading to the plinth, 11 mossy boulders,
  - golden-hour sun with 2048² PCF shadows, hemisphere + cool fill + warm bounce lights.
- **Villagers** — 12 villagers from five KayKit Adventurers rigs (CC0), with weapons and props
  stripped so they read as townsfolk. Each has a small state machine:
  - `idle` (with occasional Interact / PickUp / Use_Item fidgets),
  - `wander` around the meadow, steering around the plinth, rocks, trees and the player,
  - prayer waves every ~35–45 s: most villagers find a free slot on a ring around the plinth
    (r ≈ 3.32–3.64, clear of the idol's silhouette), turn to face the idol and loop
    `Spellcast_Long` / `Spellcast_Raise` for 5–9 s,
  - two sitters rest in the flowers; most waves they stand up and join in, then return.
  - soft separation keeps them from stacking while walking.
  - **facing & steering:** the KayKit rigs face +Z, so heading is `atan2(dx, dz)`. Walkers
    always face the direction they are actually moving and turn at ~11 rad/s; the plinth is a
    round keep (clearance 3.25 m) they slide around on the side nearer their errand, with the
    slide only engaging when the errand lies *behind* the obstacle. Each walker's foot cadence
    is scaled to real ground speed, and blocked walkers pick a new errand after ~4 s.
- **The pilgrim (third-person avatar)** — one more KayKit Knight, 1.36 m, warm-gold tint,
  weapons stripped, standing beside the outer end of the stepping-stone path:
  - `Tab` (or the bottom pill) possesses the pilgrim and back; the god camera's orbit pose is
    kept exactly, and the follow camera eases in behind the pilgrim.
  - camera-relative movement at 1.7 m/s walk and 4.0 m/s run, with `Walking_A` / `Running_A`
    loops speed-matched, smooth turning and a 0.6 s hop (`Jump_Full_Short`, ~0.76 m apex).
  - follow camera: drag to orbit, scroll/pinch to zoom (2.8–8.5 m), clamped above the terrain,
    gently re-centres behind you after 1.4 s of no camera input while walking forward.
  - collisions: the plinth, trees, bushes, boulders and the villagers are solid for the
    pilgrim; villagers steer around the pilgrim with a 0.42 m berth. You can walk over the
    stepping stones. The meadow edge (r ≈ 15.5 m) is the boundary.
  - soft grass footfalls (band-passed noise + a low thump) synced to distance travelled and
    louder/faster when running.
  - the pilgrim is present in god view too, standing on the path beside the stones.
- **Prayer feedback loop** — praying villagers → smoothed `prayer` level (0–1) →
  brighter ember and rune glow, stronger ember light, bloom swell, a faint golden veil in
  the grade, a higher pad filter + shimmering halo tone in the audio, and the caption
  “a prayer rises / prayers rise together / the ember answers”.
- **Audio** — 100 % procedural WebAudio (`src/audio.js`), no sound files:
  wind (filtered pink noise + slow LFOs) with gusts and leaf rustle, a slow detuned pad
  drifting through six chords, four species of synthesised songbird, FM bell chimes in
  D major pentatonic (pitch and stereo pan follow the villager, level follows the crowd),
  footsteps (a short band-passed noise puff plus a soft sine thud), and the mode-switch
  chime, all through a generated convolution reverb.
- **Post-processing** — HDR render target with 4× MSAA → UnrealBloom → ACES filmic + sRGB
  output → custom finish pass: tilted-depth-of-field blur, warm/cool split toning, soft
  S-curve, vignette, animated film grain, and a gentle prayer veil.
- **Intro & HUD** — a paper-textured title veil (“Enter the clearing”) that unlocks audio,
  then a slow fly-in across the treetops. In-scene HUD is deliberately spare: wordmark,
  controls hint, sound toggle, prayer caption.

### Not in this slice (on purpose)

Housing, economy, faith/influence resources, weather miracles, day/night cycle, animals,
idol evolution, saving, and any interaction between the pilgrim and the villagers beyond
collision (no prayers addressed to *you* yet, no dialogue). The idol keeps one fixed form
during this test.

## Debugging & URL flags

| Flag | Effect |
| --- | --- |
| `?shot=1` | Skips the veil, intro and HUD; good for headless screenshots |
| `?hud=1` | Show the HUD in `shot` mode |
| `?az=&el=&dist=` | Initial camera orbit (azimuth, elevation, distance) |
| `?tx=&ty=&tz=` | Camera target |
| `?wave=1` | Start a prayer wave immediately (`shot` mode) |
| `?t=12` | Fast-forward the simulation by N seconds before first paint |
| `?mode=avatar` | Start on foot (also works after “Enter the clearing”) |
| `?nopost` | Bypass the post-processing chain |
| `?exp=1.1` | Tone-mapping exposure |

`window.__game` exposes the scene graph, camera rig, world, idol, villagers, avatar,
soundscape, and helpers (`advance(seconds)` for a rendered step, `simulate(seconds)` to
fast-forward without rendering, `startWave()`, `setView(az, el, dist)`, `setMode('god' |
'avatar')`, `mode`, `enter()`). `avatar.setCam(az, el, dist)` and `avatar.place(x, z, yaw)`
are handy for scripted screenshots.

Dev helpers (need Playwright + Chromium available; set `PLAYWRIGHT_MODULE` if it is not
resolvable from this folder): `tools/shoot.mjs` for a headless screenshot at a given query
string (`SG_BASE` overrides the server URL), `tools/flow.mjs` for the veil → enter →
prayer-wave flow. In headless SwiftShader the frame rate is low, so timings there are not
representative of a real GPU.

## Project layout

```
index.html            markup for stage, veil and HUD
src/main.js           boot, loaders, loop, HUD wiring, shot-mode flags
src/world.js          sky, lights, terrain, grass, flowers, trees, rocks, motes
src/stone.js          triplanar mossy stone material (onBeforeCompile)
src/idol.js           idol GLB shading: stone, ember, runes, lights, sparks
src/villagers.js      KayKit loading, character FSM, steering, prayer waves
src/avatar.js         the player's pilgrim: input, physics, collisions, follow camera
src/audio.js          procedural WebAudio soundscape
src/cameraRig.js      orbit camera with damping and idle drift (has an `enabled` toggle)
src/post.js           composer: bloom, ACES output, finishing grade
src/util.js           RNG, easing, GLSL noise/fog chunks
src/style.css         veil, HUD, responsive tweaks
public/models/        idol + villager GLBs (plus KayKit licence)
public/textures/      Poly Haven stone maps
public/fonts/         self-hosted OFL font subsets
tools/blender/        build_idol.py — source of truth for the idol mesh
```

## Regenerating the idol

`tools/blender/build_idol.py` is a self-contained Blender 4.x/5.x script that builds the
whole statue from primitives, modifiers and procedural detail, then saves a GLB. It was
developed against Blender 5.3.1 on Windows via the MCP bridge; edit the output folder
constants at the top if you run it elsewhere. Blender materials are placeholders — all
shading happens in three.js (`src/idol.js`, `src/stone.js`).

## Roadmap (proposed next steps, in order)

1. ~~**Third-person avatar control**~~ — done: the golden pilgrim, follow camera, walking,
   running and hopping, in [src/avatar.js](./src/avatar.js).
2. **Atmosphere & feel polish** after feedback (sky colour, grass/flower tuning, follow-camera
   framing, optional sound-level trims).
3. **Weather miracles** (rain, sunbeam, storm) tied to prayer, and a minimal **Influence /
   faith** loop so praying feeds the player's power.
4. A *meaningful* interaction at the plinth — e.g. the pilgrim kneeling/offering and the
   villagers acknowledging the player.
5. **Day/night cycle**, then **animals** (wolves, cattle, birds) and a first emergent
   settlement layer inspired by WorldBox.

## Credits & licences

See [CREDITS.md](./CREDITS.md). Everything third-party is CC0 / OFL / MIT.
