// Keyboard and pointer input. Held keys give a steering direction; one-shot presses
// (start or restart, pause, shoot, pass) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SHOOT = 4;
export const ACTION_PASS = 8;
export const ACTION_MUTE = 16;
export const ACTION_TACKLE = 32;
export const ACTION_THROUGH = 64;
export const ACTION_SWITCH = 128;

import { SHOT } from './config.js';

const MOVE_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function createInput(canvas, toLogical) {
  const held = new Set();
  let actions = 0;
  let pointer = null; // {x, y} in logical pitch coordinates, or null
  // Charge shot (Touchline): holding shoot builds power over SHOT.chargeTime.
  let chargeStart = 0; // performance.now() when the hold began, 0 when not held
  let shootCharge = SHOT.minCharge; // power of the last released shot, 0..1
  let difficultyPick = null; // 'easy' | 'normal' | 'hard' when 1/2/3 is pressed
  /** Team-select navigation: queued 'up' | 'down' | 'left' | 'right' edges. */
  let menuKeys = [];
  /** Team-select quick pick: 1..4 pressed on the select screen. */
  let digitPick = null;
  /** Last pointer-down position, in logical coordinates (for click hit tests). */
  let clickPos = null;

  function chargePower() {
    if (!chargeStart) return 0;
    return Math.min(1, (performance.now() - chargeStart) / (SHOT.chargeTime * 1000));
  }
  function beginCharge() { if (!chargeStart) chargeStart = performance.now(); }
  function releaseCharge() {
    if (!chargeStart) return;
    shootCharge = Math.max(SHOT.minCharge, chargePower());
    chargeStart = 0;
    actions |= ACTION_SHOOT;
  }

  function key(e, down) {
    if (MOVE_KEYS[e.code]) {
      if (down) {
        held.add(e.code);
        // Arrow edges also steer the team-select screen (not a held direction).
        if (!e.repeat) {
          if (e.code === 'ArrowUp') menuKeys.push('up');
          else if (e.code === 'ArrowDown') menuKeys.push('down');
          else if (e.code === 'ArrowLeft') menuKeys.push('left');
          else if (e.code === 'ArrowRight') menuKeys.push('right');
        }
      } else held.delete(e.code);
      e.preventDefault();
      return;
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (down) held.add(e.code); else held.delete(e.code);
      return;
    }
    if (e.code === 'Space' || e.code === 'KeyJ') {
      if (down) { if (!e.repeat) beginCharge(); }
      else releaseCharge();
      e.preventDefault();
      return;
    }
    if (!down) return;
    if (e.code === 'KeyX' || e.code === 'KeyK') { actions |= ACTION_PASS; }
    else if (e.code === 'KeyV') { actions |= ACTION_THROUGH; }
    else if (e.code === 'KeyQ') { actions |= ACTION_SWITCH; }
    else if (e.code === 'KeyC') { actions |= ACTION_TACKLE; }
    else if (e.code === 'Enter') { actions |= ACTION_CONFIRM; }
    else if (e.code === 'KeyP' || e.code === 'Escape') { actions |= ACTION_PAUSE; }
    else if (e.code === 'KeyM') { actions |= ACTION_MUTE; }
    else if (e.code === 'Digit1') { difficultyPick = 'easy'; digitPick = 1; }
    else if (e.code === 'Digit2') { difficultyPick = 'normal'; digitPick = 2; }
    else if (e.code === 'Digit3') { difficultyPick = 'hard'; digitPick = 3; }
    else if (e.code === 'Digit4') { digitPick = 4; }
  }
  window.addEventListener('keydown', (e) => key(e, true));
  window.addEventListener('keyup', (e) => key(e, false));
  window.addEventListener('blur', () => held.clear());

  function trackPointer(e) {
    pointer = toLogical(e.clientX, e.clientY);
  }
  canvas.addEventListener('pointermove', trackPointer);
  canvas.addEventListener('pointerdown', (e) => {
    trackPointer(e);
    clickPos = pointer ? { x: pointer.x, y: pointer.y } : null;
    shootCharge = 0.5; // a click is a quick shot, not a charged one
    actions |= ACTION_CONFIRM | ACTION_SHOOT;
  });

  return {
    /** Steering direction for this frame, from the held movement keys. */
    direction() {
      let x = 0; let y = 0;
      for (const code of held) {
        const d = MOVE_KEYS[code];
        if (d) { x += d[0]; y += d[1]; }
      }
      return { x, y };
    },
    sprint() { return held.has('ShiftLeft') || held.has('ShiftRight'); },
    pointer() { return pointer; },
    /** Live charge 0..1 while the shoot key is held (for the power bar). */
    charge() { return chargePower(); },
    /** Power of the last released shot, 0..1 (read with the shoot action). */
    shootCharge() { return shootCharge; },
    /** Difficulty picked with 1/2/3, once — null when nothing was picked. */
    takeDifficulty() {
      const d = difficultyPick;
      difficultyPick = null; digitPick = null;
      return d;
    },
    /** Team quick-pick 1..4 on the select screen, once — null when none. */
    takeDigit() {
      const d = digitPick;
      digitPick = null; difficultyPick = null;
      return d;
    },
    /** Queued arrow-key edges for the team-select screen, once. */
    takeMenu() { const m = menuKeys; menuKeys = []; return m; },
    /** Last click position, once — null when nothing was clicked. */
    takeClick() { const c = clickPos; clickPos = null; return c; },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
