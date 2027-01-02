# Small Gods — *the clearing*

A cozy, painterly god-sim in the browser: **Tiny Glade's warm diorama look**, with the
seed of **WorldBox-style emergent little societies** growing inside it.

This repo currently contains the **first chapter** and its village: one hand-built shrine
in a forest clearing with a small river behind it, one wanderer who becomes your first
follower, and — a short walk west — five cottages of villagers who think your follower is a
fanatic until miracles, kindness and sermons win them over.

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

## Live version (GitHub Pages)

Pushing to `master` runs **Build and publish to gh-pages** (`.github/workflows/deploy-pages.yml`):
it installs dependencies, builds `dist/` (`vite.config.js` uses `base: './'`, so the bundle
works from the project sub-path) and force-pushes `dist/` plus `.nojekyll` to the `gh-pages`
branch. GitHub Pages is set to *Deploy from a branch → `gh-pages` → `/(root)`*, so its
built-in **pages build and deployment** publishes that branch. The live site is
**https://december-diaries.github.io/God-simulator-webgame/**.

Saves are stored in each visitor's own browser (`localStorage`, key `smallgods.save.v1`) —
there is no server; see *Saves, keepers and static hosting* above.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

Built with **Vite 8** and **three.js 0.188**. No physics or game engine — just three.js.

A full day takes 8 minutes; the first morning starts at 06:21. Everything is procedural
except the KayKit character rigs, the Mint animals (goat, chicken, cow, the golden
retriever dog, bengal cat and farm duck — see [CREDITS.md](./CREDITS.md)) and the Poly
Haven stone textures.

### Saves, keepers and static hosting (`src/save.js`)

The title screen is a picker for **three save slots**. Each slot holds one **named keeper**
— the slot's name *is* the player identity; you type it when you begin and can rename it
any time by editing the name on the card. Empty slots show *Name your keeper…* and a
**Begin** button; filled slots show the keeper's name, a summary (*Day 3 · 2 followers ·
Faith 96*), when it was last saved, and **Load** / **New** / **Delete** (delete and
overwrite ask first). A new keeper sees the opening story; a loaded keeper goes straight
back into the valley at the moment it was saved.

**Where saves live.** In the visitor's browser profile — `localStorage` under the key
`smallgods.save.v1` (`{ version: 1, active, slots: [slot, slot, slot] }`). This is forced by
the hosting: GitHub Pages is static hosting with no server or database, so the page cannot
write to the repo or to GitHub. Storing in the browser means:

- Saves are per **browser profile and device**; they survive closing the tab, rebooting and
  redeploying the site, but do not follow the visitor to another browser or phone.
- On GitHub Pages the storage belongs to the origin `https://<account>.github.io`, which
  *all* project pages under that account share — our `smallgods.save.v1` key is namespaced
  so it cannot collide with other projects, but "Clear site data" clears everything there.
- Saves made on `http://localhost:5173` during development are a different origin and will
  not appear on the deployed site (and vice versa).
- Private/incognito windows lose them when closed; clearing browsing data wipes them.
- A whole valley is only a few KB of JSON; the browser quota (~5 MB per origin) is never a
  concern. If storage is blocked, the title screen says so and the game still runs unsaved.

**When it saves.** Autosave writes the active slot every 30 s of real time and whenever the
page is hidden or closed (`visibilitychange`, `pagehide`, `beforeunload`). The **save chip**
at the top-right of the HUD saves on demand (it reads *Save* → *Saved* / *Autosaved*).
Nothing is written before a keeper is begun or loaded, during the opening story, or in
`?shot=1` mode.

**What is saved** (`state`, version 1): elapsed time and hour of day; current weather and
its time left; Faith (peak, permanently unlocked tiers, Faith Points); Mira (position,
devotion, hunger, follower or not); the homestead (logs delivered, shelter built); the
animals (kind, position, produce timers, owner, home range, whether their shed stands —
including the Dog / Cat / Duck pets); each villager (position, trust, whether their heart is
revealed, current desire, desire cooldown, path counts & follower trait, follower or not,
devotion, hunger, firewood need/timers, prayer timers, coins, eggs/milk/meals + dish held,
bonds); each cottage's firewood
pile; built sheds & coops; wood-loan ledger, the shop till/full stock/abandoned state;
the pilgrim's purse and satchel; ability cooldowns; logs lying on the grass; cut & damaged
trees, the woodcutter's axe, each fisherman's daily catch and every villager's daily work
& meal state.
**What is not:** where the camera was looking, who was selected in the inspector,
half-finished errands, loose logs on the grass, or anything mid-air — villagers are placed
back on their doorsteps if they were asleep inside, loose logs are cleared, and the
pilgrim — with their position, facing and follow-camera framing — waits in the valley as a
stone statue in god view (or at the foot of the path in older saves).

Later, saving can be extended with JSON export/import (download / upload a save file to
move between devices) or a cloud backend without changing the slot model.

## Controls

| Input | God's-eye view | On foot (the pilgrim) |
| --- | --- | --- |
| `Tab` / mode pill | Wake the pilgrim **where they stand**: the camera returns to the **pilgrim follow-camera framing** it last had and the stone statue turns back to flesh (height sweep, spin, golden ring). The god camera returns to its own remembered location on the next switch | Turn back to stone **in place** (the pilgrim stays in the valley as a grey statue; no despawn, no flight). The follow camera **holds on the pilgrim for the 0.7 s turn-to-stone animation**, then the view cuts to the **god-view location** it was last at |
| `P` / pause button (top-right) | Pause / resume the valley — the pause screen also has **Resume**, **Save now** and **Return to menu** (`Esc` resumes) | same |
| Locate (`F`, card / inspector crosshair) | Fly the god's eye to the follower / favourite / selected agent — the camera then **follows them** as they move until you press `WASD`/arrows or **left-drag** to pan the view (right-drag orbit and scroll/pinch zoom keep following) | — |
| `W` `A` `S` `D` / arrows | Roam the focus point across the meadow (camera-relative) | Walk, relative to the camera |
| `Shift` | Roam faster | Run |
| `Space` | — | Hop — clears low boulders and the campfire's **log benches** (a log's / stone's hit box is only as tall as the object itself, never more) |
| `1` (avatar) | — | **Draw / sheathe the sword** (the sword unlocks at Tier VI with Wild Animals; the pilgrim starts bare-handed on every spawn). In god view `1`–`4` remain the ability hotkeys |
| Left-click (avatar, sword drawn) | — | **Sword swing**: alternates the two horizontal 1H slashes (`Slice_Diagonal` / `Slice_Horizontal`; the vertical `Chop` was dropped for readability in third person), hitting **every creature** in a ~120° arc, ~2.35 m in front — wild animals, livestock/pets, villagers and Mira. 0.45 s swing, 0.55 s between swings, 20 damage. **You keep walking / sprinting at full speed while swinging**, and a left-click **also works while the right mouse button is held** to orbit the camera. With bare hands left-click only hints to press `1`. Before Tier VI the sword is hidden and a hint explains the unlock |
| `Q` (avatar) | — | Toggle **shift-lock** (Roblox style): the cursor is **trapped in the middle of the screen** (Pointer Lock, a small dull-black X reticle marks the centre), and plain **mouse movement turns the camera and the pilgrim together** — just move the mouse left/right to rotate the view. The camera stays behind the pilgrim, `A`/`D` strafe, `W`/`S` walk forward/back, and `Q` or `Esc` releases the cursor and exits shift-lock (`Shift` remains sprint) |
| Left-drag | Pan the focus point (ground follows the cursor) — or **press on a follower to lift them** / click the meadow to place spawns | — (left-drag no longer turns the camera on foot) |
| Click any villager / creature | Open the inspector: villagers show mood and — once their heart is open — trust/faith, desires, purse & keeps. Followers get *Nudge to preach* (4 Faith Points); a revealed stranger with a steal desire gets *Nudge to steal* (6 Faith Points). Animals open the creature card (Doing verb, star, Affection for pets). Clicking a pet or villager then dragging lifts them | — |
| Drag any villager or pet (god view) | Pick them up — followers, strangers, shopkeepers and pets (dog, cat, duck) — carry them anywhere in the valley, release to drop (`Esc` sets them down gently). **While carrying, right-drag still rotates the camera** around them (releasing right keeps holding; only releasing left drops them). Livestock are inspect-only | — |
| `E` while carrying a follower / revealed thief | Nudge them once set down (costs Faith Points): a follower preaches (devotion ≥ 50%, a non-believer in earshot, 4 FP); a thief slips off to steal (till not empty, 6 FP) | — |
| `E` on foot | — | Greet the nearest villager or animal: they **stop what they are doing, turn to you and play a visible reaction** (villagers / Mira cheer and wave; animals turn and call) — or pet the nearest animal |
| ‹ › on the follower card | Switch between followers and open their inspector | — |
| Locate button / `F` | Glide the god camera to the current follower | — |
| While placing Spawn Resources / Animals | Move the pointer over the ground, **left-click** to drop; **right-drag still orbits** (middle-drag pans) the camera while placing; `Esc` (or picking another ability) cancels | — |
| `Esc` | Cancel a carry, or close the inspector | — |
| Right-drag (middle-drag also pans) | Orbit around the focus point | Orbit the follow camera around the pilgrim |
| Scroll / pinch | Move closer or further away | Zoom the follow camera |
| `C` / `Home` | Glide back to the idol's home framing | — |
| `1` … `4` / the round ability buttons | Spawn Resources · Spawn Animals · Weather (the chosen sky: Rain / Sunbeam / Storm, switched with the small arrow) · **Wild Animals** (Gray Wolf / Black / Brown / Grizzly / Cave Bear, unlocked at Tier VI, switched with the small arrow) — spend faith points | `1` toggles the sword; `2`–`4` do nothing on foot |
| Mode pill / `Tab` when the pilgrim has fallen | — | **Summons the pilgrim vertically beneath the god camera's current coordinates** — 30 Faith Points at once, or **free after one game day (480 s of unpaused play)**; while waiting short of points the pill shows a countdown and clicking flashes it |
| Sound button | Mute / unmute the background music | same |
| Save chip (top-right) | Save now into the active slot (autosave runs every 30 s too) | same |

