# Small Gods — ideas waiting for later

A running list of things the project owner has asked for **later** (and good next steps we
have noted ourselves). Nothing here is implemented yet unless it says otherwise. When in
doubt, ask before building; **repeat these back when asked what is still pending**.

## From the owner — explicitly deferred

1. **Fishing polish (core mechanic now built).**
   - *Done:* Tuck starts as a fisherman with a rod in hand; newcomers/settlers have a 25%
     chance to be fishers; they cast at the riverbank, land up to **5 fish a day** (about
     one every 5–8 s per trip), keep the first for themselves, sell the rest at the shop
     (4 coins each → `shop.stock.fish`), and sometimes share a fish with a neighbour they
     like. The avatar can open the shop with E to buy/sell the stock.
   - *Still to design/build:* fish as a cooked dish / meal economy, bait or extra fishing
     spots, a dedicated fishing pose/line animation, and whether non-fishers can wish
     for a rod again.
2. **More cat species / dog breeds.** Only **one dog breed** (golden retriever) and **one
   cat species** (bengal) are unlockable/spawnable now. The owner has also downloaded
   **dachshund** and **chihuahua** dog models; all four originals live in
   `free-3d-assets/creatures/mint/pets/` (the dachshund & chihuahua are not in the game
   yet). Future: offer breeds as an extra option when unlocking / spawning, e.g. a breed
   picker inside Spawn Animals, or separate Spawn Animals entries per breed.
3. **Wider item / trinket / tool system.** Fishing rods and axes now exist as villager
   tools; the avatar has a small purse/satchel for the shop. Deferred: tools such as
   **axe/pickaxe for the player**, trinkets, a wider inventory/crafting system, giving or
   finding items as desired (the user previously said items/tools are for later).
4. **Followers building their own settlement around the idol** — followers moving out of
   the village and raising a settlement near the idol. Explicitly deferred (twice).
5. **Overworld stone / iron mining** — resources & deposits beyond felling timber.
6. **Save export / import** (moving a valley between browsers/devices). Cloud sync is not
   planned.
7. **God-options layout rework (next run)** — the owner marked a red rectangle in the
   bottom area over the walk bar and said: *"Maybe in future we can rework the whole thing
   and have the god options box in the red rectangle I have marked. But don't do it yet, we
   will do it in next run."* So in the next run, move the god options box (the abilities /
   pickers row, likely with the weather & animal tabs) into that bottom strip; **do not do
   it before then**.
8. **Higher-tier god options — spells & extinct creatures still planned in the Faith path only:**
   - **Wild animals** (Tier VI, Faith 125) — **now built** (`src/wild.js`): Gray Wolf,
     Black Bear, Brown Bear, Grizzly Bear and Cave Bear from the Mint models supplied in
     Downloads (copies in `public/models/animals/wild/` and
     `free-3d-assets/creatures/mint/wild/`). They hunt villagers, Mira, livestock and pets.
     Any further wild species (fox, boar, etc.) can be added to `WILDS` in `src/wild.js`.
   - **Spells** (Tier VII, Faith 175 — Love Potion & Berserker; Tier IX, Faith 300 — Zombie
     Spell): all cast on **living things**. **Not implemented yet** — panel tags them
     *Planned*.
   - **Extinct creatures** (Tier VIII, Faith 235 — "takes a very high tier"): e.g.
     T. rex, Triceratops, Stegosaurus, Apatosaurus. Assets exist in
     `free-3d-assets/creatures/quaternius/animated-dinosaurs/` and
     `ultimate-monsters/Dino.glb`. **Not implemented yet** — panel tags them *Planned*.
   - When building these, keep them as new HUD tabs/options unlocked by their tier (tabs
     stay locked until the tier is reached, like animals and wild animals do today); the
     current tier table lives in `src/faith.js` (`TIERS[].planned`).

## Explicitly not wanted / re-check before doing

- Do **not** add procedural sound effects; the only audio is the background music MP3
  (`public/audio/turning-pages-loop.mp3`).
- Favourites must stay **manual** — followers are never auto-starred.
- Faith Points are meant to be **scarce**; if pacing changes, keep "each point counts"
  rather than returning to the old high generation rates.

## Noted by us — possible follow-ups (not requested yet)

- **Fishing polish** once the mechanic lands: dedicated rod-holding pose/line & float over
  water, catches, a 'fresh fish' dish, a desire to eat fish, Tuck's trait for a fulfilled
  rod wish.
