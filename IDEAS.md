# Small Gods — ideas waiting for later

A running list of things the project owner has asked for **later** (and good next steps we
have noted ourselves). Nothing here is implemented yet unless it says otherwise. When in
doubt, ask before building; **repeat these back when asked what is still pending**.

## From the owner — explicitly deferred

1. **Fishing mechanic** (Tuck the fisher).
   - *Already in place:* Tuck's first desire is a **fishing rod** (+30–36 trust, or a
     follower's whim); the inspector's **Give a fishing rod** button (5 Faith Points)
     hands one over; he gets a rod mesh and walks to a riverbank spot to *fish* for 20 s as
     a placeholder; the wish, rod, timer and `fishFirst`/`fished` events are saved/emitted.
   - *Still to design/build:* actual **catches** (fish, chance/timers, what the player does
     with them), fish as food / new dishes, maybe different fishing spots or bait, fishing
     skill or favourite spots, sound/animation polish (a dedicated fishing pose), and
     whether other villagers can wish for a rod. The user said: *"We will introduce a
     mechanic for fishing later."*
2. **More cat species / dog breeds.** Only **one dog breed** (golden retriever) and **one
   cat species** (bengal) are unlockable/spawnable now. The owner has also downloaded
   **dachshund** and **chihuahua** dog models; all four originals live in
   `free-3d-assets/creatures/mint/pets/` (the dachshund & chihuahua are not in the game
   yet). Future: offer breeds as an extra option when unlocking / spawning, e.g. a breed
   picker inside Spawn Animals, or separate Spawn Animals entries per breed.
3. **Wider item / trinket / tool system.** The `item` desire type exists and currently
   only produces the fishing-rod wish. Deferred: tools such as **axe, pickaxe, sword**,
   trinkets, a shop/inventory for items, giving/finding items as desired (the user
   previously said items/tools are for later).
4. **Followers building their own settlement around the idol** — followers moving out of
   the village and raising a settlement near the idol. Explicitly deferred (twice).
5. **Overworld stone / iron mining** — resources & deposits beyond felling timber.
6. **Save export / import** (moving a valley between browsers/devices). Cloud sync is not
   planned.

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

## Already done (for reference)

Trust-based conversion, personal desires (pet / dish / theft / temporary weather / fishing
rod), heart-reading (8 FP), Bless (6 FP), one-to-one preaching with acceptance/ignoring,
reputation from kind acts vs. pestering/being caught, catchable shop theft (shopkeeper or
spouse within sight), favourites (villagers, Mira, pets/animals) with stars + Favourites
card, lower Faith-Point generation, golden-retriever dog & bengal-cat models, sleeping
villagers tucked indoors (no more nameless un-clickable villagers).