**Roaming the valley in god view:** the god's camera is free — it passes straight through
trees and canopies, with no collision against them. The focus point can roam up to 78 m from
the idol with `WASD`/arrows or right-drag (the village is ~57 m west-south-west of the
clearing, down a long forest trail); its height follows the terrain (hills lift the view).
Only the ground (the camera never sinks below it) and the edge of the terrain mesh (r 104)
contain it; zoom reaches 34 m. Near home, leaving the camera alone for a few seconds lets it
drift slowly on its own again; far away it leaves your framing alone.
The opening story can be skipped with `Esc`, `Space`, `Enter`, a click, or the *skip the
story* pill.

**The god's hand (`src/grab.js`):** in god view, hovering over any villager (Mira, a
converted follower, a stranger or a shopkeeper) shows a `grab` cursor and a soft golden ring
on the grass under them.
The hover is re-checked every frame against the pointer's last position: while the
pointer stays put, the ring follows a walking follower only as long as they remain
inside the screen-space reach around the cursor — pointer on their chest lets them
wander about a body's width away, pointer near the edge of the reach lets them take only
a step before the ring vanishes and the `grab` cursor drops (they can't be picked up from
there until the pointer finds them again). Pressing and dragging lifts them ~2 m into the
air (`Jump_Idle`, swaying, halo turning, facing the camera); they hover under the
pointer and follow it across the ground — the camera does *not* orbit while you carry
them. A press that moves less than 4 px is a **click** instead, and opens their
inspector. The ring moves to the drop spot: released, they fall with gravity, land and
carry on with their day. Dropping
somewhere solid is refused gently: the drop spot is pushed clear of the idol's plinth,
trees, rocks, cottages, the hut and the other solid obstacles and clamped to r ≤ 72 (the
whole walkable valley, including the far village). Over water is allowed — they land with a
splash, lose a little devotion (−0.03) and wade straight out to the nearest bank.
While carrying, a small pill appears above the hint bar when the follower could preach to
someone standing nearby (`E · nudge to preach here`) — or when a revealed would-be thief
has a clear run at the till (`E · nudge to steal here`); press `E` and it changes to *will
preach / go stealing when set down*, and the deed begins as soon as they land. The hand only works in
god view; switching to the pilgrim drops whoever is held and closes the inspector. Picking
is in screen space (projected chest point + a radius that widens with their on-screen
size), so it is forgiving at any zoom.

**Mouse buttons in god view:** **left-drag pans** the focus point across the valley (the ground
follows the cursor) and **right-drag orbits** the camera around it (middle-drag also pans);
both were the other way round before. Pressing on a follower still lifts them instead of
panning, and while placing Spawn Resources/Animals a left-click drops them at the cursor.

**Notices (bottom-right, important only):** nothing is shown in the middle of the screen.
A reserved notice board sits **bottom-right** above the bottom bar (and slides left of the
follower inspector whenever the inspector is open, so the cards never overlap): the
current soft nudge in italics, and beneath it up to three
milestone cards that fade on their own (~5 s) — **Faith tier unlocks**, **a villager
joining the faith**, and **a newcomer arriving to rent a new cottage**. The inspector is
capped in height and scrolls internally so it never runs into the bottom bar. Everything
else (hearts stirring, scoffs, shop sales, loans, shared meals, shop hours, animals claimed,
sheds built, cottage plans) is left out of the screen and lives only in the world itself,
the toasts' absence being the point: the walk and the inspector tell you the rest.

**Recent events (right-hand feed + expandable chronicle):** a compact **Recent events** card
sits on the right under the pause/save buttons (it slides left of the follower inspector
when that opens). It shows the **five newest** entries — a villager joining the faith, a
theft or a thief caught, a banishment, a death, a newcomer/settler moving in, and shop news
(keeper succession, abandonment, looters) — each with a category icon (faith, crime, death,
village, shop) and the in-game day/time. **Show more events** opens a large centred reading
box listing the full scrollable chronicle (newest first, up to 200 entries); close it with
the ✕, the Close button, `Esc` or a click on the dimmed backdrop. While it is open the
game's hotkeys wait so keystrokes don't leak into the valley. The feed is saved and
restored with the valley. A small **`›` chevron** in the card's header collapses the whole
feed to just a glassy **`‹` button** (its direction flips); click that button to bring the
card back. The collapsed/expanded choice is remembered in this browser.

**Cooldowns on the ability buttons:** while an ability is resting its button turns dark,
its seconds count down in bright cream (e.g. `12s`) and an amber fill rises from the bottom
until it is ready; a line under the ability row spells it out — *Resting · Resources 12s ·
Animals 4s* — and the tooltip says "resting, ready in Ns". The timer stays visible from the
first second until the button can be used again.

**Weather tab:** Rain, Sunbeam and Storm are **one Weather button** (the third round
button, key `3`). It shows the icon and Faith Point cost of the currently chosen sky; the
small arrow at its bottom-left opens a short dropdown (Rain 14 · Sunbeam 11 · Storm 24,
with each sky's rest time and lock tier). Picking a sky from the dropdown casts it at
once; pressing the button casts the chosen sky; the button shows that sky's cooldown
sweep and turns "active" while that weather is in the valley. Skies still unlock at their
own Faith tiers (Rain II, Sunbeam III, Storm IV) and each keeps its own cooldown.

**Spawn Animals dropdown & cost icon:** the Spawn Animals button carries two small badges:
the bottom-right **cost badge** shows the **Faith Points needed for whichever animal is
currently selected** (14 goat / 12 dog / 10 cat / 8 duck / 10 chicken / 20 cow — updating
live as you switch), and the bottom-left chevron opens a compact dropdown (Goat / Dog /
Cat / Duck / Chicken / Cow, each with its **animal-face icon** (the same line-art face as
the button, dog face, cat face, cow face…), cost, produce/role, shelter needed and lock
tier). The
dropdown is kept **short and scrollable** — at most `min(26vh, 172px)` tall (less on short
screens), so about three or four entries show at once with the rest a scroll away; it never
reaches down over the bottom bar or the guidance text. **Picking an animal from the
dropdown also counts as pressing the Spawn Animals button**: placement starts straight away
for that animal (one click fewer) — or, if you cannot afford it / it is resting, the same
deny shake and a message like *Spawn Animals: Dog needs 12 Faith Points — you have 2*
explain why. The chosen animal becomes the button's icon, the cost badge follows it, and
the choice is saved with the valley (`state.animal`). When the selected animal is
unaffordable (or cooling down) the **chevron also goes faint** along with the button —
but it **stays clickable**, so you can still open the list and browse/switch creatures.

**The inspector (any villager):** click anyone to open the card on the right (a pale ring
marks them on the grass; the top-left card mirrors followers). It shows their **mood** (a
word + a line) and, once their heart is open:
- **followers** — *Faith* (devotion % + how much Faith they add), their trait, purse/goods &
  keeps, their current whim/needs and **Nudge to preach** (4 Faith Points; the note names
  the listener and whether they have heard enough lately). Devotion is earned only
  organically — there is no button to buy it with Faith Points;
- **revealed strangers** — **Trust** (`NN / 100`, bar fills to 100), their current **desire**
  with reward and substitute note, urgent needs, purse/goods/keeps and — when the desire is
  a theft — **Nudge to steal** (6 Faith Points; allowed while the till holds coins; the note
  says whether Orrin or Mara is watching the stall and that the thief would be caught, and
  the button disappears once the attempt is made until a new theft wish rolls);
- **unrevealed strangers** — Trust shows `—` and a locked **Desires** block: *Read their
  heart · 8 Faith Points* spends Faith Points to open their card permanently (button
  disabled while you cannot afford it). Their wishes and purse stay hidden until then.

**Pause & return to menu.** While playing, the small round **pause** button beside the Save chip
(top-right) — or the `P` key — freezes the whole valley: no simulation, no input, no
autosave, while a **Paused** card shows the keeper and slot. The card is **translucent
frosted glass in black & white** (dark, slightly transparent panes with a blur over the
live valley, white text and glass buttons — no solid black box). From there: **Resume**
(`P` or `Esc` also resumes), **Save now** (writes the slot and says *Saved ✓*), or
**Return to menu** — which **saves first**, then reloads into the title / keeper picker so
another slot can be loaded or a new journey begun; nothing is lost. (In `?shot=1` still
mode there is no reload; the title overlay simply returns in place.)

**Carry & rotate.** While holding a villager or pet in the god's hand, a **right-mouse drag** orbits the camera as usual (the held figure keeps hovering under the pointer, the carry is not interrupted when the right button is released; only the left button's release drops them). A plain right-drag without carrying still orbits, and left-drag still pans.

**Camera follow on Locate.** Pressing **Locate** (the crosshair on the follower/favourites
card or the inspector, or `F`) selects that follower / favourite / selected villager or pet
and locks the god-view camera's focus onto them in real time — it keeps tracking them as
they walk, even across the valley. **Only panning takes the camera back**: any
`WASD`/arrow key press, or a **left-mouse / touch drag** that pans the view. **Right-mouse
drag (orbit) and zooming (wheel or pinch) do not break the follow** — you can rotate around
the followed character or zoom in on them while they keep walking. The follow also ends
when the followed agent becomes invalid (goes indoors to sleep, a pet slips into its
shelter or leaves, the opening story starts) or on `C`/`Home` recenter. A plain left click
without dragging does not break it either.

**The creature card (any animal):** click a goat, chicken, cow, dog, cat or duck in the
world to open a slim inspector card for it. It shows the nameplate name (*Nessa's cat*,
*stray duck*), kind/breed, a **Doing** line that is always a verb phrase describing the
animal's current action (*trotting around*, *sniffing the grass*, *purring softly*,
*dabbling in the grass*, *grazing*, *calling out*, *sleeping in the shelter*,
*suspended in the god's hand* …), a short note (lives with / milk ready / no shelter yet)
and the same **star** button for favourites. Pets (dog, cat, duck) also show their
**Affection NN/100** and home status (see *Pets at home*). Pets can also be **lifted and
carried** in god view: drag them like a villager, drop them anywhere, and they settle there
(dropped in the river they hop to the bank). Livestock cannot be lifted — only inspected
and starred.

Clicking the meadow closes the card; `Esc` does too.

## What's in this chapter

### The opening cutscene (`src/cutscene.js`)

On a normal first load, after choosing your keeper in an empty slot (**Begin**), a ~17 s
in-engine story plays at dusk (loading a saved keeper skips it). It is cut as a little
sequence of hard-cut shots (glides within each shot):

1. **0.0–2.6 s — wide dusk establishing shot** of the clearing, the idol cold and dark; a
   lone wanderer (far from any village) walks up the stepping-stone path toward it.
2. **2.6–5.5 s — close-up tracking shot of the first follower**: the camera rides beside
   Mira as she walks up the path toward the plinth.
