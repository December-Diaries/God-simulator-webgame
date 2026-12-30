// Gentle orbital "god camera": drag to orbit, scroll / pinch to zoom.
// Gently drifts on its own after a few seconds of stillness.
import * as THREE from 'three';
import { clamp, damp } from './util.js';

export function createCameraRig(camera, dom, opts = {}) {
  const home = {
    az: opts.az ?? 0.34,
    el: opts.el ?? 0.30,
    dist: opts.dist ?? 16.5,
  };
  const target = new THREE.Vector3(...(opts.target ?? [0, 2.6, 0]));
  const state = {
    az: home.az, el: home.el, dist: home.dist,
    tAz: home.az, tEl: home.el, tDist: home.dist,
    enabled: opts.enabled ?? true,
    idle: 0,
    dragging: false,
    lastX: 0, lastY: 0,
    pointers: new Map(),
    pinchDist: 0,
    autoDrift: opts.autoDrift ?? true,
    intro: 0, // 0..1 eased fly-in
  };

  const LIMITS = { elMin: 0.07, elMax: 1.12, dMin: 7.5, dMax: 26 };

  function onDown(e) {
    if (!state.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { dom.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic events have no active pointer */ }
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.pointers.size === 1) {
      state.dragging = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      dom.classList.add('grabbing');
    } else if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()];
      state.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    state.idle = 0;
  }
  function onMove(e) {
    if (!state.enabled || !state.pointers.has(e.pointerId)) return;
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    state.idle = 0;
    if (state.pointers.size === 1 && state.dragging) {
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.tAz -= dx * 0.0042;
      state.tEl = clamp(state.tEl + dy * 0.0032, LIMITS.elMin, LIMITS.elMax);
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
      dom.classList.remove('grabbing');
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

  dom.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  dom.addEventListener('wheel', onWheel, { passive: false });
  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  function update(dt) {
    if (!state.enabled) return;
    state.idle += dt;
    const active = state.pointers.size > 0;
    if (!active) {
      // spring back very slowly toward the composer's favourite framing, then drift
      if (state.autoDrift && state.idle > 6) {
        state.tAz += dt * 0.018;
      }
      if (state.autoDrift && state.idle > 14) {
        state.tDist = damp(state.tDist, home.dist, 0.12, dt);
      }
    }
    state.az = damp(state.az, state.tAz, 7.5, dt);
    state.el = damp(state.el, state.tEl, 7.5, dt);
    state.dist = damp(state.dist, state.tDist, 5.5, dt);

    const ce = Math.cos(state.el), se = Math.sin(state.el);
    camera.position.set(
      target.x + Math.sin(state.az) * ce * state.dist,
      target.y + se * state.dist,
      target.z + Math.cos(state.az) * ce * state.dist
    );
    // keep the camera above the meadow
    const minY = 0.55;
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
        dom.classList.remove('grabbing');
      }
    },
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
    },
  };
}
