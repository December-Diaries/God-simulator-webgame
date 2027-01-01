// A small hand-made grave for a villager (or Mira) who was slain:
// a mossy rounded headstone on a dirt mound, ringed by pebbles and a few wildflowers,
// with the dead person's name painted on a little plaque in ink (both sides).
import * as THREE from 'three';

const stoneMat = new THREE.MeshStandardMaterial({ color: '#9b9488', roughness: 0.95, metalness: 0, flatShading: true });
const stoneDark = new THREE.MeshStandardMaterial({ color: '#6f695f', roughness: 0.98, metalness: 0, flatShading: true });
const dirtMat = new THREE.MeshStandardMaterial({ color: '#6b4e32', roughness: 1, metalness: 0, flatShading: true });
const mossMat = new THREE.MeshStandardMaterial({ color: '#7f8a58', roughness: 1, metalness: 0, flatShading: true });
const petalMats = [
  new THREE.MeshStandardMaterial({ color: '#f4e9d0', roughness: 0.9, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: '#e6b7a0', roughness: 0.9, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: '#cfd7f2', roughness: 0.9, flatShading: true }),
];

function drawGraveName(ctx, w, h, name) {
  ctx.clearRect(0, 0, w, h);
  // soft parchment strip
  ctx.save();
  const r = 22;
  ctx.beginPath();
  ctx.moveTo(r, 8); ctx.lineTo(w - r, 8); ctx.quadraticCurveTo(w - 8, 8, w - 8, 8 + r);
  ctx.lineTo(w - 8, h - 8 - r); ctx.quadraticCurveTo(w - 8, h - 8, w - r, h - 8);
  ctx.lineTo(r, h - 8); ctx.quadraticCurveTo(8, h - 8, 8, h - 8 - r);
  ctx.lineTo(8, 8 + r); ctx.quadraticCurveTo(8, 8, r, 8); ctx.closePath();
  ctx.fillStyle = 'rgba(232, 214, 179, 0.96)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(76, 54, 32, 0.7)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // the name in dark ink, with a small hand-drawn flourish
  const txt = String(name || 'Unknown');
  let size = 62;
  const font = (n) => `italic 600 ${n}px "Cormorant Garamond", Georgia, serif`;
  ctx.font = font(size);
  while (ctx.measureText(txt).width > w - 46 && size > 26) { size -= 4; ctx.font = font(size); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(46, 31, 18, 0.92)';
  ctx.fillText(txt, w / 2, h / 2 - 4);
  const tw = Math.max(40, ctx.measureText(txt).width);
  ctx.strokeStyle = 'rgba(46, 31, 18, 0.7)';
  ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w / 2 - tw * 0.3, h / 2 + size * 0.42);
  ctx.quadraticCurveTo(w / 2, h / 2 + size * 0.52, w / 2 + tw * 0.3, h / 2 + size * 0.40);
  ctx.stroke();
  ctx.restore();
}

/**
 * Collision circles wrapping the grave model (no bigger than the visible stone/mound).
 * All carry a `top` world height, so the pilgrim can hop onto the mound or the headstone
 * and over the grave like a boulder instead of clipping through it.
 */
export function graveHitboxes({ x = 0, z = 0, yaw = 0, groundY = 0 } = {}) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const at = (lx, lz) => ({ x: x + lx * cs + lz * sn, z: z - lx * sn + lz * cs });
  const out = [];
  // dirt mound (oval): centre circle + a smaller one at each end
  for (const [lz, r] of [[-0.12, 0.60], [0.32, 0.45], [-0.56, 0.45]]) {
    const p = at(0, lz);
    out.push({ x: p.x, z: p.z, r, top: groundY + 0.14, prop: true, grave: true });
  }
  // rounded headstone (at the back of the mound)
  const h = at(0, -0.62);
  out.push({ x: h.x, z: h.z, r: 0.34, top: groundY + 0.82, prop: true, grave: true });
  return out;
}

export function createGrave({ name = 'Unknown', x = 0, z = 0, yaw = 0, groundY = 0 }) {
  const g = new THREE.Group();
  g.name = 'Grave';
  g.position.set(x, groundY, z);
  g.rotation.y = yaw;

  const add = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };

  // dirt mound (low oval) + darker turned earth rim
  const mound = add(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, 0.14, 10), dirtMat));
  mound.scale.set(1, 1, 1.55); mound.position.set(0, 0.05, -0.12);
  const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 5, 12), stoneDark));
  rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.5, 1); rim.position.set(0, 0.1, -0.12);

  // stone base + upright rounded-top headstone (extruded arch shape)
  const base = add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.3), stoneDark));
  base.position.set(0, 0.1, -0.62);
  const shape = new THREE.Shape();
  shape.moveTo(-0.28, 0);
  shape.lineTo(0.28, 0);
  shape.lineTo(0.28, 0.36);
  shape.absarc(0, 0.36, 0.28, 0, Math.PI, false);
  shape.lineTo(-0.28, 0);
  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false, curveSegments: 10 });
  slabGeo.translate(0, 0, -0.07);
  const slab = add(new THREE.Mesh(slabGeo, stoneMat));
  slab.position.set(0, 0.15, -0.62);
  slab.rotation.x = -0.045;
  // mossy cap and patch
  const moss = add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), mossMat));
  moss.scale.set(1.2, 0.35, 0.6); moss.position.set(-0.18, 0.84, -0.7);
  const moss2 = add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), mossMat));
  moss2.scale.set(1.3, 0.4, 0.5); moss2.position.set(0.22, 0.12, -0.45);

  // pebbles around the mound
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.25;
    const peb = add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.075 + (i % 3) * 0.018, 0), stoneDark));
    peb.position.set(Math.cos(a) * 0.68, 0.07, -0.12 + Math.sin(a) * 0.95);
    peb.scale.y = 0.7;
    peb.rotation.set(i, a * 2, i * 0.7);
  }

  // wildflowers at the foot of the stone
  const flowerSpots = [[-0.34, 0.12, 0.04], [0.34, 0.16, -0.02], [0.1, 0.2, 0.12], [-0.1, 0.15, -0.09]];
  flowerSpots.forEach(([fx, fy, fz], i) => {
    const stem = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.12, 4), mossMat));
    stem.position.set(fx, 0.2 + fy, -0.38 + fz);
    const head = add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.045, 0), petalMats[i % petalMats.length]));
    head.position.set(fx, 0.27 + fy, -0.38 + fz);
  });

  // name plaque (both faces) — hand-painted ink on parchment
  const cv = document.createElement('canvas');
  cv.width = 384; cv.height = 128;
  const ctx = cv.getContext('2d');
  drawGraveName(ctx, cv.width, cv.height, name);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const plaqueMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const plaqueGeo = new THREE.PlaneGeometry(0.44, 0.147);
  const front = new THREE.Mesh(plaqueGeo, plaqueMat);
  front.position.set(0, 0.52, -0.62 + 0.076);
  front.rotation.x = -0.045;
  g.add(front);
  const back = new THREE.Mesh(plaqueGeo, plaqueMat);
  back.position.set(0, 0.52, -0.62 - 0.076);
  back.rotation.y = Math.PI;
  back.rotation.x = 0.045;
  g.add(back);

  return { group: g, name }; 
}
