// The god's hand (god view only): left-drag a follower to pick them up, carry
// them across the valley and drop them somewhere else. A press that does not
// move is a click instead: `onClick(target)` lets the god look into a
// follower's heart (mood, desires, faith) without lifting them.
//
// Picking works in screen space (projected chest point + a hit radius that
// scales with their on-screen size), so it is forgiving on small figures.
// Hover is re-checked every frame against the last pointer position, so a
// walking NPC keeps the hover ring only while they stay within that radius of
// the cursor (the closer the cursor is to them, the farther they can walk);
// once they step out of it the ring disappears and they can't be picked up
// from there until the pointer finds them again.
// While held, the follower hovers a couple of metres above the ground under
// the pointer; `resolve(x, z)` clamps the spot to somewhere they can stand.
import * as THREE from 'three';

const DRAG_PX = 4; // a press that moves less than this is a click, not a lift

export function createGrab({ camera, dom, getTargets, enabled, resolve, onHover, onGrab, onMove, onDrop, onClick }) {
  const raycaster = new THREE.Raycaster();
  const v = new THREE.Vector3();
  const ndc = new THREE.Vector2();

  let drag = null;      // the target being held
  let pending = null;   // pressed on a follower, not yet moved far enough to be a drag
  let hover = null;     // the target under the pointer
  let lastPointer = null; // { clientX, clientY } while the pointer is over the stage
  let pointerId = null;
  let groundY = 0;

  function rect() { return dom.getBoundingClientRect(); }

  function pick(e) {
    const r = rect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const targets = getTargets() || [];
    let best = null, bestScore = 1;
    for (const t of targets) {
      if (!t || !t.canGrab || !t.canGrab()) continue;
      if (t.group && t.group.visible === false) continue;
      t.grabCenter(v);
      const dist = camera.position.distanceTo(v);
      if (dist < 0.5) continue;
      v.project(camera);
      if (v.z > 1 || v.z < -1) continue; // behind the camera / clipped
      const sx = (v.x * 0.5 + 0.5) * r.width, sy = (-v.y * 0.5 + 0.5) * r.height;
      const pxPerM = r.height / (2 * Math.tan((camera.fov * Math.PI) / 360) * dist);
      const rad = Math.max(30, 1.15 * pxPerM); // generous: about the whole figure + a soft margin
      const d = Math.hypot(px - sx, py - sy);
      const score = d / rad;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  function setHover(t) {
    if (t === hover) return;
    hover = t;
    dom.classList.toggle('grabbable', !!t && !drag && !pending);
    if (onHover) onHover(t);
  }

  /**
   * Re-evaluate hover against the last pointer position. Called every frame by
   * the game loop: a moving target stays hovered only while it is still inside
   * the screen-space pick radius around the cursor. The ring itself is moved
   * by main.js each frame from onHover's target.
   */
  function refreshHover() {
    if (drag || pending) return;
    if (!enabled() || !lastPointer) {
      if (hover) setHover(null);
      return;
    }
    const t = pick(lastPointer);
    if (t !== hover) setHover(t);
  }

  function setDragCss() {
    dom.classList.toggle('holding', !!drag);
    if (drag) dom.classList.remove('grabbable');
  }

  function onStage(e) { return e.target === dom || (dom.contains && dom.contains(e.target)); }

  function wouldGrab(e) {
    if (!enabled() || !onStage(e)) return false;
    if (e.pointerType === 'mouse' && e.button !== 0) return false;
    return !!pick(e);
  }

  /** Ray from the pointer to the ground, refined once so slopes & hills are respected. */
  function groundFromEvent(e) {
    const r = rect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    const ray = raycaster.ray;
    if (ray.direction.y > -0.02) return null; // looking at the sky
    let h = groundY;
    let hit = null;
    for (let k = 0; k < 2; k++) {
      const t = (h - ray.origin.y) / ray.direction.y;
      if (!(t > 0)) return hit;
      const x = ray.origin.x + ray.direction.x * t;
      const z = ray.origin.z + ray.direction.z * t;
      hit = resolve(x, z);
      h = hit.groundY;
    }
    return hit;
  }

  function moveHeld(e) {
    if (!drag) return;
    const hit = groundFromEvent(e);
    if (!hit) return;
    groundY = hit.groundY;
    drag.holdTo(hit.x, hit.z);
    if (onMove) onMove(drag, hit.x, hit.z, hit.groundY);
  }

  function beginDrag(e) {
    if (!pending) return;
    const p = pending;
    pending = null;
    const t = p.t;
    if (t.grab(p.yaw) === false) { dom.classList.remove('grabbable'); return; }
    drag = t;
    pointerId = p.pointerId;
    groundY = resolve(t.pos.x, t.pos.z).groundY;
    setDragCss();
    if (onHover) onHover(null);
    if (onGrab) onGrab(t);
    moveHeld(e);
  }

  function onDown(e) {
    if (drag || pending) return;
    if (!wouldGrab(e)) return;
    const t = pick(e);
    if (!t) return;
    const yaw = Math.atan2(camera.position.x - t.pos.x, camera.position.z - t.pos.z);
    pending = { t, x0: e.clientX, y0: e.clientY, pointerId: e.pointerId, yaw };
    try { dom.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic events */ }
    try { e.preventDefault(); } catch (err) { /* ignore */ }
    setHover(null); // pressing: hide the ring / grab cursor while we wait to see if it becomes a drag
  }

  function onMoveWindow(e) {
    lastPointer = onStage(e) ? { clientX: e.clientX, clientY: e.clientY } : null;
    if (drag) { moveHeld(e); return; }
    if (pending) {
      if (pending.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== pending.pointerId) return;
      if (Math.hypot(e.clientX - pending.x0, e.clientY - pending.y0) >= DRAG_PX) beginDrag(e);
      return;
    }
    if (!enabled() || !onStage(e)) { setHover(null); return; }
    setHover(pick(e));
  }

  function finish() {
    if (!drag) return;
    const t = drag;
    drag = null;
    pointerId = null;
    t.release();
    dom.classList.remove('holding');
    if (onDrop) onDrop(t);
    setHover(null);
  }

  function onUp(e) {
    // a right-button release (e.g. right-dragging to orbit the camera while holding a
    // creature) must not end the carry — only the primary button drops what we hold
    if (e && e.type === 'pointerup' && e.pointerType === 'mouse' && e.button !== 0) return;
    // touch / pen have no persistent hover once the finger lifts
    if (e && e.pointerType && e.pointerType !== 'mouse') lastPointer = null;
    if (pending) {
      const p = pending;
      pending = null;
      if (onClick) onClick(p.t);
      return;
    }
    if (!drag) return;
    finish();
  }

  function cancel() {
    pending = null;
    if (drag) finish();
    dom.classList.remove('holding');
    dom.classList.toggle('grabbable', !!hover);
  }

  function onKey(e) {
    if (!drag && !pending) return;
    if (e.code === 'Escape') { e.preventDefault(); cancel(); }
  }

  dom.addEventListener('pointerleave', () => {
    lastPointer = null;
    if (!drag && !pending) setHover(null);
  });
  window.addEventListener('blur', () => {
    lastPointer = null;
    if (!drag && !pending) setHover(null);
  });
  window.addEventListener('pointerdown', onDown, true); // capture phase: before the camera rig's orbit starts
  window.addEventListener('pointermove', onMoveWindow);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('keydown', onKey);

  return {
    wouldGrab,
    refreshHover,
    get dragging() { return !!drag; },
    get busy() { return !!drag || !!pending; },
    get active() { return drag; },
    get hovering() { return !!hover; },
    get hovered() { return hover; },
    cancel,
  };
}
