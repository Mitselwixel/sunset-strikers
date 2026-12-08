export const ACTION_CONFIRM = 1; export const ACTION_PAUSE = 2; export const ACTION_SHOOT = 4;
export const ACTION_PASS = 8; export const ACTION_MUTE = 16; export const ACTION_TACKLE = 32;
export const ACTION_THROUGH = 64; export const ACTION_SWITCH = 128; export const ACTION_SUB = 256;
export const ACTION_SKILL = 512;
import {SHOT} from './config.js';
const MOVE_KEYS = {ArrowUp:[0, -1], KeyW:[0, -1], ArrowDown:[0, 1], KeyS:[0, 1],
  ArrowLeft:[-1, 0], KeyA:[-1, 0], ArrowRight:[1, 0], KeyD:[1, 0]};
const MENU_KEYS = {ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right'};
const ACTION_KEYS = {KeyX:ACTION_PASS, KeyK:ACTION_PASS, KeyV:ACTION_THROUGH, KeyQ:ACTION_SWITCH,
  KeyC:ACTION_TACKLE, KeyB:ACTION_SUB, KeyE:ACTION_SKILL, KeyL:ACTION_SKILL, Enter:ACTION_CONFIRM,
  KeyP:ACTION_PAUSE, Escape:ACTION_PAUSE, KeyM:ACTION_MUTE};
const DIGIT_KEYS = {Digit1:['easy', 1], Digit2:['normal', 2], Digit3:['hard', 3], Digit4:[null, 4]};
export function createInput(canvas, toLogical) {
  const held = new Set(); let actions = 0; let pointer = null; let chargeStart = 0;
  let shootCharge = SHOT.minCharge; let difficultyPick = null; let menuKeys = [];
  let digitPick = null; let clickPos = null;
  function chargePower() { if (!chargeStart) return 0;
    return Math.min(1, (performance.now() - chargeStart) / (SHOT.chargeTime * 1000)); }
  function beginCharge() { if (!chargeStart) chargeStart = performance.now(); }
  function releaseCharge() { if (!chargeStart) return;
    shootCharge = Math.max(SHOT.minCharge, chargePower()); chargeStart = 0; actions |= ACTION_SHOOT; }
  function key(e, down) {
    if (MOVE_KEYS[e.code]) { if (down) { held.add(e.code);
        if (!e.repeat && MENU_KEYS[e.code]) menuKeys.push(MENU_KEYS[e.code]); }
      else held.delete(e.code); e.preventDefault(); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (down) held.add(e.code); else held.delete(e.code); return; }
    if (e.code === 'Space' || e.code === 'KeyJ') { if (down) { if (!e.repeat) beginCharge(); }
      else releaseCharge(); e.preventDefault(); return; }
    if (!down) return;
    if (ACTION_KEYS[e.code]) actions |= ACTION_KEYS[e.code];
    else if (DIGIT_KEYS[e.code]) { const pick = DIGIT_KEYS[e.code];
      if (pick[0]) difficultyPick = pick[0]; digitPick = pick[1]; } }
  window.addEventListener('keydown', (e) => key(e, true));
  window.addEventListener('keyup', (e) => key(e, false)); window.addEventListener('blur', () => held.clear());
  function trackPointer(e) { pointer = toLogical(e.clientX, e.clientY); }
  canvas.addEventListener('pointermove', trackPointer);
  canvas.addEventListener('pointerdown', (e) => { trackPointer(e);
    clickPos = pointer ? {x:pointer.x, y:pointer.y} : null; shootCharge = 0.5;
    actions |= ACTION_CONFIRM | ACTION_SHOOT; });
  return {direction() { let x = 0; let y = 0;
      for (const code of held) { const d = MOVE_KEYS[code]; if (d) { x += d[0]; y += d[1]; } }
      return {x, y}; },
    sprint:() => held.has('ShiftLeft') || held.has('ShiftRight'), pointer:() => pointer,
    charge:chargePower, shootCharge:() => shootCharge,
    takeDifficulty() { const d = difficultyPick; difficultyPick = null; digitPick = null; return d; },
    takeDigit() { const d = digitPick; digitPick = null; difficultyPick = null; return d; },
    takeMenu() { const m = menuKeys; menuKeys = []; return m; },
    takeClick() { const c = clickPos; clickPos = null; return c; },
    takeActions() { const taken = actions; actions = 0; return taken; }}; }
