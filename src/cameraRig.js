// Gentle orbital "god camera".
//   left-drag (or middle) pan the focus point across the valley (ground-follows-cursor)
//   right-drag            orbit around the focus point
//   WASD / arrows        pan the focus point (camera-relative), Shift = faster
//   scroll / pinch       zoom
//   C / Home             glide back to the idol's home framing
// The god's camera is free: it passes through trees and canopies without colliding
// with them. The focus point follows the terrain height and may roam far out through
// the forest; only the ground (camera never sinks below it) and the edge of the world
// mesh contain it. After a few idle seconds near home it drifts slowly on its own.
import * as THREE from 'three';
import { clamp, damp } from './util.js';

const PAN_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'ShiftLeft', 'ShiftRight',
]);

export function createCameraRig(camera, dom, opts = {}) {
  const homeT = opts.target ?? [0, 2.6, 0];
  const home = {
    az: opts.az ?? 0.34,
    el: opts.el ?? 0.30,
    dist: opts.dist ?? 16.5,
    x: homeT[0], y: homeT[1], z: homeT[2],
  };
  const groundAt = typeof opts.groundAt === 'function' ? opts.groundAt : null;
  const CAM_R = opts.camMaxRadius ?? 58;      // only the edge of the terrain mesh contains the camera
  const PAN_R = opts.panRadius ?? 46;         // how far from the idol the focus may roam (through the forest)
  const baseY = home.y;

  const target = new THREE.Vector3(home.x, home.y, home.z);
  const state = {
    az: home.az, el: home.el, dist: home.dist,
    tAz: home.az, tEl: home.el, tDist: home.dist,
    // focus point on the meadow (smoothed fx/fz, targets tx/tz)
    fx: home.x, fz: home.z, tx: home.x, tz: home.z,
    enabled: opts.enabled ?? true,
    idle: 0,
    dragging: false,
    dragMode: null, // 'orbit' | 'pan'
    lastX: 0, lastY: 0,
    pointers: new Map(),
    pinchDist: 0,
    autoDrift: opts.autoDrift ?? true,
    follow: null,        // agent the focus is locked to (locate)
    followBreak: false,  // set by panning (left-drag / panning keys); orbit & zoom don't break follow
  };

  const LIMITS = { elMin: 0.07, elMax: 1.12, dMin: 7.5, dMax: 34 };
  const keys = new Set();
  const cooldowns = { recenter: 0 };

  // ---------------- pointer: orbit, pan, pinch ----------------
  function onDown(e) {
    if (!state.enabled) return;
    // another system (the god's hand) may claim this press, e.g. to lift a follower
    if (opts.claimPointer && opts.claimPointer(e)) return;
    if (e.pointerType === 'mouse' && e.button === 1) e.preventDefault();
    try { dom.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic events have no active pointer */ }
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.pointers.size === 1) {
      state.dragging = true;
      // left button (or middle) pans, right button orbits
      state.dragMode = e.pointerType === 'mouse' && e.button === 2 ? 'orbit' : 'pan';
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      dom.classList.add(state.dragMode === 'pan' ? 'panning' : 'grabbing');
    } else if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()];
      state.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    state.idle = 0;
  }
  function onMove(e) {
    if (!state.enabled) return;
    if (!state.pointers.has(e.pointerId)) {
      // A right-button drag that starts while another handler already owns the pointer
      // (the god's hand carrying a villager or pet keeps the left button): some browsers
      // don't send us a second pointerdown, so pick the orbit up from the move itself.
      if (e.pointerType === 'mouse' && (e.buttons & 2)) {
        state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        state.dragging = true;
        state.dragMode = 'orbit';
        state.lastX = e.clientX;
        state.lastY = e.clientY;
        dom.classList.add('grabbing');
        state.idle = 0;
      }
      return;
    }
    // ...and end that chorded orbit as soon as the right button is no longer held, even if
    // its pointerup never arrived (the left button is still down carrying the target).
    if (state.dragging && state.dragMode === 'orbit' && e.pointerType === 'mouse' && (e.buttons & 2) === 0) {
      state.pointers.delete(e.pointerId);
      state.dragging = false;
      state.dragMode = null;
      dom.classList.remove('grabbing', 'panning');
      return;
    }
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    state.idle = 0;
    if (state.pointers.size === 1 && state.dragging) {
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      if (state.dragMode === 'pan') {
        panByPixels(dx, dy);
      } else {
        state.tAz -= dx * 0.0042;
        state.tEl = clamp(state.tEl + dy * 0.0032, LIMITS.elMin, LIMITS.elMax);
      }
    } else if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (state.pinchDist > 0) {
        state.tDist = clamp(state.tDist * (state.pinchDist / Math.max(d, 1)), LIMITS.dMin, LIMITS.dMax);
      }
      state.pinchDist = d;
    }
  }
  function onUp(e) {
    state.pointers.delete(e.pointerId);
    if (state.pointers.size === 0) {
      state.dragging = false;
      state.dragMode = null;
      dom.classList.remove('grabbing', 'panning');
    }
    state.pinchDist = 0;
  }
  function onWheel(e) {
    if (!state.enabled) return;
    e.preventDefault();
    state.idle = 0;
    const k = Math.exp(clamp(e.deltaY, -240, 240) * 0.0011);
    state.tDist = clamp(state.tDist * k, LIMITS.dMin, LIMITS.dMax);
  }

  // Drag the ground under the cursor: the focus point moves opposite to the
  // screen-space drag, along the camera's ground right/forward axes.
  function panByPixels(dx, dy) {
    state.followBreak = true; // dragging the view (pan) takes the camera back from follow
    const h = Math.max(1, dom.clientHeight || 720);
    const mpp = (2 * state.tDist * Math.tan((camera.fov * Math.PI) / 360)) / h;
    // at low elevation the ground is foreshortened: a pixel of drag covers more ground
    const fore = mpp / Math.max(0.42, Math.sin(Math.max(0.14, state.el)) + 0.22);
    const az = state.tAz;
    const rxv = Math.cos(az), rzv = -Math.sin(az);   // screen right on the ground
    const fx = -Math.sin(az), fz = -Math.cos(az);    // screen up on the ground
    state.tx += -rxv * dx * mpp + fx * dy * fore;
    state.tz += -rzv * dx * mpp + fz * dy * fore;
    clampFocus();
  }
  function clampFocus() {
    const r = Math.hypot(state.tx, state.tz);
    if (r > PAN_R) { const k = PAN_R / r; state.tx *= k; state.tz *= k; }
  }

  // ---------------- keyboard panning ----------------
  function isTyping(e) {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }
  function onKeyDown(e) {
    if (!state.enabled) return;
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
    if (e.code === 'KeyC' || e.code === 'Home') {
      state.tx = home.x; state.tz = home.z;
      state.tAz = home.az; state.tEl = home.el; state.tDist = home.dist;
      state.idle = 0;
      return;
    }
    if (!PAN_KEYS.has(e.code)) return;
    if (e.code.startsWith('Arrow')) e.preventDefault();
    keys.add(e.code);
    state.idle = 0;
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function clearKeys() { keys.clear(); }
  window.addEventListener('blur', clearKeys);

  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  dom.addEventListener('wheel', onWheel, { passive: false });
  dom.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function followValid(a) {
    if (!a || !a.pos || !Number.isFinite(a.pos.x) || !Number.isFinite(a.pos.z)) return false;
    if (a.group && a.group.visible === false) return false;        // e.g. asleep indoors
    if (a.isAnimal && (a.sleeping || a.leaving || !a.root || a.root.visible === false)) return false;
    return true;
  }

  function update(dt) {
    if (!state.enabled) return;
    state.idle += dt;
    const active = state.pointers.size > 0 || keys.size > 0;

    // ---- WASD / arrows: pan the focus point over the meadow ----
    let f = 0, r = 0;
    if (keys.size) {
      f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    }

    // ---- camera follow (after Locate): keep the focus on that agent until the player
    //      takes the camera back. Only panning breaks it: WASD/arrow keys or a left/touch
    //      drag of the view. Right-drag orbit and zooming (wheel / pinch) keep following. ----
    if (state.follow) {
      if (f || r || state.followBreak) {
        state.follow = null; // panning input takes the camera back
      } else if (!followValid(state.follow)) {
        state.follow = null;
      } else {
        state.tx = state.follow.pos.x;
        state.tz = state.follow.pos.z;
        clampFocus();
        state.idle = 0;
      }
    }
    state.followBreak = false;

    if (f || r) {
      const l = Math.hypot(f, r) || 1;
      const speed = clamp(state.tDist * 0.55, 5, 15) * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1.9 : 1);
      const az = state.tAz;
      const fx = -Math.sin(az), fz = -Math.cos(az);
      const rx = Math.cos(az), rz = -Math.sin(az);
      state.tx += ((fx * f + rx * r) / l) * speed * dt;
      state.tz += ((fz * f + rz * r) / l) * speed * dt;
      clampFocus();
    }

    const nearHome = Math.hypot(state.tx - home.x, state.tz - home.z) < 3.0;
    if (!active) {
      // near the idol the god camera still breathes: a slow drift, and a gentle
      // pull back to the composer's distance. Away from home it leaves your framing alone.
      if (state.autoDrift && state.idle > 6 && nearHome) {
        state.tAz += dt * 0.018;
      }
      if (state.autoDrift && state.idle > 14 && nearHome) {
        state.tDist = damp(state.tDist, home.dist, 0.12, dt);
      }
    }
    state.az = damp(state.az, state.tAz, 7.5, dt);
    state.el = damp(state.el, state.tEl, 7.5, dt);
    state.dist = damp(state.dist, state.tDist, 5.5, dt);
    state.fx = damp(state.fx, state.tx, 7.5, dt);
    state.fz = damp(state.fz, state.tz, 7.5, dt);

    // focus height follows the terrain (hills at the rim lift the view)
    const wantY = baseY + (groundAt ? groundAt(state.fx, state.fz) : 0);
    target.x = state.fx;
    target.z = state.fz;
    target.y = dt > 0 ? damp(target.y, wantY, 4, dt) : wantY;

    const ce = Math.cos(state.el), se = Math.sin(state.el);
    const sa = Math.sin(state.az), ca = Math.cos(state.az);
    // The god passes freely through trees and canopies — no collision with them.
    // Only the outer terrain mesh contains the camera: if the view ray would carry it
    // past the edge of the world, slide it back along the ray toward the focus.
    let d = state.dist;
    let px = 0, py = 0, pz = 0;
    for (let k = 0; k < 10; k++) {
      px = target.x + sa * ce * d;
      py = target.y + se * d;
      pz = target.z + ca * ce * d;
      if (px * px + pz * pz <= CAM_R * CAM_R || d <= 3.2) break;
      d *= 0.88;
    }
    camera.position.set(px, py, pz);
    // keep the camera above the meadow (and the camera itself inside the world)
    let minY = 0.55;
    if (groundAt) minY = Math.max(minY, groundAt(px, pz) + 0.7);
    if (camera.position.y < minY) camera.position.y = minY;
    camera.lookAt(target);
  }

  return {
    update,
    state,
    target,
    home,
    get enabled() { return state.enabled; },
    set enabled(v) {
      state.enabled = !!v;
      if (!v) {
        state.pointers.clear();
        state.dragging = false;
        state.dragMode = null;
        state.follow = null;
        clearKeys();
        dom.classList.remove('grabbing', 'panning');
      }
    },
    /** Glide back to the home framing (az/el/dist/focus). */
    recenter(instant = false) {
      state.follow = null;
      state.tx = home.x; state.tz = home.z;
      state.tAz = home.az; state.tEl = home.el; state.tDist = home.dist;
      state.idle = 0;
      if (instant) {
        state.fx = home.x; state.fz = home.z;
        state.az = home.az; state.el = home.el; state.dist = home.dist;
        target.set(home.x, home.y + (groundAt ? groundAt(home.x, home.z) : 0), home.z);
      }
    },
    /** Lock the camera focus onto an agent (or pass null to release). */
    setFollow(agent) { state.follow = agent || null; state.idle = 0; return state.follow; },
    get follow() { return state.follow; },
    /** Jump the focus point (used by tests / cutscene hand-off). */
    setFocus(x, z, instant = false) {
      state.tx = x; state.tz = z;
      clampFocus();
      if (instant) { state.fx = state.tx; state.fz = state.tz; state.idle = 0; }
    },
    get focus() { return { tx: state.tx, tz: state.tz, fx: state.fx, fz: state.fz }; },
    setView(az, el, dist) {
      state.az = state.tAz = az;
      state.el = state.tEl = el;
      state.dist = state.tDist = dist;
      state.idle = 0;
    },
    dispose() {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
    },
  };
}
