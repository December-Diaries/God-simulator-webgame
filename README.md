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
> golden knight and walk among the faithful — up the plinth's steps if you like. A full day
> passes in eight minutes: golden afternoon, sunset, stars and moonrise, then dawn.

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
| `1` `2` `3` / the three round buttons | Rain · Sunbeam · Storm (spends faith) | same |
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
  - `wander` around the meadow, routing around the idol, rocks, trees and the pilgrim,
  - prayer waves every ~35–45 s: most villagers find a free slot on a ring around the plinth
    (r ≈ 3.32–3.64), turn to face the idol and loop `Spellcast_Long` / `Spellcast_Raise`
    for 5–9 s,
  - two sitters rest in the flowers; most waves they stand up and join in, then return.
  - soft separation keeps them from stacking while walking.
  - **facing & steering:** the KayKit rigs face +Z, so heading is `atan2(dx, dz)`. Walkers
    always face the direction they are actually moving and turn at ~11 rad/s; each walker's
    foot cadence is scaled to real ground speed. Keep-out circles for the idol come from its
    real footprint (2.52 m + body radius).
  - **pathfinding (`src/nav.js`):** a 0.42 m nav grid covers the working meadow with the
    static solids baked in. Every errand runs A* (8-connected, no corner cutting) with the
    pilgrim's circle blocked and a light cost ring around it, then string-pulls the result
    into a few waypoints. Flat stepping stones and the two rest spots are walkable.
  - **manners when blocked:** walkers do *not* re-route just because the pilgrim is nearby.
    They keep their route; local steering bends slightly around a moving pilgrim as they
    pass. Only if they stop getting closer to their next waypoint (no ≥ 4 cm gain for 0.5 s,
    or a dead stop) do they pause, face what is in the way and stand for ~0.7 s — then, and
    only then, they ask for a new route (A* with the pilgrim blocked, choosing the nearest
    free spot when the pilgrim is standing on the errand itself). A last-resort give-up after
    4 s of zero progress remains.
- **The pilgrim (third-person avatar)** — one more KayKit Knight, 1.36 m, warm-gold tint,
  weapons stripped, standing beside the outer end of the stepping-stone path:
  - `Tab` (or the bottom pill) possesses the pilgrim and back; the god camera's orbit pose is
    kept exactly, and the follow camera eases in behind the pilgrim.
  - camera-relative movement at 1.7 m/s walk and 4.0 m/s run, with `Walking_A` / `Running_A`
    loops speed-matched, smooth turning and a 0.6 s hop (`Jump_Full_Short`, ~0.76 m apex).
  - follow camera: drag to orbit, scroll/pinch to zoom (2.8–8.5 m), clamped above the terrain,
    gently re-centres behind you after 1.4 s of no camera input while walking forward.
  - **the idol's hitbox is its actual sculpture** (`src/heightfield.js`): at load, the idol's
    triangles below 2.45 m are rasterised into a 3.5 cm top-down height field (one pass,
    ~20 ms), so stone only stops you where stone really is. The plinth tiers (0.24 → 0.46 →
    0.78 → 0.885 m) are climbable steps (step-up 0.28 m; tier 2→3 needs a hop), you can hop
    from the grass onto the third tier and stand on the top platform beside the robe, walk
    off an edge and you fall. Everything taller than 0.95 m (robe, sleeves, bowl, halo) is a
    wall for the walker, never a perch. Overhangs above 2.45 m (sleeves from 2.6 m, halo from
    3.2 m) are left out of the field so they never cast phantom columns of air. Offering
    bowls on the first tier are real knee-high bumps. `?hitbox=1` overlays the field.
  - collisions: trees, bushes, boulders and villagers are round keep-out circles for the
    pilgrim; the meadow edge (r ≈ 15.5 m) is the boundary. You can walk over the stepping
    stones.
  - soft grass footfalls (band-passed noise + a low thump) synced to distance travelled and
    louder/faster when running; a landing thump after a hop.
  - the pilgrim is present in god view too, standing on the path beside the stones.
