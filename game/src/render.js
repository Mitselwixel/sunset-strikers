import {BADGES, BALL, CELEBRATION_SECONDS, COMMENTARY, CUP_ROUNDS, DIFFICULTY, FIELD, FONT, FORMATIONS, GOAL, MATCH_SECONDS, MOTES, PALETTE, PITCH, PLAYER, RAIN, STAMINA, TACTICS, TEAM, TEAMS, TIMES, TOAST, TRAIL, VENUES, WEATHERS, normalizeCareer, playerRating} from './config.js';
import {createRandom} from './random.js';
export const SCREEN_TITLE = 'title'; export const SCREEN_SELECT = 'select';
export const SCREEN_PLAY = 'play'; export const SCREEN_PAUSED = 'paused'; export const SCREEN_OVER = 'over';
const BOARDS = ['SUNSET', 'EMBER', 'SOLAR', 'HARBOUR', 'CINDER', 'AZURE'];
function venueOf(v) { return VENUES[(v && v.time) || 'sunset'] || VENUES.sunset; }
function teamOf(state, side) {
  return side === 'home' ? (state.homeTeam || TEAM.home) : (state.awayTeam || TEAM.away); }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function fmtClock(seconds) { const s = Math.max(0, Math.floor(seconds));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; }

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1; let ox = 0; let oy = 0; let dpr = 1;
  let shakeAmp = 0; let shakeFrame = 0; let shakeLen = 0; let flashFrames = 0;
  let cam = null; let camZoom = 1;
  const camY = (y, screenY) => (cam ? Math.max(y, cam.y + (screenY - 360) / camZoom) : y);
  const selectRegions = [];
  const crowd = [];
  { const rnd = createRandom(20261207);
    const colours = ['#d8d2c4', '#b85c4a', '#5577a8', '#c9a84c', '#6f9a5f', '#b47a96', '#7767a8', '#e6e0d2'];
    const seat = (x, y, s) => { if (rnd() < 0.16) return;
      crowd.push({x:x + rnd() * 3, y:y + rnd() * 2, s, c:colours[Math.floor(rnd() * colours.length)], ph:rnd() * Math.PI * 2}); };
    for (let r = 0; r < 6; r += 1) for (let x = 14; x < FIELD.width - 8; x += 12) seat(x + (r % 2) * 6, 14 + r * 11, 0.72 + r * 0.06);
    for (let r = 0; r < 4; r += 1) for (let x = 14; x < FIELD.width - 8; x += 12) seat(x + (r % 2) * 6, 670 + r * 11, 0.9 + r * 0.05);
    for (let r = 0; r < 5; r += 1) for (let y = PITCH.y + 6; y < PITCH.y + PITCH.height - 4; y += 11) {
      seat(8 + r * 11, y + (r % 2) * 5, 0.82 + r * 0.05);
      seat(FIELD.width - 62 + r * 11, y + (r % 2) * 5, 0.82 + r * 0.05);
    }
  }

  function resize() { dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth; const h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    scale = Math.min(w / FIELD.width, h / FIELD.height);
    ox = (w - FIELD.width * scale) / 2; oy = (h - FIELD.height * scale) / 2; }
  window.addEventListener('resize', resize); resize();
  function toLogical(clientX, clientY) {
    return {x:(clientX - ox) / scale, y:(clientY - oy) / scale}; }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fillRound(x, y, w, h, r) { roundRect(x, y, w, h, r); ctx.fill(); }
  function strokeRound(x, y, w, h, r) { roundRect(x, y, w, h, r); ctx.stroke(); }
  function panel(x, y, w, h, r = 10, bg = PALETTE.panel, edge = '#ffffff40') {
    fill(bg); fillRound(x, y, w, h, r);
    if (edge) { stroke(edge); lw(1); ctx.stroke(); } }
  function fill(c) { ctx.fillStyle = c; } function stroke(c) { ctx.strokeStyle = c; }
  function lw(n) { ctx.lineWidth = n; }
  function ell(x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
  function font(size, bold) { ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; }
  function align(a) { ctx.textAlign = a; ctx.textBaseline = 'middle'; }
  function disc(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  function ring(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
  function rect(x, y, w, h) { ctx.fillRect(x, y, w, h); }
  function text(t, x, y) { ctx.fillText(t, x, y); }
  function seg(x, y, a, b) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(a, b); ctx.stroke(); }

  function drawCrest(x, y, team, s = 1) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    const shield = () => { ctx.beginPath(); ctx.moveTo(-16, -18); ctx.lineTo(16, -18); ctx.lineTo(16, 2); ctx.quadraticCurveTo(16, 16, 0, 22); ctx.quadraticCurveTo(-16, 16, -16, 2); ctx.closePath(); };
    shield(); fill(team.colour); ctx.fill();
    ctx.save(); shield(); ctx.clip();
    fill(team.dark); rect(-16, -18, 10, 42); rect(6, -18, 10, 42);
    fill(team.trim); rect(-16, -18, 32, 6); ctx.restore();
    shield(); stroke('#fff8'); lw(1.6); ctx.stroke();
    fill('#fff'); font(11, 1); align('center'); text(team.short, 0, 3);
    ctx.restore();
  }

  function drawTrophy(x, y, s = 1) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    fill('#ffd166'); stroke('#b97d16'); lw(2);
    ctx.beginPath(); ctx.moveTo(-18, -24); ctx.lineTo(18, -24); ctx.lineTo(14, 4);
    ctx.quadraticCurveTo(10, 18, 0, 18); ctx.quadraticCurveTo(-10, 18, -14, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-20, -12, 10, Math.PI * 0.45, Math.PI * 1.45); ctx.stroke();
    ctx.beginPath(); ctx.arc(20, -12, 10, -Math.PI * 0.45, Math.PI * 0.55); ctx.stroke();
    rect(-4, 18, 8, 12); rect(-16, 30, 32, 6);
    fill('#fff3c4'); rect(-12, -20, 6, 28);
    ctx.restore();
  }

  function drawBlob(x, y, s, time, cheer) {
    const sq = 1 + Math.sin(time * (cheer ? 9 : 3)) * (cheer ? 0.10 : 0.04);
    ctx.save(); ctx.translate(x, y); ctx.scale(s / sq, s * sq);
    fill('#141e1440'); ell(0, 24, 24, 6);
    const g = ctx.createRadialGradient(-9, -14, 4, 0, 2, 34);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#f4f7f5'); g.addColorStop(1, '#cfdcd6');
    fill(g); ell(0, 0, 25, 27);
    stroke('#ffbe6ee6'); lw(3);
    ctx.beginPath(); ctx.ellipse(0, 0, 25, 27, 0, Math.PI * 0.85, Math.PI * 1.5); ctx.stroke();
    fill('#ff96aabf'); disc(-15, 7, 6); disc(15, 7, 6);
    for (const e of [-8, 8]) {
      fill('#20242a'); ell(e, -5, 4.6, 6.2);
      fill('#fff'); disc(e - 1.6, -8, 1.8); disc(e + 1.4, -2.5, 0.9);
    }
    stroke('#20242a'); lw(2.4); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 4, cheer ? 7 : 5, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    stroke('#e8efec'); lw(6);
    for (const a of [-1, 1]) seg(a * 21, 8, a * 30, cheer ? -12 : 14 + Math.sin(time * 3 + a) * 2);
    ctx.restore();
  }

  function drawBimo(x, y, s, time, cheer) {
    const bounce = cheer ? Math.abs(Math.sin(time * 7)) * 9 : Math.sin(time * 2.4) * 2;
    ctx.save(); ctx.translate(x, y - bounce); ctx.scale(s, s);
    fill('#141e1447'); ell(4, 62, 34, 8); ctx.lineCap = 'round';
    for (const a of [-1, 1]) {
      stroke('#2b3a4a'); lw(11); seg(a * 11, 34, a * 14, 56);
      fill('#f4f6f8'); ell(a * 16, 60, 11, 5);
    }
    const shirt = ctx.createLinearGradient(-24, -6, 24, 42);
    shirt.addColorStop(0, '#57b95e'); shirt.addColorStop(0.55, '#2e9e4f'); shirt.addColorStop(1, '#1d7a3a');
    fill(shirt); fillRound(-25, -8, 50, 48, 17);
    fill('#ffffff33'); fillRound(-25, -8, 15, 48, 8);
    fill('#ffd166'); disc(0, 16, 6);
    for (const a of [-1, 1]) {
      const hx = a * (cheer ? 38 : 32); const hy = cheer ? -34 : 24 + Math.sin(time * 2.4 + a) * 3;
      stroke('#2e9e4f'); lw(12); seg(a * 22, 2, hx, hy);
      fill('#f0c297'); disc(hx, hy, 7);
    }
    const skinG = ctx.createRadialGradient(-10, -48, 6, 0, -34, 42);
    skinG.addColorStop(0, '#ffd9b0'); skinG.addColorStop(0.65, '#f0c297'); skinG.addColorStop(1, '#d99a68');
    fill(skinG); disc(-27, -34, 7); disc(27, -34, 7); ell(0, -34, 28, 30);
    fill('#2a1c12');
    ctx.beginPath(); ctx.ellipse(-24, -44, 7, 13, 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(24, -44, 7, 13, -0.25, 0, Math.PI * 2); ctx.fill();
    const cap = ctx.createLinearGradient(-28, -68, 28, -44);
    cap.addColorStop(0, '#57b95e'); cap.addColorStop(1, '#1d7a3a');
    fill(cap); ctx.beginPath(); ctx.ellipse(0, -54, 29, 17, 0, Math.PI, Math.PI * 2); ctx.fill();
    fillRound(-31, -57, 62, 8, 4);
    fill('#ffd166'); disc(0, -70, 4.5);
    for (const e of [-11, 11]) {
      fill('#fff'); ell(e, -36, 7.5, 9); fill('#20242a'); ell(e, -35, 4, 5.6);
      fill('#fff'); disc(e - 1.6, -38.5, 1.7);
    }
    stroke('#20242a'); lw(3); ring(-11, -36, 11.5); ring(11, -36, 11.5);
    ctx.beginPath(); ctx.moveTo(-1, -38); ctx.quadraticCurveTo(0, -41, 1, -38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-22.5, -38); ctx.lineTo(-28, -40); ctx.moveTo(22.5, -38); ctx.lineTo(28, -40); ctx.stroke();
    fill('#ff968c8c'); disc(-19, -24, 5.5); disc(19, -24, 5.5);
    stroke('#7a3b22'); lw(3);
    ctx.beginPath(); ctx.arc(0, -25, cheer ? 10 : 8, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
    ctx.restore();
    drawBlob(x + 40 * s, y - 52 * s - bounce, s * 0.62, time + 1, cheer);
  }

  function drawCareerStrip(raw, x, y, w) {
    const c = normalizeCareer(raw);
    const stripG = ctx.createLinearGradient(x, y, x + w, y);
    stripG.addColorStop(0, '#ffd16626'); stripG.addColorStop(0.55, '#ffffff0d'); stripG.addColorStop(1, '#37b6a826');
    fill(stripG); fillRound(x, y, w, 40, 9);
    stroke('#ffd16673'); lw(1); ctx.stroke(); align('left');
    fill(PALETTE.banner); font(13, 1); text('CAREER CABINET', x + 14, y + 21);
    fill(PALETTE.text); font(14, 1);
    text(c.matches
      ? `${c.matches} played · ${c.wins}W ${c.draws}D ${c.losses}L · ${c.gf}–${c.ga} goals · ${c.cups} cup${c.cups === 1 ? '' : 's'} · ${c.cleanSheets} clean sheets`
      : 'First cup run — badges saved between visits', x + 150, y + 21);
    BADGES.forEach((badge, i) => {
      const bx = x + w - 350 + i * 62;
      const owned = c.badges.includes(badge.id);
      fill(owned ? '#ffd166' : '#ffffff24'); disc(bx, y + 13, 12);
      fill(owned ? '#1c2430' : PALETTE.muted); font(11, 1); align('center');
      text(badge.mark, bx, y + 14);
      fill(owned ? PALETTE.banner : PALETTE.muted); font(8.5, 1);
      text(['1ST WIN', 'CLEAN', 'HAT-TRICK', 'COMEBACK', 'FAIR', 'CHAMP'][i], bx, y + 32);
    });
    align('left');
  }

  function drawStands(time, excite, venue) {
    const v = venueOf(venue);
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, v.skyTop); sky.addColorStop(0.13, v.skyHorizon);
    sky.addColorStop(0.22, v.stands); sky.addColorStop(1, v.standDark);
    fill(sky); rect(0, 0, FIELD.width, FIELD.height);
    fill('#0a1410a6'); for (let i = 0; i < 9; i += 1) rect(i * 150 - 20, 0, 92, 14 + (i % 3) * 7);
    for (let r = 0; r < 10; r += 1) { fill(r % 2 ? '#ffffff0d' : '#00000026'); rect(0, r < 6 ? 12 + r * 11 : 602 + r * 11, FIELD.width, 10); }
    fill('#08140dcc'); rect(0, 78, FIELD.width, 16);
    fill(v.skyHorizon); ctx.globalAlpha = 0.85; rect(0, 78, FIELD.width, 2); rect(0, 92, FIELD.width, 2); ctx.globalAlpha = 1;
    font(11, 1); align('center');
    for (let i = 0; i < 6; i += 1) { fill(i % 2 ? '#ffd166' : '#c8fff4'); text(i ? BOARDS[i] : 'SUNSET CUP', 130 + i * 204, 86.5); }
    fill('#00000038'); rect(0, 94, FIELD.width, 8); rect(0, 662, FIELD.width, 7);
    for (const gx of [86, FIELD.width - 86]) {
      const glow = ctx.createRadialGradient(gx, 30, 4, gx, 30, 260);
      glow.addColorStop(0, `rgba(255,224,150,${v.flood})`);
      glow.addColorStop(1, '#ffe09600');
      fill(glow); rect(gx - 260, 0, 520, 280); fill('#ffe9a814');
      ctx.beginPath(); ctx.moveTo(gx, 34); ctx.lineTo(gx + (gx < 640 ? 330 : -330), 250); ctx.lineTo(gx + (gx < 640 ? 120 : -120), 270); ctx.closePath(); ctx.fill();
      fill('#0b1a11'); rect(gx - 3, 30, 6, 62);
      fill('#12241a'); fillRound(gx - 34, 4, 68, 28, 5);
      stroke('#ffffff33'); lw(1); ctx.stroke();
      fill(v.flood > 0.2 ? '#fff3c4' : '#c9c2a8');
      for (let r = 0; r < 3; r += 1) for (let c = 0; c < 5; c += 1) disc(gx - 24 + c * 12, 11 + r * 8, 3.4);
    }
    fill('#00000038');
    for (const y of [PITCH.y - 52, PITCH.y - 18, PITCH.y + PITCH.height + 14, PITCH.y + PITCH.height + 46]) rect(0, y, FIELD.width, 5);
    for (const fan of crowd) {
      const jump = Math.max(0, Math.sin(time * (2.2 + excite * 3.5) + fan.ph)) * (2 + excite * 6);
      const y = fan.y - jump;
      fill(fan.c); rect(fan.x, y + 3 * fan.s, 6 * fan.s, 5 * fan.s);
      fill('#d9a37e'); disc(fan.x + 3 * fan.s, y + 2 * fan.s, 2.4 * fan.s);
    }
  }

  function drawPitch(venue) {
    const v = venueOf(venue);
    fill('#0000004d'); fillRound(PITCH.x - 14, PITCH.y - 5, PITCH.width + 28, PITCH.height + 28, 14);
    fill('#1e5c36'); fillRound(PITCH.x - 14, PITCH.y - 14, PITCH.width + 28, PITCH.height + 28, 14);
    stroke('#ffd16655'); lw(2); ctx.stroke();
    for (let i = 0; i < 12; i += 1) {
      fill(i % 2 === 0 ? v.pitchA : v.pitchB);
      rect(PITCH.x + (i * PITCH.width) / 12, PITCH.y, PITCH.width / 12, PITCH.height);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(PITCH.x, PITCH.y, PITCH.width, PITCH.height); ctx.clip();
    const sheen = ctx.createLinearGradient(PITCH.x, PITCH.y, PITCH.x + PITCH.width, PITCH.y + PITCH.height);
    for (let r = 0; r < 6; r += 1) for (let c = 0; c < 12; c += 1) if ((r + c) % 2) { fill('#ffffff0b'); rect(PITCH.x + c * PITCH.width / 12, PITCH.y + r * PITCH.height / 6, PITCH.width / 12, PITCH.height / 6); }
    sheen.addColorStop(0, '#ffbe6e38'); sheen.addColorStop(0.45, '#ffffff00');
    sheen.addColorStop(1, '#141e3c33');
    fill(sheen); rect(PITCH.x, PITCH.y, PITCH.width, PITCH.height); fill('#d8be7812');
    for (const [x, y, rx, ry] of [[0.5, 0.5, 150, 62], [0.08, 0.5, 110, 92], [0.92, 0.5, 110, 92], [0.5, 0.08, 260, 34], [0.5, 0.92, 260, 34]]) {
      ell(PITCH.x + PITCH.width * x, PITCH.y + PITCH.height * y, rx, ry);
    }
    for (const x of [0.18, 0.5, 0.82]) {
      const pool = ctx.createRadialGradient(PITCH.x + PITCH.width * x, PITCH.y + PITCH.height / 2, 20, PITCH.x + PITCH.width * x, PITCH.y + PITCH.height / 2, 330);
      pool.addColorStop(0, `rgba(255,224,160,${0.05 + v.flood * 0.08})`);
      pool.addColorStop(1, '#ffe0a000');
      fill(pool); rect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    }
    const vig = ctx.createRadialGradient(FIELD.width / 2, FIELD.height / 2, 260, FIELD.width / 2, FIELD.height / 2, 760);
    vig.addColorStop(0, '#00000000'); vig.addColorStop(1, '#00000033');
    fill(vig); rect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    const eg = ctx.createLinearGradient(0, PITCH.y, 0, PITCH.y + PITCH.height);
    eg.addColorStop(0, '#00000030'); eg.addColorStop(0.16, '#00000000');
    eg.addColorStop(0.84, '#00000000'); eg.addColorStop(1, '#0000003d');
    fill(eg); rect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    for (let i = 0; i < 420; i += 1) {
      const gx = PITCH.x + ((Math.sin(i * 91.7) * 24634.63) % 1 + 1) % 1 * PITCH.width;
      const gy = PITCH.y + ((Math.sin(i * 47.3) * 12543.12) % 1 + 1) % 1 * PITCH.height;
      stroke(i % 3 ? '#ffffff0d' : '#00000012'); seg(gx, gy, gx + 3, gy - 2);
    }
    fill('#ffffff0d'); font(44, 1); align('center');
    text('SUNSET CUP', FIELD.width / 2, PITCH.y + PITCH.height / 2 - 104);
    stroke('#ffd16638'); lw(3); ring(FIELD.width / 2, PITCH.y + PITCH.height / 2, 92);
    ctx.restore();
    font(10, 1); align('center');
    for (let i = 0; i < 6; i += 1) {
      const bw = (PITCH.width - 480) / 6;
      const x = PITCH.x + 240 + i * bw;
      const y = PITCH.y + PITCH.height + 3;
      fill(i % 2 ? '#10251a' : '#173b28'); fillRound(x, y, bw - 3, 12, 3);
      fill('#ffffff33'); rect(x + 3, y + 1, bw - 9, 1.5);
      fill(i % 2 ? '#ffd166' : '#c8fff4'); text(BOARDS[i], x + bw / 2, y + 6.5);
    }
    stroke(PALETTE.line); lw(2);
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    seg(PITCH.x + PITCH.width / 2, PITCH.y, PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    ring(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 78);
    fill(PALETTE.line); disc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4);
    for (const left of [true, false]) {
      const x0 = left ? PITCH.x : PITCH.x + PITCH.width;
      const dir = left ? 1 : -1;
      ctx.strokeRect(left ? x0 : x0 - 150, PITCH.y + PITCH.height / 2 - 130, 150, 260);
      ctx.strokeRect(left ? x0 : x0 - 62, PITCH.y + PITCH.height / 2 - 78, 62, 156);
      disc(x0 + dir * 104, PITCH.y + PITCH.height / 2, 4);
      ctx.beginPath();
      ctx.arc(x0 + dir * 104, PITCH.y + PITCH.height / 2, 62, left ? -0.74 : Math.PI - 0.74, left ? 0.74 : Math.PI + 0.74);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(x0, PITCH.y, 14, left ? 0 : Math.PI / 2, left ? Math.PI / 2 : Math.PI); ctx.stroke();
      ctx.beginPath();
      ctx.arc(x0, PITCH.y + PITCH.height, 14, left ? -Math.PI / 2 : Math.PI, left ? 0 : Math.PI * 1.5);
      ctx.stroke();
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const fx = 640 + a * 570; const fy = 374 + b * 278;
      fill('#ffd166'); rect(fx - 1, fy - 15, 2, 15);
      ctx.beginPath(); ctx.moveTo(fx, fy - 15); ctx.lineTo(fx - a * 12, fy - 11); ctx.lineTo(fx, fy - 7); ctx.fill();
    }
  }

  function drawGoals(state) {
    const cy = PITCH.y + PITCH.height / 2;
    for (const left of [true, false]) {
      const x0 = left ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
      const y0 = cy - GOAL.mouth / 2;
      const wob = state.netSide === (left ? 'left' : 'right') ? state.netAmp : 0;
      const wobX = (y) => Math.sin(y * 0.12 + state.time * 16) * 3.5 * wob;
      const wobY = (x) => Math.sin(x * 0.2 + state.time * 16) * 2 * wob;
      fill('#ffffff14'); rect(x0, y0, GOAL.depth, GOAL.mouth);
      stroke(PALETTE.net); lw(1);
      for (let i = 1; i < 4; i += 1) {
        const lx = x0 + (i * GOAL.depth) / 4;
        seg(lx + wobX(y0), y0, lx + wobX(y0 + GOAL.mouth), y0 + GOAL.mouth);
      }
      for (let i = 1; i < 6; i += 1) {
        const ly = y0 + (i * GOAL.mouth) / 6;
        seg(x0, ly + wobY(x0), x0 + GOAL.depth, ly + wobY(x0 + GOAL.depth));
      }
      fill(PALETTE.post);
      rect(left ? PITCH.x - 3 : PITCH.x + PITCH.width - 3, y0 - 3, 6, 6);
      rect(left ? PITCH.x - 3 : PITCH.x + PITCH.width - 3, y0 + GOAL.mouth - 3, 6, 6);
      rect(left ? PITCH.x - 3 : PITCH.x + PITCH.width - 3, y0, 6, GOAL.mouth);
      stroke('#f4f6f8cc'); lw(2); ctx.strokeRect(x0, y0, GOAL.depth, GOAL.mouth);
    }
  }

  function drawPlayer(state, p, controlled) {
    const team = teamOf(state, p.team);
    const vx = p.vx || 0; const vy = p.vy || 0;
    const speed = Math.hypot(vx, vy);
    const run = Math.min(1, speed / 230);
    const seed = [...(p.name || `${p.team}${p.num}`)].reduce((a, c) => a + c.charCodeAt(0), p.num * 17);
    const phase = state.time * (7 + speed / 24) + seed;
    const stride = Math.sin(phase) * run;
    const celebrating = state.phase === 'goal' && state.scorer === p.team;
    const jump = celebrating ? Math.abs(Math.sin(state.time * 7 + seed)) * 7 : 0;
    const bob = -Math.abs(Math.cos(phase)) * 2.2 * run - jump;
    const lean = Math.max(-0.16, Math.min(0.16, vx / 1500)) + (p.stumble > 0 ? Math.sin(state.time * 24 + seed) * 0.08 : 0)
      + (p.tackleIn > 0 ? Math.cos(p.facing || 0) * 0.22 : 0);
    p._lean = lean; p._bob = bob;
    const skin = ['#f0c297', '#d9a37e', '#b97852', '#8a5638'][seed % 4];
    const hair = ['#201713', '#4a2d1d', '#7a4a24', '#d8c49a', '#111111'][seed % 5];
    fill('#141e1447');
    ctx.beginPath(); ctx.moveTo(p.x - 12, p.y + 18); ctx.lineTo(p.x + 34, p.y + 30); ctx.lineTo(p.x + 42, p.y + 24); ctx.lineTo(p.x + 10, p.y + 14); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(p.x + 8, p.y + 21, 23, 6.5, -0.12, 0, Math.PI * 2); ctx.fill();
    if (controlled) {
      stroke('#ffffff'); lw(2.5);
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 21, 26, 9, 0, 0, Math.PI * 2); ctx.stroke();
      if (p.tackleCd > 0) {
        stroke('#ffd166'); lw(3);
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 21, 26, 9, 0, -Math.PI / 2, -Math.PI / 2 + (1 - p.tackleCd / 2.2) * Math.PI * 2); ctx.stroke();
      }
      fill(p.skillCd > 0 ? '#ffffff66' : '#7ec850'); disc(p.x + 24, p.y + 18, 4);
      fill('#ffffff'); ctx.beginPath();
      ctx.moveTo(p.x - 7, p.y - 62); ctx.lineTo(p.x + 7, p.y - 62); ctx.lineTo(p.x, p.y - 53);
      ctx.closePath(); ctx.fill();
    }
    ctx.save(); ctx.translate(p.x, p.y + 21); ctx.scale(1.44, 1.44);
    if (p.kickCooldown > 0.25) ctx.scale(1.08, 0.92);
    ctx.rotate(lean); ctx.translate(0, bob);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const moveX = speed > 1 ? vx / speed : 1;
    const moveY = speed > 1 ? vy / speed : 0;
    for (const side of [-1, 1]) {
      const swing = stride * side;
      const hipX = side * 6; const kneeX = hipX + swing * 6 * moveX;
      const kneeY = -2 + swing * 3 * moveY;
      const footX = hipX + swing * 12 * moveX + (p.tackleIn > 0 && side === 1 ? Math.cos(p.facing || 0) * 13 : 0);
      const footY = swing * 7 * moveY - Math.max(0, Math.cos(phase) * side) * 4 * run
        + (p.tackleIn > 0 && side === 1 ? Math.sin(p.facing || 0) * 13 : 0);
      stroke(skin); lw(6.5); seg(hipX, -8, kneeX, kneeY);
      stroke(team.dark); lw(5.5); seg(kneeX, kneeY, footX, footY);
      stroke(team.trim); lw(2);
      seg(kneeX + (footX - kneeX) * 0.25, kneeY + (footY - kneeY) * 0.25, kneeX + (footX - kneeX) * 0.45, kneeY + (footY - kneeY) * 0.45);
      fill('#14171c'); ell(footX + 2.5, footY, 6, 3);
      fill(team.trim); rect(footX - 2, footY + 1.8, 9, 1.4);
    }
    fill(team.dark); fillRound(-12, -15, 24, 12, 3);
    fill(team.trim); rect(-12, -5, 10, 2); rect(2, -5, 10, 2);
    const torso = () => { ctx.beginPath(); ctx.moveTo(-15, -34); ctx.lineTo(15, -34); ctx.lineTo(11, -12); ctx.lineTo(-11, -12); ctx.closePath(); };
    const kit = p.role === 'GK' ? (p.team === 'home' ? '#f4f6f8' : '#20242a') : team.colour;
    const kitG = ctx.createLinearGradient(-15, -34, 15, -12);
    kitG.addColorStop(0, team.trim); kitG.addColorStop(0.28, kit); kitG.addColorStop(1, team.dark);
    torso(); fill(p.role === 'GK' ? kit : kitG); ctx.fill();
    ctx.save(); torso(); ctx.clip();
    fill(team.dark); rect(-15, -34, 5, 23); rect(10, -34, 5, 23);
    fill('#ffffff29'); rect(-9, -34, 5, 23); fill('#00000024'); rect(5, -34, 5, 23);
    fill(team.trim); rect(-15, -14, 30, 2.4); ctx.restore();
    torso(); stroke(p.role === 'GK' ? '#ffd166' : team.dark); lw(2); ctx.stroke();
    stroke(team.trim); lw(2.4); seg(-5, -34, 0, -30.5); seg(0, -30.5, 5, -34);
    stroke('#ffbe6ed9'); lw(2); seg(-15, -34, -11, -12);
    for (const side of [-1, 1]) {
      const keeperSet = p.role === 'GK' && Math.hypot(state.ball.x - p.x, state.ball.y - p.y) < 190;
      const handX = celebrating ? side * 19 : keeperSet ? side * 23 : side * 17 + stride * side * -5;
      const handY = celebrating ? -47 : keeperSet ? -37 : -16 + Math.abs(stride) * 3;
      const elbowX = side * 17; const elbowY = -24;
      stroke(kit); lw(7.5); seg(side * 13, -32, elbowX, elbowY);
      stroke(team.trim); lw(2); seg(elbowX - side * 2, elbowY + 2, elbowX + side * 2, elbowY - 2);
      stroke(skin); lw(5); seg(elbowX, elbowY, handX, handY);
      fill(p.role === 'GK' ? team.trim : skin); disc(handX, handY, p.role === 'GK' ? 4.8 : 3.4);
    }
    const headX = Math.cos(p.facing || 0) * 1.6;
    fill(skin); rect(headX - 3, -37, 6, 5);
    disc(headX - 7.6, -41, 2.6); disc(headX + 7.6, -41, 2.6);
    fill(hair); ell(headX, -42, 8.4, 9.4);
    fill('#ffffff29'); ell(headX - 3, -47, 3.4, 2.2);
    if (seed % 3 === 0) disc(headX + 6, -50, 3);
    if (seed % 4 === 1) rect(headX - 2, -54, 4, 6);
    if (controlled) {
      fill('#2e9e4f');
      ctx.beginPath(); ctx.ellipse(headX, -49, 9.4, 5.8, 0, Math.PI, Math.PI * 2); ctx.fill();
      fillRound(headX - 10.5, -50.5, 21, 3.2, 1.6);
      fill('#ffd166'); disc(headX, -55, 1.7);
    }
    stroke('#ffbe6ecc'); lw(2);
    ctx.beginPath(); ctx.arc(headX, -42, 8.4, Math.PI * 0.9, Math.PI * 1.55); ctx.stroke();
    if (controlled) drawBlob(18, -38, 0.3, state.time, celebrating);
    ctx.restore();
    if (p.booked || p.sentOff) {
      fill(p.sentOff ? '#e63b2e' : '#ffd21f'); fillRound(p.x + 15, p.y - 68, 8, 11, 1.5);
    }
    if (controlled && typeof p.stamina === 'number') {
      const frac = Math.max(0, Math.min(1, p.stamina / STAMINA.max));
      fill('#0000008c'); rect(p.x - 21, p.y + 31, 42, 7);
      fill(frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#ffd166' : '#ff5a3c');
      rect(p.x - 20, p.y + 32, 40 * frac, 5);
    }
  }

  function drawShirt(state, p) {
    const team = teamOf(state, p.team);
    const ink = (p.role === 'GK' && p.team === 'home') || team.colour === '#ffc93c' && p.role !== 'GK' ? '#20242a' : '#fff';
    ctx.save(); ctx.translate(p.x, p.y + 21); ctx.scale(1.44, 1.44);
    ctx.rotate(p._lean || 0); ctx.translate(0, p._bob || 0);
    fill(ink === '#fff' ? '#0003' : '#fff5'); roundRect(-13.5, -33, 27, 18, 4); ctx.fill();
    align('center'); fill(ink); stroke(ink === '#fff' ? '#000a' : '#fffd'); lw(2.4); font(8, 1);
    const surname = (p.name || '').split(' ').at(-1).toUpperCase();
    ctx.save(); ctx.scale(Math.min(1, 27 / Math.max(1, ctx.measureText(surname).width)), 1);
    ctx.strokeText(surname, 0, -29.2); text(surname, 0, -29.2); ctx.restore(); font(17.5, 1);
    ctx.strokeText(String(p.shirt || p.num), 0, -18.4); text(String(p.shirt || p.num), 0, -18.4);
    ctx.restore();
  }

  const wrapSpan = (v, span) => ((v % span) + span) % span;
  const behindBoard = (x, y) => x > 350 && x < 930 && y > 0 && y < 116;
  const motes = [];
  {
    const rnd = createRandom(20261208);
    for (let i = 0; i < MOTES.count; i += 1) {
      motes.push({ x0: rnd() * FIELD.width, y0: 8 + rnd() * (FIELD.height - 16),
        size: 1.5 + rnd() * 2.5, speed: 0.6 + rnd() * 1.1,
        ph: rnd() * Math.PI * 2, front: i < MOTES.front, warm: rnd() < 0.7 });
    }
  }
  function drawMotes(time, front) {
    for (const m of motes) {
      if (m.front !== front) continue;
      const x = wrapSpan(m.x0 - time * MOTES.drift * m.speed, FIELD.width + 40) - 20;
      const y = m.y0 + Math.sin(time * 0.45 + m.ph) * 7;
      if (behindBoard(x, y)) continue;
      ctx.globalAlpha = front ? 0.10 : 0.22;
      fill(m.warm ? '#ffcf7d' : '#f4f6f8'); disc(x, y, m.size * (front ? 0.8 : 1));
    }
    ctx.globalAlpha = 1;
  }
  const rainDrops = [];
  {
    const rnd = createRandom(20261208);
    for (let i = 0; i < RAIN.count; i += 1) {
      rainDrops.push({ x0: rnd() * (FIELD.width + 120), y0: rnd() * FIELD.height,
        speed: 0.85 + rnd() * 0.35, len: 14 + rnd() * 12, front: i < RAIN.front });
    }
  }
  function drawRain(time, front) {
    lw(1.5);
    for (const d of rainDrops) {
      if (d.front !== front) continue;
      const fall = RAIN.fall * d.speed;
      const y = wrapSpan(d.y0 + time * fall, FIELD.height);
      const x = wrapSpan(d.x0 + time * RAIN.wind * d.speed, FIELD.width + 120) - 60;
      if (behindBoard(x, y)) continue;
      const slant = (RAIN.wind / fall) * d.len;
      stroke(front ? '#c8dcff80' : '#c8dcff47'); seg(x, y, x - slant, y - d.len);
      if (y > PITCH.y + PITCH.height - 4 && y < PITCH.y + PITCH.height + 8
        && x > PITCH.x && x < PITCH.x + PITCH.width) {
        stroke(front ? '#dcebff8c' : '#dcebff4d');
        seg(x - 4, PITCH.y + PITCH.height + 2, x + 4, PITCH.y + PITCH.height + 2);
      }
    }
  }
  function drawTrail(trail) {
    const n = trail.length;
    if (n < 2) return;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 1; i < n; i += 1) {
        const t = i / (n - 1); const a = trail[i - 1]; const b = trail[i];
        lw(Math.max(1, TRAIL.width * Math.pow(t, 1.3) * (pass === 0 ? 2 : 1)));
        stroke(pass === 0 ? `rgba(255,236,190,${0.16 * t})` : `rgba(255,250,235,${0.55 * Math.pow(t, 1.2)})`);
        seg(a.x, a.y, b.x, b.y);
      }
    }
  }

  function drawBall(b) {
    const r = BALL.radius; const lift = b.z || 0;
    fill(PALETTE.shadow); ell(b.x + 2, b.y + 5, r + 1 - Math.min(4, lift / 30), 5);
    const speed = Math.hypot(b.vx, b.vy);
    const ang = speed > 30 ? Math.atan2(b.vy, b.vx) : 0;
    let a = 1 + Math.min(0.16, speed / 4500); let c = 1 / a;
    const sq = b.squash || 0; a *= 1 - 0.22 * sq; c *= 1 + 0.22 * sq;
    ctx.save(); ctx.translate(b.x, b.y - lift); ctx.rotate(ang); ctx.scale(a, c);
    stroke('#ffffffa6'); lw(2); ring(0, 0, r + 2.5);
    fill(PALETTE.ball); disc(0, 0, r);
    stroke(PALETTE.ballPanel); lw(1.5); ctx.stroke();
    fill(PALETTE.ballPanel);
    const spin = (b.x + b.y) / 17;
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    for (let i = 0; i < 5; i += 1) {
      const a2 = spin + i * Math.PI * 2 / 5;
      disc(Math.cos(a2) * r * 0.82, Math.sin(a2) * r * 0.82, 3.2);
      stroke('#22262b8c'); lw(1);
      seg(Math.cos(a2) * 3, Math.sin(a2) * 3, Math.cos(a2) * r * 0.72, Math.sin(a2) * r * 0.72);
    }
    ctx.restore(); disc(0, 0, 3.1);
    stroke('#22262b73'); lw(1);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, spin, spin + Math.PI * 1.35); ctx.stroke();
    fill('#ffffffe6');
    ctx.beginPath(); ctx.ellipse(-3.5, -4.5, 3.4, 1.8, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawBarks(state) {
    font(14, 1); align('center');
    for (const bark of state.barks) {
      const p = state.players[bark.player];
      if (!p) continue;
      const age = state.time - bark.born;
      const pop = Math.min(1, age / 0.12);
      const fade = Math.max(0, Math.min(1, (bark.life - age) / 0.3));
      const alpha = Math.min(pop, fade);
      if (alpha <= 0) continue;
      const w = ctx.measureText(bark.text).width + 20; const h = 26;
      const anchorX = p.x; const top = p.y - PLAYER.radius - 34;
      const cx = Math.max(w / 2 + 8, Math.min(FIELD.width - w / 2 - 8, anchorX));
      const cy = camY(Math.max(h / 2 + 4, top - h - 8), 128);
      ctx.save(); ctx.globalAlpha = alpha;
      ctx.translate(cx, cy + h / 2); ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
      ctx.translate(-cx, -(cy + h / 2));
      fill('#fdfdf8'); stroke('#141c24d9'); lw(1.5);
      fillRound(cx - w / 2, cy - h / 2, w, h, 9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 6, cy + h / 2 - 1); ctx.lineTo(cx + 6, cy + h / 2 - 1);
      ctx.lineTo(Math.max(cx - w / 2 + 4, Math.min(cx + w / 2 - 4, anchorX)), cy + h / 2 + 9);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      fill('#1c2430'); text(bark.text, cx, cy + 0.5); ctx.restore();
    }
  }

  function drawSubBoard(state) {
    const board = state.subBoard;
    if (!board || state.time - board.born > 4) return;
    const x = 16; const y = 118;
    ctx.save(); ctx.globalAlpha = Math.min(1, (4 - (state.time - board.born)) / 0.5);
    fill(PALETTE.panel); fillRound(x, y, 340, 56, 10);
    stroke(teamOf(state, board.team).colour); lw(2); ctx.stroke(); align('left');
    fill('#57d977'); font(17, 1); text(`▲ ${board.shirt}  ${board.on}`, x + 16, y + 17);
    fill('#ff7a6b'); text(`▼ ${board.offShirt}  ${board.off}`, x + 16, y + 40);
    fill(PALETTE.muted); font(12, 1); align('right');
    text('SUB', x + 324, y + 17);
    ctx.restore();
  }

  function drawToasts(state) {
    const x = FIELD.width - 16 - TOAST.width;
    let y = 76;
    for (const toast of state.toasts) {
      const age = state.time - toast.born;
      const enter = Math.min(1, age / TOAST.slide);
      const fade = Math.max(0, Math.min(1, (TOAST.hold + TOAST.fade - age) / TOAST.fade));
      const alpha = Math.min(enter, fade);
      if (alpha <= 0) { y += 64; continue; }
      const slideX = (1 - enter) * 320; const h = 56;
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(slideX, 0);
      fill(PALETTE.panel); fillRound(x, y, TOAST.width, h, 10);
      stroke('#ffffff40'); lw(1); ctx.stroke();
      fill(toast.colour); rect(x, y, 5, h); align('left');
      fill(PALETTE.banner); font(20, 1); text(toast.title, x + 16, y + 18);
      fill(PALETTE.text); font(15); text(toast.sub, x + 16, y + 40);
      const remain = Math.max(0, Math.min(1, (TOAST.hold - age) / TOAST.hold));
      fill(PALETTE.banner); rect(x + 16, y + h - 5, (TOAST.width - 32) * remain, 2);
      ctx.restore(); y += h + 8;
    }
  }

  function drawParticles(particles) {
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.max); fill(pt.colour);
      rect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawReferee(state) {
    const r = state.referee;
    if (!r) return;
    const bob = Math.sin(state.time * 8) * 1.2;
    fill('#0000004d');
    ctx.beginPath(); ctx.ellipse(r.x + 6, r.y + 19, 17, 5, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(r.x, r.y + 20 + bob); ctx.scale(1.22, 1.22);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      stroke('#d9a37e'); lw(4.5); seg(side * 4, -7, side * 6, -2);
      stroke('#20242a'); lw(4); seg(side * 6, -2, side * 7, 1);
      fill('#11151a'); ell(side * 8, 1.5, 4.5, 2);
    }
    fill('#20242a'); fillRound(-8, -14, 16, 9, 2);
    fill('#24344d'); fillRound(-10, -28, 20, 17, 5);
    fill('#f4f6f8'); rect(-10, -28, 20, 3); rect(-10, -14, 20, 2);
    stroke('#24344d'); lw(5); seg(-8, -24, -14, -13);
    const card = r.card && state.time <= r.cardUntil ? r.card : null;
    seg(8, -24, card ? 15 : 13, card ? -36 : -13);
    stroke('#d9a37e'); lw(3.5);
    seg(-13, -14, -14, -11); seg(card ? 14 : 12, card ? -34 : -14, card ? 15 : 13, card ? -36 : -12);
    if (card) {
      fill(card === 'red' ? '#e63b2e' : '#ffd21f'); fillRound(12, -50, 11, 15, 2);
      stroke('#00000059'); lw(1); ctx.stroke();
    }
    fill('#d9a37e'); rect(-2.5, -32, 5, 5);
    disc(-6.5, -35, 2.2); disc(6.5, -35, 2.2);
    fill('#17130f'); ell(0, -36, 7, 7.8);
    fill('#ffffff29'); ell(-2.5, -40, 2.6, 1.8);
    ctx.restore();
  }

  function drawSetpieceAim(state) {
    const sp = state.setpiece;
    if (!sp) return;
    const taker = state.players[sp.taker];
    const team = teamOf(state, sp.team); const b = state.ball;
    stroke(team.colour); lw(2.5);
    ctx.beginPath(); ctx.ellipse(taker.x, taker.y + 18, 21, 7, 0, 0, Math.PI * 2); ctx.stroke();
    if (sp.wall?.length) {
      stroke('#ffffffbf'); lw(2); ctx.setLineDash([6, 6]);
      const dir = sp.team === 'home' ? 0 : Math.PI;
      ctx.beginPath(); ctx.arc(b.x, b.y, 92, dir - 0.85, dir + 0.85); ctx.stroke();
      ctx.setLineDash([]);
    }
    const ax = Math.cos(sp.aim); const ay = Math.sin(sp.aim); const len = 96;
    const ex = b.x + ax * len; const ey = b.y + ay * len;
    stroke(team.colour); lw(3); ctx.setLineDash([10, 7]);
    seg(b.x + ax * 16, b.y + ay * 16, ex, ey); ctx.setLineDash([]);
    fill(team.colour); ctx.beginPath();
    ctx.moveTo(ex + ax * 14, ey + ay * 14); ctx.lineTo(ex - ay * 8, ey + ax * 8);
    ctx.lineTo(ex + ay * 8, ey - ax * 8); ctx.closePath(); ctx.fill();
  }

  function drawScoreboard(state) {
    const w = 520; const h = 56; const x = (FIELD.width - w) / 2; const y = 10;
    const sbG = ctx.createLinearGradient(x, y, x + w, y + h);
    sbG.addColorStop(0, '#10251add'); sbG.addColorStop(0.5, '#08140df2'); sbG.addColorStop(1, '#10251add');
    panel(x, y, w, h, 12, sbG, '#ffd16666');
    fill('#ff5a3c'); disc(x + 20, y + 13, 4); font(11, 1); align('left'); text('LIVE', x + 28, y + 13);
    fill(PALETTE.banner); font(11, 1); align('center');
    text(`SUNSET CUP · ${state.cup ? state.cup.label.toUpperCase() : 'QUARTER-FINAL'}`, x + w / 2, y + 13);
    const hm = teamOf(state, 'home'); const aw = teamOf(state, 'away');
    drawCrest(x + 52, y + 34, hm, 0.72); drawCrest(x + w - 52, y + 34, aw, 0.72);
    font(25, 1); fill(hm.colour); align('right'); text(hm.short, x + 150, y + 38);
    fill(PALETTE.text); align('center');
    text(`${state.score.home}  –  ${state.score.away}`, x + w / 2, y + 38);
    fill(aw.colour); align('left'); text(aw.short, x + w - 150, y + 38);
    fill(hm.colour); rect(x + 70, y + 48, 80, 3);
    fill(aw.colour); rect(x + w - 150, y + 48, 80, 3);
    if (state.phase !== 'over') {
      fill('#0a1a12e0'); fillRound(x + w / 2 - 54, y + h + 6, 108, 28, 14);
      stroke('#ffffff33'); ctx.stroke(); fill(PALETTE.text); font(18, 1); align('center');
      text(fmtClock(MATCH_SECONDS - state.clock), x + w / 2, y + h + 21);
      const elapsed = 1 - state.clock / MATCH_SECONDS;
      fill('#ffffff2e'); rect(x + w / 2 - 60, y + h + 44, 120, 4);
      fill(PALETTE.banner); rect(x + w / 2 - 60, y + h + 44, 120 * Math.min(1, elapsed), 4); } }
  function centrePanel(title, lines, accent) {
    const w = 560; const h = 92 + lines.length * 34;
    const x = (FIELD.width - w) / 2; const y = (FIELD.height - h) / 2;
    panel(x, y, w, h, 14, PALETTE.panel, accent || '#ffffff40'); align('center');
    fill(accent || PALETTE.text); font(40, 1); text(title, FIELD.width / 2, y + 52);
    fill(PALETTE.text); font(17);
    lines.forEach((line, i) => text(line, FIELD.width / 2, y + 102 + i * 34)); }

  function drawMatchStats(state) {
    const st = state.stats;
    const possTotal = st.possession.home + st.possession.away;
    const possHome = possTotal > 0 ? Math.round((st.possession.home / possTotal) * 100) : 50;
    panel(16, 12, 312, 48);
    const cols = [
      { label: 'SHOTS', value: `${state.shots.home} – ${state.shots.away}` },
      { label: 'xG', value: `${st.xg.home.toFixed(2)} – ${st.xg.away.toFixed(2)}` },
      { label: 'FOULS', value: `${st.fouls?.home || 0} – ${st.fouls?.away || 0}` },
      { label: 'POSSESSION', value: `${possHome}%` },
    ];
    align('center');
    cols.forEach((c, i) => {
      const cx = 54 + i * 78;
      fill(PALETTE.muted); font(11); text(c.label, cx, 26);
      fill(PALETTE.text); font(18, 1); text(c.value, cx, 45);
    });
    const formIdx = FORMATIONS.findIndex((f) => f.slots === state.slots.home);
    const form = FORMATIONS[formIdx >= 0 ? formIdx : 0];
    panel(964, 12, 300, 48); align('right');
    fill(PALETTE.text); font(17, 1);
    text(`${state.cup ? state.cup.label : 'Quarter-final'} · ${form.label} · ${state.tactic.label}`, 1248, 28);
    fill(PALETTE.muted); font(13);
    text(`${state.homeTeam.name} vs ${teamOf(state, 'away').name} · ${DIFFICULTY[state.difficulty].label}`, 1248, 48);
    const cp = state.players[state.controlled];
    if (cp && typeof cp.stamina === 'number') {
      const frac = Math.max(0, Math.min(1, cp.stamina / STAMINA.max));
      panel(16, 66, 312, 22, 8); fill(PALETTE.muted); font(11, 1); align('left');
      text(cp.name ? cp.name.toUpperCase() : 'STAMINA', 28, 77);
      fill('#ffffff2e'); rect(96, 71, 132, 10);
      fill(frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#ffd166' : '#ff5a3c');
      rect(96, 71, 132 * frac, 10);
      fill(PALETTE.banner); font(12, 1); align('left');
      text(`★ ${playerRating(cp).toFixed(1)}`, 236, 77);
      fill(PALETTE.text); font(13, 1); align('right');
      text(`${Math.round(cp.stamina)}%`, 316, 77);
    }
    const bins = state.momentum || [];
    const binIdx = Math.max(0, Math.min(bins.length - 1,
      Math.floor((MATCH_SECONDS - state.clock) / 5)));
    const recent = (bins[binIdx] || 0) + (bins[binIdx - 1] || 0);
    const swing = Math.max(-1, Math.min(1, recent / 2.5));
    panel(16, 92, 312, 20, 8); fill(PALETTE.muted); font(10, 1); align('left');
    text('MOMENTUM', 28, 102);
    const late = 1 - state.clock / MATCH_SECONDS;
    const edge = (state.score.home - state.score.away) * (0.55 + late * 1.25)
      + (st.xg.home - st.xg.away) * 0.45 + swing * 0.22;
    const winPct = Math.round(100 / (1 + Math.exp(-edge)));
    const barX = 100; const barW = 84;
    fill('#ffffff29'); rect(barX, 98, barW, 8);
    fill(swing >= 0 ? teamOf(state, 'home').colour : teamOf(state, 'away').colour);
    if (swing >= 0) rect(barX + barW / 2, 98, (barW / 2) * swing, 8);
    else rect(barX + barW / 2 + (barW / 2) * swing, 98, (barW / 2) * -swing, 8);
    fill('#ffffff'); rect(barX + barW / 2 - 1, 96, 2, 12);
    fill(PALETTE.banner); font(11, 1); align('right');
    const skills = (side) => [...state.players, ...(state.departed || [])].filter((p) => p.team === side).reduce((n, p) => n + (p.stats.skills || 0), 0);
    text(`${teamOf(state, 'home').short} WIN ${winPct}% · SKILLS ${skills('home')}–${skills('away')}`, 316, 102);
  }

  function drawTicker(state) {
    const line = state.commentary;
    if (!line || !line.text) return;
    const age = state.time - line.born;
    if (age < 0 || age > COMMENTARY.hold) return;
    const slide = age < 0.25 ? (1 - easeOutCubic(age / 0.25)) * 48 : 0;
    const fade = Math.min(1, age / 0.12) * Math.min(1, (COMMENTARY.hold - age) / 0.4);
    ctx.save(); ctx.globalAlpha = Math.max(0, fade); ctx.translate(-slide, 0);
    fill('#08140df5'); fillRound(16, 682, 1248, 24, 8);
    fill(teamOf(state, 'home').colour); rect(72, 682, 4, 24);
    fill(PALETTE.banner); fillRound(16, 682, 56, 24, 8);
    fill('#1c2430'); font(12, 1); align('center'); text('LIVE', 44, 694.5);
    fill(PALETTE.text); font(15); align('left'); text(line.text, 84, 694.5);
    ctx.restore();
  }

  function fmtMatchTime(seconds) { const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"`; }

  function drawFullTime(state, best, cupResult, career, newBadges) {
    const st = state.stats;
    const possTotal = st.possession.home + st.possession.away;
    const possHome = possTotal > 0 ? Math.round((st.possession.home / possTotal) * 100) : 50;
    const passAcc = (side) => (st.passAttempts[side] > 0
      ? Math.round((st.passes[side] / st.passAttempts[side]) * 100) : 0);
    const home = teamOf(state, 'home'); const away = teamOf(state, 'away');
    const rows = [
      { label: 'Shots', hv: state.shots.home, av: state.shots.away },
      { label: 'On target', hv: st.shotsOnTarget.home, av: st.shotsOnTarget.away },
      { label: 'Expected goals (xG)', hv: st.xg.home, av: st.xg.away, fmt: (v) => v.toFixed(2) },
      { label: 'Possession', hv: possHome, av: 100 - possHome, suffix: '%' },
      { label: 'Pass accuracy', hv: passAcc('home'), av: passAcc('away'), fmt: (v, side) => (st.passAttempts[side] ? `${v}%` : '—') },
      { label: 'Passes', hv: st.passes.home, av: st.passes.away },
      { label: 'Tackles', hv: st.tackles.home, av: st.tackles.away },
      { label: 'Fouls · cards', hv: st.fouls?.home || 0, av: st.fouls?.away || 0, fmt: (v, side) => `${st.fouls?.[side] || 0} · ${st.cards?.[side] || 0}` },
      { label: 'Saves', hv: st.saves.home, av: st.saves.away },
    ];
    let motm = null; let motmScore = -Infinity;
    for (const p of [...state.players, ...(state.departed || [])]) {
      const score = playerRating(p);
      if (score > motmScore) { motmScore = score; motm = p; }
    }
    const w = 1000; const h = 664;
    const x = (FIELD.width - w) / 2; const y = 28;
    panel(x, y, w, h, 14, '#08140df7', PALETTE.banner);
    const endG = ctx.createLinearGradient(x, y, x + w, y + 140);
    endG.addColorStop(0, `${home.colour}30`); endG.addColorStop(0.5, '#ffd1661c'); endG.addColorStop(1, `${away.colour}30`);
    fill(endG); fillRound(x + 2, y + 2, w - 4, 136, 12); align('center');
    fill(PALETTE.banner); font(36, 1);
    text(`FULL TIME · SUNSET CUP ${state.cup ? state.cup.label.toUpperCase() : ''}`, FIELD.width / 2, y + 40);
    fill(PALETTE.text); font(30, 1);
    text(`${home.name}  ${state.score.home} – ${state.score.away}  ${away.name}`, FIELD.width / 2, y + 84);
    const cupLine = cupResult && cupResult.champion
      ? 'CHAMPIONS — the Sunset Cup is yours!'
      : cupResult && cupResult.outcome === 'advanced'
        ? `Through to the ${CUP_ROUNDS[cupResult.round].label}`
        : cupResult && cupResult.outcome === 'draw'
          ? `Draw — replay the ${state.cup.label}`
          : cupResult ? 'Cup run over — start again from the quarter-final'
            : state.score.home > state.score.away ? `${home.name} win!`
              : state.score.home < state.score.away ? `${away.name} take it` : 'All square';
    fill(cupResult && cupResult.champion ? PALETTE.banner : PALETTE.muted); font(18, 1);
    text(cupLine, FIELD.width / 2, y + 118);
    if (cupResult?.champion) { drawTrophy(x + 72, y + 96, 0.9); drawTrophy(x + w - 72, y + 96, 0.9); }
    drawBimo(x + 150, y + 106, 0.64, state.time, cupResult?.champion);
    const leftX = x + 36; align('left');
    fill(PALETTE.muted); font(14, 1); text('SCORERS', leftX, y + 156);
    const shown = state.scorers.slice(0, 6);
    if (shown.length === 0) {
      fill(PALETTE.text); font(15); text('No goals — the keepers won.', leftX, y + 182);
    } else {
      shown.forEach((s, i) => {
        const t = teamOf(state, s.team);
        fill(t.colour); font(15, 1);
        text(`${fmtMatchTime(s.at)}  ${s.name || `No. ${s.num}`}`, leftX, y + 182 + i * 22);
        fill(PALETTE.muted); font(13);
        text(`${t.short} · xG ${s.xg.toFixed(2)}`, leftX + 170, y + 182 + i * 22);
      });
      if (state.scorers.length > shown.length) {
        fill(PALETTE.muted); font(14);
        text(`…and ${state.scorers.length - shown.length} more`, leftX, y + 182 + shown.length * 22);
      }
    }
    const motmY = y + 326;
    panel(leftX, motmY, 272, 88, 10, '#ffd1661f', '#ffd1668c');
    fill(PALETTE.banner); font(13, 1); text('MAN OF THE MATCH', leftX + 16, motmY + 20);
    if (motm) {
      const mt = teamOf(state, motm.team);
      fill(PALETTE.text); font(24, 1); text(motm.name, leftX + 16, motmY + 48);
      fill(PALETTE.banner); font(26, 1); align('right');
      text(playerRating(motm).toFixed(1), leftX + 256, motmY + 48); align('left');
      fill(PALETTE.muted); font(14);
      const ms = motm.stats;
      text(`${mt.short} · ${ms.goals}G · ${ms.onTarget} on target · ${ms.saves ? `${ms.saves} saves` : `${ms.tackles} tackles`}`, leftX + 16, motmY + 72);
    }
    const rated = [...state.players, ...(state.departed || [])]
      .map((p) => ({ p, r: playerRating(p) })).sort((a, b) => b.r - a.r).slice(0, 3);
    fill(PALETTE.muted); font(13, 1); align('left');
    text('TOP RATINGS', leftX, y + 434);
    rated.forEach(({ p, r }, i) => {
      fill(teamOf(state, p.team).colour); disc(leftX + 6, y + 456 + i * 20, 5);
      fill(PALETTE.text); font(14, 1);
      text(p.name, leftX + 20, y + 456 + i * 20);
      fill(PALETTE.banner); align('right');
      text(r.toFixed(1), leftX + 272, y + 456 + i * 20);
      align('left');
    });
    const momY = y + 512;
    fill(PALETTE.muted); font(13, 1); text('KEY MOMENTS', leftX, momY);
    const moments = (state.moments || []).slice(-3);
    if (moments.length) moments.forEach((moment, i) => {
      const my = momY + 20 + i * 19;
      fill(teamOf(state, moment.team).colour); disc(leftX + 6, my - 1, 5);
      fill(PALETTE.banner); font(13, 1); text(fmtMatchTime(moment.at), leftX + 20, my);
      fill(PALETTE.text); font(13, 1); text(moment.text, leftX + 72, my);
    });
    else { fill(PALETTE.text); font(13); text('No goals, cards or nutmegs yet', leftX, momY + 22); }
    const momTop = momY + 72;
    fill('#ffffff0f'); rect(leftX, momTop, 272, 12);
    const bins = state.momentum || []; const peak = Math.max(1, ...bins.map((v) => Math.abs(v))); const bw = 272 / Math.max(1, bins.length);
    bins.forEach((v, i) => { const bh = (Math.abs(v) / peak) * 5; fill(v >= 0 ? home.colour : away.colour);
      rect(leftX + i * bw + 1, v >= 0 ? momTop + 6 - bh : momTop + 6, Math.max(2, bw - 2), Math.max(1, bh)); });
    const centreX = x + 500; align('center');
    fill(PALETTE.muted); font(14, 1); text('MATCH CENTRE', centreX, y + 156);
    font(14, 1); fill(home.colour); align('right'); text(home.short, centreX - 122, y + 156);
    fill(away.colour); align('left'); text(away.short, centreX + 122, y + 156);
    rows.forEach((row, i) => {
      const ry = y + 182 + i * 43; const total = row.hv + row.av;
      const share = total > 0 ? row.hv / total : 0.5;
      const fmt = row.fmt || ((v) => `${v}${row.suffix || ''}`);
      if (i % 2 === 0) { fill('#ffffff08'); fillRound(centreX - 172, ry - 13, 344, 38, 6); }
      fill('#dfe8d8'); font(15); align('center'); text(row.label, centreX, ry);
      const barW = 220; const barX = centreX - barW / 2; const barY = ry + 14;
      fill('#ffffff1f'); rect(barX, barY, barW, 8);
      fill(home.colour); rect(barX, barY, barW * share, 8);
      fill(away.colour); rect(barX + barW * share, barY, barW * (1 - share), 8);
      font(17, 1); fill(home.colour); align('right');
      text(fmt(row.hv, 'home'), barX - 10, barY + 3);
      fill(away.colour); align('left'); text(fmt(row.av, 'away'), barX + barW + 10, barY + 3);
    });
    const mapX = x + 700; const mapY = y + 176; const mapW = 264; const mapH = 330;
    align('left'); fill(PALETTE.muted); font(14, 1); text('SHOT MAP', mapX, y + 156);
    fill('#2c7a44'); rect(mapX, mapY, mapW, mapH);
    stroke('#ffffffbf'); lw(1.5); ctx.strokeRect(mapX, mapY, mapW, mapH);
    seg(mapX + mapW / 2, mapY, mapX + mapW / 2, mapY + mapH);
    ring(mapX + mapW / 2, mapY + mapH / 2, 34);
    ctx.strokeRect(mapX, mapY + mapH / 2 - 62, 42, 124);
    ctx.strokeRect(mapX + mapW - 42, mapY + mapH / 2 - 62, 42, 124);
    for (const shot of state.shotMap || []) {
      const sx = mapX + ((shot.x - PITCH.x) / PITCH.width) * mapW;
      const sy = mapY + ((shot.y - PITCH.y) / PITCH.height) * mapH;
      const r = 4 + shot.xg * 7;
      fill(teamOf(state, shot.team).colour); disc(sx, sy, r);
      if (shot.goal) { stroke('#ffffff'); lw(2); ring(sx, sy, r + 3); }
      else if (shot.onTarget) { stroke('#ffffffcc'); lw(1.5); ring(sx, sy, r + 2); }
    }
    fill(PALETTE.muted); font(13);
    text('Bigger dot = better chance (xG)', mapX, mapY + mapH + 18);
    text('Ring = on target · bright ring = goal', mapX, mapY + mapH + 38);
    fill(home.colour); font(14, 1); text(`● ${home.name}`, mapX, mapY + mapH + 58);
    fill(away.colour); text(`● ${away.name}`, mapX, mapY + mapH + 78);
    drawCareerStrip(career, x + 36, y + 598, w - 72);
    if (newBadges?.length) {
      fill('#1c2430'); fillRound(FIELD.width / 2 - 190, y + 576, 380, 20, 10);
      fill(PALETTE.banner); font(12, 1); align('center');
      text(`NEW BADGE${newBadges.length > 1 ? 'S' : ''}: ${newBadges.map((id) => BADGES.find((b) => b.id === id)?.label).join(' · ')}`, FIELD.width / 2, y + 587);
    }
    fill(PALETTE.text); font(17, 1); align('center');
    text(cupResult?.champion ? 'Press Enter to start a new cup'
      : cupResult?.outcome === 'advanced' ? 'Press Enter for the next cup tie'
        : cupResult?.outcome === 'draw' ? 'Press Enter to replay the tie'
          : 'Press Enter to restart the cup', FIELD.width / 2, y + h - 14);
    if (best) {
      fill(PALETTE.muted); font(14); align('right');
      text(`Best home win: ${best}`, x + w - 24, y + h - 14);
    }
  }

  function wrapTwo(text, maxWidth) {
    font(13); const words = text.split(' '); const lines = [''];
    for (const word of words) {
      const trial = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (ctx.measureText(trial).width <= maxWidth || lines[lines.length - 1] === '') {
        lines[lines.length - 1] = trial;
      } else if (lines.length < 2) lines.push(word);
      else lines[1] += ` ${word}`;
    }
    return lines.slice(0, 2);
  }

  function drawSelect(state, sel, career) {
    const pick = sel || { team: 0, formation: 0, tactic: 1, row: 0 };
    selectRegions.length = 0;
    fill('#08140db8'); rect(0, 0, FIELD.width, FIELD.height);
    const px = 80; const py = 28; const pw = 1120; const ph = 664;
    panel(px, py, pw, ph, 16, '#08140df0', '#ffd16655');
    const headG = ctx.createLinearGradient(px, py, px + pw, py + 118);
    headG.addColorStop(0, '#ff6b3533'); headG.addColorStop(0.5, '#ffd1661f'); headG.addColorStop(1, '#37b6a82e');
    fill(headG); fillRound(px + 2, py + 2, pw - 4, 116, 14);
    align('center');
    fill(PALETTE.banner); font(42, 1);
    text('SUNSET CUP — CHOOSE YOUR TEAM', FIELD.width / 2, py + 42);
    fill(PALETTE.muted); font(17);
    const cupRound = pick.cupRound ?? (state.cup ? state.cup.round : 0);
    text(`${CUP_ROUNDS[cupRound].label}: ${TEAMS[pick.team].name} vs ${teamOf(state, 'away').name} — ${cupRound === 2 ? 'win to lift the cup' : 'win to advance'}, draw to replay`, FIELD.width / 2, py + 72);
    CUP_ROUNDS.forEach((round, i) => {
      const bx = FIELD.width / 2 - 270 + i * 184; const bw = 168; const bh = 26; const by = py + 88;
      const current = i === cupRound; const done = i < cupRound;
      fill(current ? '#ffd16638' : '#ffffff0f'); fillRound(bx, by, bw, bh, 8);
      stroke(current ? PALETTE.banner : '#ffffff40'); lw(current ? 2.5 : 1);
      strokeRound(bx, by, bw, bh, 8);
      fill(current ? PALETTE.banner : PALETTE.muted); font(14, 1);
      text(`${done ? '✓ ' : ''}${round.label.toUpperCase()}`, bx + bw / 2, by + bh / 2 + 1);
      if (i < CUP_ROUNDS.length - 1) { fill(PALETTE.muted); text('›', bx + bw + 8, by + bh / 2 + 1); }
    });
    const cardW = 256; const cardH = 196; const cardY = py + 126; const gap = 16;
    TEAMS.forEach((team, i) => {
      const cx = 104 + i * (cardW + gap);
      const chosen = pick.team === i; const active = pick.row === 0;
      fill(chosen ? '#ffd16624' : '#ffffff0f'); fillRound(cx, cardY, cardW, cardH, 12);
      const cardG = ctx.createLinearGradient(cx, cardY, cx, cardY + cardH);
      cardG.addColorStop(0, `${team.colour}38`); cardG.addColorStop(1, '#00000000');
      fill(cardG); fillRound(cx, cardY, cardW, cardH, 12);
      fill(team.colour); rect(cx, cardY, cardW, 8);
      stroke(chosen ? PALETTE.banner : (active ? '#ffffff73' : '#ffffff2e'));
      lw(chosen ? 3 : 1.5); strokeRound(cx, cardY, cardW, cardH, 12);
      if (chosen) {
        fill(PALETTE.banner); disc(cx + cardW - 20, cardY + 20, 13);
        fill('#1c2430'); font(15, 1); text('✓', cx + cardW - 20, cardY + 21);
      }
      drawCrest(cx + 36, cardY + 40, team, 0.95);
      fill(team.colour); font(22, 1); text(team.name, cx + cardW / 2 + 14, cardY + 42);
      fill(PALETTE.muted); font(15);
      text(`${team.short} · ${team.style}`, cx + cardW / 2 + 14, cardY + 68);
      const ratings = [['SPD', team.spd], ['ATK', team.atk], ['DEF', team.def]];
      ratings.forEach(([label, value], r) => {
        const ry = cardY + 96 + r * 20;
        fill(PALETTE.muted); font(12, 1); align('left'); text(label, cx + 18, ry);
        for (let p = 0; p < 5; p += 1) {
          fill(p < value ? team.colour : '#ffffff2e'); disc(cx + 58 + p * 20, ry - 1, 5);
        }
      });
      align('center'); fill(PALETTE.text);
      const lines = wrapTwo(team.desc, cardW - 28);
      lines.forEach((line, li) => text(line, cx + cardW / 2, cardY + 164 + li * 16));
      selectRegions.push({ kind: 'team', index: i, x: cx, y: cardY, w: cardW, h: cardH });
    });

    function rowBox(y, h) {
      if (pick.row === 0) return;
      stroke('#ffd166b3'); lw(2); ctx.setLineDash([6, 4]);
      strokeRound(96, y - 8, 1088, h + 16, 10); ctx.setLineDash([]);
    }
    function optionBox(kind, i, x, y, w, h, chosen, label, sub = '') {
      fill(chosen ? '#ffd16629' : '#ffffff0f'); fillRound(x, y, w, h, h < 30 ? 8 : 10);
      stroke(chosen ? PALETTE.banner : '#ffffff40'); lw(chosen ? 2.5 : 1.5);
      strokeRound(x, y, w, h, h < 30 ? 8 : 10);
      fill(PALETTE.text); align('center');
      ctx.font = `bold ${h < 30 ? 15 : 19}px ${FONT}`;
      text(label, x + w / 2, y + (sub ? 18 : h / 2 + 1));
      if (sub) {
        fill(PALETTE.muted); font(13);
        text(sub, x + w / 2, y + 40);
      }
      selectRegions.push({ kind, index: i, x, y, w, h });
    }
    function focusBox(x, y, w) {
      stroke('#ffd166b3'); lw(2); ctx.setLineDash([6, 4]);
      strokeRound(x, y, w, 36, 10); ctx.setLineDash([]);
    }
    const formY = py + 340; align('left');
    fill(PALETTE.banner); font(16, 1); text('FORMATION', 104, formY);
    FORMATIONS.forEach((form, i) => {
      optionBox('formation', i, 104 + i * 226, formY + 12, 210, 52, pick.formation === i, form.label, form.tag);
    });
    if (pick.row === 1) rowBox(formY, 64);
    const mpX = 806; const mpY = formY - 6; const mpW = 176; const mpH = 92;
    fill('#2c7a44'); rect(mpX, mpY, mpW, mpH);
    stroke('#ffffffb3'); lw(1); ctx.strokeRect(mpX, mpY, mpW, mpH);
    seg(mpX + mpW / 2, mpY, mpX + mpW / 2, mpY + mpH);
    const slots = FORMATIONS[pick.formation].slots;
    const homeColour = TEAMS[pick.team].colour;
    const slotXY = (slot) => [mpX + 10 + slot.x * (mpW - 20), mpY + 8 + slot.y * (mpH - 16)];
    stroke('#ffffff55'); lw(1.5);
    for (let i = 1; i < slots.length; i += 1) { const [ax, ay] = slotXY(slots[0]); const [bx, by] = slotXY(slots[i]); seg(ax, ay, bx, by); }
    for (const slot of slots) {
      const [sx, sy] = slotXY(slot);
      fill(slot.role === 'GK' ? '#f4f6f8' : homeColour); disc(sx, sy, 8);
      stroke('#ffffff'); lw(1.5); ctx.stroke();
      fill('#1c2430'); font(7, 1); align('center'); text(slot.role, sx, sy + 0.5);
    }
    fill(PALETTE.muted); font(13); align('left');
    text(FORMATIONS[pick.formation].desc, mpX, mpY + mpH + 18);
    const tacY = py + 442;
    fill(PALETTE.banner); font(16, 1); text('TACTIC', 104, tacY);
    TACTICS.forEach((tac, i) => {
      optionBox('tactic', i, 104 + i * 226, tacY + 12, 210, 52, pick.tactic === i, tac.label);
    });
    if (pick.row === 2) rowBox(tacY, 64);
    fill(PALETTE.muted); font(14); align('left');
    text(TACTICS[pick.tactic].desc, 806, tacY + 38);
    const venY = py + 512;
    const timeIdx = pick.time ?? 1; const rainIdx = pick.rain ?? 0;
    fill(PALETTE.banner); font(16, 1); align('left'); text('TIME', 104, venY + 12);
    TIMES.forEach((t, i) => optionBox('time', i, 180 + i * 84, venY, 76, 24, timeIdx === i, t.label));
    if (pick.row === 3) focusBox(172, venY - 6, 268);
    fill(PALETTE.banner); font(16, 1); align('left'); text('WEATHER', 462, venY + 12);
    WEATHERS.forEach((w, i) => optionBox('rain', i, 546 + i * 84, venY, 76, 24, rainIdx === i, w.label));
    if (pick.row === 4) focusBox(538, venY - 6, 184);
    fill(PALETTE.muted); font(13); align('left');
    text(`${TIMES[timeIdx].label} · ${WEATHERS[rainIdx].label}`, 716, venY + 12);
    drawCareerStrip(career, 104, py + 534, 1072);
    const kbX = (FIELD.width - 320) / 2; const kbY = py + 578; const kbW = 320; const kbH = 42;
    fill(pick.row === 5 ? '#ffd166' : '#e8b64c'); fillRound(kbX, kbY, kbW, kbH, 12);
    if (pick.row === 5) {
      stroke('#ffffff'); lw(2.5); strokeRound(kbX - 4, kbY - 4, kbW + 8, kbH + 8, 14);
    }
    fill('#1c2430'); font(24, 1); align('center');
    text('KICK OFF', FIELD.width / 2, kbY + kbH / 2 + 1);
    selectRegions.push({ kind: 'kickoff', index: 0, x: kbX, y: kbY, w: kbW, h: kbH });
    fill(PALETTE.muted); font(15);
    text(`Difficulty: ${DIFFICULTY[state.difficulty].label} — title screen 1 / 2 / 3`, FIELD.width / 2, py + 634);
    fill(PALETTE.text); font(15);
    text('↑ ↓ choose a row  ·  ← → change  ·  Enter confirm  ·  or click', FIELD.width / 2, py + 652);
    drawBimo(142, 92, 0.82, state.time, 0);
  }

  function drawRadar(state) {
    const x = FIELD.width - 216; const y = FIELD.height - 160; const w = 200; const h = 108;
    panel(x, y, w, h, 10, '#08140dc7');
    const px = x + 10; const py = y + 10; const pw = w - 20; const ph = h - 20;
    fill('#2e7d48d9'); rect(px, py, pw, ph);
    stroke('#ffffff8c'); lw(1); ctx.strokeRect(px, py, pw, ph);
    seg(px + pw / 2, py, px + pw / 2, py + ph); ring(px + pw / 2, py + ph / 2, 12);
    ctx.strokeRect(px, py + ph / 2 - 20, 16, 40);
    ctx.strokeRect(px + pw - 16, py + ph / 2 - 20, 16, 40);
    const dot = (gx, gy) => [px + Math.max(0, Math.min(1, (gx - PITCH.x) / PITCH.width)) * pw,
      py + Math.max(0, Math.min(1, (gy - PITCH.y) / PITCH.height)) * ph];
    state.players.forEach((p, i) => {
      if (p.sentOff) return;
      const [dx, dy] = dot(p.x, p.y);
      fill(teamOf(state, p.team).colour); disc(dx, dy, i === state.controlled ? 4 : 3);
      if (i === state.controlled) { stroke('#fff'); ctx.stroke(); }
    });
    const [bx, by] = dot(state.ball.x, state.ball.y);
    stroke('#ffffff88'); lw(1.5); ring(bx, by, 5 + Math.sin(state.time * 6) * 1.5);
    fill('#fff'); disc(bx, by, 2.6);
  }

  function draw(state, screen, best, ui) {
    const uiInfo = ui || {};
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    ctx.clearRect(-ox / scale, -oy / scale, FIELD.width + (2 * ox) / scale, FIELD.height + (2 * oy) / scale);
    fill(PALETTE.standDark);
    rect(-ox / scale, -oy / scale, FIELD.width + (2 * ox) / scale, FIELD.height + (2 * oy) / scale);
    ctx.save();
    if (shakeFrame < shakeLen && shakeAmp > 0) {
      const a = Math.max(1, Math.round(shakeAmp * (1 - shakeFrame / shakeLen)));
      const sx = a * (shakeFrame % 4 < 2 ? 1 : -1);
      const sy = a >= 2 ? ((shakeFrame % 2 === 0 ? 1 : -1) * Math.max(1, a >> 1)) : 0;
      ctx.translate(sx, sy);
      shakeFrame += 1;
    } else { shakeAmp = 0; shakeFrame = 0; shakeLen = 0; }
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      const cp = state.players[state.controlled];
      const danger = Math.abs(state.ball.x - FIELD.width / 2) / (FIELD.width / 2);
      const want = state.phase === 'replay' ? 1.16
        : state.phase === 'setpiece' ? 1.1
          : state.phase === 'goal' ? 1.06 : 1.02 + danger * 0.05;
      camZoom = cam ? camZoom + (want - camZoom) * 0.045 : want;
      const fx = 640 + ((cp ? state.ball.x * 0.74 + cp.x * 0.26 : state.ball.x) - 640) * 0.84;
      const fy = 374 + ((cp ? state.ball.y * 0.8 + cp.y * 0.2 : state.ball.y) - 374) * 0.88;
      const hw = FIELD.width / 2 / camZoom; const hh = FIELD.height / 2 / camZoom;
      const tx = Math.max(hw, Math.min(FIELD.width - hw, fx));
      const ty = Math.max(hh, Math.min(FIELD.height - hh, fy));
      if (!cam || Math.hypot(tx - cam.x, ty - cam.y) > 240) cam = { x: tx, y: ty };
      else { cam.x += (tx - cam.x) * 0.07; cam.y += (ty - cam.y) * 0.07; }
      ctx.translate(FIELD.width / 2, FIELD.height / 2); ctx.scale(camZoom, camZoom);
      ctx.translate(-cam.x, -cam.y);
    } else { cam = null; camZoom = 1; }
    drawStands(state.time, state.phase === 'goal' ? 1 : 0, state.venue);
    drawPitch(state.venue);
    if (state.venue && state.venue.rain) drawRain(state.time, false);
    drawMotes(state.time, false);
    drawGoals(state);
    const players = state.players.slice().sort((a, b) => a.y - b.y);
    for (const p of players) if (!p.sentOff) drawPlayer(state, p, screen === SCREEN_PLAY && state.players[state.controlled] === p);
    drawReferee(state);
    if (state.passFlight?.through) {
      const pf = state.passFlight; const pulse = 1 + Math.sin(state.time * 10) * 0.18;
      stroke(teamOf(state, pf.team).trim); lw(2.5);
      ctx.beginPath(); ctx.ellipse(pf.targetX, pf.targetY, 18 * pulse, 8 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
      seg(pf.targetX - 7, pf.targetY - 7, pf.targetX + 7, pf.targetY + 7);
      seg(pf.targetX + 7, pf.targetY - 7, pf.targetX - 7, pf.targetY + 7);
    }
    if (state.skillFx && state.time - state.skillFx.born < 0.9) {
      const age = state.time - state.skillFx.born;
      ctx.globalAlpha = Math.max(0, 1 - age / 0.9);
      stroke(state.skillFx.colour); lw(3);
      ctx.beginPath(); ctx.ellipse(state.skillFx.x, state.skillFx.y + 16, 18 + age * 70, 8 + age * 28, 0, 0, Math.PI * 2); ctx.stroke();
      if (state.skillFx.label) { font(15, 1); align('center');
        const w = ctx.measureText(state.skillFx.label).width + 24; const y = Math.max(126, state.skillFx.y - 86 - age * 18);
        fill('#08140de6'); fillRound(state.skillFx.x - w / 2, y - 13, w, 26, 13); stroke(state.skillFx.colour); lw(2); ctx.stroke();
        fill(PALETTE.banner); text(state.skillFx.label, state.skillFx.x, y + 1); }
      ctx.globalAlpha = 1;
    }
    drawTrail(state.trail);
    drawBall(state.ball);
    if (state.phase === 'setpiece') drawSetpieceAim(state);
    for (const p of players) if (!p.sentOff) drawShirt(state, p);
    drawParticles(state.particles);
    if (state.venue && state.venue.rain) drawRain(state.time, true);
    drawMotes(state.time, true);
    drawBarks(state);
    if (screen === SCREEN_PLAY && state.phase !== 'setpiece' && state.phase !== 'goal') {
      const labelled = new Set([state.controlled, state.players.findIndex((p) => p.hasBall)]);
      font(11, 1); align('center');
      for (const i of labelled) {
        const p = state.players[i];
        if (!p?.name || p.sentOff) continue;
        const label = p.name.split(' ').at(-1).toUpperCase();
        const w = ctx.measureText(label).width + 14;
        const ly = camY(p.y - 76, 118);
        fill('#08140db8'); fillRound(p.x - w / 2, ly, w, 17, 8);
        fill(teamOf(state, p.team).trim); text(label, p.x, ly + 9);
      }
    }
    if (screen === SCREEN_PLAY && uiInfo.charge > 0) {
      const cp = state.players[state.controlled];
      if (cp) {
        const bw = 64; const bh = 7;
        const bx = cp.x - bw / 2; const by = cp.y + PLAYER.radius + 16;
        fill('#0000008c'); rect(bx - 1, by - 1, bw + 2, bh + 2);
        fill(uiInfo.charge > 0.85 ? '#ff5a3c' : uiInfo.charge > 0.5 ? '#ffd166' : '#7ec850');
        rect(bx, by, bw * Math.min(1, uiInfo.charge), bh);
        fill('#fff'); rect(bx + bw * 0.82, by - 2, 2, bh + 4);
        if (uiInfo.charge > 0.85) { fill('#ff5a3c'); font(11, 1); align('center'); text('ROCKET', cp.x, by + 18); }
      }
    }
    ctx.restore();
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      const g = ctx.createLinearGradient(0, 0, FIELD.width, FIELD.height);
      g.addColorStop(0, !state.venue || state.venue.time === 'sunset' ? '#ff964624' : '#78aaff14');
      g.addColorStop(0.5, '#00000000'); g.addColorStop(1, '#0a143229');
      fill(g); rect(0, 0, FIELD.width, FIELD.height);
    }
    if (flashFrames > 0) {
      fill(`rgba(255,214,130,${flashFrames === 2 ? 0.7 : 0.35})`);
      rect(0, 0, FIELD.width, FIELD.height);
      flashFrames -= 1;
    }

    if (screen === SCREEN_TITLE) {
      fill('#08140db8'); rect(0, 0, FIELD.width, FIELD.height);
      const sun = ctx.createRadialGradient(FIELD.width / 2, 108, 6, FIELD.width / 2, 108, 210);
      sun.addColorStop(0, '#ffaa46e6'); sun.addColorStop(0.4, '#ff7a3d52');
      sun.addColorStop(1, '#ff7a3d00');
      fill(sun); rect(0, 0, FIELD.width, FIELD.height);
      fill('#ffb347'); disc(FIELD.width / 2, 108, 38);
      align('center');
      fill(PALETTE.banner); font(74, 1); text('SUNSET STRIKERS', FIELD.width / 2, 218);
      fill(PALETTE.text); ctx.font = `600 24px ${FONT}`;
      text(`Sunset Cup ${state.cup ? state.cup.label : 'Quarter-final'}  ·  5-a-side  ·  2-minute match`, FIELD.width / 2, 272);
      fill(PALETTE.muted); font(18);
      text('WASD / arrows — move     Space — shoot     X — pass     V — through ball     E — skill flick', FIELD.width / 2, 330);
      text('Q — switch player     C — tackle     B — substitute     Shift — sprint     P — pause     M — mute', FIELD.width / 2, 358);
      fill(PALETTE.banner); font(20, 1);
      text(`Difficulty: ${DIFFICULTY[uiInfo.difficulty || 'normal'].label}  —  press 1 Amateur · 2 Pro · 3 Legend`, FIELD.width / 2, 392);
      fill(PALETTE.text); font(22, 1);
      text('Press Enter or click to pick your team', FIELD.width / 2, 420);
      if (best) {
        fill(PALETTE.muted); font(16); text(`Best home win: ${best}`, FIELD.width / 2, 462);
      }
      drawBimo(202, 496, 1.18, state.time, 0);
      drawTrophy(FIELD.width - 208, 492, 1.9);
      return;
    }

    if (screen === SCREEN_SELECT) {
      drawSelect(state, uiInfo.select, uiInfo.career);
      return;
    }

    if (screen !== SCREEN_OVER) drawScoreboard(state);

    if (screen === SCREEN_PLAY) { drawMatchStats(state); drawTicker(state); drawRadar(state); }

    if (state.phase === 'setpiece' && state.setpiece && screen === SCREEN_PLAY) {
      const sp = state.setpiece;
      const team = teamOf(state, sp.team);
      fill('#08140d29'); rect(0, 0, FIELD.width, FIELD.height);
      fill('#08140ddb'); fillRound(230, 584, 820, 66, 14);
      stroke(team.colour); lw(2); ctx.stroke();
      align('center');
      fill(PALETTE.banner); font(34, 1); text(sp.label, FIELD.width / 2, 606);
      fill(team.colour); font(19, 1);
      const offender = sp.foulBy >= 0 ? state.players[sp.foulBy] : null;
      const action = { 'throw-in': 'X / Space to throw', corner: 'X / Space to cross', 'goal-kick': 'X / Space to clear', penalty: 'Space to shoot' }[sp.kind] || 'X to pass · Space to shoot';
      text(offender
        ? `${team.name} — ${state.players[sp.taker]?.name || ''} ★${state.players[sp.taker] ? playerRating(state.players[sp.taker]).toFixed(1) : ''} · ${offender.name} foul${sp.card ? ` · ${sp.card.toUpperCase()} CARD` : ''} · WASD aim · ${action}`
        : `${team.name} — ${state.players[sp.taker]?.name || ''} ★${state.players[sp.taker] ? playerRating(state.players[sp.taker]).toFixed(1) : ''} to take it · WASD aim · ${action}`, FIELD.width / 2, 634);
    }

    if (state.phase === 'replay' && screen === SCREEN_PLAY) {
      fill('#00000066'); rect(0, 0, FIELD.width, 54); rect(0, FIELD.height - 54, FIELD.width, 54);
      fill(PALETTE.panel); fillRound(FIELD.width / 2 - 75, 118, 150, 34, 8);
      stroke('#ffffff40'); ctx.stroke();
      fill(PALETTE.banner); font(18, 1); align('center');
      text('⏪ REPLAY', FIELD.width / 2, 135);
      fill(PALETTE.muted); font(14); text('Enter / Space / X / V to skip', FIELD.width / 2, 168);
    }

    if (state.phase === 'goal' && screen === SCREEN_PLAY) {
      const scorerTeam = teamOf(state, state.scorer || 'home');
      const scorerPlayer = state.players[state.scorerPlayer];
      const progress = 1 - state.goalTimer / CELEBRATION_SECONDS;
      const enter = Math.min(1, progress / 0.1);
      const exit = Math.min(1, (1 - progress) / 0.1);
      const alpha = Math.min(enter, exit);
      const slideX = (1 - enter) * -520;
      fill('#08140d2e'); rect(0, 0, FIELD.width, FIELD.height);
      const confetti = ['#ffd166', '#ff6b35', '#37b6a8', '#f4f6f8', scorerTeam.colour];
      for (let i = 0; i < 150; i += 1) {
        const h1 = Math.sin(i * 127.1) * 43758.5453;
        const h2 = Math.sin(i * 311.7) * 12543.123;
        const fx = (h1 - Math.floor(h1)) * FIELD.width;
        const fy = 118 + ((h2 - Math.floor(h2)) * 430 + progress * (260 + (i % 7) * 35)) % 430;
        ctx.save();
        ctx.translate(fx + Math.sin(progress * 9 + i) * 14, fy);
        ctx.rotate(progress * 7 + i);
        ctx.globalAlpha = alpha * (0.45 + (i % 5) * 0.11);
        fill(confetti[i % confetti.length]);
        rect(-4, -2, 8, 4);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(FIELD.width / 2, FIELD.height / 2 - 28);
      ctx.globalAlpha = alpha * 0.1;
      fill('#ffe9a8');
      for (let i = 0; i < 12; i += 1) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(620, -34); ctx.lineTo(620, 34); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      const band = ctx.createLinearGradient(0, 0, FIELD.width, 0);
      band.addColorStop(0, '#08140d00'); band.addColorStop(0.22, '#08140dc7');
      band.addColorStop(0.5, '#08140de0'); band.addColorStop(0.78, '#08140dc7');
      band.addColorStop(1, '#08140d00');
      ctx.globalAlpha = alpha; fill(band);
      rect(0, FIELD.height / 2 - 52, FIELD.width, 104);
      fill(scorerTeam.colour);
      rect(FIELD.width / 2 - 260, FIELD.height / 2 - 52, 520, 5);
      rect(FIELD.width / 2 - 260, FIELD.height / 2 + 47, 520, 5);
      align('center');
      ctx.shadowColor = '#000000a6'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
      fill(PALETTE.banner);
      ctx.font = `bold ${Math.round(64 * (0.82 + enter * 0.18))}px ${FONT}`;
      text(scorerPlayer && scorerPlayer.team !== state.scorer ? 'OWN GOAL!' : 'GOAL!', FIELD.width / 2 + slideX, FIELD.height / 2 - 16);
      fill(scorerTeam.colour); font(25, 1);
      text(`${scorerPlayer ? `${scorerPlayer.name}${scorerPlayer.team !== state.scorer ? ' (OG)' : ''} · ` : ''}${scorerTeam.name}  ${state.score.home} – ${state.score.away}`, FIELD.width / 2 + slideX, FIELD.height / 2 + 26);
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.globalAlpha = 1;
      const lastGoal = state.scorers[state.scorers.length - 1];
      if (scorerPlayer && lastGoal) {
        panel(430, 596, 420, 54, 12, '#08140de8', scorerTeam.colour);
        drawCrest(466, 622, scorerTeam, 0.8);
        align('left'); fill(PALETTE.text); font(19, 1);
        text(scorerPlayer.name, 496, 614);
        fill(PALETTE.muted); font(13, 1);
        text(`${scorerTeam.name} · ${fmtMatchTime(lastGoal.at)} · xG ${lastGoal.xg.toFixed(2)} · ★ ${playerRating(scorerPlayer).toFixed(1)}`, 496, 636);
      }
      drawBimo(108, 596, 0.8, state.time, 1);
    }

    if (screen === SCREEN_PAUSED) {
      centrePanel('PAUSED', ['WASD / arrows — move', 'Space — shoot · X — pass · V — through ball · E — skill flick', 'Q — switch player · C — tackle · B — substitute', 'Shift — sprint · Click — shoot · M — mute', 'Press P, Esc or Enter to resume'], null);
    } else if (screen === SCREEN_OVER) {
      drawFullTime(state, best, uiInfo.cupResult, uiInfo.career, uiInfo.newBadges);
    } else if (screen === SCREEN_PLAY) {
      const tickAge = state.commentary && state.commentary.text ? state.time - state.commentary.born : Infinity;
      if (tickAge < 0 || tickAge > COMMENTARY.hold) {
        fill('#f4f6f88c'); font(13); align('left'); ctx.textBaseline = 'alphabetic';
        text(`You are ${teamOf(state, 'home').name} — the ringed player. E skill · V through · Q switch · C tackle · B sub · Space shoot.`, 16, FIELD.height - 12);
      }
    }

    if (screen !== SCREEN_TITLE) { drawSubBoard(state); drawToasts(state); }
  }

  return {
    draw,
    toLogical,
    hitSelect(x, y) {
      for (const r of selectRegions) {
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { kind: r.kind, index: r.index };
      }
      return null;
    },
    shake(mag) {
      if (mag > shakeAmp) { shakeAmp = mag; shakeLen = mag >= 10 ? 18 : 10; shakeFrame = 0; }
    },
    flash() { flashFrames = 2; },
  };
}