3. **5.5–7.4 s — close two-shot of the follower and the idol**: Mira arrives in front of
   the plinth and reaches out; she and the idol share the frame.
4. **7.4–9.0 s — close-up of the idol** as the ember ignites (at 8.4 s) with a flare (light,
   bloom, a cream bloom overlay), the night passes into dawn in a few seconds.
5. **9.0–12.6 s — dawn two-shot** of the new follower (a small golden halo appearing at
   9.15 s) and the idol in first light, pulling back.
6. **12.6–17.2 s — glide back to the god's-eye view** as the HUD fades in and Faith I is
   announced.

`?skipintro=1` skips the story when a new keeper begins (first morning, follower already
marked); `?cutscene=1` forces the story (also in `shot` mode, e.g. `?shot=1&cutscene=1&t=9`).

### The first follower (`src/follower.js`)

One KayKit *Rogue_Hooded* wanderer — **Mira**, *the first follower* (weapons/props
stripped, warm-tinted, 1.23 m, green hood). The rest of the old Twelve are stored in
`src/villagers.js` for later — they are not loaded; the village uses its own cast (below).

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
- **Preaching** — with devotion ≥ 50% a follower can be nudged to preach (by the inspector
  button, or by pressing `E` while carrying them and dropping them within earshot of
  someone). They walk to within ~3 m of the nearest non-believer within 12–13 m and give an
  8 s sermon (`Spellcast_Long`, three pulses at 2.4 / 4.8 / 7.2 s); listeners stop and turn
  to listen (*listening to Mira*). Mira also decides to preach on her own every minute or
  two when someone nearby does not yet believe — and, if no one is near and the weather is
  fair, she makes the ~30 s walk west to the village to preach there.
- **Companions** — followers (and Mira) can take in pets
  dropped near them — *Mira's dog* wanders her yard — and Mira gains +5% devotion when a pet
  chooses her. Converted followers additionally get wholesome whims of their own (below).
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

  | Tier | Name | Faith | Unlocks | Planned (on the horizon, not built yet) |
  | --- | --- | --- | --- | --- |
  | I | First Light | 8 | Spawn Resources · Spawn Animals (Goat, Dog, Cat, Duck) | — |
  | II | Kindled Flame | 22 | Weather — Rain | — |
  | III | Answered Prayer | 38 | Weather — Sunbeam · Chicken | — |
  | IV | Storm-Caller | 55 | Weather — Storm | — |
  | V | Small God | 85 | Cow | — |
  | VI | Kindled Village | 125 | **Wild Animals** — Gray Wolf (18), Black Bear (26), Brown Bear (30), Grizzly Bear (34), Cave Bear (40) | — |
  | VII | Wondrous | 175 | (milestone) | **Spells** — Love Potion · Berserker (cast on living things) |
  | VIII | Blessed Vale | 235 | (milestone) | **Extinct Creatures** — T. rex · Triceratops · Stegosaurus (a very high tier) |
  | IX | Living Legend | 300 | (milestone) | **Spell** — Zombie (turns a living thing undead) |

  With a single, fully devoted follower Faith tops out at 60 (Tier IV); a whole village of
  six followers can carry Faith to ~360 and Tier IX. **Click the Faith card** (top-left) to
  open **The Path of Faith** panel: every tier in order with its Faith threshold, what it
  unlocks (marked *Unlocked* / *Faith N*), the current tier highlighted with how much Faith
  is still needed for the next one, and the **planned** future unlocks above (dashed
  "Planned" pills, with their own colours for wild animals, spells and extinct creatures).
  `Esc` or the × closes it; it also closes when you click the meadow, open the pause menu
  or open a picker. Wild animals are implemented (Tier VI). Spells and extinct creatures
  are **not implemented yet** — the panel shows that part of the road ahead only
  (`planned` entries in `src/faith.js`).
- **Faith Points** are the spendable currency — and deliberately scarce, so each point
  counts. Every new journey **starts with 40 Faith Points** (`START_POINTS`; `?points=`
  overrides it for tests). They are produced **passively and continuously** at
  `0.035 + 0.0025 × F` points per second — this is not prayer: any Faith above zero simply
  ticks points up while the world runs, whether or not you do anything. `F`
  is Faith up to 60 and then grows logarithmically (`60 + 18 × log2(Faith / 60)`): about
  **0.07/s** with Mira at the start, ~0.15/s with one devoted follower and ~0.29/s at
  Faith 320. (History: the original `0.25 + 0.11×F` was cut to `0.06 + 0.008×F` and then
  to this.) **There is no hard 60-point cap**: capacity is `60 + 20 × Faith tiers reached`
  (60 at the start, 80 after Tier I, … 240 at Tier IX) so there is room to save up as
  more things get costlier. Spending points never reduces Faith; a follower's fulfilled
  whim returns a small **+2 Faith Points** bonus. Followers praying (by their door or on a
  pilgrimage) does not itself pay points — it nudges their devotion a little, which nudges
  Faith, which nudges the passive rate slightly (devotion also drifts down slowly on its
  own).
- **Abilities** (four HUD buttons + keys `1`–`4`): **Spawn Resources 12** · **Spawn
  Animals** 8–20 (**Goat 14**, **Dog 12**, **Cat 10**, **Duck 8**, **Chicken 10**,
  **Cow 20**) · **Weather** — one button with a dropdown tab for **Rain 14**, **Sunbeam
  11** and **Storm 24** · **Wild Animals** (Tier VI) — one button with a dropdown for
  **Gray Wolf 18**, **Black Bear 26**, **Brown Bear 30**, **Grizzly Bear 34** and
  **Cave Bear 40**. Nudging costs Faith Points too: **Nudge to
  preach 4**, **Nudge to steal 6**. Other spends: Read their heart 8 (the old Give a fishing
  rod · 5 remains only for legacy saves — fishermen now spawn with their rod).
  **Devotion cannot be bought** — there is no Bless button any more; devotion only grows
  organically (wishes fulfilled, prayers, pilgrimages, sermons, miracles, needs met).
  Every ability has a **cooldown** (Resources 14 s, Animals
  12 s, Rain 48 s, Sunbeam 38 s, Storm 75 s) shown as a counting badge and an amber fill on
  the button; cooldowns tick in the simulation and are saved with the valley, so reloading
  a save cannot dodge them. Locked abilities show a padlock and a tooltip naming their
  tier; unaffordable ones dim.
- **Choosing where things land:** Spawn Resources and Spawn Animals enter a placement
  mode — a golden ghost ring follows the pointer over the ground (snapped clear of water,
  the plinth, trees, huts and the like); left-click to place and `Esc` to cancel. Right-drag
  still orbits the camera (middle-drag pans) while placing, so you can turn the valley to
  find the right spot without losing the ghost ring; choosing another ability also cancels.
  Spawn Animals uses the animal chosen in the dropdown arrow on its button.
- **HUD (top-left)** — the Faith card (tier name, big Faith number, progress to the next
  tier), the Faith Points bar with its live rate, the **Followers / ★ Favourites card**
  (tabs to browse either list with ‹ › and locate; a wish line under the bar), the five
  four ability buttons (Spawn Resources, Spawn Animals, Weather, Wild Animals) and the
  current weather. In avatar mode a **frosted translucent Pilgrim health bar** sits above
  the message line, and when the pilgrim has fallen the pill becomes the summon
  button/countdown. In god view the mode pill wakes the pilgrim from stone where they
  stand (a living pilgrim is never respawned). The Faith card itself is clickable — it opens **The Path of
  Faith** tier progression panel (see above). First-time tier crossings raise a centred banner (“Faith II ·
  Kindled Flame — Rain unlocked”).
- **Guidance** — a soft line under the title nudges the first steps (raise a shelter → send
  cattle → watch Faith grow → try rain/sunbeam).

### What the powers do

- **Spawn Resources (12, 14 s)** — three logs bundle down from the sky wherever you chose
  (the meadow, beside a cottage or far out in the forest). Every fallen log is **claimed by
  the nearest available character** — a villager, or Mira while her own shelter is
  unfinished — **anywhere in the valley** (no 9 m limit), so a log never just lies where it
  fell. Its owner comes to fetch it before their other errands (building, buying, cooking,
  fishing…), needed or not: on arrival it **disappears into their hands** and they carry it
  home to their firewood pile (the household wood count goes up and is saved). If everyone
  is asleep or busy when it lands, it is claimed as soon as someone is free. Logs are
  saved with the valley (owner included).
- **Spawn Animals (8–20, 8–24 s, picker)** — placed where you choose:
  - **Pets** — **Dog** (tier I, 12 pts, golden retriever), **Cat** (tier I, 10 pts, bengal)
    and **Duck** (tier I, 8 pts, farm duck): Mint's animated GLB models with their full
    Idle / LookAround / Walk / Run / Eat / Call / Jump clips. No produce. They follow their
    owner around and satisfy **pet desires**. **They need a home the keeper builds**: a
    **shed** for a dog or cat, a **coop** for a duck — without one they **leave for good
    after 1–2 game days**. Unlike livestock, pets can be **lifted by the god's hand** (see
    the creature card and *Pets at home* below).
  - **Livestock** — **Goat** (tier I, 14 pts), **Chicken** (tier III, 10 pts), **Cow**
    (tier V, 20 pts), Mint's animated GLB models. Goats and cows give **milk** (1 and 2 per
    milking, ~36 s / 46 s); chickens lay **eggs** (~28 s). In rain or after dusk an animal
    with a shelter sleeps inside and wakes at dawn.
- **Wild Animals (18–40, 18–40 s, picker; Tier VI — Faith 125)** — one HUD button with a
  dropdown of Mint's live wolf and bear models (`src/wild.js`, models in
  `public/models/animals/wild/`):
  **Gray Wolf** (18 pts, 40 HP, 10 dmg), **Black Bear** (26, 60 HP, 15 dmg),
  **Brown Bear** (30, 80 HP, 18 dmg), **Grizzly Bear** (34, 100 HP, 22 dmg),
  **Cave Bear** (40, 120 HP, 28 dmg). Dropped where you choose (same golden placement
  ring as Spawn Animals). **They never flee — once provoked or hunting they attack until
  slain.** They are **aggressive to villagers, Mira, livestock,
  pets and — only while you are in avatar mode — the pilgrim**: each prowls its territory
  until prey comes within its aggro radius (15–20 m), chases it down (Run / Attack clips),
  and strikes. In **god mode** the pilgrim stands in the valley as a **grey stone statue**
  that wild animals ignore (they retarget other prey); switching back to avatar wakes them
  in place. A struck villager or Mira plays `Hit_A`, loses trust
  (−5) or devotion (−7%), then **turns and runs** (`Running_A`) for ~9–12 s while the
  beast gives chase. Livestock and pets lose one hit of condition per blow (chicken/duck
  1, goat/cat/dog 2, cow 3), bolt away from the attacker, and are **mauled** when their
  hits run out. Wild animals **pathfind with the same A* nav grid as the villagers**
  (around trees, rocks, huts, the idol plinth and the river), prowl around the spot they
  were dropped, **can be lifted and carried by the god's hand** like pets/villagers (they
  hover under the cursor, drop when released, and settle around where they land), are
  inspect-only / starrable as favourites, show **Health n/max** in the inspector, wear a
  *Wild …* label that turns red with *· hunting* while on the chase, and are saved/restored
  with the valley (including HP). Up to 12 live at once.
