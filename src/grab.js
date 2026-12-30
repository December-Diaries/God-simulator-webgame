// The god's hand (god view only): left-drag a follower to pick them up, carry
// them across the clearing and drop them somewhere else.
//
// Picking works in screen space (projected chest point + a hit radius that
// scales with their on-screen size), so it is forgiving on small figures.
// While held, the follower hovers a couple of metres above the ground under
// the pointer; `resolve(x, z)` clamps the spot to somewhere they can stand
// (clear of the plinth, trees, hut, and on the near side of the river).
import * as THREE from 'three';

export function createGrab({ camera, dom, getTargets, enabled, resolve, onHover, onGrab, onMove, onDrop }) {
  const raycaster = new THREE.Raycaster();
  const v = new THREE.Vector3();
  const ndc = new THREE.Vector2();

  let drag = null;      // the target being held
  let hover = null;     // the target under the pointer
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
    dom.classList.toggle('grabbable', !!t && !drag);
    if (onHover) onHover(t);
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

  function onDown(e) {
    if (drag) return;
    if (!wouldGrab(e)) return;
    const t = pick(e);
    if (!t) return;
    const yaw = Math.atan2(camera.position.x - t.pos.x, camera.position.z - t.pos.z);
    if (t.grab(yaw) === false) return;
    drag = t;
    pointerId = e.pointerId;
    try { dom.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic events */ }
    try { e.preventDefault(); } catch (err) { /* ignore */ }
    groundY = resolve(t.pos.x, t.pos.z).groundY;
    setDragCss();
    if (onHover) onHover(null);
    if (onGrab) onGrab(t);
    moveHeld(e);
  }

  function onMoveWindow(e) {
    if (drag) { moveHeld(e); return; }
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

  function onUp() {
    if (!drag) return;
    finish();
  }

  function onKey(e) {
    if (!drag) return;
    if (e.code === 'Escape') { e.preventDefault(); finish(); }
  }

  window.addEventListener('pointerdown', onDown, true); // capture phase: before the camera rig's orbit starts
  window.addEventListener('pointermove', onMoveWindow);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('keydown', onKey);

  return {
    wouldGrab,
    get dragging() { return !!drag; },
    get active() { return drag; },
    get hovering() { return !!hover; },
    cancel() { finish(); },
  };
}
