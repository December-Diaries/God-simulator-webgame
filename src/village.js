// The small village west of the clearing: five thatched cottages around a
// fire-pit, a well, and a worn footpath linking the green to the idol's meadow.
//
// This module holds two things:
//   1. the pure layout data + helpers (VILLAGE, trail distance, keep-out tests)
//      that world.js reads while building the terrain, forest, grass and flowers;
//   2. createVillage(), which builds the cottage meshes, props, lights and
//      collision circles once the world exists.
// The villagers themselves live in npc.js.
import * as THREE from 'three';
import { smoothstep } from './util.js';
import { ITEM_KEYS } from './economy.js';

export const HUT_R = 1.5;          // wall radius (metres)
export const HUT_ROOF_R = 2.12;    // thatched eave radius
export const HUT_KEEPOUT = 2.15;   // solid circle for people, the herd and the pilgrim
export const HUT_DOOR_OUT = 2.95;  // where a doorway leg begins (outside the keep-out)
export const HUT_DOOR_IN = 0.42;   // where it ends, just inside the doorway

// Five neighbours in a crescent west of the clearing, doors toward the green.
// Huts face +Z; yaw turns them toward the fire.
// The village sits far across the valley from the clearing (~57 m from the idol,
// a good forest walk away) so the opening story's wanderer really does stumble
// upon the idol by accident. The layout below keeps the same cosy little green.
const GREEN = { x: -52.4, z: 24.0 };
const yawTo = (x, z, tx = GREEN.x, tz = GREEN.z) => Math.atan2(tx - x, tz - z);

export const VILLAGE = {
  center: { x: -52.0, z: 24.0 },
  radius: 16.8,                    // the forest keeps out of this disc
  green: { x: GREEN.x, z: GREEN.z, r: 2.75 },
  firepit: { x: GREEN.x, z: GREEN.z },
  well: { x: -49.1, z: 26.1 },
  // long worn footpath from the clearing's west side, winding through the forest
  // to the village green (the last stretch follows the old approach to the glade)
  trail: [
    { x: -3.7, z: 5.6 }, { x: -6.4, z: 4.8 }, { x: -10.2, z: 5.2 },
    { x: -13.6, z: 6.0 }, { x: -17.0, z: 7.4 }, { x: -20.6, z: 8.0 },
    { x: -24.4, z: 8.6 }, { x: -28.2, z: 8.6 }, { x: -32.0, z: 9.6 },
    { x: -35.6, z: 11.4 }, { x: -39.0, z: 13.2 }, { x: -42.2, z: 15.4 },
    { x: -45.4, z: 19.6 }, { x: -48.8, z: 22.3 }, { x: -51.2, z: 23.9 },
  ],
  huts: [
    { id: 'bram', name: 'Bram', role: 'woodcutter', model: 'Barbarian', tint: [1.01, 0.92, 0.82], h: 1.24,
      x: -57.4, z: 19.0, wall: '#e4c99e', roof: '#c99b55' },
    { id: 'elowen', name: 'Elowen', role: 'herbalist', model: 'Mage', tint: [0.93, 0.95, 1.0], h: 1.2,
      x: -58.8, z: 25.6, wall: '#e8d3ad', roof: '#bd9152' },
    { id: 'garrick', name: 'Garrick', role: 'stonewright', model: 'Knight', tint: [0.88, 0.82, 0.74], h: 1.23,
      x: -54.0, z: 30.2, wall: '#dcc098', roof: '#cfa45c' },
    { id: 'tuck', name: 'Tuck', role: 'fisher', model: 'Rogue', tint: [1.0, 0.94, 0.84], h: 1.15,
      x: -46.8, z: 28.6, wall: '#e6cea6', roof: '#b98d50' },
    { id: 'nessa', name: 'Nessa', role: 'shepherd', model: 'Barbarian', tint: [0.94, 0.97, 0.9], h: 1.19,
      x: -46.2, z: 20.2, wall: '#e1c79b', roof: '#c79c58' },
    // the shopkeeper couple's own cottages, set apart from the rest
    { id: 'orrin', name: 'Orrin', role: 'shopkeeper', model: 'Rogue', tint: [1.0, 0.86, 0.74], h: 1.21,
      x: -51.0, z: 15.5, wall: '#e6cfa8', roof: '#c79a58', shopkeeper: true, shiftIndex: 0 },
    { id: 'mara', name: 'Mara', role: "shopkeeper's wife", model: 'Mage', tint: [1.02, 0.88, 0.82], h: 1.17,
      x: -64.0, z: 21.0, wall: '#e9d2ab', roof: '#bd9152', shopkeeper: true, shiftIndex: 1 },
  ],
};
for (const h of VILLAGE.huts) {
  h.yaw = yawTo(h.x, h.z);
  h.dx = Math.sin(h.yaw);
  h.dz = Math.cos(h.yaw);
  // doorway-leg spots: just outside the keep-out circle, and just inside the door
  h.door = { x: h.x + h.dx * HUT_DOOR_OUT, z: h.z + h.dz * HUT_DOOR_OUT };
  h.inside = { x: h.x + h.dx * HUT_DOOR_IN, z: h.z + h.dz * HUT_DOOR_IN };
}

// The village shop: a small awned stall on the green, kept by Orrin in the
// morning and his wife Mara in the afternoon; closed at night.
export const SHOP = {
  x: -44.5, z: 11.5,   // a clearing of its own, south-east of the green, away from cottages & routes
  r: 1.05,           // solid circle at the counter
  open: 8.0, close: 19.4,
  shifts: [[8.0, 13.6], [13.6, 19.4]],
  till: 45,          // coins in the till to buy produce with
};
SHOP.yaw = yawTo(SHOP.x, SHOP.z);
SHOP.dx = Math.sin(SHOP.yaw); SHOP.dz = Math.cos(SHOP.yaw);
SHOP.customer = { x: SHOP.x + SHOP.dx * 2.2, z: SHOP.z + SHOP.dz * 2.2 };
SHOP.seller = { x: SHOP.x - SHOP.dx * 1.38, z: SHOP.z - SHOP.dz * 1.38 };
SHOP.back = { x: SHOP.x - SHOP.dx * 2.35, z: SHOP.z - SHOP.dz * 2.35 };
SHOP.isOpen = (tod) => tod >= SHOP.open && tod < SHOP.close;
SHOP.keeperOnShift = (index, tod) => {
  const sh = SHOP.shifts[index]; if (!sh) return false;
  return tod >= sh[0] && tod < sh[1];
};

// Sheds and coops: one reserved plot per cottage, each set at least ~2 m clear of
// every other building, off the footpath and out of the door-front routes.
export const SHED_R_BIG = 1.2;    // shed (goats, cows)   3 logs
export const SHED_R_SMALL = 0.9;  // coop (chickens)      2 logs
const SHED_LAYOUT = {
  bram: { shed: [-55.95, 13.7], coop: [-62.02, 16.2] },
  elowen: { shed: [-64.04, 26.91], coop: [-61.87, 30.04] },
  garrick: { shed: [-55.35, 35.43], coop: [-58.46, 33.24] },
  tuck: { shed: [-42.63, 32.03], coop: [-41.4, 28.43] },
  nessa: { shed: [-43.35, 15.8], coop: [-44.05, 24.55] },
  orrin: { shed: [-50.12, 10.17], coop: [-53.85, 10.92] },
  mara: { shed: [-66.2, 16.1], coop: [-65.3, 12.8] },
};
VILLAGE.sheds = {};
for (const h of VILLAGE.huts) {
  const row = SHED_LAYOUT[h.id];
  const off = !row;
  const mk = (kind, r) => {
    const x = row ? row[kind][0] : h.x, z = row ? row[kind][1] : h.z;
    const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz);
    return {
      kind, x, z, r, owner: h.id, yaw, dx: dx / d, dz: dz / d,
      knock: { x: x + (dx / d) * (r + 0.66), z: z + (dz / d) * (r + 0.66) },
      front: { x: x + (dx / d) * (r + 0.42), z: z + (dz / d) * (r + 0.42) },
    };
  };
  VILLAGE.sheds[h.id] = { shed: mk('shed', SHED_R_BIG), coop: mk('coop', SHED_R_SMALL) };
}