- **Sword, wounds & killing wild animals** — the sword unlocks with Wild Animals at Tier
  VI; a left-click swing deals 20 damage to every creature in the arc. **Wild animals never
  flee**: a hit provokes them straight onto the attacker and they keep attacking until
  their HP reaches 0. Slain animals play `Die`, lie for ~4 s and are removed. **Slaying a
  wild animal raises the trust (+8) of villagers within 12 m** who see it (followers +3%
  devotion).
  The sword also hits **livestock/pets** (same 1–3 hit wounds, they bolt or die) and
  **villagers / Mira**: a struck villager loses 8 trust (Mira 10% devotion) and flees;
  villagers have 60 HP (3 sword blows) and recover 4 HP/s after 6 s out of danger. Killing
  a villager or Mira is permanent (they play `Death_A` and lie where they fell, removed
  from Faith, favourites, shopkeeping and interactions; saves remember it).
  **Witnesses react**: when the avatar cuts a villager or cattle in front of other
  villagers (within 11 m, awake and outside), those onlookers lose trust in the god
  (−6 each; follower onlookers −3.5% devotion) — they know the avatar is the god's own.
  **Dead bodies are solid**: the fallen body has a broad hit box (r 0.72) so the avatar
  and herd cannot clip through it; it shrinks to the grave's footprint once buried.
- **Graves, mourning pets & vacant homes** — one game day (480 s) after a villager or
  Mira is slain, their body vanishes and a **procedural low-poly grave** appears in its
  place: rounded mossy headstone, dirt mound, pebbles and wildflowers, with the dead
  person's **name painted in ink on a little plaque** (both sides). Graves persist in
  saves and carry a **model-fitting multi-circle hit box** (three mound circles + the
  headstone, each with a `top` height) — the pilgrim cannot clip through the mound or
  stone, but can **hop onto the grave (mound or headstone) and over it** like a boulder. A dead owner's **pets keep visiting the grave** — the
  grave is where the owner last lay, so they check in there every 7–15 s (instead of
  24–54 s) and never give up the valley for lack of a shed. The cottage of a dead
  villager becomes **vacant**: once the 2-day newcomer cooldown is up (at most **one new
  settler per 2 game days / 960 s**), a new settler from the newcomer/settler pool
  (Rowan, Hazel, Wren, Hollis, Silas…) moves into that exact house as its new resident,
  taking up a role and ordinary village life; settlers and the cooldown persist in saves.
- **The pilgrim's health, defeat & summoning** — the avatar has **100 HP** shown as a
  frosted translucent bar above the bottom pill in avatar mode (turns red at ≤30%; it
  sits clear of the hint/message line so messages never clip behind it). Wild bites/claws deal
  their species damage (10/15/18/22/28) after a ~0.42 s windup — **stepping out of reach
  during the windup dodges the blow** (the strike only lands if the target is still in
  range at impact). HP regenerates **2 HP/s after 6 s out of combat**. At 0 HP the
  pilgrim falls out of avatar mode into god view (`Death_A`); the mode pill becomes
  **Summon pilgrim · 30 FP** (or *Pilgrim returns in m:ss* when short of points, then
  *Summon pilgrim · free* once **480 s of unpaused play** have passed). Summoning costs
  **30 Faith Points** (unless the day is up) and materialises the pilgrim **at the god
  camera's own coordinates** with full HP and the golden-ring spawn animation, then
  returns to avatar mode. **While alive the pilgrim never despawns**: switching to god view
  turns them to stone where they stand and switching back wakes them there with a short
  transformation, and each mode restores its own camera (god view → its remembered focus,
  azimuth, elevation and distance; avatar → the pilgrim follow camera around the statue).
  HP, downed state, free-summon timer, position, facing, follow-camera framing and
  selected sword state persist in saves.

- **Ownership** — whoever is within **sight range** (9 m) of the drop — the nearest of the
  villagers **or Mira** — claims a newly dropped animal; dropping it at someone's feet
  gives it to them and a golden ring pulses under that keeper. Dropped out of sight of
  everyone it is a **stray** (nameplate *“stray goat”*) until a villager or Mira wanders
  within 9 m and discovers it. A floating nameplate over an owned animal reads *“Bram's cow
  · milk ready”* or *“Mira's goat · milk ready”*; the owner (and only the owner) collects
  its eggs/milk. Mira milks/collects from her own animals too and the follower inspector
  lists them under *Keeps*.
- **Pets at home.** A pet doesn't need to be under its owner's feet: each pet has a
  **comfortable radius** around its owner (**Dog 7.2 m**, **Cat 6.2 m**, **Duck 5.4 m**)
  and is happy pottering anywhere inside it; it only hurries after the owner
  when they leave that radius (and slips back in if hopelessly separated). Now and then it
  **checks in** — walks right up to its owner for a few seconds — and then wanders off
  again within the radius. Every so often it also goes to **meet another pet or a person**
  for 11–21 s before heading home to its owner. When the owner turns in (sleeps in the hut
  at night, or shelters from rain) the pet walks into its own coop or shelter and comes
  back out at the door next morning (see *Pet nights, shelters & affection* below).
  A pet lifted by the god is dropped wherever you like and continues from there.
  Animals keep a body-sized gap from
  each other (a separation pass runs every frame, so pets no longer clip through one
  another even when standing still).
- **Pet nights, shelters & affection.** When night falls (or rain/storm, or the owner turns
  in), a pet **with a home walks to its own coop/shelter first** — it only disappears once
  it reaches the door, and at that moment its **hit box is removed** too (no invisible
  blocker left behind; it is no longer pickable while inside). Next morning it **steps back
  out of the shelter** at the door and resumes its day. A pet **without a shelter never
  vanishes** — it heads to the village **campfire** and potters around it until morning,
  and it **loses affection** with its owner for every night spent out (−12; a sheltered pet
  gains +6 instead, cap 60→100). If affection hits 0 the pet runs off for good (on top of
  the 1–2-day no-home timer). The creature card shows **Affection NN/100** and whether it
  has a home; its Doing line reads *heading into the shelter/coop*, *sleeping in the
  shelter*, *heading for the campfire* or *warming by the campfire* as appropriate.
- **Sheds & coops** — an owned animal needs a shelter the keeper builds themselves: a
  **chicken coop** (2 logs) or an **animal shed** (3 logs) on the reserved plot behind their
  cottage. They use the logs in their own hearth pile; if they are short they **borrow from a
  neighbour's pile** (a recorded loan, paid back log by log as firewood comes in). The
  building appears after ~4 s of work and their animals move their home there.
- **Produce, meals & bonds** — the owner collects eggs/milk when ready. With raw produce in
  hand: while the shop is open and they already have a meal put by (or 2+ raw goods) they
  take it to market; otherwise they **cook a meal** at the campfire — milk becomes
  **milk pudding**, eggs become **egg pie** (the cook sneaks a taste, which can satisfy
  their own dish craving) — and **share it with a neighbour**; the neighbour's hunger drops,
  a shared dish can satisfy *their* craving too, and a bond grows (bonds are saved).
- **The village shop & coins (Orrin & Mara)** — an awned stall on the green with sign,
  shelves and egg basket. **Orrin** keeps it 08:00–13:36 and his wife **Mara** 13:36–19:24;
  it is closed at night. Villagers sell raw eggs (2 coins each) and milk (3 coins each) at
  the customer side; the seller hands over from behind the counter and coins come out of the
  **till** (45 coins to start; saved). The till can also be **stolen from** by a villager
  with a `steal` desire: draw every living shopkeeper out of sight of the till (they catch
  a thief within ~5 m, further in a wary town; see *Crime, suspicion & banishment*) —
  grab them and carry them off — then nudge the thief; they sneak to the counter and
  pocket the coins (till −= coins, thief's purse += coins). Sales, loans, meals and new
  sheds raise toasts, and the inspector shows **Purse**, goods carried and the animals
  someone keeps.
  **What the stall stocks:** only what villagers have actually **sold** to it — logs,
  fish, eggs, milk, bread, pie, cheese, vegetables, wool, herbs, remedies, cut stone,
  pottery, cloth, clothes, barrels, flour and forged tools (`src/economy.js`). There is
  no phantom stock: the shelves start empty every new valley; `shop.stock` is saved.
  Each item has a **sell** price the stall pays the villager and a **buy** price it
  charges (e.g. log 3/5 · fish 4/6 · egg 2/3 · milk 3/4 · bread 5/7 · pie 6/9 · cheese
  5/8 · vegetables 3/5 · wool 2/4 · herbs 3/5 · remedy 6/9 · stone 4/6 · pottery 5/8 ·
  cloth 5/8 · clothes 9/14 · barrel 6/10 · flour 3/5 · tool 10/16 coins). The stall's
  **till** starts at 45 coins, gets a small morning trading float (up to 30) when a
  living keeper opens up, and pays wages (8 coins a day to each keeper).
  **Avatar shop window:** on foot, walk to the stall and press **`E`** — if a shopkeeper
  is behind the counter (on shift, alive, at the stall) a centred frosted-glass
  **Buy / Sell** window opens and the pilgrim's input is locked (the valley keeps
  running). It lists every item currently in stock with counts and **Buy** buttons, your
  purse (**25 coins** to start), and a **Sell** column for anything in your satchel at the
  stall's sell price (paid from the till; buying adds the coins to the till). Close with
  `Esc`, `E`, ✕, Close or the backdrop; it auto-closes if you switch modes or the keeper
  steps away. With no keeper `E` just explains why (closed at night / keeper not at the
  stall / abandoned).
  **Succession & the abandoned shop:** if one of the two shopkeepers is slain (or banished),
  the **survivor works the whole open day** (08:00–19:24, covering both shifts) — no midday
  handover gap. If the second keeper dies too, the shop becomes **abandoned** (closed for
  good, lantern out, no vendors or sellers). Someone then goes to **empty the shop
  completely**: first pick is **anyone who has stolen from the shop before** (a successful
  theft); if nobody has, **whoever currently holds a thieving desire** does it (even an
  unrevealed one). They walk to the counter and take **every remaining coin** in one go.
  If neither exists, the till stays put — though any later thief or nudge will also clear
  it out entirely. Both the surviving keeper's all-day shift and the abandoned/looted
  state persist in saves.