- **Prayer feedback loop** — praying villagers → smoothed `prayer` level (0–1) →
  brighter ember and rune glow, stronger ember light, bloom swell, a faint golden veil in
  the grade, a higher pad filter + shimmering halo tone in the audio, and the caption
  “a prayer rises / prayers rise together / the ember answers”.
- **Audio** — 100 % procedural WebAudio (`src/audio.js`), no sound files:
  wind (filtered pink noise + slow LFOs) with gusts and leaf rustle, a slow detuned pad
  drifting through six chords, four species of synthesised songbird, FM bell chimes in
  D major pentatonic (pitch and stereo pan follow the villager, level follows the crowd),
  footsteps (a short band-passed noise puff plus a soft sine thud), the mode-switch chime,
  night crickets, and a weather bed (rain hiss + resonant drops, storm rumble, rolling
  thunder with a crack), all through a generated convolution reverb.
- **Day & night cycle** (`src/daylight.js`) — one day lasts 480 s; the clock starts at 16.81 h,
  which puts the sun exactly where the old static golden-hour light was, so the opening look
  is unchanged. Everything is interpolated from a stop table keyed by the sun's elevation:
  - sun path from sunrise 05:54 (east, +x) through noon to sunset 18:51 (west, −x); the key
    light switches to a low moon (rises 19:18, sets 05:24) that arcs across the sky behind
    the idol — visible above the halo in the evening.
  - sky dome: per-stop zenith/mid/horizon/sun/cloud colours, procedural stars and a faint
    milky band that fade in after dusk, twinkling; a moon disc with a soft halo.
  - light rig: sun/moon colour + intensity (with 2048² PCF shadows), hemisphere, cool fill,
    warm bounce, PMREM environment intensity and tone-mapping exposure per stop; fog colour
    and density follow.
  - unlit foliage (grass, flowers, leaves, pollen) takes a time-of-day tint; pollen fades at
    night while 72 additive **fireflies** blink on low over the meadow; the idol's ember,
    runes, point lights and sparks gain 20–50 % at night so the shrine becomes the light
    source.
  - the finish pass adds a cool night grade, deeper/cooler vignette and a little extra bloom;
    the pad filter darkens and **crickets** join the soundscape (birds mostly sleep).
  - the HUD subtitle shows the hour's mood: *golden hour · sunset · dusk · moonlit · deep
    night · first light · morning · high sun · afternoon*.
- **Faith & weather miracles** (`src/weather.js`) — the first resource loop:
  - **Faith** (0–100, starts at 20): every praying villager adds 0.85 faith per second, so
    one full prayer wave (≈8 praying for ≈7 s) is worth about 40. The HUD's top-left meter
    fills smoothly; spending flashes it, trying to cast while short shakes it.
  - **Three miracles**, cast from the round buttons or keys `1` `2` `3` (works in both views):
    - **Rain** — 20 faith, 55 s. Sky and fog wash grey, the sun softens to ~30 %, foliage
      cools, 3 400 rain streaks fall around the camera, ripples ring the meadow grass, the
      finish pass loses a little colour, and a rain hiss with individual drops joins the mix
      (birds hush, pollen fades).
    - **Sunbeam** — 18 faith, 35 s. Two soft additive shafts of warm light fall across the
      idol and the clearing from the key light's direction; exposure, bloom and the key light
      warm up, the sky clears a little, foliage turns golden.
    - **Storm** — 40 faith, 45 s. Darker than rain with heavier, slanted streaks, stronger
      wind sway in the grass, flowers and leaves, a low rumble bed, and lightning every
      3–8 s: a brief sky + shadowless flash light + bloom pulse with thunder rolling in a
      moment later.
  - Weather channels ease in and out (never snap); when a miracle's time is up the sky
    drifts back to clear by itself. Casting another miracle switches (same cost rules).
  - Weather composes with the clock: night rain stays dark, a sunbeam at night is a golden
    pillar, a storm at night lights up the clouds. Villagers keep their routine through any
    weather.
- **Post-processing** — HDR render target with 4× MSAA → UnrealBloom → ACES filmic + sRGB
  output → custom finish pass: tilted-depth-of-field blur, warm/cool split toning, soft
  S-curve, vignette, animated film grain, a gentle prayer veil, a night grade, a rain
  desaturation and a lightning wash.
