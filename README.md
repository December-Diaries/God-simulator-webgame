# Small Gods — *the clearing*

A cozy, painterly god-sim in the browser: **Tiny Glade's warm diorama look**, with the
seed of **WorldBox-style emergent little societies** growing inside it.

This repo currently contains the **first vertical slice**: one hand-built shrine, a dozen
villagers, and the atmosphere around them. Nothing more — on purpose.

> **The Kindly Watcher** — a hooded stone idol holding a living ember — stands in a sunlit
> forest clearing. Twelve villagers wander the meadow, sit in the wildflowers, and every so
> often drift together into a ring around the plinth to pray. As they pray, the ember and
> the golden runes brighten, the air warms, and soft chimes answer each one.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

Built with **Vite 8** and **three.js 0.188**. No physics or game engine — just three.js.

## Controls

| Input | Action |
| --- | --- |
| Drag | Orbit the camera around the clearing |
| Scroll / pinch | Move closer or further away |
| Sound button | Mute / unmute the procedural soundscape |

Leave the camera alone for a few seconds and it begins to drift slowly on its own.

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
  - `wander` around the meadow, steering around the plinth, rocks and trees,
  - prayer waves every ~35–45 s: most villagers find a free slot on the ring (r ≈ 2.95–3.25),
    turn to face the idol and loop `Spellcast_Long` / `Spellcast_Raise` for 5–9 s,
  - two sitters rest in the flowers; most waves they stand up and join in, then return.
  - soft separation keeps them from stacking while walking.
- **Prayer feedback loop** — praying villagers → smoothed `prayer` level (0–1) →
  brighter ember and rune glow, stronger ember light, bloom swell, a faint golden veil in
  the grade, a higher pad filter + shimmering halo tone in the audio, and the caption
  “a prayer rises / prayers rise together / the ember answers”.
- **Audio** — 100 % procedural WebAudio (`src/audio.js`), no sound files:
  wind (filtered pink noise + slow LFOs) with gusts and leaf rustle, a slow detuned pad
  drifting through six chords, four species of synthesised songbird, and FM bell chimes in
  D major pentatonic (pitch and stereo pan follow the villager, level follows the crowd),
  all through a generated convolution reverb.
- **Post-processing** — HDR render target with 4× MSAA → UnrealBloom → ACES filmic + sRGB
  output → custom finish pass: tilted-depth-of-field blur, warm/cool split toning, soft
  S-curve, vignette, animated film grain, and a gentle prayer veil.
- **Intro & HUD** — a paper-textured title veil (“Enter the clearing”) that unlocks audio,
  then a slow fly-in across the treetops. In-scene HUD is deliberately spare: wordmark,
  controls hint, sound toggle, prayer caption.

### Not in this slice (on purpose)

Housing, economy, faith/influence resources, avatar possession, weather miracles, day/night
cycle, animals, idol evolution, saving. The idol keeps one fixed form during this test.

## Debugging & URL flags

| Flag | Effect |
| --- | --- |
| `?shot=1` | Skips the veil, intro and HUD; good for headless screenshots |
| `?hud=1` | Show the HUD in `shot` mode |
| `?az=&el=&dist=` | Initial camera orbit (azimuth, elevation, distance) |
| `?tx=&ty=&tz=` | Camera target |
| `?wave=1` | Start a prayer wave immediately (`shot` mode) |
| `?t=12` | Fast-forward the simulation by N seconds before first paint |
| `?nopost` | Bypass the post-processing chain |
| `?exp=1.1` | Tone-mapping exposure |

`window.__game` exposes the scene graph, camera rig, world, idol, villagers, soundscape,
and helpers (`advance(seconds)`, `startWave()`, `setView(az, el, dist)`, `enter()`).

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
src/villagers.js      KayKit loading, character FSM, prayer waves
src/audio.js          procedural WebAudio soundscape
src/cameraRig.js      orbit camera with damping and idle drift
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

1. **Atmosphere polish** on this slice after feedback (sky colour, grass/flower tuning,
   optional sound-level trims).
2. **Third-person avatar control**: drop a villager to ground level, follow camera,
   WASD + run + jump, interact prompt at the plinth.
3. **Weather miracles** (rain, sunbeam, storm) tied to prayer, and a minimal **Influence /
   faith** loop so praying feeds the player's power.
4. **Day/night cycle**, then **animals** (wolves, cattle, birds) and a first emergent
   settlement layer inspired by WorldBox.

## Credits & licences

See [CREDITS.md](./CREDITS.md). Everything third-party is CC0 / OFL / MIT.