- **Daily work, trade & food (`src/economy.js`, `src/npc.js`)** — every trade works once
  a day in daylight at their own cottage/green/stall (10–12 s, `Interact`/`Use_Item`
  animation) and produces its goods: **shepherd** → 2 milk, 1 cheese, 1 wool; **herbalist**
  → 2 herbs, 1 remedy; **stonewright** → 2 stone; **baker** → 2 bread, 1 pie; **gardener**
  → 2 vegetables; **potter** → 2 pottery; **weaver** → 2 cloth; **seamstress** → 1 clothes;
  **carter** → 5-coin hauling wage from the till; **cooper** → 1 barrel; **miller** → 3
  flour; **blacksmith** → 1 tool; any unknown trade falls back to a villager odd-job
  (1 vegetable). Woodcutter (3 logs) and fishermen (fish) keep their own routines;
  shopkeepers mind the stall, draw 8 coins/day from the till and buy their meal at the
  counter. Every villager **sells their output at the stall** (food first, then the most
  valuable goods; the till pays while it can) and **eats once a day**: a home-cooked
  meal if they have one, otherwise they walk to the stall when it is open and **buy the
  cheapest food they can afford** from the stock (paying the buy price back into the
  till; hunger drops, small trust/devotion gain). Villagers idling around notice when
  affordable food arrives. Missing a whole day's meal adds hunger and costs **−4 trust**
  (followers **−4% devotion**) and raises a chronicle line (*X went hungry*). Newcomers
  and settlers arrive already fed for their arrival day. Daily income/expense fields
  (`workDay`, `foodDay`, `lastDaySeen`, `wageDay`, every item in `inv`) persist in saves.
- **API / tests:** `castAbility('cattle')` with no options still drops goats in the
  right-hand meadow; the UI always asks where.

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
  river flows off the map edges on both ends (far NW upper reaches, far SE lower reaches);
  the pilgrim may wade it and roam the whole valley (bounds r ≤ 72); the god camera simply
  flies over it.
- **The valley** — the terrain mesh is 280 m across, with gentle ground out to r ≈ 84 and
  rolling wooded rim hills from r 84 to 134 so the clearing, the long forest walk and the
  far village all sit in one soft bowl. Grass (~118k instanced blades) reaches r 73 with
  thinning far out (dense in the village glade), flowers reach r 60, pollen and fireflies
  follow. The sun's shadow box follows the camera's view (clamped to ±36 m around the
  looked-at ground, half-size 108 m, 4096² map) so shadows stay seamless across the whole
  visible valley — clearing, forest trail and village alike.
- **The forest** — 237 broadleaf trees: the hand-placed ones around the clearing kept clear
  of the river plus a seeded generator (`rng(9071)`) filling r 12.3–70 m with young trees,
  skipping the river, the far village glade, the little meadow knoll west of the clearing
  and the long footpath, and keeping the home god-camera and cutscene sightlines open. A
  190-tree backdrop band (r 70–118) closes the horizon. Every playable-area tree still
  carries its trunk hit circle for the pilgrim, the herd, the villagers and nav routes.
  **Axes, felling & logs:** the **237 playable-area trees are cuttable resources** — the
  woodcutter **Bram** (and any later woodcutter settler, e.g. Corwin) spawns with an **axe
  mesh in hand** (blade facing forward) and `hasAxe = true`. Each axe hit makes the
  **whole tree blink and shudder** for 0.4 s — bark flashes warm gold + wobbles in the
  shader, the leaves light up in sync (like an enemy hit-flash) — and takes 3–4 hits by
  size. When it breaks, the tree vanishes (leaves hidden, trunk clipped from the main and
  shadow passes, trunk collision removed) and **drops 3 logs** at its base (owned by the
  chopper, scattered clear of the stump). The woodcutter fells **one tree every day**
  (never gated on the till or shop hours), gathers its logs one by one and sells each at
  the shop for **3 coins** whenever it is open and can pay (otherwise the log goes on the
  home firewood pile); the shop keeps a wood stock. **After the daily sale tree is cut he
  may chop one extra tree per day for his own firewood** whenever his home pile is low
  (or WoodNeed is up). **Quick-sale
  challenge:** the clock starts at the first axe swing of the day's tree — if all **3 logs
  are sold in under 30 s** (doable by **dragging the woodcutter** between the fallen logs
  and the shop counter to skip the walk), he gets happy: a **Cheer**, **+15% devotion**
  if he is a follower (otherwise **+10 trust**), a +0.05 reputation bump, a flash line
  and a chronicle entry. Any other axe-bearer chops when short of firewood. Felled/damaged
  trees, dropped logs, batch progress and the axe survive saves.
- **Day/night (`src/daylight.js`)** — 480 s per day. A stop table keyed on sun elevation
  drives the sun arc (sunrise 05:54 east, sunset 18:51 west), a low moon behind the idol
  (rises 19:18, sets 05:24), sky colours, stars, light rig, fog, environment, exposure,
  foliage tint, fireflies, night grade and crickets. The game's first morning starts at
  06:21 (`DAWN_TOD`); the old golden-hour look is `?tod=16.81`.
