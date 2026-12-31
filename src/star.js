// A small golden star that floats above a favourite villager or creature.
// One shared canvas texture + sprite material; every favourite gets its own
// sprite so it can bob and twinkle independently.
import * as THREE from 'three';

let tex = null;
let mat = null;

function starTexture() {
  if (tex) return tex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  // soft warm glow behind the star
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 228, 150, 0.55)');
  g.addColorStop(0.55, 'rgba(255, 190, 90, 0.16)');
  g.addColorStop(1, 'rgba(255, 180, 80, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  // five-point star
  const path = (R, r, cx, cy) => {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r : R;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  };
  path(46, 20, 64, 66);
  c.fillStyle = '#ffd76a';
  c.strokeStyle = '#8a5218';
  c.lineWidth = 6;
  c.lineJoin = 'round';
  c.stroke();
  c.fill();
  // highlight facet
  path(22, 9, 62, 60);
  c.fillStyle = 'rgba(255, 248, 214, 0.85)';
  c.fill();
  tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function starMaterial() {
  if (mat) return mat;
  mat = new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false, depthTest: true, opacity: 0.98, toneMapped: false });
  return mat;
}

/** A star sprite for one favourite, hidden until marked. `scale` is in world metres. */
export function makeStarSprite(scale = 0.34) {
  const spr = new THREE.Sprite(starMaterial());
  spr.scale.set(scale, scale, 1);
  spr.renderOrder = 6;
  spr.visible = false;
  spr.userData.baseScale = scale;
  spr.userData.baseY = 0;
  spr.name = 'favouriteStar';
  return spr;
}

/** Gentle bob + twinkle. `baseY` is the resting height (userData.baseY by default). */
export function animateFavouriteStar(spr, time, phase = 0, baseY) {
  if (!spr || !spr.visible) return;
  const y0 = baseY !== undefined ? baseY : (spr.userData.baseY || 0);
  spr.position.y = y0 + Math.sin(time * 2.3 + phase) * 0.035;
  const k = 1 + 0.08 * Math.sin(time * 3.6 + phase);
  const s = spr.userData.baseScale || 0.34;
  spr.scale.set(s * k, s * k, 1);
}
