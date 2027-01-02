// The village market: item catalogue, prices and daily professions.
// Everything the stall sells comes from villagers bringing their own work there.

export const ITEMS = {
  // ---- food (villagers buy one of these every day when they can) ----
  fish: { name: 'Fresh fish', desc: 'Caught in the river by a fisherman', buy: 6, sell: 4, food: true, icon: 'fish' },
  eggs: { name: 'Chicken egg', desc: 'Gathered from a village coop', buy: 3, sell: 2, food: true, icon: 'egg' },
  milk: { name: 'Goat milk', desc: 'Fresh from the village herd', buy: 4, sell: 3, food: true, icon: 'milk' },
  bread: { name: 'Fresh bread', desc: 'Baked by the village baker', buy: 7, sell: 5, food: true, icon: 'bread' },
  pie: { name: 'Egg pie', desc: 'A savoury pie from the baker', buy: 9, sell: 6, food: true, icon: 'pie' },
  cheese: { name: 'Farmhouse cheese', desc: 'Made by the shepherd', buy: 8, sell: 5, food: true, icon: 'cheese' },
  vegetables: { name: 'Garden vegetables', desc: 'Pulled fresh by the gardener', buy: 5, sell: 3, food: true, icon: 'vegetables' },
  // ---- goods ----
  log: { name: 'Wood log', desc: 'Felled by the village woodcutter', buy: 5, sell: 3, food: false, icon: 'log' },
  wool: { name: 'Fleece of wool', desc: 'Sheared by the shepherd', buy: 4, sell: 2, food: false, icon: 'wool' },
  herbs: { name: 'Bundled herbs', desc: 'Foraged by the herbalist', buy: 5, sell: 3, food: false, icon: 'herbs' },
  remedy: { name: 'Herbal remedy', desc: 'Brewed by the herbalist', buy: 9, sell: 6, food: false, icon: 'remedy' },
  stone: { name: 'Cut stone', desc: 'Quarried by the stonewright', buy: 6, sell: 4, food: false, icon: 'stone' },
  pottery: { name: 'Clay pottery', desc: 'Thrown by the potter', buy: 8, sell: 5, food: false, icon: 'pottery' },
  cloth: { name: 'Woven cloth', desc: 'Woven by the weaver', buy: 8, sell: 5, food: false, icon: 'cloth' },
  clothes: { name: 'Stitched clothes', desc: 'Sewn by the seamstress', buy: 14, sell: 9, food: false, icon: 'clothes' },
  barrel: { name: 'Oak barrel', desc: 'Made by the cooper', buy: 10, sell: 6, food: false, icon: 'barrel' },
  flour: { name: 'Milled flour', desc: 'Ground by the miller', buy: 5, sell: 3, food: false, icon: 'flour' },
  tool: { name: 'Forged tool', desc: 'Hammered out by the blacksmith', buy: 16, sell: 10, food: false, icon: 'tool' },
};
export const ITEM_KEYS = Object.keys(ITEMS);
export const FOOD_ITEMS = ITEM_KEYS.filter((k) => ITEMS[k].food);

// A day's work for each trade. Woodcutters and fishermen keep their own bespoke
// routines (chopTree / fishing); shopkeepers mind the stall and draw a small wage.
// `site`: 'home' = just outside their cottage, 'green' = the village green, 'shop' = the stall.
export const JOBS = {
  shepherd:   { label: 'tending the village flock', site: 'green', dur: 11, clip: 'Interact', outputs: { milk: 2, cheese: 2, wool: 1 } },
  herbalist:  { label: 'foraging herbs & brewing a remedy', site: 'home', dur: 10, clip: 'Interact', outputs: { herbs: 2, remedy: 1 } },
  stonewright:{ label: 'quarrying and dressing stone', site: 'home', dur: 12, clip: 'Interact', outputs: { stone: 2 } },
  baker:      { label: 'baking bread & pies', site: 'home', dur: 10, clip: 'Interact', outputs: { bread: 2, pie: 1 } },
  gardener:   { label: 'tending the vegetable garden', site: 'home', dur: 10, clip: 'Interact', outputs: { vegetables: 2 } },
  potter:     { label: 'throwing clay pottery', site: 'home', dur: 10, clip: 'Interact', outputs: { pottery: 2 } },
  weaver:     { label: 'weaving cloth at the loom', site: 'home', dur: 10, clip: 'Interact', outputs: { cloth: 2 } },
  seamstress: { label: 'sewing clothes', site: 'home', dur: 11, clip: 'Interact', outputs: { clothes: 1 } },
  carter:     { label: 'hauling goods for the stall', site: 'shop', dur: 8, clip: 'Use_Item', wageFromTill: 5, outputs: {} },
  cooper:     { label: 'making oak barrels', site: 'home', dur: 11, clip: 'Interact', outputs: { barrel: 1 } },
  miller:     { label: 'milling flour', site: 'home', dur: 10, clip: 'Interact', outputs: { flour: 3 } },
  blacksmith: { label: 'forging tools at the anvil', site: 'home', dur: 12, clip: 'Interact', outputs: { tool: 1 } },
  // any other trade falls back to a modest garden work
  villager:   { label: 'doing odd jobs for the village', site: 'home', dur: 10, clip: 'Interact', outputs: { vegetables: 1 } },
};

export const SHOPKEEPER_WAGE = 8;   // coins a keeper draws from the till each morning (enough for a meal)
export const FOOD_HUNGER_RELIEF = 0.85;