- **The pilgrim (third-person avatar)** — a golden KayKit Knight (1.36 m). `Tab` toggles
  god view ↔ walking. **The pilgrim stays in the valley and never despawns:** in god view
  they stand where they were left as a **grey stone statue** (a shader mixes the textures
  to a cool stone grey, raises roughness and drops metalness), and switching either way
  plays a short **transformation animation** — a full turn, a soft scale pop, golden
  ground rings and a glowing **height sweep** that runs feet-to-head when turning to stone
  and head-to-feet when waking, blending the stone back into the pilgrim's colours over
  0.7 s. The statue is a **solid hit box** (`avatar.blocker`, r 0.36): wild animals steer
  and path around it (never walking through it, even in god mode), and cattle, pets,
  villagers and Mira are pushed out of its circle and route around it. Leaving avatar mode **holds the follow camera on the pilgrim** (with the on-foot
  HUD still up) for that transformation, and only when it finishes does the camera move to
  the god view. Each mode remembers its own camera: the god view saves its focus, azimuth,
  elevation and distance on the way in and restores them exactly after the stone
  animation, while the pilgrim's follow camera (orbit, tilt, zoom) is saved on the way out
  and restored around the same statue spot on the way back — so god ↔ avatar cycles never
  drift. Toggling back to the pilgrim mid-transformation reverses the sweep in place. A
  defeated pilgrim is the only one that respawns: summoning (30 FP / free after a day)
  materialises them at the god camera's coordinates with the golden-ring spawn animation.
  `WASD`
  camera-relative, `Shift` run, `Space` hop, `Q` **shift-lock**, **`1` draws/sheathes the
  sword** (the knight's own `1H_Sword`, unlocked at Tier VI with Wild Animals, hidden
  while sheathed), **left-click sword** (works while running and while right-drag orbits
  the camera), **100 HP** with regen/defeat/summoning (see the combat section above),
  (Pointer Lock traps the cursor in the centre of the screen with a small dull-black X reticle; plain
  mouse movement turns the camera and the pilgrim together — mouse left/right rotates the
  view, up/down tilts it — the camera stays behind the pilgrim and `A`/`D` strafe;
  `Q` or `Esc` releases the lock, and leaving avatar mode / pausing also releases it),
  follow camera with drag/zoom/auto-align, HUD pill and cream flash. Collides with the
  idol's height field, rocks/trees, the hut, the follower and every goat. **Boulders and
  the campfire's log benches can be hopped over**: each rock's / log bench's hit box is
  only as tall as the object itself (`top`, 0.32 m for the benches) and only blocks while
  the pilgrim's feet are below the top; a run-and-hop clears low boulders and log benches
  (and can even land on top of one) — big rocks still stop you.
  **No invisible hit boxes**: reserved shed/coop plots only become solid once the shed is
  visibly built, and legacy sitter spots / empty plots never block a walking pilgrim.
  **Tree hit boxes match the visible trunk** (`t.r × 1.15`, the trunk mesh's base radius)
  instead of an inflated ring around the foliage.
  **The idol's hitbox is its own sculpture**: a 3.5 cm top-down height field (158×158)
  rasterised from the idol's triangles below 2.45 m (`src/heightfield.js`). The pilgrim can
  walk up tiers 1–2, hop onto tier 3 and the top platform and stand beside the robe; the
  robe and above are walls; flying off an edge drops them with gravity; overhangs above
  head height never cast phantom air. Offering bowls are real bumps. `?hitbox=1` overlays it.
  The pilgrim collides with the follower, cows-ignored stones and the finished hut, and the
  follower routes around the pilgrim.
- **Audio (background music only)** — a single looping track, `src/audio.js`
  (`Soundscape`): `public/audio/turning-pages-loop.mp3` (44.18 s, 48 kHz stereo, 256 kbps
  MP3), pre-rendered from *turning_pages-golden-guild-arcade-610695.mp3* — the **first 10
  seconds** (0:00–0:10) followed by **1:55 to the end**, spliced with a 0.8 s equal-power
  crossfade (integrated ≈ −20.5 LUFS, true peak −5.7 dBFS). It plays through one
  `HTMLAudioElement` with `loop = true`, starting on Begin / Load (user gesture) at a
  gentle default volume of `0.5` (`MUSIC.volume` in `src/audio.js`; `sound.setVolume(0..1)`
  or the mute button adjust it, `sound.describe()` reports status). **Every procedural
  sound was removed:** no synth tune, bells, pad, birds, crickets, weather noise, thunder,
  animal calls, footsteps, thunks or splash — the music is the only sound in the game.
- **Post** — HDR MSAA → UnrealBloom → ACES + sRGB → finish pass: split toning, S-curve,
  film grain, prayer veil, night grade, rain desaturation and a lightning wash. There is
  **no tilt-shift blur and no vignette** — the whole frame stays as sharp and evenly lit as
  the centre (no darkened/blurred top, bottom or corners).
- **Intro & loading** — paper-textured title veil with the loading status and the three
  named keeper slots (see *Saves* above).

### The village & its people (`src/village.js`, `src/npc.js`)

A long worn footpath leaves the clearing's west side, crosses a small meadow knoll and
winds through the forest to a green in the woods ~57 m from the idol (down a red-stone
stepping-stone trail) — far enough that the opening's wanderer really does stumble upon the
idol by accident. **Seven thatched cottages** stand around a campfire and a roofed well
(every villager — including the shopkeepers — has their own assigned hut and goes inside at
night; a few sometimes stay out at the campfire). All construction keeps clear space from
existing buildings, door-front routes and the footpath: 14 shed/coop plots sit out behind
the cottages, the **village shop** has a clearing of its own south-east of the green
(Orrin and Mara keep it in two shifts), and **three reserve plots** wait for new cottages.
Each villager:

| Cottage | Villager | Role | Rig |
| --- | --- | --- | --- |
| Bram | **Bram** | woodcutter — starts with an axe, fells one tree a day and sells the logs at the shop | KayKit Barbarian (rust) |
| Elowen | **Elowen** | herbalist | KayKit Mage (blue) |
| Garrick | **Garrick** | stonewright | KayKit Knight (earthy) |
| Tuck | **Tuck** | fisherman — starts with a rod, catches up to 5 fish a day, keeps 1 and sells the rest | KayKit Rogue |
| Nessa | **Nessa** | shepherd | KayKit Barbarian (olive) |

Every cottage is procedural (flat-shaded like the follower's shelter): stone footing,
plaster wall with timber posts and ring beam, a dark doorway with a little porch, two
windows whose warm panes glow after dusk, a layered straw roof with a chimney, and a
firewood pile that **grows each time the household is given wood**. The campfire has a
flickering flame, ember bed, a real point light and two log benches (low enough for the
pilgrim to hop over or land on — their hit box is only as tall as the log); the well has a
little pitched roof, rope and bucket. Huts, fire, benches and well are solid circles for
the pilgrim, the herd, the villagers' nav grids and the god's drop resolver.

**Name labels:** every villager (and Mira) carries a small floating name pill above their
head in the same style as the animals' nameplates — villagers and newcomers in cream,
followers with a gold-edged pill and a ✦ after their name (Mira ✦, Bram ✦). A villager on
screen is always named and always clickable: villagers (and Mira) who are asleep or
sheltering are now hidden indoors completely (the same way animals disappear into their
sheds), instead of sitting visibly in a doorway with their label hidden and pick blocked.
All visible villagers — including someone kneeling in conversion, or being carried — can
be clicked and lifted.

**Their day:** villagers potter around the green, take an occasional stroll out into the meadow / forest edge (which is how dropped things far from the village get discovered), sit by the fire at dusk, sleep inside
their cottage at night (in through the doorway, out again at dawn), hurry home when it
rains, and every so often walk the footpath to the clearing to stand and watch the idol for
a few minutes. The first time one of them does, they think your follower is a **fanatic**.
Everyone can be clicked (to read their inspector) and lifted by the god's hand — strangers
just keep their trust and desires hidden until you spend Faith Points to read their heart.

**How a villager becomes a follower — trust, desires & belief (`src/desires.js`, `src/npc.js`)**

Belief has to be earned. Every villager starts as a **stranger** with a little **trust**
(0–100; roughly 5–15 at first) and one personal **desire**. Fulfilling desires is the main
way to earn trust; the harder the wish, the bigger the reward. When trust reaches **100**
they are ready to believe, kneel at the idol (`Spellcast_Raise`, 3.6 s), take the halo and
become a follower — and gain a **trait** shaped by how they were won over.

| Trust | Stance | What it means |
| --- | --- | --- |
| 0 – 25 | **fanatic** | "they seem like fanatics" — no decay; small kindnesses still count |
| 26 – 59 | **curious** | cannot stop wondering about you (small trust drift down, −0.09/min) |
| 60 – 99 | **drawn** | feels your pull (−0.18/min when ignored) |
| 100 | **ready** | *A heart is opening* notice — they walk off to kneel and become a follower |

**Desires** (one active at a time; a fresh one rolls 16–30 s after fulfilment, or ~28–42 s
for followers who get whims):

- **A pet** — wants a specific **dog**, **cat** or **duck** as their own. Dog is one breed
  (a golden retriever), cat one species (a bengal) and duck Mint's animated farm duck.
  Exact pet: **+28–37 trust**. About 62% of pet
  wishes also accept one or two other pets as a substitute — settling for one gives only
  **32%** of the reward (min +4). A pet they did not want and will not accept stays with
  them but earns nothing and the wish remains.
- **A dish** — craves **milk pudding** (from milk) or **egg pie** (from eggs; only rolls once
  chickens are unlocked at Faith 38): **+22–31 trust**. Satisfied when *they* cook that dish
  (the cook tastes it) or a neighbour shares that dish with them.
- **A weather wish** (temporary, ~30% of a stranger's rolls when the matching power is
  unlocked) — a passing longing for **rain** (+36–45 trust), a **storm** (+44–54),
  **sunlight** (+38–47) or, only after dark, **sunlight at night** (**+74–88 trust** — the
  richest wish, and hard to notice because most villagers are indoors after dusk). Each
  fades after 45–85 s of game time (the inspector and the Favourites card count it down).
  Cast the matching power *while the wish is live* (Storm answers only storm, Rain answers
  only rain, Sunbeam answers sunlight; the night wish needs a sunbeam cast after dark) and
  the villager's trust leaps at once — often straight to ready-to-believe. A wish already
  in the sky is not offered again. Expired wishes slip away quietly unless the heart is open.
- **A theft** (unkind wish, strangers only; never shopkeepers) — *X coins from the shop
  till* (8–14, **+34–43 trust**). **Unkind wishes are uncommon**: many villagers have
  **no inclination to steal at all**, while the rest carry a hidden `malice` (most 20–50%,
  a few 55–85%) that gives a small chance per desire roll (`28% × malice`, +10% per past
  offence, capped at 62% — typically ~6–14%, rising for repeat offenders; see *Crime,
  suspicion & banishment*). **The god's nudge is what usually turns the wish into action**
  — **Nudge to steal costs 6 Faith Points** (inspector button, or `E` while carrying them):
  they slip to the counter and take **2.4 s** to lift the coins. The attempt can **succeed
  or fail** — if **any living shopkeeper** (Orrin or Mara — on shift, or the off-shift
  spouse) is within sight of the thief at any moment during the lift, they **catch the
  thief**: no coins leave the till, the thief loses 6 trust and **0.4 reputation**, and the
  town remembers it. Otherwise the coins move from the till to the thief's purse and the
  wish is fulfilled. **After one attempt — success
  or failure — the theft wish is spent and `Nudge to steal` disappears** until the villager
  rolls a new steal desire. Ordinary villagers never suspect anything. The inspector says
  whether anyone is watching the stall (the nudge is still allowed — it is just risky). At
  night the shopkeepers are indoors, so the stall is usually unwatched.
- **A fishing rod (legacy item)** — fishermen now **spawn already owning their rod** (see
  *Fishing* below), so the old rod wish no longer rolls. The `Give a fishing rod` API and
  inspector action remain for any older save that still has a rod-less fisher.

**Crime, suspicion & banishment (`src/npc.js`).** Malicious acts leave a mark and breed
more of them:

- **Offences** count every successful theft and every time a thief is caught. A villager
  with a past is **more likely to wish for theft again** (steal chance `28% × malice +
  10%` per offence, capped at 62%; characters with no malice never roll one); with **2+
  offences** they stop waiting for a nudge and **slip off to steal from the till on their
  own** every ~45–105 s when a coin is in it — risky, because the town is watching them
  more closely.
- **Being caught** raises **town vigilance** (+0.22, fading slowly) and the offender's
  own **suspicion** (+0.55, fading over days). Shopkeepers spot a thief from further away
  in a wary town or for a known suspect (`5 m + 3 m × vigilance + 2 m × suspicion`, up to
  ~10 m); the inspector's watcher list also grows with vigilance.
- A **non-believer** who is caught starts to **despise your faith** (grudge 1 → 0, ~1.5
  days): they lose **18 trust** on top of the 6, and while the grudge lasts they are only a
  quarter as likely to stop and listen to a sermon.
- A **believer (follower)** who is caught becomes **more fanatical**: they lose no faith —
  instead they gain **+8% devotion** and **+1 zeal**, and a fanatic (zeal ≥ 1 or any
  offence) keeps stealing on their own at the till.
- **Banishment:** a first caught theft never bans anyone — it just puts the town on edge
  and makes folk wary of that person. Once someone has **2+ offences and reputation ≤ 0.30**,
  the town **bans them**: a *Banished from the village* notice, and they walk out to a spot
  on the green's edge (`~15 m` out) where they live as an outcast (mood *outcast*, role
  *banished*). Banished people take no part in village life — no sermons heard or given, no
  animals claimed, no weather wishes, no food shared — though a banished follower still
  counts for Faith. Kind acts (shared meals, firewood, cooking, greetings, gifts) raise
  reputation; pestering listeners and getting caught lower it. Offences, suspicion, grudge,
  zeal, banishment and town vigilance all persist in saves.

**Reading hearts:** a stranger's trust & desires are hidden. Click them and spend **8 Faith
Points** (*Read their heart*) to open their inspector permanently — the reveal shows trust,
desire, purse, goods, keeps and needs. Followers are always open.

**Small kindnesses** (secondary trust sources — never a conversion on their own): witnessing
a miracle (+1.8–3 trust, halved if asleep/sheltering), **listening to a follower's sermon**
(+4.2 fanatic / +3.0 curious / +1.8 drawn, plus up to +1.1), a nearby prayer (+0.7–1.6), a
greeting (+0.8–1.5 per 25 s; a greeted villager drops their errand, turns and cheers back
for ~2.4 s, even mid-walk or mid-chore — a greeted animal stops, faces the pilgrim and
calls; pets pause their rounds to do so), claiming an animal for them (+2–3), fetching wood (+3), eating
with them (+4), collecting produce (+1.5), a sale (+1), sharing a meal (+1–1.5) or a shed
(+2). Neglect (hunger, rain without shelter, a cold hearth) erodes trust slightly once
curious.

**What kind of followers you get — traits:** at conversion the follower's trait comes from
the desires that won them: **Beast-friend** (more pet wishes fulfilled), **Feast-friend**
(meal wishes), **Shadow-touched** (theft wishes), or **Kind Soul** (no desire yet). The trait
is shown after their role in the inspector (e.g. *woodcutter · Shadow-touched*) and in the
*A new follower* notice.

**Followers' own lives after conversion:** their trust is spent — they run on **devotion**
again, starting at 70%. They keep living in their cottages, get **whims** (pet / meal; fulfilling one gives **+10% devotion and +2 Faith Points**),
nudged to preach (4 Faith Points), lifted, and can keep pets. Devotion is **only earned
organically** — it drifts down slowly and is topped up by praying by their own door
(~every minute, +0.075), pilgrimages to the idol (+0.11), a sermon someone listened to
(+0.03), miracles (+0.018–0.03) and having needs met (+0.09 eating, +0.07 firewood).
There is no way to buy devotion with Faith Points. Their devotion is what feeds Faith — a
neglected follower adds less (down to the base 12).

**Preaching is a conversation, not a pulpit.** A follower with devotion ≥ 50% can preach.
The god nudges them with the inspector's **Nudge to preach** button (4 Faith Points, a
non-believer within 12 m) or `E` while carrying them and about to set them down nearby
(same cost). Either way the follower
**physically walks to one available listener** (2.4 m away — not someone asleep indoors or
busy) and **starts a one-to-one conversation** (5.2 s, both facing each other; the listener
shows *listening to a follower*). The listener then either **accepts** and listens (trust
as above; only that listener hears it — there is no area effect) or **ignores** them and
walks past (a short 2.2 s attempt, no trust). Whether they listen depends on:

