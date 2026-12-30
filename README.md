# Small Gods — *the clearing*

A cozy, painterly god-sim in the browser: **Tiny Glade's warm diorama look**, with the
seed of **WorldBox-style emergent little societies** growing inside it.

This repo currently contains the **first chapter**: one hand-built shrine in a forest
clearing with a small river behind it, one wanderer who finds it, and the small life that
grows around the god's help.

> **The Kindly Watcher** sleeps as a cold stone idol in the middle of the woods. At dusk a
> lone wanderer follows the old stepping-stone path and reaches out to it — the ember
> wakes, the night rolls back into first light, and the wanderer becomes your first
> follower, marked with a little golden halo.
>
> They are only one person in a forest: they get hungry and cold, and they have no roof.
> As their god you help them survive — fell timber so they can gather logs and raise a
> shelter, send cattle to the meadow to feed them, and shape the sky. Their devotion feeds
> **Faith**; Faith opens tiers that permanently unlock new powers; Faith produces **Faith
> Points**, which are what you spend on those powers.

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
| `W` `A` `S` `D` / arrows | Roam the focus point across the meadow (camera-relative) | Walk, relative to the camera |
| `Shift` | Roam faster | Run |
| `Space` | — | Hop |
| Left-drag | Orbit around the focus point — or **press on a follower to lift them** | Orbit the follow camera around the pilgrim |
| Drag a follower (god view) | Pick them up, carry them across the clearing, release to drop (`Esc` sets them down gently where they are) | — |
| Right-drag / middle-drag | Pan the focus point (the ground follows the cursor) | — |
| Scroll / pinch | Move closer or further away | Zoom the follow camera |
| `C` / `Home` | Glide back to the idol's home framing | — |
| `1` … `5` / the round ability buttons | Fell Timber · Send Goats · Rain · Sunbeam · Storm (spend faith points) | same |
| Sound button | Mute / unmute the procedural soundscape | same |

**Roaming the forest in god view:** the god's camera is free — it passes straight through
trees and canopies, with no collision against them. The focus point can roam up to 46 m from
the idol with `WASD`/arrows or right-drag; its height follows the terrain (hills lift the
view). Only the ground (the camera never sinks below it) and the edge of the terrain mesh
contain it. Near home, leaving the camera alone for a few seconds lets it drift slowly on
its own again; far away it leaves your framing alone.
The opening story can be skipped with `Esc`, `Space`, `Enter`, a click, or the *skip the
story* pill.

**The god's hand (`src/grab.js`):** in god view, hovering over the follower shows a `grab`
cursor and a soft golden ring on the grass under them. Press and drag and the follower is
lifted ~2 m into the air (`Jump_Idle`, swaying, halo turning, facing the camera), hovering
under the pointer and following it across the ground — the camera does *not* orbit while
you carry them. The ring moves to the drop spot: released, they fall with gravity, land
with a thud and carry on with their day. Dropping somewhere solid is refused gently: the
drop spot is pushed clear of the idol's plinth, trees, rocks, the hut and the other solid
obstacles, clamped to the clearing and the inner river bank (r ≤ 15.6), and over the water's
edge is allowed — they land with a splash, lose a little devotion (−0.03) and wade straight
out to the nearest bank. The hand only works in god view; switching to the pilgrim drops
whoever is held. Picking is in screen space (projected chest point + a radius that widens
with their on-screen size), so it is forgiving at any zoom.

## What's in this chapter

### The opening cutscene (`src/cutscene.js`)

On a normal first load, after “Enter the clearing”, a ~16 s in-engine story plays at dusk:

1. A wide dusk view of the clearing, the idol cold and dark. A lone wanderer walks up the
   stepping-stone path toward it while the camera drifts in.
2. They stop in front of the plinth and reach out. The ember ignites with a flare (light,
   bloom, a cream bloom overlay, a low swell and chimes), the night passes into dawn in a
   few seconds, and the wanderer kneels in prayer.
3. A small golden halo appears above their head — the mark of a follower — and the camera
   rises back to the god's-eye view as the HUD fades in and Faith I is announced.

`?skipintro=1` goes straight to play (first morning, follower already marked);
`?cutscene=1` forces the story (also in `shot` mode, e.g. `?shot=1&cutscene=1&t=9`).