- **Favourite visibility beyond wishes:** e.g. favourite markers on a minimap/compass or a
  way to jump to the next favourite with a key; show favourite stars on the follower
  selector too.
- **Preaching / reputation depth:** more kinds of kind acts (repairing, gifts), a visible
  reputation hint in the inspector (beyond the nudge note), rare suspicion from ordinary
  villagers if a thief is obvious (currently they never suspect), catching a thief with
  the *pilgrim* on foot.
- **Weather wishes for followers** as extra whims (currently strangers only), more weather
  wishes (e.g. clear skies after rain), and a wish-history log for the player.
- **Animal quality-of-life:** favourites for animals already in the card; possibly naming
  favourite pets, petting giving tiny trust/joy, herding.
- **Look & feel:** new star/desire icons in the inspector list, HUD spacing on very small
  phones (extra inspector header buttons), cutscene close-ups for villagers.

## Notes on newer requests (already built — kept here so the reasoning is not lost)

- **Village trades & daily food economy** — every role now has daily work
  (`src/economy.js` JOBS): shepherd, herbalist, stonewright, baker, gardener, potter,
  weaver, seamstress, carter (wage from till), cooper, miller, blacksmith, plus woodcutter
  & fisher routines and shopkeeper wages. Outputs go into the same 18-item `ITEMS` shelf
  catalogue (food + goods) via the stall; every villager sells goods (food first) and
  eats once a day — home meal or buys the cheapest affordable food from stock, paying the
  till. Missing a day's food costs trust/devotion and logs a went-hungry event. Newcomers
  arrive fed for their first day; till gets a small morning float; hunger rate slowed so
  one daily meal suffices. Still open: more 3D work props/custom poses, recipes/input
  chains (baker buying flour/eggs), and player-owned inventory uses for bought goods.
- **Fishing, shop stock & the avatar Buy/Sell window** — Tuck joins the starting roster as
  a fisherman with a rod (newcomers/settlers have a 25% chance of being fishers). They
  cast into the river, catch up to 5 fish a day (one every ~5–8 s while fishing), keep the
  first fish, sell the rest at the shop for 4 coins each into `shop.stock.fish` (~32%
  chance a day to share one with a liked neighbour → chronicle line, hunger/bonds/reputation).
  Shop stock is strictly what villagers sold: logs (woodcutter), fish (fishers), eggs/milk
  (produce sellers). In avatar mode near the stall, E opens a centred frosted-glass
  Buy/Sell window when a keeper is behind the counter; pilgrim purse starts at 25 coins;
  buy prices log5/fish6/egg3/milk4, sell log3/fish4/egg2/milk3. Esc/E/✕/Close/backdrop or
  keeper leaving closes it; pilgrim input locks while open. Still pending: daily food
  buying + work/income for every profession (ideas requested from owner).
- **Cuttable trees, axes & the woodcutter** — all 237 playable-area trees are now
  choppable (3–4 axe hits by size). Every axe hit blinks & shudders the whole tree
  (bark shader flash + wobble, leaves brighten in sync, 0.4 s); a broken tree disappears
  (leaves hidden, trunk clipped in main + shadow pass, collision circle removed) and
  drops 3 logs owned by the chopper. Bram the woodcutter starts with an axe in hand
  (`hasAxe`, persisted; blade now faces forward). He fells one tree every day regardless
  of shop hours/till, gathers logs and sells each for 3 coins when the shop is open and
  can pay (else they go on the home pile); after the daily sale tree he may chop one
  extra tree per day for personal firewood. **Quick-sale challenge:** timer starts at the
  first chop swing; selling all 3 logs in <30 s (by dragging him between logs and shop)
  makes him Cheer and grants +15% devotion (follower) or +10 trust, a chronicle entry.
  Building completion / plot solidification now pushes all creatures out of the new
  footprint (and loading a save unsticks a pilgrim left inside a building). Other
  woodcutter settlers (Corwin) spawn with axes too.
- **Recent events feed & chronicle; shop succession/looting; rarer malice** — a
  right-hand **Recent events** card shows the five newest of conversions, thefts/caught
  thieves/banishments, deaths, newcomers/settlers and shop news with a category icon and
  in-game day/time; **Show more events** opens a large centred scrollable reading box
  (close via ✕, Close, Esc or backdrop; game hotkeys wait while open). Up to 200 events
  are kept and saved with the valley. Shop rules: if one shopkeeper dies or is banished
  the survivor works the full 08:00–19:24 day; if the last keeper dies the shop is
  abandoned (closed, lantern out) and is emptied entirely by a previous thief of that shop
  if one exists, else by whoever currently has a steal desire; otherwise it stays until a
  later thief clears it. Steal desires are now rare: ~64% of villagers have `malice = 0`
  and never wish to steal, the rest have a low hidden malice giving roughly `28% × malice`
  per desire roll (+10% per offence); the god's nudge is the usual trigger.