- **Repetition:** each villager remembers sermons for **2 game days** (`PREACH_MEMORY = 900
  s`). The first gets a fair hearing; the second is harder and dents the preacher's
  reputation; on the **second or later** recent sermon (`PREACH_IGNORE_AFTER = 2`) the
  listener has heard enough and **will ignore and walk past** the preacher.
- **Reputation (0–1, starts 0.70 each):** the chance to listen is
  `0.86 + (reputation − 0.70) × 0.62`, clamped 10–95%. **Kind acts raise it**: sharing a
  meal (+0.05), giving firewood (+0.03), cooking (+0.015), greetings (+0.01), gifting a
  fishing rod (+0.03), raising a shelter (+0.05). **Pestering and theft lower it**: a second
  sermon to the same listener in the memory window (−0.035), being brushed off (−0.015),
  and being **caught stealing (−0.40)**. A follower with a bad reputation (e.g. one who was
  caught stealing, or who keeps preaching at the same people) is brushed off far more often.
  The inspector's nudge note warns when the nearest listener has *heard enough* or was
  *recently preached to*.

Followers also decide to preach **on their own** (every ~42–88 s when a non-believer is
within 16 m), so kindnesses and whims still spread slowly — but the same patience and
reputation rules apply. Villagers who have converted start with their own reputation
(0.70, or less if they were caught stealing).

**Favourites.** The star button at the top of the inspector marks **any** villager, Mira,
or **any creature** (goat, chicken, cow, dog, cat, duck) as a **favourite** — it is
always manual, for followers and non-followers alike (nobody is starred automatically). A
favourite floats a **small golden star** above their name plate. Creatures can be clicked
directly in the world (they open a slim creature card with the same star button); pets
(dog, cat, duck) can also be lifted and carried in god view, while livestock cannot. The
top-left card has two tabs — **Followers** and **★ Favourites** —
and the ‹ › arrows and locate button work in both: in Favourites mode they cycle everyone
you have starred (followers, strangers and animals) and locate flies the camera to them.
Under the bar the card shows the current **wish** of a starred villager whose heart is
open (revealed by paying for it, or a follower) — including a temporary weather wish with
its countdown — *even while they are asleep indoors at night when you cannot see them in
the world*. A favourite whose heart is still locked shows *Wish hidden — read their heart*.
Favourites, animal favourites, Mira's favourite flag, reputation and sermon memory all
persist in saves.