// Reserve a few plots for NEW cottages, each in its own clear patch of the glade.
// Villagers who grow rich enough raise a rental cottage on one; a newcomer then rents it.
VILLAGE.plots = [
  { id: 'plot1', x: -39.5, z: 22.5, reservedName: 'Rowan' },
  { id: 'plot2', x: -60.5, z: 11.0, reservedName: 'Hazel' },
  { id: 'plot3', x: -49.0, z: 36.0, reservedName: 'Finn' },
].map((p) => {
  const yaw = yawTo(p.x, p.z);
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  return {
    ...p, yaw, dx, dz, r: HUT_KEEPOUT,
    knock: { x: p.x + dx * (HUT_KEEPOUT + 0.75), z: p.z + dz * (HUT_KEEPOUT + 0.75) },
    claimedBy: null, claimedName: null, sessions: 0, built: false, hutId: null, solid: false,
  };
});
const ALL_SHEDS = [];
for (const id of Object.keys(VILLAGE.sheds)) for (const k of ['shed', 'coop']) ALL_SHEDS.push(VILLAGE.sheds[id][k]);

// ---- pure layout helpers (used by world.js while generating terrain & flora) ----
export function distToTrail(x, z) {
  const pts = VILLAGE.trail;
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const vx = b.x - a.x, vz = b.z - a.z;
    const l2 = vx * vx + vz * vz || 1e-9;
    let t = ((x - a.x) * vx + (z - a.z) * vz) / l2;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const d = Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t));
    if (d < best) best = d;
  }
  return best;
}

/** Bare trodden earth: inside a cottage, on the green, around the well, along the trail. */
export function onVillageDirt(x, z) {
  for (const h of VILLAGE.huts) if (Math.hypot(x - h.x, z - h.z) < 2.0) return true;
  for (const sp of ALL_SHEDS) if (Math.hypot(x - sp.x, z - sp.z) < sp.r + 0.3) return true;
  if (Math.hypot(x - SHOP.x, z - SHOP.z) < 1.9) return true;
  if (Math.hypot(x - VILLAGE.green.x, z - VILLAGE.green.z) < VILLAGE.green.r + 0.35) return true;
  if (Math.hypot(x - VILLAGE.well.x, z - VILLAGE.well.z) < 1.15) return true;
  if (distToTrail(x, z) < 0.8) return true;
  return false;
}

// an open meadow band links the clearing's west side to a little meadow knoll
// part-way along the trail (the rest of the walk to the village is forest path)
const GLADE_LINK = { ax: -11.0, az: 6.6, bx: -27.0, bz: 12.5, r: 7.2 };
function distToGladeLink(x, z) {
  const vx = GLADE_LINK.bx - GLADE_LINK.ax, vz = GLADE_LINK.bz - GLADE_LINK.az;
  const l2 = vx * vx + vz * vz || 1e-9;
  let t = ((x - GLADE_LINK.ax) * vx + (z - GLADE_LINK.az) * vz) / l2;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  return Math.hypot(x - (GLADE_LINK.ax + vx * t), z - (GLADE_LINK.az + vz * t));
}

/** Trees and tall bushes keep out of the village glade, its meadow link and the footpath. */
export function villageTreeBlocked(x, z) {
  if (Math.hypot(x - VILLAGE.center.x, z - VILLAGE.center.z) < VILLAGE.radius) return true;
  if (distToGladeLink(x, z) < GLADE_LINK.r) return true;
  if (distToTrail(x, z) < 2.7) return true;
  return false;
}

/** Grass & flowers stay off the trodden dirt but grow everywhere else in the village. */
export function villageFloraSkip(x, z) { return onVillageDirt(x, z); }

/** Earthy tint blended into the terrain colours in world.js. */
export function villageGroundTint(x, z, n2) {
  let k = 0;
  const td = distToTrail(x, z);
  if (td < 1.6) k = Math.max(k, (1 - smoothstep(0.35, 1.5, td + (n2 - 0.5) * 0.35)) * 0.56);
  const gd = Math.hypot(x - VILLAGE.green.x, z - VILLAGE.green.z);
  if (gd < 4.4) k = Math.max(k, (1 - smoothstep(1.7, 4.2, gd + (n2 - 0.5) * 1.1)) * 0.6);
  for (const h of VILLAGE.huts) {
    const hd = Math.hypot(x - h.x, z - h.z);
    if (hd < 2.9) k = Math.max(k, (1 - smoothstep(1.8, 2.85, hd + (n2 - 0.5) * 0.5)) * 0.5);
  }
  return k;
}

// ---------------------------------------------------------------------------
//  Building the village
// ---------------------------------------------------------------------------
const mat = (color, rough = 0.94, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: true, ...extra });

function shadow(m) { m.castShadow = true; m.receiveShadow = true; return m; }
function box(parent, w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
}
function cyl(parent, rt, rb, h, seg, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
}

const MAT = {
  stone: mat('#8f8b7c', 0.98),
  stoneDark: mat('#726e62', 0.98),
  wood: mat('#7b5335'),
  woodDark: mat('#5a3c27'),
  timber: mat('#6b4a30'),
  logEnd: mat('#d9b784'),
  door: mat('#2c2118', 0.98),
  ember: new THREE.MeshStandardMaterial({ color: '#3a2416', emissive: '#ff8a3a', emissiveIntensity: 0.9, roughness: 1, flatShading: true }),
  water: new THREE.MeshStandardMaterial({ color: '#28414f', roughness: 0.25, metalness: 0.1 }),
  rope: mat('#b49a6c', 1),
};

function makeLogMesh(len = 0.62, r = 0.085, material = MAT.wood) {
  const g = new THREE.Group();
  const body = shadow(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, len, 8, 1), material));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.88, 8), MAT.logEnd);
    cap.position.x = s * len * 0.501;
    cap.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(cap);
  }
  return g;
}