### The first follower (`src/follower.js`)

One KayKit *Rogue_Hooded* wanderer (weapons/props stripped, warm-tinted, 1.23 m). The
rest of the Twelve are stored in `src/villagers.js` for later — they are not loaded yet.

- **The mark** — a small golden halo ring with a floating gem and soft glow hovers and turns
  over a follower's head.
- **Needs** — `hunger` rises over ~90 s; `devotion` (0–1) rises with prayer, being fed,
  receiving timber and shelter, and sheltering from rain — and falls when hungry or caught
  out in rain/storm.
- **A small life** — the follower thinks, then does: gathers felled logs (pick up, carry one
  over the right shoulder — held high and clear of the hood, arms and halo — and hand it
  over at the shelter site), fetches a ready goat and shares its milk when hungry, runs
  under the roof when it rains, sleeps inside at night, prays at the front of the idol about
  every half minute, and strolls otherwise. They break off a stroll
  at once when timber is waiting, rain starts, or they are really hungry.
- **Manners when blocked** — they follow A* routes (nav grid + dynamic pilgrim blockers) and
  only stop to re-route after ~0.5 s without making progress, pausing ~0.6 s to look at
  what is in the way first. Their nav grid covers the clearing out to r ≈ 16.8 m and treats
  the river as impassable, so they stay on the near side; if the god drops them in the
  water they wade directly out to the nearest bank and pick up a normal route from there.