**Fishing (`src/npc.js`).** Tuck the fisherman is now in the starting roster with a rod
already in hand; later newcomers and settlers have a **25% chance** of taking up fishing
too (role *fisher*, saved with the villager). A fishing rod is gripped in their right hand
(parented to the rig's `handslotr` bone) while they stand at a free riverbank spot
(daytime, dry weather): the fishing act lasts up to 85 s and the rod casts into the river,
landing a fish about every 5–8 s. **Each fisherman can catch up to 5 fish per day**
(reset at the day boundary; once the fifth is landed they pack up, `fishIn` resets next
morning). They **keep the first fish for themselves** (`inv.fish`, reserved by
`fishKeep`, never sold) and **sell the rest** to the shop at **4 coins each** — 4 fish
into `shop.stock.fish` per full day. **Sometimes (~32% per day) they share a fish with a
villager they like** (strongest bond, else the nearest neighbour): they walk over, hand it
over (`shareFish`), the neighbour's hunger drops, both bonds grow, reputation ticks up and
a *“Tuck shared a fresh fish with Elowen”* line appears in the chronicle. Without a shop
buyer the catch stays in their satchel until the stall opens or the woodcutter's shop is
abandoned. Old saves: any existing fisher is granted their rod on load and a stale rod wish
is cleared.

**New cottages, tenants & rent.** Once a villager has put by **20 coins** and **6 logs**
(their own pile, neighbours' loans, or logs you fell in the clearing) they plan a rental
cottage on a free reserve plot. **No plot's board is ever blank**: every reserve plot is
staked out for a named newcomer — *Rowan*, *Hazel* and *Finn* — and the plot's little sign
board shows that reserved name from the start in a **soft pencil-grey hand** (both faces
of the board). The moment a villager claims the plot, the board switches to **the builder's
name in dark ink** (with a dry-brush echo and underline flourish — *Bram*, *Elowen*, …) so
you can see at a glance whose settlement is going up. Building takes time: three work
sessions of ~4 s, each followed by a ~20 s rest, only in dry daylight, with the frame,
walls and roof rising stage by stage (the inked sign stays up through every stage until
the finished cottage hides it). When it is finished the **newcomer whose name was pencilled
on that plot** arrives first to rent it (falling back to the next free newcomer if they
already live elsewhere), lives there like any other villager (own hut, fireside evenings,
animals, conversion possible) and pays **3 coins rent** to the landlord each morning. A tenant never
builds another cottage; a landlord with coins to spare can. New huts, tenants, plots and all
economy state save and load (including trust, revealed hearts, desires, traits & pets).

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

These are logged with details in [IDEAS.md](./IDEAS.md) so nothing is forgotten:
**fish dishes / cooking with fish and fishing polish** (bait, more spots — core catching,
keeping, sharing, selling and shop stock are in now); **more pet breeds / cat
species** (one dog breed — golden retriever — and one cat species — bengal — are in the
game; dachshund and chihuahua models wait in `free-3d-assets/creatures/mint/pets/`); a wider
**item/trinket/tool system** (axe, pickaxe, sword, …; the `item` desire type currently only
produces the fishing-rod wish); followers building their own **settlement around the idol**;
children & trade; overworld stone/iron mining; idol evolution; save-file export/import and
cloud sync. There is no pathfinding between different settlements because there is only one
village. The old stored 12-villager system in `src/villagers.js` is kept for later use.

## Debugging & URL flags

| Flag | Effect |
| --- | --- |
| `?shot=1` | Skips the veil, cutscene, HUD and all saving; good for headless screenshots |
| `?hud=1` | Show the HUD in `shot` mode |
| `?skipintro=1` | Skip the opening cutscene when a new keeper begins (the slot picker still shows) |
| `?cutscene=1` | Force the opening cutscene (works with `shot`; `&t=9` jumps to 9 s) |
| `?tod=16.81` | Starting hour of the day (0–24; default = dawn 06.35 after the cutscene) |
| `?day=0` | Seconds per full day (default 480; `0` freezes the clock for stills) |
| `?devotion=0.6` | Starting devotion of the first follower (unlocks more tiers quickly) |
| `?points=60` | Starting Faith Points |
| `?weather=rain\|sunbeam\|storm` | Start with that weather at full strength |
| `?mode=avatar` | Start on foot (also works after beginning a journey) |
| `?az=&el=&dist=`, `?tx=&ty=&tz=` | Camera orbit / target |
| `?hitbox=1` | Draw the idol's collision height field as a coloured overlay |
| `?nopost` | Bypass the post-processing chain |
| `?exp=1.1` | Base tone-mapping exposure |

`window.__game` exposes `scene, camera, renderer, world, idol, follower, avatar, cattle,
homestead, village, npcs, sound, rig, post, sim, daylight, faith, weather, cutscene, grab`
and helpers: `enter(slot, name)` / `begin(slot, name)` (start a fresh journey),
`loadSlot(i)`, `saveNow(reason)`, `slots` (the parsed save store), `activeSlot`,
`playerName`, `storageAvailable`, `deleteSlot(i)`, `setAutoSaveEvery(sec)` (tests),
`setMode('god' | 'avatar')`, `setView(az, el, dist)`,
`rig.setFocus(x, z)`, `rig.recenter()`, `rig.focus`, `setTime(hours)`,
`advance(seconds)` (rendered step), `simulate(seconds)` (fast-forward without rendering),
`castAbility(key)` / `castWeather(key)`, `setFaithPoints(n)`, `setDevotion(v)`,
`chooseWeather(k, { autoStart })` / `setWeather(k)` / `selectedWeather`,
`toggleWeatherMenu` / `weatherMenuOpen`, `toggleFaithPanel` / `setFaithPanel(bool)` /
`faithPanelOpen`, `toggleAnimalMenu` / `chooseAnimal(k)` / `setAnimal(k)` / `selectedAnimal`,
`toggleWildMenu` / `chooseWild(k, { autoStart })` / `setWild(k)` / `selectedWild`, `wilds`
(`wilds.wilds`, `spawnAt(kind, x, z)`, `hurtBySword(g, dmg, x, z, env)`, `snapshot()`,
`restore(list)`; each wild has `grab()`, `holdTo(x, z)`, `release()`, `canGrab()`),
`spawnAvatar()` / `summonAvatar()` / `avatarDowned` / `avatarFreeAt`,
**Building push-out:** whenever a shed/coop is finished, a building plot goes solid
(first session) or a cottage / Mira's shelter completes, every creature standing inside
the new footprint — pilgrim, Mira, villagers, cattle/pets and wilds — is pushed to the
nearest free spot outside it, so nobody is trapped when the walls go up. Loading a save
where the pilgrim was left inside a solid building also steps them out automatically.
`world.trees` (`id, x, z, r, h, hp, maxHp, alive, hitT, reservedBy`) / `world.hitTree(tree|id, dmg)` / `world.nearestTree(x, z, maxR)` / `world.snapshotTrees()` / `world.restoreTrees(list)` / `world.resetTrees()`;
`forest.nearestChop(x, z, maxR, selfId)` / `forest.hitTree(tree, dmg, npc)` / `forest.alive(tree)`;
`avatar.hp` / `avatar.maxHp` / `avatar.downed` / `avatar.hasSword` / `avatar.wielding` /
`avatar.descending` / `avatar.ascending` / `avatar.tryAttack()` / `avatar.toggleSword()` /
`avatar.hurt(dmg)` / `avatar.spawnFromSky(x, z, yaw)` / `avatar.beginPetrify()` /
`avatar.beginUnpetrify()` / `avatar.setStoneInstant(bool)` / `avatar.despawn()` /
`avatar.stone` / `avatar.transforming` / `avatar.setSword(bool)` / `avatar.restoreVitals()`,
`npcs.witnessCruelty(x, z, radius, amount, exclude)` / `npcs.rewardSlay(...)` /
`npcs.nextReplacementAt`,
`avatar.shiftLock` / `avatar.pointerLocked` / `avatar.setShiftLock(bool)` / `avatar.toggleShiftLock()`,
`skipCutscene()`, `resolveDrop(x, z)` (where a lifted follower may be set down),
`select(id)` (`'first'`, `'bram'`, `'animal:Dog_0'`, …) — any villager or creature —
`/ deselect()`, `selected` (the inspector's current info: `trust`, `revealed`, `desire`,
`desireInfo`, `traitLabel`, `favourite`, `hasRod`, `desires`, …),
`nudgeSelectedToPreach()` (preach for followers, steal for a revealed thief),
`revealSelected()` (spend 8 Faith Points), `giveRodSelected()` (spend 5 Faith Points on a
fisher's fishing-rod wish), `npcs.getVigilance()` / `npcs.setVigilance(v)` (town vigilance 0..1),
`canStealNow()` (returns `{ ok, till, watchers, risky }`), `toggleFavourite(agent)` /
`favouriteSelected()`, `favourites`, `cardMode`, `setCardMode('followers' | 'favourites')`,
`cardAgent`, `cycleCard(dir)`, `cycleFavourite(dir)`, `pickAnimalAt(clientX, clientY)`,
`togglePause()`, `setPaused(bool)`, `paused`, `returnToMenu()`, `rig.setFollow(agent)` /
`rig.follow` (camera follow lock)
`preachNudge`, `mode`, `faithValue`, `faithPoints`, `render()`, `sound.describe()`.
`npcs.npcs` lists the villagers (each with `isFollower`, `stance`, `devotion` setter,
`favourite`, `reputation`, `preachOutlook()`, `beginListen()`, `giveFishingRod()`,
`getInfo()`, `debug`, …); `npcs.onMiracle(key)`, `npcs.onWeather(key, isNight)`, `npcs.getVigilance()`,
`npcs.nearestNonFollower(x, z, r)` (only listeners who are awake, free and not banished),
villager stats `offences`, `caughtCount`, `suspicion`, `despise`, `zeal`, `banned` (getters
and in `getInfo()`),
`npcs.listenerReady(n)`, `npcs.nearestKeeper(x, z)`, `npcs.nudgePreach(agent)`,
`npcs.loans`, `npcs.snapshotEconomy()` are handy for tests. Ability helpers:
`castAbility(key, { at: { x, z }, animal: 'goat' | 'chicken' | 'cow' })`,
`beginPlacement({ kind: 'logs' } | { kind: 'animal', animal })`, `placeAt(x, z)`,
`cancelPlacement()`, `placing`, `abilityCooldowns`, `toggleAnimalMenu()`.
Claiming helpers: `claimSight` (9 m), `nearestClaimant(x, z, r, forLogs)` (villagers plus
Mira, skipping sleepers / held / scripted folk); logs carry `ownerId`/`ownerName` and
stray animals have no `ownerId` (their nameplate reads *“stray goat”*). Animal helpers:
`cattle.spawnAnimal(kind, x, z)`, `cattle.snapshot()`, `cattle.setOwner(...)`,
`cattle.setFavourite(animal, bool)`, `cattle.animalInfo(animal)` (includes `doing`,
`petRange`, `affection`, `hasHome`, `atFire`), `cattle.displayName(animal)`,
`cattle.pet(animal)`, `cattle.nearestAny(x, z, r)`; pets expose `canGrab()`, `grab()`,
`release()`.

Dev helpers (need Playwright + Chromium; set `PLAYWRIGHT_MODULE` if not resolvable from
this folder): `tools/shoot.mjs` (headless screenshot at a query string; `SG_BASE`
overrides the server URL), `tools/flow.mjs`. In headless SwiftShader the frame rate is low,
so timings there are not representative of a real GPU.

## Project layout

```
index.html            markup for stage, veil (keeper slots), HUD (faith panel, save chip, inspector, guidance, toast), cutscene skip
src/main.js           boot, loop, cutscene wiring, faith/abilities, save slots & state capture/load, HUD, shot/debug flags
src/save.js           three named save slots in the browser profile (localStorage), safe read/write/rename/delete
src/cutscene.js       the opening story: hard-cut shots (wide → close-up Mira → two-shot → idol ember → dawn two-shot), scripted walk, dusk→dawn, idol waking
src/follower.js       Mira, the first follower: model, halo mark, needs, task AI, nav, preaching, lifted/dropped states, inspector info, cutscene hooks
src/npc.js            villagers + Orrin & Mara (tenants too): trust/desires/weather wishes, conversion, conversation preaching & reputation, theft & watchers, fishing (rods, 5 fish/day, keeping/sharing/selling), woodcutting & quick-sale bonus, sheds/coops, loans, produce, cooking & sharing, shop shifts, stock & coins, favourites
src/faith.js          Faith from followers' devotion, tiers & permanent unlocks, Faith Points, spawnable animals (goat, dog, cat, duck, chicken, cow)
src/desires.js        trust & desire definitions: pets/dish/theft/weather/item wishes, rewards, substitutes, temporary-wish timers, traits
src/star.js           shared golden favourite-star sprite (canvas texture) + bob/twinkle helper
src/homestead.js      felled logs, the shelter site and its three build stages
src/cattle.js         animals & pets: Mint goat/chicken/cow + golden-retriever dog, bengal cat & farm-duck GLBs, roaming AI, hit boxes, produce timers, ownership tags, favourite stars, shed sleeping, verb-style "doing" info, god-hand lift/carry for pets, wild-animal wound/flee
src/wild.js           wild animals (Tier VI): Mint wolf & bear GLBs, nav-grid pathfinding, prowling, hunting villagers/cattle/pets/avatar, liftable by the god's hand, attack/hit/die, names, snapshot/restore
src/graves.js         procedural labelled grave (rounded mossy headstone, mound, pebbles, flowers, ink name plaque) for villagers/Mira after one day
src/weather.js        rain / storm / sunbeam channels, timers and lightning
src/heightfield.js    top-down solid height field rasterised from the idol's triangles
src/nav.js            nav grid + A* + string-pulling around static solids and the pilgrim
src/daylight.js       clock → sun/moon positions, sky palette, light rig, grade, labels
src/idol.js           idol shading (stone, ember, runes, lights, sparks, awake level) + hitbox
src/world.js          sky, lights, 280 m terrain, extended river carve + water shader, grass, flowers, forest, bushes, camera-following shadow box, rain, sunbeams, fireflies
src/village.js        village layout + keep-outs (pure data), procedural cottages, campfire, well, trail, shop, shed/coop meshes
src/avatar.js         the player's golden pilgrim: input, physics, height-field collision, soft others (skips a lifted follower)
src/grab.js           the god's hand (god view): screen-space picking, click-vs-drag, carry & drop, hover/grab cursors
src/villagers.js      the stored 12-villager cast & Anim helper (used for the follower's Anim)
src/audio.js          background music player (looped MP3: 0:00–0:10 + 1:55–end)
src/cameraRig.js      god camera: free-flying orbit + pan (WASD/right-drag), zoom, recentre (no tree collision), yields pointer to the god's hand
src/post.js           composer: bloom, ACES output, finishing grade (night/rain/flash)
src/util.js           RNG, easing, GLSL noise/fog chunks
src/style.css         veil, HUD, powers panel, follower inspector, preach hint, guidance, toast, cutscene skip, grab/hold cursors, responsive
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
5. ~~A village of non-followers, needs, miracles, conversion, preaching & followers who
   must be looked after~~ — done (first pass).
6. **Deepen the village** — new cottages raised by converts, village-specific needs (a
   well that runs dry, a harvest, a shepherd's flock), a Wrath/Temper side to the powers,
   and weather that matters to more of their decisions.
7. ~~Save slots in the browser profile (three named keepers), autosave + manual save,
   load from the title screen~~ — done.
8. **Spells & extinct creatures (planned tiers)** — Love Potion / Berserker (Tier VII),
   T. rex / Triceratops / Stegosaurus (Tier VIII) and the Zombie spell (Tier IX) are listed
   on the Faith path as *Planned* only; wild animals (Tier VI) are now implemented.
9. **Atmosphere & feel polish** — palette tuning per time of day and weather, camera
   framing, sound balance; optional save export/import for moving a valley between devices.
9. ~~Trust-based conversion, desires (pets / dishes / theft / weather wishes / fishing-rod
   item), reading hearts, favourites & Favourites card, one-to-one preaching with
   reputation, catchable shop theft, real dog/cat models, tighter Faith-Point economy~~ —
   done (the Faith-Point Bless button and pet training were later removed on request).
   Later additions: pet radius/check-ins & shelters, pet homes (leave if
   none in 1–2 days), log claiming by the nearest character anywhere and fetching before
   other errands, a reworked Faith-Point economy (lower generation, growing capacity,
   12-point resources, costlier animals, paid preach/steal nudges), crime & suspicion with
   fanatic believers and banishment, jumpable boulders and no invisible hitboxes. See
   [IDEAS.md](./IDEAS.md) for what is queued next (fishing mechanic, more pet breeds,
   followers' settlement around the idol, wider item/tool system, …).

## Credits & licences

See [CREDITS.md](./CREDITS.md). Everything third-party is CC0 / OFL / MIT.