function buildHut(spec, index) {
  const g = new THREE.Group();
  g.name = `Hut_${spec.id}`;
  const wallMat = mat(spec.wall, 0.96);
  const roofMat = mat(spec.roof, 0.97);
  const roofDark = mat(new THREE.Color(spec.roof).multiplyScalar(0.82), 0.97);

  // stone footing + plaster wall
  cyl(g, HUT_R + 0.24, HUT_R + 0.3, 0.2, 12, MAT.stone, 0, 0.07, 0);
  cyl(g, HUT_R + 0.02, HUT_R + 0.04, 0.34, 12, MAT.stoneDark, 0, 0.28, 0);
  cyl(g, HUT_R, HUT_R + 0.01, 1.34, 12, wallMat, 0, 1.1, 0);

  // timber frame: posts + ring beam (leave the front bay open for the door)
  const NP = 9;
  for (let i = 0; i < NP; i++) {
    const a = (i / NP) * Math.PI * 2 + 0.19;
    let da = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (da < 0.34) continue; // door bay
    const px = Math.sin(a) * (HUT_R + 0.03), pz = Math.cos(a) * (HUT_R + 0.03);
    box(g, 0.09, 1.56, 0.09, MAT.timber, px, 0.95, pz, 0, a, 0);
    const na = ((i + 1) / NP) * Math.PI * 2 + 0.19;
    // skip the chord that would cross the doorway
    if (Math.abs(Math.atan2(Math.sin(na), Math.cos(na))) < 0.34) continue;
    const mx = (Math.sin(a) + Math.sin(na)) * 0.5 * (HUT_R + 0.04);
    const mz = (Math.cos(a) + Math.cos(na)) * 0.5 * (HUT_R + 0.04);
    const chord = Math.hypot(Math.sin(na) - Math.sin(a), Math.cos(na) - Math.cos(a)) * (HUT_R + 0.04) + 0.06;
    box(g, chord, 0.085, 0.085, MAT.timber, mx, 1.62, mz, 0, (a + na) * 0.5 + Math.PI / 2, 0);
  }

  // door: timber frame, dark opening, step stone, little porch
  for (const sx of [-1, 1]) box(g, 0.11, 1.4, 0.13, MAT.woodDark, sx * 0.46, 0.9, 1.5, 0, 0, 0);
  box(g, 1.1, 0.13, 0.15, MAT.woodDark, 0, 1.58, 1.5, 0, 0, 0);
  box(g, 0.78, 1.3, 0.06, MAT.door, 0, 0.87, 1.485, 0, 0, 0);
  cyl(g, 0.36, 0.4, 0.09, 9, MAT.stone, 0, 0.035, 1.84, 0, 0, 0);
  const px = 0.7, pz = 2.02;
  for (const sx of [-1, 1]) box(g, 0.1, 1.62, 0.1, MAT.wood, sx * px, 0.81, pz, 0, 0, 0);
  box(g, 1.92, 0.09, 0.12, MAT.woodDark, 0, 1.64, pz, 0, 0, 0);
  // porch fringe roof sloping back to the wall
  box(g, 2.02, 0.085, 0.9, roofDark, 0, 1.63, 1.78, 0.3, 0, 0);
  box(g, 1.9, 0.08, 0.42, roofMat, 0, 1.76, 1.52, 0.3, 0, 0);

  // round windows with warm panes that glow after dusk
  const winMat = new THREE.MeshStandardMaterial({ color: '#3a2e22', emissive: '#ffb65a', emissiveIntensity: 0.25, roughness: 0.8, flatShading: true });
  for (const a of [-1.16, 1.16]) {
    const r = HUT_R + 0.015;
    const wx = Math.sin(a) * r, wz = Math.cos(a) * r;
    const w = new THREE.Group();
    w.position.set(wx, 1.05, wz);
    w.rotation.y = a;
    box(w, 0.46, 0.48, 0.07, MAT.woodDark, 0, 0, 0.01);
    box(w, 0.33, 0.35, 0.07, winMat, 0, 0, 0.025);
    box(w, 0.05, 0.4, 0.08, MAT.woodDark, 0, 0, 0.03);
    box(w, 0.4, 0.05, 0.08, MAT.woodDark, 0, 0, 0.03);
    g.add(w);
  }

  // layered thatch roof
  const eaveY = 1.7;
  const roof = shadow(new THREE.Mesh(new THREE.ConeGeometry(HUT_ROOF_R, 1.64, 12, 1, false), roofMat));
  roof.position.y = eaveY + 0.82; roof.rotation.y = index * 0.37; g.add(roof);
  const collar = shadow(new THREE.Mesh(new THREE.ConeGeometry(HUT_ROOF_R + 0.05, 0.56, 12, 1, true), roofDark));
  collar.position.y = eaveY + 0.24; collar.rotation.y = index * 0.37 + Math.PI / 12; g.add(collar);
  const band = shadow(new THREE.Mesh(new THREE.ConeGeometry(HUT_ROOF_R * 0.62, 0.62, 12, 1, true), roofMat));
  band.position.y = eaveY + 1.16; g.add(band);
  cyl(g, 0.1, 0.13, 0.34, 7, MAT.woodDark, 0, eaveY + 1.68, 0);

  // squat chimney poking through the roof (back-right)
  cyl(g, 0.15, 0.19, 1.0, 7, MAT.stone, 0.86, 2.72, -0.52);
  cyl(g, 0.2, 0.2, 0.1, 7, MAT.stoneDark, 0.86, 3.24, -0.52);

  // firewood stack beside the door — grows as the household is given wood
  const pile = new THREE.Group();
  pile.position.set(1.62, 0, 0.72);
  pile.rotation.y = 0.35;
  g.add(pile);
  const pileLogs = [];
  const pushLog = (n) => {
    const row = Math.floor(n / 2), col = n % 2;
    const l = makeLogMesh(0.62, 0.085, n % 2 ? MAT.woodDark : MAT.wood);
    l.position.set(0, 0.09 + row * 0.15, (col - 0.5) * 0.18);
    l.rotation.y = (n % 3 - 1) * 0.08;
    pile.add(l);
    pileLogs.push(l);
  };
  const addWood = () => {
    if (pileLogs.length >= 7) { // cycle the bottom row away so the stack never gets silly
      const old = pileLogs.shift();
      pile.remove(old);
    }
    pushLog(pileLogs.length);
  };
  const setWood = (count) => {
    for (const l of pileLogs) pile.remove(l);
    pileLogs.length = 0;
    const n = Math.max(0, Math.min(7, Math.floor(Number(count) || 0)));
    for (let i = 0; i < n; i++) pushLog(i);
  };
  setWood(2);

  return { group: g, winMat, pile, addWood, setWood };
}