- **Faith progression panel, animal-face dropdown icons & one Weather tab** — clicking the
  Faith card opens *The Path of Faith* (all nine tiers, thresholds, unlocked + planned
  future unlocks); the Spawn Animals dropdown uses animal-face icons; Rain/Sunbeam/Storm
  are grouped under one Weather button with its own dropdown (keys are now `1`–`3`).
- **Sword combat, avatar HP & summoning** — the pilgrim's sword (`1H_Sword` from the
  Knight GLB) unlocks with Wild Animals at Tier VI; in avatar mode **press `1` to draw /
  sheathe it** (starts bare-handed). Left-click swings (20 dmg, 120° arc, 2.35 m) while
  walking/sprinting at full speed and while right-drag orbits the camera. (The brief
  sword-vs-tree movement collider was reverted on request.) It hits **every creature**:
  wilds (HP 40–120, never flee, 2–6 hits; kill gives +8 trust to villagers within 12 m),
  livestock/pets (1–3 hits), and villagers/Mira (60 HP, trust −8 / devotion −10%, flee;
  3 blows = dead, permanent). **Witnesses** within 11 m lose trust too. Dead bodies are
  solid (r 0.72). Avatar has 100 HP (translucent HP bar above the message line), wild
  hits dodgeable by stepping out of reach during the windup, regen 2 HP/s after 6 s, and
  at 0 HP drops to god view (body disappears after a short Death_A); summon costs 30 FP
  or is free after 480 s (one game day) and materialises the pilgrim at the god camera's
  own coordinates with a golden-ring spawn animation. The living pilgrim **never
  despawns**: in god view they stay in the valley as a grey stone statue, turning to stone
  /back to flesh with a 0.7 s transformation (height sweep of the stone texture, spin,
  scale pop, golden rings). The statue has a solid hit box: wilds steer/path around and
  are pushed out of it, and cattle, pets, villagers and Mira keep clear of it too. Leaving avatar mode keeps the follow camera on the pilgrim for
  that transformation, then cuts to the remembered god camera location; avatar mode
  restores the saved pilgrim follow-camera framing around the statue — no drift across
  cycles. State saves (HP, downed, free timer, position, facing, follow
  camera framing, sword drawn).
- **Graves & vacant homes** — 1 game day (480 s) after a villager/Mira dies, the body
  vanishes and a named procedural **grave** (ink plaque, rounded headstone, mound,
  pebbles, flowers) appears at the spot; graves persist and use model-wrapping hit
  boxes with tops (mound circles + headstone) so the pilgrim can hop onto/over them but
  cannot clip through. Pets of the
  dead keep visiting the grave (anchor = death spot, check-ins every 7–15 s, don't leave
  the valley). A dead resident's house becomes vacant and a new settler moves in, at
  most **one new settler per 2 game days (960 s)**; settlers use NEWCOMERS + SETTLERS
  names and are saved.
- **Next (owner's plan, NOT built yet):** rework wild-animal attacks into a boss-like
  fight (pouncing + telegraphs) and add a four-direction **dash** (left/right/forward/
  back) for the avatar to dodge attacks. The animation clip sheet was shown
  (`/tmp/opencode/wild_anims_sheet.png`): every wolf/bear has 11 clips — Idle, LookAround,
  Walk, Trot, Run, Eat, Attack (1.3 s), Hit, Call, Jump, Die; `Jump` is the only leap clip
  and can seed a pounce, `Call`/`Hit` can act as roar/telegraph/stagger. Dash still to be
  built.
- **Wild animals (Tier VI)** — one `Wild Animals` HUD tab (4th button, key `4`) with a
  dropdown picker for Gray Wolf (18 pts), Black Bear (26), Brown Bear (30), Grizzly Bear
  (34) and Cave Bear (40). Models are Mint's animated GLBs supplied by the owner (copied
  from Downloads to `public/models/animals/wild/` and the free-asset library). They prowl
  around where they are loosed, hunt villagers/Mira/cattle/pets/avatar within 15–20 m,
  attack with the Attack clip; villagers/Mira play `Hit_A` then run with `Running_A`, and
  livestock/pets bolt and are mauled after 1–3 hits. Inspectable, starrable, saved with
  the valley; max 12 alive (`src/wild.js`). **Never flee** — once hit they fight to the
  death. **Liftable by the god's hand** in god view. Pathfind with an A* nav grid
  (`nav.js`) around trees/rocks/huts/plinth/river.