- **Lifted by the god** — in god view the follower can be picked up and carried (see the
  god's hand above); while held they are skipped by the herd's avoidance, the pilgrim's
  collision and the follower's own nav, and the activity line reads “lifted by the god”.
- **Soft footing** — bushes are foliage with no hit boxes, so the follower strolls straight
  through them (and so do the pilgrim and the goats).
- Activity words (“gathering wood”, “praying”, “sheltering”, “sleeping”, …) appear on the
  HUD next to their devotion.

### Faith, Faith Points & powers (`src/faith.js`)

- **Faith** is the strength of belief in you, not a currency. It is the sum over all
  followers of `12 + 48 × devotion` — so more followers, or more devoted ones, means more
  Faith. It rises and falls with their devotion.
- **Faith tiers** unlock the first time Faith reaches their threshold and are kept forever,
  even if Faith later drops below it:

  | Tier | Name | Faith | Unlocks |
  | --- | --- | --- | --- |
  | I | First Light | 8 | Fell Timber · Send Cattle |
  | II | Kindled Flame | 22 | Rain |
  | III | Answered Prayer | 38 | Sunbeam |
  | IV | Storm-Caller | 55 | Storm |
  | V | Small God | 85 | (future — needs more followers) |

  With a single, fully devoted follower Faith tops out at 60, which reaches Tier IV.
- **Faith Points** are the spendable currency. They are produced steadily at
  `0.25 + 0.11 × Faith` points per second (about 2/s at the start, ~6.8/s at Faith 60),
  capped at 60. Spending them never reduces Faith.
- **Abilities** (buttons + keys `1`–`5`): Fell Timber 5 · Send Cattle 7 · Rain 14 ·
  Sunbeam 11 · Storm 24. Locked abilities show a padlock and a tooltip naming their tier;
  unaffordable ones dim. A cast flashes its button and a small chime plays.
- **HUD (top-left)** — the Faith card (tier name, big Faith number, progress to the next
  tier), the Faith Points bar with its live rate, the follower card (activity + devotion
  bar), the five ability buttons and the current weather. First-time tier crossings raise a
  centred banner (“Faith II · Kindled Flame — Rain unlocked”).
- **Guidance** — a soft line under the title nudges the first steps (raise a shelter → send
  cattle → watch Faith grow → try rain/sunbeam).

### What the powers do

- **Fell Timber (5)** — three logs tumble out of the canopy onto the meadow and thump into
  the grass. The follower gathers them one by one and delivers them to the shelter site.
- **Send Goats (7)** — two animated brown goat kids (`public/models/animals/brown-goat-kid.glb`,
  the Mint "Brown Goat Kid" with Idle / LookAround / Walk / Trot / Eat / Call / Jump clips)
  drop gently into the right-hand meadow (max 6; the oldest ambles off when full). They
  browse their corner of the clearing — grazing with the Eat clip, looking around, ambling
  between spots and bleating (`Call`). A goat can be milked once every ~36 s.
  Each goat carries a 0.40 m hit circle: the pilgrim cannot walk through them, they step
  around the pilgrim, the follower, log piles, other goats, rocks, the idol's plinth and
  the finished hut, and they bolt (`Trot`) when someone walks right up to them.
- **The shelter (`src/homestead.js`)** — built by the follower at a marked spot left of the
  plinth in three delivered logs: **frame** (four posts, slanted beams) → **walls** (plank
  back and sides, windbreak) → **thatch** (layered straw roof, rolled ridge, fringe,
  bedroll, doorstep, firewood). It is tall enough to stand and sleep in with room for the
  halo; the finished hut is solid for the pilgrim and the herd, and the follower always
  enters and leaves through its open front (doorway legs in their route) instead of
  walking through the walls.
- **Rain (14, 55 s)** — grey sky and fog, softer sun, cooler grade, 3 400 rain streaks
  around the camera, rain hiss and individual drops; birds hush, pollen fades. No splash
  rings on the grass any more.
- **Sunbeam (11, 35 s)** — two soft additive shafts of warm light over the idol and the
  clearing, warmer key light, exposure and bloom lift, golden foliage.
- **Storm (24, 45 s)** — darker, heavier slanted rain, stronger wind in grass, flowers and
  leaves, a low rumble bed, and lightning every 3–8 s: cloud flash, a brief shadowless
  light, a bloom pulse and thunder rolling in a moment later.
- Weather channels ease in and out and revert to clear when their time is up; they compose
  with the day/night cycle. Sunbeam warms the follower's devotion a little; rain/storm
  without a roof erodes it.

### World, day/night, avatar & audio

- **The idol** — bespoke Blender sculpt (`tools/blender/build_idol.py` → GLB) re-shaded in
  three.js: triplanar mossy PBR stone, procedural molten-ember bowl + plinth embers, pulsing
  gold rune/stele/halo inlays, warm lights and sparks. It has an `awake` level: 0.14 cold and
  dark for the cutscene, 1 normal, up to 1.6 in the awakening flare. **The idol never changes
  form.**
- **The clearing & the river** — fully procedural: sky dome (gradient, clouds, sun, stars,
  moon), PMREM environment, vertex-coloured meadow, low hills, ~60k instanced grass blades,
  wildflowers, 6 bushes (no hit boxes), stepping stones, boulders, pollen, fireflies. A
  small **river** runs through the forest behind the clearing and down its right-hand side:
  a Catmull-Rom polyline is carved into the same `groundHeight()` the whole world samples
  (a bed 0.54 m below the water line, water level drifting ±0.30 m along its length,
  sand banks and a raised levee lip), and a ribbon mesh follows the samples with a custom
  shader — deep teal-blue in the channel, paler in the shallows, flow-driven ripples and
  streaks, drifting glints, a sky sheen at grazing angles and soft foam where the current
  meets the banks. Grass, flowers, trees, rocks and bushes all keep out of the water. The
  pilgrim may wade into the shallows at the near bank (bounds r ≤ 17.6); the god camera
  simply flies over it.
- **The forest** — 29 broadleaf trees: the hand-placed trees kept clear of the river plus a
  seeded generator (`rng(9071)`) that fills the ring at r 12.3–21 m with up to 30 young
  trees, skipping the river corridor and keeping the home god-camera and cutscene
  sightlines open. Behind them a 58-tree backdrop ring closes the horizon. Every tree
  still carries its trunk hit circle for the pilgrim, the herd and the follower's routes.
- **Day/night (`src/daylight.js`)** — 480 s per day. A stop table keyed on sun elevation
  drives the sun arc (sunrise 05:54 east, sunset 18:51 west), a low moon behind the idol
  (rises 19:18, sets 05:24), sky colours, stars, light rig, fog, environment, exposure,
  foliage tint, fireflies, night grade and crickets. The game's first morning starts at
  06:21 (`DAWN_TOD`); the old golden-hour look is `?tod=16.81`.
- **The pilgrim (third-person avatar)** — a golden KayKit Knight (1.36 m). `Tab` toggles
  god view ↔ walking; `WASD` camera-relative, `Shift` run, `Space` hop, follow camera with
  drag/zoom/auto-align, grass footsteps, HUD pill and cream flash. Collides with the idol's
  height field, rocks/trees, the hut, the follower and every goat.
  **The idol's hitbox is its own sculpture**: a 3.5 cm top-down height field (158×158)
  rasterised from the idol's triangles below 2.45 m (`src/heightfield.js`). The pilgrim can
  walk up tiers 1–2, hop onto tier 3 and the top platform and stand beside the robe; the
  robe and above are walls; flying off an edge drops them with gravity; overhangs above
  head height never cast phantom air. Offering bowls are real bumps. `?hitbox=1` overlays it.
  The pilgrim collides with the follower, cows-ignored stones and the finished hut, and the
  follower routes around the pilgrim.
- **Audio** — 100 % procedural WebAudio: wind, leaf rustle, six-chord pad, songbirds,
  night crickets, rain hiss + drops, storm rumble, rolling thunder, FM pentatonic chimes,
  footsteps, goat bleats, a river babble that swells as the camera nears the water, a
  splash when someone lands in the river, a log thunk, the idol's awakening swell and the
  mode chime, all through a generated reverb.
- **Post** — HDR MSAA → UnrealBloom → ACES + sRGB → finish pass: tilt-shift blur, split
  toning, S-curve, vignette, film grain, prayer veil, night grade, rain desaturation and a
  lightning wash.
- **Intro & loading** — paper-textured title veil with progress, “Enter the clearing”.

### The river (`src/world.js`)

`world.river` exports `samples` (the dense polyline: centre, tangent, normal, half-width,
water level), `query(x, z, out)` (distance to the centre line, closest point, half-width,
water level), `isNear(x, z, pad)`, `innerEdge(x, z)` (where the near bank of the river
crosses the ray from the idol through that point) and `at(x, z)` (`{ water, wy, hw, d,
depth, bank }` of the nearest water spot). The `groundHeight()` exported by `world.js` is
the single source of truth for terrain — river bed and banks included — so the follower,
goats, pilgrim and drop resolver all stand on the real surface. The water ribbon is
unlit and driven by two scrolling value-noise layers plus the camera position; its
colour, sky sheen and glint follow the time of day through `applyLook()`.

### Not in this chapter (on purpose)

More followers, non-followers and how they join (a village near the forest stumbling on the
clearing is the idea being mulled), housing beyond the first shelter, an economy, animals
other than cattle, idol evolution, saving, and non-follower AI. Weather does not yet change
what the follower decides beyond seeking shelter. The stored 12-villager system in
`src/villagers.js` (wander ring, prayer waves, sitters) is kept for later use.

## Debugging & URL flags

| Flag | Effect |
| --- | --- |
| `?shot=1` | Skips the veil, cutscene and HUD; good for headless screenshots |
| `?hud=1` | Show the HUD in `shot` mode |
| `?skipintro=1` | Skip the opening cutscene in normal play |
| `?cutscene=1` | Force the opening cutscene (works with `shot`; `&t=9` jumps to 9 s) |
| `?tod=16.81` | Starting hour of the day (0–24; default = dawn 06.35 after the cutscene) |
| `?day=0` | Seconds per full day (default 480; `0` freezes the clock for stills) |
| `?devotion=0.6` | Starting devotion of the first follower (unlocks more tiers quickly) |
| `?points=60` | Starting Faith Points |
| `?weather=rain\|sunbeam\|storm` | Start with that weather at full strength |
| `?mode=avatar` | Start on foot (also works after “Enter the clearing”) |
| `?az=&el=&dist=`, `?tx=&ty=&tz=` | Camera orbit / target |
| `?hitbox=1` | Draw the idol's collision height field as a coloured overlay |
| `?nopost` | Bypass the post-processing chain |
| `?exp=1.1` | Base tone-mapping exposure |

`window.__game` exposes `scene, camera, renderer, world, idol, follower, avatar, cattle,
homestead, sound, rig, post, sim, daylight, faith, weather, cutscene, grab` and helpers:
`enter()`, `setMode('god' | 'avatar')`, `setView(az, el, dist)`, `rig.setFocus(x, z)`, `rig.recenter()`, `rig.focus`, `setTime(hours)`,
`advance(seconds)` (rendered step), `simulate(seconds)` (fast-forward without rendering), `cattle` (the goat herd), 
`castAbility(key)` / `castWeather(key)`, `setFaithPoints(n)`, `setDevotion(v)`,
`skipCutscene()`, `resolveDrop(x, z)` (where a lifted follower may be set down),
`mode`, `faithValue`, `faithPoints`, `render()`.

Dev helpers (need Playwright + Chromium; set `PLAYWRIGHT_MODULE` if not resolvable from
this folder): `tools/shoot.mjs` (headless screenshot at a query string; `SG_BASE`
overrides the server URL), `tools/flow.mjs`. In headless SwiftShader the frame rate is low,
so timings there are not representative of a real GPU.

## Project layout

```
index.html            markup for stage, veil, HUD (faith panel, guidance, toast), cutscene skip
src/main.js           boot, loop, cutscene wiring, faith/abilities, HUD, shot/debug flags
src/cutscene.js       the opening story: camera keys, scripted walk, dusk→dawn, idol waking
src/follower.js       the first follower: model, halo mark, needs, task AI, nav, wading, lifted/dropped states, cutscene hooks
src/faith.js          Faith from followers' devotion, tiers & permanent unlocks, Faith Points
src/homestead.js      felled logs, the shelter site and its three build stages
src/cattle.js         the goat herd: animated brown goat kids, grazing/ambling AI, hit boxes, milking cooldown
src/weather.js        rain / storm / sunbeam channels, timers and lightning
src/heightfield.js    top-down solid height field rasterised from the idol's triangles
src/nav.js            nav grid + A* + string-pulling around static solids and the pilgrim
src/daylight.js       clock → sun/moon positions, sky palette, light rig, grade, labels
src/idol.js           idol shading (stone, ember, runes, lights, sparks, awake level) + hitbox
src/world.js          sky, lights, terrain, river carve + water shader, grass, flowers, forest, bushes, rain, sunbeams, fireflies
src/avatar.js         the player's golden pilgrim: input, physics, height-field collision, soft others (skips a lifted follower)
src/grab.js           the god's hand (god view): screen-space picking, pointer capture-free drag, hover/grab cursors
src/villagers.js      the stored 12-villager cast & Anim helper (used for the follower's Anim)
src/audio.js          procedural WebAudio soundscape
src/cameraRig.js      god camera: free-flying orbit + pan (WASD/right-drag), zoom, recentre (no tree collision), yields pointer to the god's hand
src/post.js           composer: bloom, ACES output, finishing grade (night/rain/flash)
src/util.js           RNG, easing, GLSL noise/fog chunks
src/style.css         veil, HUD, powers panel, guidance, toast, cutscene skip, grab/hold cursors, responsive
public/models/        idol + villager GLBs (KayKit licence) + animals/brown-goat-kid.glb
public/textures/      Poly Haven stone maps
public/fonts/         self-hosted OFL font subsets
tools/blender/        build_idol.py — source of truth for the idol mesh
```

## Roadmap (proposed next steps)

1. ~~Third-person pilgrim, real idol hitbox~~ — done.
2. ~~Day/night cycle~~ — done.
3. ~~Weather miracles + faith loop~~ — done, reworked into Faith tiers → Faith Points.
4. ~~First follower, survival (cattle, timber, shelter), opening cutscene~~ — done.
5. **Non-followers & how they join** — a village near the forest, NPCs stumbling on the
   clearing, witnessing miracles and converting; Faith then scales with several followers
   (which also opens Tier V+). A **Wrath/Blessing** branch could sit beside weather.
6. **Weather that matters to the follower** — huddling, praying harder in a sunbeam, storms
   dimming or testing devotion; deeper shelter/firewood/cooking loops.
7. **Atmosphere & feel polish** — palette tuning per time of day and weather, faith-point
   pacing, camera framing, sound balance; then animals and a settlement layer.

## Credits & licences

See [CREDITS.md](./CREDITS.md). Everything third-party is CC0 / OFL / MIT.