// ---------------------------------------------------------------------------
export function createVillage({ world, scene }) {
  const root = new THREE.Group();
  root.name = 'Village';
  scene.add(root);
  const gy = (x, z) => world.groundHeight(x, z) - 0.02;

  const huts = [];
  for (let i = 0; i < VILLAGE.huts.length; i++) {
    const spec = VILLAGE.huts[i];
    const b = buildHut(spec, i);
    const baseY = gy(spec.x, spec.z);
    b.group.position.set(spec.x, baseY, spec.z);
    b.group.rotation.y = spec.yaw;
    root.add(b.group);
    const h = {
      ...spec, index: i, group: b.group, winMat: b.winMat,
      addWood: () => { h.woodCount = Math.min(9, h.woodCount + 1); b.addWood(); },
      setWood: (n) => { h.woodCount = Math.max(0, Math.min(9, Math.floor(Number(n) || 0))); b.setWood(Math.min(7, h.woodCount)); },
      baseY, woodCount: 2, fire: 0,
    };
    // world-space helpers for walking in through the door and for the fire's glow
    h.door = { x: spec.door.x, z: spec.door.z };
    h.inside = { x: spec.inside.x, z: spec.inside.z };
    h.sleep = { x: spec.x + spec.dx * 0.62, z: spec.z + spec.dz * 0.62 };
    h.knock = { x: spec.x + spec.dx * 3.6, z: spec.z + spec.dz * 3.6 };
    huts.push(h);
  }

  // ---- campfire on the green ----
  const fp = VILLAGE.firepit;
  const fpY = world.groundHeight(fp.x, fp.z) - 0.01;
  const fire = new THREE.Group();
  fire.position.set(fp.x, fpY, fp.z);
  root.add(fire);
  // ring of hearth stones
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const s = shadow(new THREE.Mesh(new THREE.DodecahedronGeometry(0.17 + (i % 2) * 0.03, 0), MAT.stone));
    s.position.set(Math.cos(a) * 0.56, 0.07, Math.sin(a) * 0.56);
    s.scale.set(1.15, 0.72, 1);
    s.rotation.set(a, a * 2, 0);
    fire.add(s);
  }
  // ash bed + crossed logs + embers
  cyl(fire, 0.47, 0.5, 0.05, 10, MAT.stoneDark, 0, 0.025, 0);
  const ember = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.06, 8), MAT.ember));
  ember.position.y = 0.065; fire.add(ember);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const l = makeLogMesh(0.56, 0.07, i % 2 ? MAT.woodDark : MAT.wood);
    l.position.set(Math.cos(a) * 0.16, 0.15 + (i % 2) * 0.05, Math.sin(a) * 0.16);
    l.rotation.set(0, -a, 0.62);
    fire.add(l);
  }
  // a little flame: two crossed emissive cones that flicker
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ffb24a', transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false, fog: false });
  const flameMat2 = new THREE.MeshBasicMaterial({ color: '#ffe39a', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false });
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.15 - i * 0.03, 0.44 - i * 0.06, 6), i === 0 ? flameMat : flameMat2);
    f.position.set((i - 1) * 0.08, 0.36, (i % 2 ? 0.05 : -0.04));
    fire.add(f); flames.push(f);
  }
  const fireLight = new THREE.PointLight('#ff9a48', 0.6, 11, 2);
  fireLight.position.set(0, 0.7, 0);
  fire.add(fireLight);

  // two log benches by the fire
  const benchAngles = [1.02, 3.72];
  for (const a of benchAngles) {
    const l = makeLogMesh(1.08, 0.16, MAT.wood);
    l.position.set(fp.x + Math.sin(a) * 1.42, fpY + 0.15, fp.z + Math.cos(a) * 1.42);
    l.rotation.y = a + Math.PI / 2;
    root.add(l);
  }

  // ---- the well ----
  const wl = VILLAGE.well;
  const wY = world.groundHeight(wl.x, wl.z) - 0.02;
  const well = new THREE.Group();
  well.position.set(wl.x, wY, wl.z);
  well.rotation.y = 0.5;
  root.add(well);
  cyl(well, 0.66, 0.72, 0.62, 11, MAT.stone, 0, 0.3, 0);
  cyl(well, 0.5, 0.5, 0.05, 11, MAT.water, 0, 0.58, 0);
  cyl(well, 0.74, 0.74, 0.09, 11, MAT.stoneDark, 0, 0.64, 0);
  for (const sx of [-1, 1]) box(well, 0.1, 1.72, 0.1, MAT.wood, sx * 0.6, 0.9, 0);
  box(well, 1.4, 0.09, 0.09, MAT.woodDark, 0, 1.0, 0);
  cyl(well, 0.055, 0.055, 1.25, 7, MAT.woodDark, 0, 1.0, 0, 0, 0, Math.PI / 2);
  // little pitched roof
  box(well, 1.0, 0.07, 1.5, MAT.woodDark, -0.42, 1.9, 0, 0, 0, 0.52);
  box(well, 1.0, 0.07, 1.5, MAT.wood, 0.42, 1.9, 0, 0, 0, -0.52);
  // rope + bucket
  cyl(well, 0.02, 0.02, 0.42, 5, MAT.rope, 0.12, 0.78, 0);
  cyl(well, 0.12, 0.1, 0.2, 8, MAT.woodDark, 0.12, 0.56, 0);

  // ---- flat stepping stones along the trail (decorative, walkable) ----
  const slabMat = new THREE.MeshStandardMaterial({ color: '#b6a78a', roughness: 0.98, metalness: 0, flatShading: true });
  const trail = VILLAGE.trail;
  let slabN = 0;
  for (let i = 0; i < trail.length - 1; i++) {
    const a = trail[i], b = trail[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / 1.35));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const x = a.x + (b.x - a.x) * t + Math.sin(i * 3.1 + k * 1.7) * 0.26;
      const z = a.z + (b.z - a.z) * t + Math.cos(i * 2.3 + k * 2.1) * 0.26;
      const s = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.34 + (slabN % 3) * 0.05, 0.37 + (slabN % 3) * 0.05, 0.07, 8), slabMat));
      s.position.set(x, world.groundHeight(x, z) + 0.012, z);
      s.rotation.y = slabN * 0.7;
      root.add(s);
      slabN++;
    }
  }

  // ---- gathering spots on the green (ring around the fire, clear of the benches) ----
  const spots = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.25;
    spots.push({ x: fp.x + Math.sin(a) * 1.72, z: fp.z + Math.cos(a) * 1.72, a });
  }
  // three wider standing spots on the green rim — good for preaching to a crowd
  const pulpitSpots = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    pulpitSpots.push({ x: fp.x + Math.sin(a) * 2.75, z: fp.z + Math.cos(a) * 2.75 });
  }

  // ---- the village shop: a cozy timber market stall - slow stone footing, plank-front
  //      counter with a dark warm top, striped terracotta/cream awning with scalloped
  //      valance, hanging swing sign with a brass coin, shelves of jars/loaves/sacks
  //      behind the seller, a warm lantern and a thatched stock lean-to at the back ----
  const shop = { ...SHOP, till: SHOP.till, built: true, stock: Object.fromEntries(ITEM_KEYS.map((k) => [k, 0])) };
  {
    const g = new THREE.Group();
    g.name = 'VillageShop';
    g.position.set(SHOP.x, world.groundHeight(SHOP.x, SHOP.z) - 0.02, SHOP.z);
    g.rotation.y = SHOP.yaw;

    // warm, matte palette — nothing bright/white (the old counter top & basket used an
    // undefined MAT.woodLight and rendered as raw unlit white boxes)
    const wood = mat('#7a5334', 0.94), woodMid = mat('#6b4a30', 0.95), woodDark = mat('#573a26', 0.95);
    const woodWarm = mat('#8f6440', 0.94), woodPale = mat('#a3764e', 0.94);
    const stone = mat('#8f8b7c', 0.98), stoneDark = mat('#726e62', 0.98);
    const terra = mat('#b8593d', 0.95), cream = mat('#e0c496', 0.95);
    const clothSide = { side: THREE.DoubleSide };
    const cream2 = mat('#e0c496', 0.95, clothSide), terra2 = mat('#b8593d', 0.95, clothSide);
    const thatch = mat('#c99b55', 0.97), thatchDark = mat('#b08648', 0.97);
    const brass = mat('#c8963e', 0.5, { metalness: 0.35 });
    const iron = mat('#3c3a38', 0.75, { metalness: 0.25 });
    const rope = mat('#8a6f4a', 1);
    const sack = mat('#c7ad7f', 0.98), sackDark = mat('#b09467', 0.98);
    const loafMat = mat('#c58a45', 0.9), loafDark = mat('#ab7239', 0.9);
    const eggMat = mat('#e6d3ae', 0.86);
    const greenMat = mat('#7e9a55', 0.95), greenDark = mat('#688244', 0.95);
    const redMat = mat('#bd5a3f', 0.9);
    const jugA = mat('#b3a186', 0.82), jugB = mat('#7e8f97', 0.82);
    const lanternGlow = new THREE.MeshStandardMaterial({ color: '#ffe0a0', emissive: '#ffb45a', emissiveIntensity: 0.8, roughness: 0.5, flatShading: true });

    // ---- stone footing + little flagstone step ----
    box(g, 2.6, 0.1, 1.9, stoneDark, 0, 0.05, -0.1);
    box(g, 1.7, 0.07, 0.5, stone, 0, 0.035, 1.04, 0, 0.06, 0);
    box(g, 2.3, 0.05, 0.13, stone, 0, 0.03, 0.72, 0, -0.04, 0);

    // ---- counter: timber cabinet, plank front, cross-braced sides, dark plank top ----
    box(g, 2.22, 0.84, 0.48, woodMid, 0, 0.52, 0.27);
    for (let i = 0; i < 7; i++) {                        // 7 front boards, alternating tones
      const px = -0.9 + i * 0.3;
      const pm = i % 3 === 0 ? woodWarm : i % 3 === 1 ? wood : woodMid;
      box(g, 0.282, 0.72, 0.045, pm, px, 0.545, 0.525 + (i % 2) * 0.008);
    }
    box(g, 2.32, 0.075, 0.11, woodDark, 0, 0.155, 0.545);       // bottom rail
    box(g, 2.34, 0.07, 0.1, woodDark, 0, 0.955, 0.535);         // top rail under the counter top
    for (const sx of [-1, 1]) {                                 // side panels + diagonal braces
      box(g, 0.045, 0.78, 0.46, woodMid, sx * 1.115, 0.54, 0.27);
      box(g, 0.05, 0.055, 0.76, woodDark, sx * 1.145, 0.55, 0.27, 0.85, 0, 0);
      box(g, 0.05, 0.055, 0.76, woodDark, sx * 1.145, 0.55, 0.27, -0.85, 0, 0);
    }
    for (let i = 0; i < 5; i++) {                        // counter top: 5 dark-warm boards
      const px = -0.92 + i * 0.46;
      box(g, 0.442, 0.06, 0.66, i % 2 ? wood : woodWarm, px, 1.0, 0.24);
    }
    box(g, 2.38, 0.075, 0.06, woodDark, 0, 0.985, 0.565);       // front lip rail

    // ---- four timber posts on stone feet + top beams + knee braces ----
    for (const sx of [-1.14, 1.14]) {
      box(g, 0.2, 0.15, 0.2, stone, sx, 0.17, 0.52); box(g, 0.115, 2.0, 0.115, woodDark, sx, 1.13, 0.52);
      box(g, 0.2, 0.15, 0.2, stone, sx, 0.17, -0.72); box(g, 0.115, 2.3, 0.115, woodDark, sx, 1.28, -0.72);
    }
    box(g, 2.5, 0.09, 0.09, woodDark, 0, 2.08, 0.52);           // front beam
    box(g, 2.5, 0.09, 0.09, woodDark, 0, 2.36, -0.72);          // back beam
    for (const sx of [-1, 1]) {
      box(g, 0.075, 0.075, 1.32, woodMid, sx * 1.14, 2.215, -0.1, 0.2, 0, 0); // side beam along the awning slope
      box(g, 0.06, 0.42, 0.06, woodDark, sx * 1.02, 1.86, 0.52, 0, 0, sx * -0.72);
      box(g, 0.06, 0.42, 0.06, woodDark, sx * 1.02, 2.1, -0.72, 0, 0, sx * -0.72);
    }

    // ---- striped awning sloping to the customer side, scalloped valance, side drops ----
    const awTilt = 0.16, awY = 2.27, awZ = 0.02;
    for (let i = 0; i < 8; i++) {
      const px = -1.05 + i * 0.3;
      box(g, 0.305, 0.05, 1.72, i % 2 ? cream : terra, px, awY, awZ, awTilt, 0, 0);
    }
    box(g, 2.42, 0.065, 0.06, woodDark, 0, 2.14, 0.87);         // front beam under the scallops
    const scallopGeo = new THREE.CircleGeometry(0.152, 9, Math.PI, Math.PI);
    for (let i = 0; i < 8; i++) {
      const sc = shadow(new THREE.Mesh(scallopGeo, i % 2 ? cream2 : terra2));
      sc.position.set(-1.05 + i * 0.3, 2.11, 0.885);
      sc.castShadow = false; // flat cloth card — no hard shadow edge
      g.add(sc);
    }
    for (const sx of [-1.205, 1.205]) box(g, 0.03, 0.26, 1.66, cream, sx, 2.13, awZ, awTilt, 0, 0);
    box(g, 2.46, 0.06, 0.09, woodDark, 0, 2.4, -0.82);          // back ridge pole

    // ---- hanging swing sign with a brass coin ----
    for (const sx of [-0.32, 0.32]) box(g, 0.018, 0.17, 0.018, rope, sx, 2.02, 0.9, 0.08, 0, 0);
    box(g, 1.08, 0.42, 0.05, woodDark, 0, 1.74, 0.9, 0.08, 0, 0);
    box(g, 0.94, 0.3, 0.045, woodPale, 0, 1.74, 0.922, 0.08, 0, 0);
    const coin = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.035, 14), brass));
    coin.rotation.x = Math.PI / 2 - 0.08; coin.position.set(0, 1.74, 0.95); g.add(coin);
    const coinIn = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.036, 12), mat('#e2b756', 0.45, { metalness: 0.4 })));
    coinIn.rotation.x = Math.PI / 2 - 0.08; coinIn.position.set(0, 1.74, 0.955); g.add(coinIn);
    for (const sx of [-0.4, 0.4]) {
      const stud = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), brass));
      stud.position.set(sx, 1.74, 0.948); g.add(stud);
    }

    // ---- helpers for wares ----
    const jar = (gx, gy, gz, col, h) => {
      cyl(g, 0.072, 0.082, h, 8, mat(col, 0.86), gx, gy + h / 2, gz);
      cyl(g, 0.058, 0.068, 0.03, 8, mat('#c9a173', 0.95), gx, gy + h + 0.015, gz);
    };
    const loaf = (gx, gy, gz, s = 1) => {
      const m = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 5), s < 1.12 ? loafDark : loafMat));
      m.scale.set(1.35 * s, 0.75 * s, 0.95 * s); m.position.set(gx, gy + 0.07 * s, gz); g.add(m);
    };
    const sackAt = (gx, gy, gz, m, s = 1) => {
      cyl(g, 0.11 * s, 0.14 * s, 0.24 * s, 8, m, gx, gy + 0.12 * s, gz);
      cyl(g, 0.05 * s, 0.075 * s, 0.08 * s, 7, m, gx, gy + 0.27 * s, gz);
      cyl(g, 0.07 * s, 0.07 * s, 0.025 * s, 7, rope, gx, gy + 0.235 * s, gz);
    };

    // ---- tall stock shelves against the back (behind the seller's spot) ----
    for (const sx of [-1.06, 1.06]) box(g, 0.08, 1.66, 0.08, woodDark, sx, 0.93, -1.95);
    for (let i = 0; i < 5; i++) box(g, 0.42, 1.55, 0.04, i % 2 ? woodMid : wood, -0.84 + i * 0.42, 0.95, -2.11);
    box(g, 2.16, 0.05, 0.32, woodMid, 0, 0.95, -1.95);
    box(g, 2.16, 0.05, 0.32, woodMid, 0, 1.3, -1.95);
    box(g, 2.16, 0.05, 0.32, woodMid, 0, 1.63, -1.95);
    // top shelf (surface y = 1.655)
    jar(-0.82, 1.655, -1.93, '#d9a95c', 0.19); jar(-0.6, 1.655, -1.93, '#b85c4a', 0.16);
    jar(-0.39, 1.655, -1.93, '#7f9a56', 0.2); jar(-0.17, 1.655, -1.93, '#b3a186', 0.18);
    jar(0.05, 1.655, -1.93, '#7e8f97', 0.21); sackAt(0.36, 1.655, -1.93, sack, 0.72); sackAt(0.62, 1.655, -1.93, sackDark, 0.64);
    jar(0.85, 1.655, -1.93, '#d9a95c', 0.17);
    // middle shelf (surface y = 1.325)
    loaf(-0.82, 1.325, -1.93, 1.25); loaf(-0.47, 1.325, -1.93, 1.15); loaf(-0.13, 1.325, -1.93, 1.3);
    cyl(g, 0.13, 0.13, 0.09, 10, mat('#d8ab5c', 0.85), 0.24, 1.37, -1.93);        // cheese wheel
    jar(0.54, 1.325, -1.93, '#b3a186', 0.17);
    jar(0.83, 1.325, -1.93, '#7f9a56', 0.19);
    // bottom shelf (surface y = 0.975)
    sackAt(-0.78, 0.975, -1.93, sack, 0.95); sackAt(-0.42, 0.975, -1.93, sackDark, 0.85);
    box(g, 0.46, 0.34, 0.3, woodWarm, 0.08, 1.145, -1.93, 0, 0.05, 0); loaf(0.08, 1.31, -1.93, 1.1);
    jar(0.52, 0.975, -1.93, '#b85c4a', 0.2); jar(0.78, 0.975, -1.93, '#b3a186', 0.18);

    // ---- wares on the counter top (surface y ≈ 1.03) ----
    // woven egg basket (kept named 'egg-basket')
    const basket = new THREE.Group(); basket.name = 'egg-basket'; basket.position.set(-0.66, 1.03, 0.24); g.add(basket);
    cyl(basket, 0.195, 0.15, 0.15, 10, mat('#b98a55', 0.95), 0, 0.075, 0);
    const rim = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 6, 12), mat('#9a7040', 0.95)));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.15; basket.add(rim);
    cyl(basket, 0.15, 0.15, 0.035, 10, mat('#d2ad6b', 0.97), 0, 0.145, 0);
    for (const [ex, ey, ez] of [[-0.075, 0.185, 0.03], [0, 0.195, 0.055], [0.075, 0.185, 0.025], [-0.035, 0.185, -0.045], [0.04, 0.185, -0.04]]) {
      const egg = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 5), eggMat));
      egg.scale.set(0.78, 1.05, 0.78); egg.position.set(ex, ey, ez); basket.add(egg);
    }
    // stoneware milk jugs with cloth caps
    const jug = (gx, gy, gz, m, cap) => {
      cyl(g, 0.075, 0.11, 0.24, 10, m, gx, gy + 0.12, gz);
      cyl(g, 0.05, 0.066, 0.075, 8, m, gx, gy + 0.275, gz);
      cyl(g, 0.062, 0.055, 0.03, 8, cap, gx, gy + 0.322, gz);
      const hd = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 6, 8, Math.PI), m));
      hd.position.set(gx + 0.095, gy + 0.2, gz); hd.rotation.z = -Math.PI / 2; g.add(hd);
    };
    jug(-0.16, 1.03, 0.2, jugA, mat('#e0c496', 0.95));
    jug(0.02, 1.03, 0.13, jugB, mat('#c9b58f', 0.95));
    // brass balance scale
    box(g, 0.17, 0.035, 0.11, woodDark, 0.24, 1.048, 0.33, 0, 0.08, 0);
    cyl(g, 0.012, 0.012, 0.25, 6, brass, 0.24, 1.185, 0.33);
    box(g, 0.27, 0.018, 0.018, brass, 0.24, 1.305, 0.33, 0, 0.08, 0);
    for (const sx of [-0.12, 0.12]) {
      box(g, 0.008, 0.11, 0.008, rope, 0.24 + sx, 1.25, 0.33);
      cyl(g, 0.058, 0.036, 0.03, 9, brass, 0.24 + sx, 1.185, 0.33);
    }
    // produce crate: cabbages and apples
    const crate = new THREE.Group(); crate.position.set(0.68, 1.03, 0.24); crate.rotation.y = -0.06; g.add(crate);
    box(crate, 0.5, 0.032, 0.34, woodDark, 0, 0.016, 0);
    box(crate, 0.5, 0.1, 0.03, woodMid, 0, 0.07, 0.155); box(crate, 0.5, 0.1, 0.03, woodMid, 0, 0.07, -0.155);
    box(crate, 0.03, 0.1, 0.34, woodMid, -0.235, 0.07, 0); box(crate, 0.03, 0.1, 0.34, woodMid, 0.235, 0.07, 0);
    for (const [cx, cy, cz, r, m] of [[-0.13, 0.115, 0.02, 0.075, greenMat], [0.01, 0.125, 0.04, 0.08, greenDark], [0.14, 0.11, -0.02, 0.068, greenMat], [-0.06, 0.085, -0.09, 0.045, redMat], [0.1, 0.085, -0.095, 0.045, redMat], [0.02, 0.085, 0.095, 0.043, redMat]]) {
      const p = shadow(new THREE.Mesh(new THREE.SphereGeometry(r, 7, 5), m)); p.position.set(cx, cy, cz); crate.add(p);
    }

    // ---- hanging lantern + warm night glow ----
    box(g, 0.02, 0.12, 0.02, iron, 0.95, 2.11, 0.74);
    cyl(g, 0.06, 0.085, 0.045, 6, iron, 0.95, 2.035, 0.74);
    cyl(g, 0.055, 0.065, 0.14, 6, lanternGlow, 0.95, 1.94, 0.74);
    cyl(g, 0.065, 0.05, 0.035, 6, iron, 0.95, 1.855, 0.74);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      box(g, 0.012, 0.145, 0.012, iron, 0.95 + Math.cos(a) * 0.068, 1.94, 0.74 + Math.sin(a) * 0.068);
    }
    const lanternLight = new THREE.PointLight('#ffb45e', 0.15, 5.5, 2);
    lanternLight.position.set(0.95, 1.95, 0.74);
    g.add(lanternLight);
    shop.lanternMat = lanternGlow; shop.lanternLight = lanternLight;

    // ---- outside: hooped barrel, stacked produce crates, a sack ----
    cyl(g, 0.26, 0.24, 0.56, 10, woodMid, 1.56, 0.38, 0.5);
    cyl(g, 0.275, 0.275, 0.04, 10, iron, 1.56, 0.22, 0.5);
    cyl(g, 0.268, 0.268, 0.04, 10, iron, 1.56, 0.5, 0.5);
    cyl(g, 0.235, 0.235, 0.03, 10, woodWarm, 1.56, 0.665, 0.5);
    box(g, 0.58, 0.36, 0.46, woodMid, -1.62, 0.28, 0.48, 0, 0.28, 0);
    box(g, 0.6, 0.045, 0.48, woodDark, -1.62, 0.47, 0.48, 0, 0.28, 0);
    box(g, 0.46, 0.3, 0.38, woodWarm, -1.6, 0.62, 0.42, 0, -0.16, 0);
    box(g, 0.48, 0.04, 0.4, woodDark, -1.6, 0.78, 0.42, 0, -0.16, 0);
    for (const [cx, cz, m] of [[-1.75, 0.45, greenMat], [-1.55, 0.38, greenDark], [-1.45, 0.5, redMat]]) {
      const p = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 5), m)); p.position.set(cx, 0.84, cz); g.add(p);
    }
    sackAt(-1.62, 0.0, 0.9, sack, 1.15);

    // ---- thatched stock lean-to behind the seller, with a crate and sack at the sides ----
    for (const sx of [-1.06, 1.06]) {
      box(g, 0.1, 1.95, 0.1, woodDark, sx, 1.07, -1.68);
      box(g, 0.07, 0.07, 0.9, woodMid, sx, 1.86, -1.18, 0.35, 0, 0);
    }
    box(g, 2.44, 0.1, 1.72, thatch, 0, 2.16, -1.36, -0.2, 0, 0);
    box(g, 2.52, 0.07, 0.12, thatchDark, 0, 2.33, -0.53);       // front eave trim
    box(g, 2.5, 0.08, 0.1, woodDark, 0, 2.0, -2.16);            // back wall plate
    box(g, 0.44, 0.38, 0.4, woodMid, -0.82, 0.29, -1.1, 0, 0.12, 0);
    loaf(-0.82, 0.48, -1.1, 1.15);
    sackAt(0.86, 0.0, -1.1, sackDark, 1.05);
    cyl(g, 0.15, 0.17, 0.3, 8, woodMid, 0.66, 0.25, -1.42);

    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    root.add(g);
    shop.group = g;
  }

  // ---- sheds & coops: procedural shelters, hidden until their owner builds them ----
  function buildShedMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'coop') {
      // a little stilted hen-house: plastered box, pitched thatch roof, pop-hole and ramp
      box(g, 1.24, 0.82, 1.02, mat('#e3c89c', 0.95), 0, 0.62, 0);
      box(g, 1.36, 0.1, 1.14, MAT.woodDark, 0, 0.19, 0);
      box(g, 0.86, 0.085, 1.2, mat('#c99b55', 0.97), -0.31, 1.32, 0, 0, 0, 0.62);
      box(g, 0.86, 0.085, 1.2, mat('#b98d50', 0.97), 0.31, 1.32, 0, 0, 0, -0.62);
      for (const sx of [-0.56, 0.56]) box(g, 0.08, 0.96, 0.08, MAT.timber, sx, 0.62, 0.5);
      box(g, 0.34, 0.44, 0.06, MAT.door, 0, 0.56, 0.52);
      box(g, 0.42, 0.08, 0.72, MAT.wood, 0, 0.3, 0.86, 0.95, 0, 0);
      box(g, 0.08, 0.6, 0.08, MAT.wood, 0.7, 0.48, 0.06);
      box(g, 0.07, 0.07, 0.62, MAT.woodDark, 0.7, 0.98, 0.06);
      for (const sx of [-0.5, 0.5]) for (const sz of [-0.42, 0.42]) box(g, 0.08, 0.16, 0.08, MAT.timber, sx, 0.09, sz);
      // straw in the pop-hole + a couple of eggs in the nest box
      box(g, 0.3, 0.05, 0.3, mat('#d7b46a', 0.95), 0, 0.23, 0.62);
    } else {
      // open-fronted animal shed: posts, slanted thatch, low rails, hay bale, bucket
      for (const sx of [-0.95, 0.95]) {
        box(g, 0.11, 1.6, 0.11, MAT.wood, sx, 0.8, 0.62);
        box(g, 0.11, 1.24, 0.11, MAT.woodDark, sx, 0.62, -0.5);
      }
      box(g, 2.16, 0.09, 0.09, MAT.woodDark, 0, 1.58, 0.62);
      box(g, 2.3, 0.1, 1.72, mat('#c99b55', 0.97), 0, 1.74, 0.0, 0.32, 0, 0);
      box(g, 2.34, 0.09, 0.7, mat('#b98d50', 0.97), 0, 1.66, 0.92, 0.32, 0, 0);
      for (const sx of [-0.95, 0.95]) box(g, 0.08, 0.08, 1.36, MAT.wood, sx, 1.02, 0.05);
      box(g, 1.95, 0.08, 0.08, MAT.wood, 0, 0.82, -0.5);
      cyl(g, 0.27, 0.29, 0.36, 8, mat('#d7b46a', 0.96), -0.46, 0.2, -0.16);
      cyl(g, 0.12, 0.1, 0.2, 7, MAT.woodDark, 0.48, 0.13, 0.28);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  const sheds = {};
  const shedObstacles = {}; // built sheds/coops only get a solid hit box once they are visibly standing
  for (const id of Object.keys(VILLAGE.sheds)) {
    sheds[id] = {};
    for (const kind of ['shed', 'coop']) {
      const sp = VILLAGE.sheds[id][kind];
      const grp = buildShedMesh(kind);
      grp.position.set(sp.x, world.groundHeight(sp.x, sp.z) - 0.02, sp.z);
      grp.rotation.y = sp.yaw;
      grp.visible = false;
      root.add(grp);
      sheds[id][kind] = { ...sp, group: grp, built: false };
    }
  }
  function buildShed(ownerId, kind) {
    const sh = sheds[ownerId] && sheds[ownerId][kind];
    if (!sh || sh.built) return false;
    setShedBuilt(ownerId, kind, true);
    return sh;
  }
  function setShedBuilt(ownerId, kind, built) {
    const sh = sheds[ownerId] && sheds[ownerId][kind];
    if (!sh) return;
    sh.built = !!built; sh.group.visible = !!built;
    // only a standing shed/coop is solid for the pilgrim, the herd and drops
    const o = shedObstacles[ownerId + ':' + kind];
    if (o && world.walkObstacles) {
      const i = world.walkObstacles.indexOf(o);
      if (sh.built && i < 0) world.walkObstacles.push(o);
      else if (!sh.built && i >= 0) world.walkObstacles.splice(i, 1);
    }
  }
  function snapshotSheds() {
    const out = {};
    for (const id of Object.keys(sheds)) out[id] = { shed: !!sheds[id].shed.built, coop: !!sheds[id].coop.built };
    return out;
  }
  function restoreSheds(saved) {
    if (!saved) return;
    for (const id of Object.keys(sheds)) for (const kind of ['shed', 'coop']) setShedBuilt(id, kind, !!(saved[id] && saved[id][kind]));
  }

  // ---- collision circles (also picked up by the follower/nav grids and the pilgrim) ----
  const obstacles = [];
  for (const h of huts) obstacles.push({ x: h.x, z: h.z, r: HUT_KEEPOUT, hut: true, village: true });
  obstacles.push({ x: fp.x, z: fp.z, r: 0.66, prop: true, village: true });
  for (const a of benchAngles) {
    const bx = fp.x + Math.sin(a) * 1.42, bz = fp.z + Math.cos(a) * 1.42;
    // the log benches are low: the pilgrim can hop over them / land on them (their hit
    // box only reaches the top of the log, not an invisible column of air)
    obstacles.push({ x: bx, z: bz, r: 0.36, prop: true, village: true, bench: true, top: fpY + 0.31 });
  }
  obstacles.push({ x: wl.x, z: wl.z, r: 0.74, prop: true, village: true });
  obstacles.push({ x: SHOP.x, z: SHOP.z, r: SHOP.r, prop: true, village: true, shop: true });
  // Reserved shed/coop plots are kept out of villagers' nav routes (world.obstacles),
  // but they are NOT solid for the pilgrim, the herd or drops until a shed is actually
  // built there (setShedBuilt adds them to world.walkObstacles) — no invisible hitboxes.
  const shedReservedObstacles = [];
  for (const id of Object.keys(sheds)) for (const kind of ['shed', 'coop']) {
    const sp = sheds[id][kind];
    const o = { x: sp.x, z: sp.z, r: sp.r, prop: true, village: true, shedReserved: true };
    shedObstacles[id + ':' + kind] = o;
    shedReservedObstacles.push(o);
  }
  world.obstacles.push(...obstacles, ...shedReservedObstacles);
  if (world.walkObstacles) world.walkObstacles.push(...obstacles);

  // ---- new cottages (built by villagers) & their reserved plots ----
  function addHut(spec) {
    const idx = huts.length;
    const b = buildHut(spec, idx);
    const baseY = gy(spec.x, spec.z);
    b.group.position.set(spec.x, baseY, spec.z);
    b.group.rotation.y = spec.yaw;
    root.add(b.group);
    const h = {
      ...spec, index: idx, group: b.group, winMat: b.winMat,
      addWood: () => { h.woodCount = Math.min(9, h.woodCount + 1); b.addWood(); },
      setWood: (n) => { h.woodCount = Math.max(0, Math.min(9, Math.floor(Number(n) || 0))); b.setWood(Math.min(7, h.woodCount)); },
      baseY, woodCount: 0, fire: 0, runtime: true, landlordId: null, tenantId: null, finishedAt: 0,
    };
    h.door = { x: spec.x + spec.dx * HUT_DOOR_OUT, z: spec.z + spec.dz * HUT_DOOR_OUT };
    h.inside = { x: spec.x + spec.dx * HUT_DOOR_IN, z: spec.z + spec.dz * HUT_DOOR_IN };
    h.sleep = { x: spec.x + spec.dx * 0.62, z: spec.z + spec.dz * 0.62 };
    h.knock = { x: spec.x + spec.dx * 3.15, z: spec.z + spec.dz * 3.15 };
    huts.push(h);
    return h;
  }
  function ensureHutObstacle(h) {
    const o = { x: h.x, z: h.z, r: HUT_KEEPOUT, hut: true, village: true };
    world.obstacles.push(o);
    if (world.walkObstacles) world.walkObstacles.push(o);
  }

  const plotVis = {};
  const PLOT_STYLES = [['#e4c99e', '#c99b55'], ['#e6cea6', '#b98d50'], ['#e8d3ad', '#cfa45c']];
  const PLOT_SIGN_W = 384, PLOT_SIGN_H = 192;
  /**
   * Hand-painted name on a plot's little board. Claimed plots get the builder's name in
   * dark ink; unclaimed plots still show the name reserved for the newcomer who will one
   * day rent the cottage there, in a softer pencil-grey hand.
   */
  function drawPlotSign(v, name, pencil = false) {
    const c = v.signCtx;
    c.clearRect(0, 0, PLOT_SIGN_W, PLOT_SIGN_H);
    const show = !!name;
    if (v.signFront) v.signFront.visible = show;
    if (v.signBack) v.signBack.visible = show;
    if (!show) { v.signTex.needsUpdate = true; return; }
    const txt = String(name);
    let size = 96;
    const font = (n) => `italic ${pencil ? 500 : 600} ${n}px "Cormorant Garamond", Georgia, serif`;
    c.font = font(size);
    while (c.measureText(txt).width > PLOT_SIGN_W - 56 && size > 34) { size -= 4; c.font = font(size); }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save();
    c.translate(PLOT_SIGN_W / 2, PLOT_SIGN_H / 2 - 6);
    c.rotate(-0.035);
    if (pencil) {
      // fainter graphite hand for a plot waiting for its builder
      c.fillStyle = 'rgba(66, 52, 38, 0.7)';
      c.fillText(txt, 0, 0);
      c.globalAlpha = 0.2; c.fillText(txt, 1.1, 1.2);
      c.globalAlpha = 0.45;
      const w = Math.max(40, c.measureText(txt).width);
      c.strokeStyle = 'rgba(66, 52, 38, 0.5)';
      c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-w * 0.3, size * 0.5);
      c.quadraticCurveTo(-w * 0.04, size * 0.58, w * 0.3, size * 0.48);
      c.stroke();
    } else {
      // dark ink with a soft dry-brush echo, plus a small hand-drawn flourish underneath
      c.fillStyle = 'rgba(46, 31, 18, 0.9)';
      c.fillText(txt, 0, 0);
      c.globalAlpha = 0.3;
      c.fillText(txt, 1.3, 1.5);
      c.globalAlpha = 0.72;
      const w = Math.max(40, c.measureText(txt).width);
      c.strokeStyle = 'rgba(46, 31, 18, 0.78)';
      c.lineWidth = 3.2; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-w * 0.34, size * 0.5);
      c.quadraticCurveTo(-w * 0.05, size * 0.6, w * 0.34, size * 0.48);
      c.stroke();
    }
    c.restore();
    v.signTex.needsUpdate = true;
  }
  VILLAGE.plots.forEach((p, i) => {
    const g = new THREE.Group();
    g.position.set(p.x, world.groundHeight(p.x, p.z) - 0.02, p.z);
    g.rotation.y = p.yaw;
    root.add(g);
    // surveyor's stakes + a little sign post until someone claims the plot
    const stakes = new THREE.Group();
    for (const [sx, sz] of [[-0.85, 0.68], [0.85, 0.68], [-0.85, -0.68], [0.85, -0.68]]) {
      cyl(stakes, 0.035, 0.045, 0.5, 5, MAT.woodDark, sx, 0.24, sz);
      const cap = shadow(new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), MAT.stone)); cap.position.set(sx, 0.07, sz); stakes.add(cap);
    }
    box(stakes, 0.06, 0.72, 0.06, MAT.timber, 0, 0.36, 0.95);
    box(stakes, 0.42, 0.26, 0.05, wallMatFor(i), 0, 0.62, 0.98, 0, 0, 0.0);
    // the board's painted name (readable from both sides) — drawn when someone claims the plot
    const signCanvas = document.createElement('canvas');
    signCanvas.width = PLOT_SIGN_W; signCanvas.height = PLOT_SIGN_H;
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = 4;
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, transparent: true, roughness: 0.95, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const signGeo = new THREE.PlaneGeometry(0.38, 0.23);
    const signFront = new THREE.Mesh(signGeo, signMat);
    signFront.position.set(0, 0.62, 0.98 + 0.028);
    signFront.visible = false; stakes.add(signFront);
    const signBack = new THREE.Mesh(signGeo, signMat);
    signBack.position.set(0, 0.62, 0.98 - 0.028);
    signBack.rotation.y = Math.PI;
    signBack.visible = false; stakes.add(signBack);
    g.add(stakes);
    const g1 = new THREE.Group();
    for (const sx of [-0.72, 0.72]) for (const sz of [-0.56, 0.58]) box(g1, 0.1, 1.7, 0.1, MAT.wood, sx, 0.85, sz);
    box(g1, 1.7, 0.09, 0.09, MAT.woodDark, 0, 1.68, 0.58); box(g1, 1.66, 0.09, 0.09, MAT.woodDark, 0, 1.66, -0.56);
    g1.visible = false; g.add(g1);
    const g2 = new THREE.Group();
    cyl(g2, 1.32, 1.36, 1.25, 12, wallMatFor(i), 0, 0.64, 0);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.3; box(g2, 0.09, 1.3, 0.09, MAT.timber, Math.sin(a) * 1.35, 0.66, Math.cos(a) * 1.35, 0, a, 0); }
    g2.visible = false; g.add(g2);
    const g3 = new THREE.Group();
    cyl(g3, 1.45, 1.5, 1.15, 12, wallMatFor(i), 0, 0.6, 0);
    const rf = shadow(new THREE.Mesh(new THREE.ConeGeometry(1.98, 1.25, 12), roofMatFor(i)));
    rf.position.y = 1.58; g3.add(rf);
    g3.visible = false; g.add(g3);
    plotVis[p.id] = { stakes, g1, g2, g3, signCanvas, signCtx: signCanvas.getContext('2d'), signTex, signFront, signBack, signName: null, signPencil: null };
  });
  function wallMatFor(i) { return mat(PLOT_STYLES[i % 3][0], 0.96); }
  function roofMatFor(i) { return mat(PLOT_STYLES[i % 3][1], 0.97); }

  function plotStage(plotId, stage) {
    const p = VILLAGE.plots.find((x) => x.id === plotId);
    const v = plotVis[plotId];
    if (!p || !v) return;
    p.sessions = Math.max(p.sessions, stage);
    if (stage >= 1 && !p.solid) {
      p.solid = true;
      const o = { x: p.x, z: p.z, r: HUT_KEEPOUT, hut: true, village: true, plot: true };
      world.obstacles.push(o);
      if (world.walkObstacles) world.walkObstacles.push(o);
    }
    v.g1.visible = stage >= 1 && stage < 3;
    v.g2.visible = stage >= 2 && stage < 3;
    v.g3.visible = stage >= 3 && !p.built;
  }
  /** Turn a plot's finished building site into a real cottage (returns the new hut). */
  function addHutFromPlot(plotId) {
    const p = VILLAGE.plots.find((x) => x.id === plotId);
    if (!p) return null;
    const i = VILLAGE.plots.indexOf(p);
    const spec = {
      id: 'hut-' + p.id, plotId: p.id, reservedName: p.reservedName || null,
      name: '', role: '', model: 'Rogue', tint: [1, 1, 1], h: 1.2,
      x: p.x, z: p.z, yaw: p.yaw, dx: p.dx, dz: p.dz,
      wall: PLOT_STYLES[i % 3][0], roof: PLOT_STYLES[i % 3][1],
    };
    const h = addHut(spec);
    if (!p.solid) {
      p.solid = true;
      const o = { x: p.x, z: p.z, r: HUT_KEEPOUT, hut: true, village: true, plot: true };
      world.obstacles.push(o);
      if (world.walkObstacles) world.walkObstacles.push(o);
    }
    p.built = true; p.sessions = 3; p.hutId = h.id;
    const v = plotVis[plotId];
    if (v) { v.stakes.visible = false; v.g1.visible = false; v.g2.visible = false; v.g3.visible = false; }
    return h;
  }
  function snapshotRuntimeHuts() {
    return huts.slice(VILLAGE.huts.length).map((h) => ({ id: h.id, x: h.x, z: h.z, yaw: h.yaw, dx: h.dx, dz: h.dz, wall: h.wall, roof: h.roof }));
  }
  function snapshotHutsMeta() {
    return huts.map((h) => ({ id: h.id, landlordId: h.landlordId || null, tenantId: h.tenantId || null, finishedAt: h.finishedAt || 0 }));
  }
  function restoreHuts(runtime = [], meta = null) {
    for (const r of runtime || []) {
      if (huts.some((h) => h.id === r.id)) continue;
      addHut({ id: r.id, name: '', role: '', model: 'Rogue', tint: [1, 1, 1], h: 1.2, x: r.x, z: r.z, yaw: r.yaw, dx: r.dx, dz: r.dz, wall: r.wall, roof: r.roof });
    }
    if (Array.isArray(meta)) {
      for (const m of meta) {
        const h = huts.find((x) => x.id === m.id);
        if (h) { if (m.landlordId) h.landlordId = m.landlordId; if (m.tenantId) h.tenantId = m.tenantId; h.finishedAt = m.finishedAt || 0; }
      }
    }
    for (const h of huts) if (h.runtime) ensureHutObstacle(h);
    // plots already built are represented by their runtime huts
    for (const p of VILLAGE.plots) {
      if (huts.some((h) => h.id === 'hut-' + p.id)) { p.built = true; p.sessions = 3; p.hutId = 'hut-' + p.id; p.solid = true; const v = plotVis[p.id]; if (v) { v.stakes.visible = false; v.g1.visible = false; v.g2.visible = false; v.g3.visible = false; } }
    }
  }
  function snapshotPlots() {
    return VILLAGE.plots.map((p) => ({ id: p.id, claimedBy: p.claimedBy, claimedName: p.claimedName || null, sessions: p.sessions, built: p.built, solid: p.solid }));
  }
  function restorePlots(saved = []) {
    for (const sv of saved || []) {
      const p = VILLAGE.plots.find((x) => x.id === sv.id);
      if (!p) continue;
      p.claimedBy = sv.claimedBy || null;
      p.claimedName = sv.claimedName || null;
      if (!p.built && sv.sessions > 0) plotStage(p.id, Math.min(2, sv.sessions));
    }
  }

  let time = 0;
  /** Night glow: window panes, hearth light and the flickering flames. */
  function update(dt, night = 0) {
    time += dt;
    // whoever has claimed a plot (or is raising a cottage on it) has their name painted
    // on its little sign board; empty plots keep a blank board, built plots hide it
    for (const p of VILLAGE.plots) {
      const v = plotVis[p.id];
      if (!v) continue;
      // claimed: the builder's name in ink; unclaimed: the name reserved for the future
      // newcomer pencilled on the board so no plot is ever a blank sign
      const pencil = !p.claimedBy;
      const nm = p.claimedBy ? (p.claimedName || '') : (p.reservedName || '');
      if (v.signName !== nm || v.signPencil !== pencil) { v.signName = nm; v.signPencil = pencil; drawPlotSign(v, nm, pencil); }
    }
    const glow = clamp01(night);
    const flick = 0.86 + 0.1 * Math.sin(time * 9.3) + 0.06 * Math.sin(time * 17.1 + 1.3);
    fireLight.intensity = (0.35 + 1.9 * glow + 0.15 * (1 - glow)) * flick;
    MAT.ember.emissiveIntensity = (0.5 + 1.5 * glow) * (0.9 + 0.1 * Math.sin(time * 5.2));
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const s = (0.72 + 0.3 * glow) * (0.88 + 0.16 * Math.sin(time * (8 + i * 2.7) + i * 1.9));
      f.scale.set(1, s, 1);
      f.position.y = 0.3 + s * 0.06;
      f.visible = glow > 0.12 || night > 0.05 ? true : true;
    }
    for (const h of huts) {
      // a little hearth-warmth pulse in each cottage window once the sun is down
      h.winMat.emissiveIntensity = 0.22 + glow * 1.45 + 0.05 * Math.sin(time * 2.1 + h.index);
    }
    if (shop.lanternMat) {
      if (shop.abandoned) {
        // nobody tends the stall any more: the lantern gutters out
        shop.lanternMat.emissiveIntensity = 0.04;
        shop.lanternLight.intensity = 0;
      } else {
        shop.lanternMat.emissiveIntensity = 0.3 + glow * 1.9 * flick;
        shop.lanternLight.intensity = (0.1 + glow * 0.95) * flick;
      }
    }
  }
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  return { root, huts, fire, fireLight, well, spots, pulpitSpots, obstacles, update, shop, sheds, buildShed, setShedBuilt, snapshotSheds, restoreSheds,
    plots: VILLAGE.plots, addHut, addHutFromPlot, plotStage, snapshotRuntimeHuts, snapshotHutsMeta, restoreHuts, snapshotPlots, restorePlots };
}