- **Intro & HUD** — a paper-textured title veil (“Enter the clearing”) that unlocks audio,
  then a slow fly-in across the treetops. In-scene HUD is deliberately spare: wordmark with
  time of day, faith meter + three weather buttons + weather state (top-left), mode pill,
  controls hint, sound toggle, prayer caption.

### Not in this slice (on purpose)

Housing, economy, animals, idol evolution, saving, weather that changes what villagers do
(they pray right through rain and storm), and any deeper interaction between the pilgrim
and the villagers beyond collision and pathfinding (no prayers addressed to *you* yet, no
dialogue). The idol keeps one fixed form during this test.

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
| `?tod=23` | Starting hour of the day (0–24; default 16.81 = golden hour) |
| `?day=0` | Seconds per full day (default 480; `0` freezes the clock for stills) |
| `?hitbox=1` | Draw the idol's collision height field as a coloured overlay |
| `?weather=rain\|sunbeam\|storm` | Start with that weather at full strength (good for stills) |
| `?faith=80` | Starting faith (default 20) |
| `?nopost` | Bypass the post-processing chain |
| `?exp=1.1` | Base tone-mapping exposure (the clock multiplies its own exposure on top) |

`window.__game` exposes the scene graph, camera rig, world, idol, villagers, avatar,
soundscape, daylight sample, and helpers (`advance(seconds)` for a rendered step,
`simulate(seconds)` to fast-forward without rendering, `startWave()`, `setView(az, el, dist)`,
`setMode('god' | 'avatar')`, `setTime(hours)`, `mode`, `enter()`, `faith`, `setFaith(n)`,
`castWeather('rain' | 'sunbeam' | 'storm')`, `faithWx` (its `state` holds faith, weather,
timeLeft and the eased rain/storm/beam/flash channels)). `idol.collision` is the height
field (`heightAt(x, z)`); `avatar.setCam(az, el, dist)` and `avatar.place(x, z, yaw)` are
handy for scripted screenshots.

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
src/idol.js           idol GLB shading: stone, ember, runes, lights, sparks, hitbox build
src/heightfield.js    top-down solid height field rasterised from the idol's triangles
src/villagers.js      KayKit loading, character FSM, steering, path following, prayer waves
src/nav.js            nav grid + A* + string-pulling around static solids and the pilgrim
src/avatar.js         the player's pilgrim: input, physics, height-field collision, follow camera
src/daylight.js       clock → sun/moon positions, sky palette, light rig, grade, labels
src/weather.js        faith store + weather miracles: costs, timers, eased channels, lightning
src/audio.js          procedural WebAudio soundscape (wind, pad, birds, crickets, rain, thunder, chimes, footsteps)
src/cameraRig.js      orbit camera with damping and idle drift (has an `enabled` toggle)
src/post.js           composer: bloom, ACES output, finishing grade (prayer veil, night grade)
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
   running, hopping, real-sculpture collision and climbable plinth, in
   [src/avatar.js](./src/avatar.js).
2. ~~**Day/night cycle**~~ — done: [src/daylight.js](./src/daylight.js), stars, moon,
   fireflies, night grade and crickets.
3. ~~**Weather miracles + faith loop**~~ — done: [src/weather.js](./src/weather.js), rain,
   sunbeam, storm/lightning, faith meter and hotkeys.
4. **Atmosphere & feel polish** after feedback (palette tuning per time of day and weather,
   faith pacing and miracle costs, follow-camera framing, optional sound-level trims).
5. **Weather that matters to the villagers** — e.g. seeking shelter in rain, huddling at
   night, praying harder in a sunbeam — and a *meaningful* plinth interaction (the pilgrim
   kneeling/offering, villagers acknowledging the player). A **Wrath / Blessing** branch of
   powers (drought, windfall, curse) could sit beside weather.
6. **Animals** (wolves, cattle, birds) and a first emergent settlement layer inspired by
   WorldBox.

## Credits & licences

See [CREDITS.md](./CREDITS.md). Everything third-party is CC0 / OFL / MIT.
