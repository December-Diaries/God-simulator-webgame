// Save slots — kept in the visitor's browser profile (localStorage).
//
// GitHub Pages is static hosting: there is no server to write to, so the
// whole save file lives in the browser's own storage for this site. Three
// named slots per browser; a slot's name is the player's identity.
// Everything is wrapped in try/catch so private-mode / full-storage browsers
// degrade to "saving unavailable" instead of breaking the game.

export const STORE_KEY = 'smallgods.save.v1';
export const SLOT_COUNT = 3;
export const NAME_MAX = 18;

function freshStore() {
  return { version: 1, active: null, slots: [null, null, null] };
}

/** True when the browser lets us read/write localStorage at all. */
export function storageAvailable() {
  try {
    const k = STORE_KEY + ':probe';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch (err) {
    return false;
  }
}

export function readStore() {
  let data = null;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) data = JSON.parse(raw);
  } catch (err) {
    data = null;
  }
  if (!data || data.version !== 1 || !Array.isArray(data.slots)) return freshStore();
  while (data.slots.length < SLOT_COUNT) data.slots.push(null);
  data.slots.length = SLOT_COUNT;
  if (data.active !== 0 && data.active !== 1 && data.active !== 2) data.active = null;
  return data;
}

export function writeStore(data) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    return false;
  }
}

/** Clean a player-chosen name: trimmed, single spaces, short enough for a card. */
export function cleanName(name) {
  return String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

/** Write one slot. `record` = { name, savedAt, summary, state }. */
export function saveSlot(index, record) {
  if (index < 0 || index >= SLOT_COUNT) return { ok: false, store: readStore() };
  const store = readStore();
  store.slots[index] = {
    name: cleanName(record.name) || 'Keeper',
    savedAt: record.savedAt || new Date().toISOString(),
    summary: record.summary || null,
    state: record.state || null,
  };
  store.active = index;
  const ok = writeStore(store);
  return { ok, store };
}

export function deleteSlot(index) {
  const store = readStore();
  if (index < 0 || index >= SLOT_COUNT) return store;
  store.slots[index] = null;
  if (store.active === index) store.active = null;
  writeStore(store);
  return store;
}

/** Rename a slot without touching its state. Returns the resulting store. */
export function renameSlot(index, name) {
  const store = readStore();
  const nm = cleanName(name);
  if (index < 0 || index >= SLOT_COUNT || !store.slots[index] || !nm) return store;
  if (store.slots[index].name !== nm) {
    store.slots[index].name = nm;
    writeStore(store);
  }
  return store;
}

export function setActiveSlot(index) {
  const store = readStore();
  store.active = index === 0 || index === 1 || index === 2 ? index : null;
  writeStore(store);
  return store;
}
