// Keyboard and pointer input. Held keys give a steering direction; one-shot presses
// (start or restart, pause, shoot, pass) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SHOOT = 4;
export const ACTION_PASS = 8;
export const ACTION_MUTE = 16;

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

  function key(e, down) {
    if (MOVE_KEYS[e.code]) {
      if (down) held.add(e.code); else held.delete(e.code);
      e.preventDefault();
      return;
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (down) held.add(e.code); else held.delete(e.code);
      return;
    }
    if (!down) return;
    if (e.code === 'Space' || e.code === 'KeyJ') { actions |= ACTION_SHOOT; e.preventDefault(); }
    else if (e.code === 'KeyX' || e.code === 'KeyK') { actions |= ACTION_PASS; }
    else if (e.code === 'Enter') { actions |= ACTION_CONFIRM; }
    else if (e.code === 'KeyP' || e.code === 'Escape') { actions |= ACTION_PAUSE; }
    else if (e.code === 'KeyM') { actions |= ACTION_MUTE; }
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
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