- **Avatar shift-lock (`Q`), jumpable campfire logs, named plots** — `Q` in avatar mode
  toggles a Roblox-style shift-lock: Pointer Lock traps the cursor in the centre of the
  screen (with a centre reticle), plain mouse movement rotates the camera and pilgrim
  together (left/right yaw, up/down tilt), the camera stays behind the pilgrim and A/D
  strafe; `Q` or `Esc` releases it (`Shift` stays sprint). The campfire's two log benches now have a 0.32 m
  `top` hit box like boulders, so the pilgrim can hop over/onto them. Every reserve plot's
  sign board shows a pencilled reserved newcomer name (*Rowan*, *Hazel*, *Finn*) while
  unclaimed, switches to the builder's name in ink once claimed, and the newcomer who
  arrives to rent a finished cottage prefers that plot's reserved name.
- **Greeting reactions** — pressing `E` on foot now makes the nearest villager **drop
  their errand, turn to the pilgrim and cheer** (Mira too; even mid-walk or mid-chore; only
  sleep/shelter/convert refuse), and animals stop, turn and call (pets pause their own
  routine for a moment). Text no longer claims a nod while they walk on.

- **Pets** now have a comfortable fixed radius around their owner (Dog 7.2 m / Cat 6.2 m /
  Duck 5.4 m), check in with the owner now and then, go to meet other pets or people, and
  return. They need a home (shed for dog/cat, coop for duck) and leave for good after 1–2
  game days without one. When the owner turns in, the pet walks into its own coop/shelter
  (hit box removed while inside) and comes back out next morning; pets with no home stay
  out by the campfire and lose affection. **Pet training was removed on request** — it
  served no purpose; if a meaningful system is ever wanted (tricks, commands that change
  behaviour), design it from scratch.
- **Logs** no longer lie where they fall: the nearest available character anywhere in the
  valley claims each one and fetches it before other errands; the log vanishes into their
  hands and is added to their household wood pile.
- **Faith Points** generation was cut again (`0.035 + 0.0025 × Faith`), the hard 60 cap was
  replaced by `60 + 20 × tiers reached`, resource & animal costs were raised, and Nudge to
  preach (4 FP) / Nudge to steal (6 FP) now cost Faith Points. A theft wish is consumed by
  its single attempt. New journeys start with **40 Faith Points**. **Bless (buying +15%
  devotion for 6 FP) was removed on request** — devotion must now come only from organic
  play (wishes, prayers, pilgrimages, sermons, miracles, needs); do not reintroduce a
  Faith-Point shortcut for devotion. If pacing still feels off, tune the constants at the
  top of `faith.js` and `desires.js`.
- **Crime & town justice:** offences raise the chance of theft wishes and eventually lead
  to autonomous theft; being caught raises town vigilance and personal suspicion, makes a
  non-believer despise the faith and a believer more fanatical; repeat offenders with low
  reputation are banished from the village (outcast beyond the green). Regular villagers
  still never suspect thieves.
- **Movement:** invisible hitboxes for unbuilt shed plots and legacy rest spots were
  removed from the pilgrim's collision; rocks now have hit boxes only as tall as the stone
  and can be hopped over / landed on.

## Already done (for reference)

Trust-based conversion, personal desires (pet / dish / theft / temporary weather / fishing
rod), heart-reading (8 FP), one-to-one preaching with acceptance/ignoring,
reputation from kind acts vs. pestering/being caught, catchable shop theft (shopkeeper or
spouse within sight), favourites (villagers, Mira, pets/animals) with stars + Favourites
card, lower Faith-Point generation, Mint models for dog (golden retriever), cat (bengal)
and duck (farm duck), pets liftable by the god's hand, verb-style "Doing" for animals, a
shorter scrollable Spawn Animals dropdown, sleeping villagers tucked indoors (no more
nameless un-clickable villagers), Mint farm-duck model, pets liftable by the god's hand,
verb-only "Doing" for pets, pet radius/check-in/social visits/homes/shelter sleeping/
logs claimed by the nearest character anywhere, reworked Faith-Point economy with
paid nudges, crime/suspicion/banishment system, jumpable boulders and no invisible hitboxes.
