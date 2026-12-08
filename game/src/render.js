// Drawing only: state + screen in, pixels out; 1280x720 field scaled/centred.

import { BALL, CELEBRATION_SECONDS, COMMENTARY, CUP_ROUNDS, DIFFICULTY, FIELD, FONT, FORMATIONS, GOAL, MATCH_SECONDS, MOTES, PALETTE, PITCH, PLAYER, RAIN, STAMINA, TACTICS, TEAM, TEAMS, TIMES, TOAST, TRAIL, VENUES, WEATHERS } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_SELECT = 'select';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function teamOf(state, side) {
  return side === 'home' ? (state.homeTeam || TEAM.home) : (state.awayTeam || TEAM.away);
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1; let ox = 0; let oy = 0; let dpr = 1;
  // Trauma shake + goal flash decay per frame; HUD is never shaken.
  let shakeAmp = 0;
  let shakeFrame = 0;
  let shakeLen = 0;
  let flashFrames = 0;
  const selectRegions = []; // team-select hit regions, rebuilt per draw

  // Fixed crowd seats/colours/phases: rows of people, no flicker.
  const crowd = [];
  {
    const rnd = createRandom(20261207);
    const colours = ['#d8d2c4', '#b85c4a', '#5577a8', '#c9a84c', '#6f9a5f', '#b47a96', '#7767a8', '#e6e0d2'];
    const seat = (x, y, s) => {
      if (rnd() < 0.16) return;
      crowd.push({ x: x + rnd() * 3, y: y + rnd() * 2, s, c: colours[Math.floor(rnd() * colours.length)], ph: rnd() * Math.PI * 2 });
    };
    for (let r = 0; r < 6; r += 1) for (let x = 18; x < FIELD.width - 12; x += 15) seat(x + (r % 2) * 7, 16 + r * 11, 0.72 + r * 0.06);
    for (let r = 0; r < 4; r += 1) for (let x = 18; x < FIELD.width - 12; x += 15) seat(x + (r % 2) * 7, 672 + r * 11, 0.9 + r * 0.05);
    for (let r = 0; r < 4; r += 1) for (let y = PITCH.y + 8; y < PITCH.y + PITCH.height - 6; y += 13) {
      seat(12 + r * 12, y + (r % 2) * 6, 0.82 + r * 0.05);
      seat(FIELD.width - 58 + r * 12, y + (r % 2) * 6, 0.82 + r * 0.05);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth; const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    scale = Math.min(w / FIELD.width, h / FIELD.height);
    ox = (w - FIELD.width * scale) / 2;
    oy = (h - FIELD.height * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  function toLogical(clientX, clientY) {
    return { x: (clientX - ox) / scale, y: (clientY - oy) / scale };
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawStands(time, excite, venue) {
    // Venue sky/bowl; sunset = shipped look (VENUES.sunset mirrors PALETTE).
    const v = VENUES[(venue && venue.time) || 'sunset'] || VENUES.sunset;
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, v.skyTop);
    sky.addColorStop(0.13, v.skyHorizon);
    sky.addColorStop(0.22, v.stands);
    sky.addColorStop(1, v.standDark);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Floodlight masts + glow (strong at night).
    for (const gx of [150, FIELD.width - 150]) {
      const glow = ctx.createRadialGradient(gx, 26, 4, gx, 26, 200);
      glow.addColorStop(0, `rgba(255, 224, 150, ${v.flood})`);
      glow.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(gx - 200, 0, 400, 230);
      ctx.fillStyle = '#0b1a11';
      ctx.fillRect(gx - 2.5, 12, 5, 54);
      ctx.fillStyle = v.flood > 0.2 ? '#ffe9a8' : '#c9c2a8';
      ctx.fillRect(gx - 26, 6, 52, 7);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (const y of [PITCH.y - 52, PITCH.y - 18, PITCH.y + PITCH.height + 14, PITCH.y + PITCH.height + 46]) ctx.fillRect(0, y, FIELD.width, 5);
    // Crowd bounces, erupts on a goal.
    for (const fan of crowd) {
      const jump = Math.max(0, Math.sin(time * (2.2 + excite * 3.5) + fan.ph)) * (2 + excite * 6);
      const y = fan.y - jump;
      ctx.fillStyle = fan.c;
      ctx.fillRect(fan.x, y + 3 * fan.s, 6 * fan.s, 5 * fan.s);
      ctx.fillStyle = '#d9a37e';
      ctx.beginPath(); ctx.arc(fan.x + 3 * fan.s, y + 2 * fan.s, 2.4 * fan.s, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawPitch(venue) {
    const v = VENUES[(venue && venue.time) || 'sunset'] || VENUES.sunset;
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? v.pitchA : v.pitchB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    // Clipped sheen/worn grass/light pools/vignette; geometry unchanged.
    ctx.save();
    ctx.beginPath(); ctx.rect(PITCH.x, PITCH.y, PITCH.width, PITCH.height); ctx.clip();
    const sheen = ctx.createLinearGradient(PITCH.x, PITCH.y, PITCH.x + PITCH.width, PITCH.y + PITCH.height);
    sheen.addColorStop(0, 'rgba(255,235,190,0.13)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = sheen; ctx.fillRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    ctx.fillStyle = 'rgba(216,190,120,0.07)';
    for (const [x, y, rx, ry] of [[0.5, 0.5, 150, 62], [0.08, 0.5, 110, 92], [0.92, 0.5, 110, 92], [0.5, 0.08, 260, 34], [0.5, 0.92, 260, 34]]) {
      ctx.beginPath(); ctx.ellipse(PITCH.x + PITCH.width * x, PITCH.y + PITCH.height * y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const x of [0.18, 0.5, 0.82]) {
      const pool = ctx.createRadialGradient(PITCH.x + PITCH.width * x, PITCH.y + PITCH.height / 2, 20, PITCH.x + PITCH.width * x, PITCH.y + PITCH.height / 2, 330);
      pool.addColorStop(0, `rgba(255,224,160,${0.05 + v.flood * 0.08})`);
      pool.addColorStop(1, 'rgba(255,224,160,0)');
      ctx.fillStyle = pool; ctx.fillRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    }
    const vig = ctx.createRadialGradient(FIELD.width / 2, FIELD.height / 2, 260, FIELD.width / 2, FIELD.height / 2, 760);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.20)');
    ctx.fillStyle = vig; ctx.fillRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Deterministic grass flecks and a centre watermark break up the flat green.
    for (let i = 0; i < 420; i += 1) {
      const h = Math.sin(i * 91.7) * 24634.63;
      const gx = PITCH.x + (h - Math.floor(h)) * PITCH.width;
      const gy = PITCH.y + ((Math.sin(i * 47.3) * 12543.12) % 1 + 1) % 1 * PITCH.height;
      ctx.strokeStyle = i % 3 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + 3, gy - 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.font = `bold 54px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('SUNSET CUP', FIELD.width / 2, PITCH.y + PITCH.height / 2);
    ctx.restore();
    const boards = ['SUNSET CUP', 'EMBER FC', 'SOLAR', 'HARBOUR', 'CINDER', '5-A-SIDE'];
    ctx.font = `bold 10px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 6; i += 1) {
      const x = PITCH.x + i * PITCH.width / 6;
      const y = PITCH.y + PITCH.height + 3;
      ctx.fillStyle = i % 2 ? '#10251a' : '#173b28';
      ctx.fillRect(x, y, PITCH.width / 6 - 2, 12);
      ctx.fillStyle = i % 2 ? '#ffd166' : '#c8fff4';
      ctx.fillText(boards[i], x + PITCH.width / 12, y + 6.5);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const left of [true, false]) {
      const x0 = left ? PITCH.x : PITCH.x + PITCH.width;
      const dir = left ? 1 : -1;
      ctx.strokeRect(left ? x0 : x0 - 150, PITCH.y + PITCH.height / 2 - 130, 150, 260);
      ctx.strokeRect(left ? x0 : x0 - 62, PITCH.y + PITCH.height / 2 - 78, 62, 156);
      ctx.beginPath();
      ctx.arc(x0 + dir * 104, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x0, PITCH.y, 14, left ? 0 : Math.PI / 2, left ? Math.PI / 2 : Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x0, PITCH.y + PITCH.height, 14, left ? -Math.PI / 2 : Math.PI, left ? 0 : Math.PI * 1.5);
      ctx.stroke();
    }
  }

  function drawGoals(state) {
    const cy = PITCH.y + PITCH.height / 2;
    for (const left of [true, false]) {
      const x0 = left ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
      const y0 = cy - GOAL.mouth / 2;
      // Scored-in net ripples, decaying with netAmp.
      const wob = state.netSide === (left ? 'left' : 'right') ? state.netAmp : 0;
      const wobX = (y) => Math.sin(y * 0.12 + state.time * 16) * 3.5 * wob;
      const wobY = (x) => Math.sin(x * 0.2 + state.time * 16) * 2 * wob;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x0, y0, GOAL.depth, GOAL.mouth);
      ctx.strokeStyle = PALETTE.net;
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        const lx = x0 + (i * GOAL.depth) / 4;
        ctx.beginPath(); ctx.moveTo(lx + wobX(y0), y0); ctx.lineTo(lx + wobX(y0 + GOAL.mouth), y0 + GOAL.mouth); ctx.stroke();
      }
      for (let i = 1; i < 6; i += 1) {
        const ly = y0 + (i * GOAL.mouth) / 6;
        ctx.beginPath(); ctx.moveTo(x0, ly + wobY(x0)); ctx.lineTo(x0 + GOAL.depth, ly + wobY(x0 + GOAL.depth)); ctx.stroke();
      }
      ctx.fillStyle = PALETTE.post;
      ctx.fillRect(left ? PITCH.x - 3 : PITCH.x + PITCH.width - 3, y0 - 3, 6, 6);
      ctx.fillRect(left ? PITCH.x - 3 : PITCH.x + PITCH.width - 3, y0 + GOAL.mouth - 3, 6, 6);
      ctx.fillRect(left ? PITCH.x - 3 : PITCH.x + PITCH.width - 3, y0, 6, GOAL.mouth);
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
    const skin = ['#f0c297', '#d9a37e', '#b97852', '#8a5638'][seed % 4];
    const hair = ['#201713', '#4a2d1d', '#7a4a24', '#d8c49a', '#111111'][seed % 5];
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(p.x + 7, p.y + 19, 19, 5.5, -0.12, 0, Math.PI * 2); ctx.fill();
    if (controlled) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 18, 20, 7, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x - 7, p.y - 42); ctx.lineTo(p.x + 7, p.y - 42); ctx.lineTo(p.x, p.y - 34);
      ctx.closePath(); ctx.fill();
    }
    ctx.save();
    ctx.translate(p.x, p.y + 18);
    if (p.kickCooldown > 0.25) ctx.scale(1.08, 0.92); // kick crouch about the feet
    ctx.rotate(lean);
    ctx.translate(0, bob);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const swing = stride * side;
      const hipX = side * 5; const kneeX = hipX + swing * 5;
      const footX = hipX + swing * 10 + (p.tackleIn > 0 && side === 1 ? Math.cos(p.facing || 0) * 13 : 0);
      const footY = -Math.max(0, Math.cos(phase) * side) * 4 * run;
      ctx.strokeStyle = skin; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(hipX, -7); ctx.lineTo(kneeX, -1); ctx.lineTo(footX, footY); ctx.stroke();
      ctx.strokeStyle = team.trim; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo((kneeX + footX) / 2, (footY - 1) / 2); ctx.lineTo(footX, footY); ctx.stroke();
      ctx.fillStyle = '#171a1e';
      ctx.beginPath(); ctx.ellipse(footX + 2, footY, 5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Home stripe / away sash; keepers dark + trim.
    ctx.fillStyle = team.dark;
    roundRect(-10, -13, 20, 10, 3); ctx.fill();
    ctx.fillStyle = team.trim; ctx.fillRect(-10, -5, 20, 2);
    const torso = () => {
      ctx.beginPath();
      ctx.moveTo(-12, -31); ctx.lineTo(12, -31); ctx.lineTo(9, -12); ctx.lineTo(-9, -12); ctx.closePath();
    };
    torso(); ctx.fillStyle = p.role === 'GK' ? '#20242a' : team.colour; ctx.fill();
    ctx.save(); torso(); ctx.clip();
    ctx.fillStyle = team.trim;
    if (p.team === 'home') ctx.fillRect(-3, -32, 6, 21);
    else { ctx.translate(0, -22); ctx.rotate(-0.55); ctx.fillRect(-18, -3, 36, 6); }
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-12, -31, 7, 20);
    ctx.restore();
    torso(); ctx.strokeStyle = p.role === 'GK' ? '#ffd166' : team.dark; ctx.lineWidth = 2; ctx.stroke();
    for (const side of [-1, 1]) {
      const keeperSet = p.role === 'GK' && Math.hypot(state.ball.x - p.x, state.ball.y - p.y) < 190;
      const handX = celebrating ? side * 16 : keeperSet ? side * 20 : side * 14 + stride * side * -4;
      const handY = celebrating ? -43 : keeperSet ? -34 : -15 + Math.abs(stride) * 3;
      ctx.strokeStyle = team.dark; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(side * 10, -29); ctx.lineTo((side * 10 + handX) / 2, (handY - 29) / 2 - 14); ctx.lineTo(handX, handY); ctx.stroke();
      ctx.fillStyle = p.role === 'GK' ? team.trim : skin;
      ctx.beginPath(); ctx.arc(handX, handY, p.role === 'GK' ? 4.5 : 3.2, 0, Math.PI * 2); ctx.fill();
    }
    const headX = Math.cos(p.facing || 0) * 1.6;
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(headX, -38, 7.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.arc(headX, -40, 7.4, Math.PI, Math.PI * 2); ctx.fill();
    if (seed % 3 === 0) { ctx.beginPath(); ctx.arc(headX + 6, -44, 3, 0, Math.PI * 2); ctx.fill(); }
    if (seed % 4 === 1) ctx.fillRect(headX - 2, -49, 4, 6);
    ctx.fillStyle = '#20242a';
    ctx.beginPath(); ctx.arc(headX + Math.cos(p.facing || 0) * 3, -37 + Math.sin(p.facing || 0) * 1.5, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), 0, -21);
    ctx.restore();
    if (controlled && typeof p.stamina === 'number') {
      const frac = Math.max(0, Math.min(1, p.stamina / STAMINA.max));
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(p.x - 21, p.y + 25, 42, 7);
      ctx.fillStyle = frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#ffd166' : '#ff5a3c';
      ctx.fillRect(p.x - 20, p.y + 26, 40 * frac, 5);
    }
  }

  // Dust motes, two depths; pure function of clock (staged frames repeat).
  const motes = [];
  {
    const rnd = createRandom(20261208);
    for (let i = 0; i < MOTES.count; i += 1) {
      motes.push({
        x0: rnd() * FIELD.width, y0: 8 + rnd() * (FIELD.height - 16),
        size: 1.5 + rnd() * 2.5, speed: 0.6 + rnd() * 1.1,
        ph: rnd() * Math.PI * 2, front: i < MOTES.front,
        warm: rnd() < 0.7,
      });
    }
  }

  function drawMotes(time, front) {
    // Keep scoreboard clear.
    const sb = { x: 350, y: 0, w: 580, h: 116 };
    for (const m of motes) {
      if (m.front !== front) continue;
      const span = FIELD.width + 40;
      const x = (((m.x0 - time * MOTES.drift * m.speed) % span) + span) % span - 20;
      const y = m.y0 + Math.sin(time * 0.45 + m.ph) * 7;
      if (x > sb.x && x < sb.x + sb.w && y > sb.y && y < sb.y + sb.h) continue;
      ctx.globalAlpha = front ? 0.10 : 0.22;
      ctx.fillStyle = m.warm ? '#ffcf7d' : '#f4f6f8';
      ctx.beginPath();
      ctx.arc(x, y, m.size * (front ? 0.8 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Rain streaks, two depths; pure function of clock like motes.
  const rainDrops = [];
  {
    const rnd = createRandom(20261208);
    for (let i = 0; i < RAIN.count; i += 1) {
      rainDrops.push({
        x0: rnd() * (FIELD.width + 120), y0: rnd() * FIELD.height,
        speed: 0.85 + rnd() * 0.35, len: 14 + rnd() * 12,
        front: i < RAIN.front,
      });
    }
  }

  function drawRain(time, front) {
    // Keep scoreboard clear.
    const sb = { x: 350, y: 0, w: 580, h: 116 };
    const span = FIELD.width + 120;
    ctx.lineWidth = 1.5;
    for (const d of rainDrops) {
      if (d.front !== front) continue;
      const fall = RAIN.fall * d.speed;
      const y = ((d.y0 + time * fall) % FIELD.height + FIELD.height) % FIELD.height;
      const x = (((d.x0 + time * RAIN.wind * d.speed) % span) + span) % span - 60;
      if (x > sb.x && x < sb.x + sb.w && y > sb.y && y < sb.y + sb.h) continue;
      const slant = (RAIN.wind / fall) * d.len;
      ctx.strokeStyle = front ? 'rgba(200, 220, 255, 0.5)' : 'rgba(200, 220, 255, 0.28)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - slant, y - d.len);
      ctx.stroke();
      if (y > PITCH.y + PITCH.height - 4 && y < PITCH.y + PITCH.height + 8
        && x > PITCH.x && x < PITCH.x + PITCH.width) {
        ctx.strokeStyle = front ? 'rgba(220, 235, 255, 0.55)' : 'rgba(220, 235, 255, 0.3)';
        ctx.beginPath();
        ctx.moveTo(x - 4, PITCH.y + PITCH.height + 2);
        ctx.lineTo(x + 4, PITCH.y + PITCH.height + 2);
        ctx.stroke();
      }
    }
  }

  function drawTrail(trail) {
    // Tapered ribbon trail: glow under bright core, fading with age.
    const n = trail.length;
    if (n < 2) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 1; i < n; i += 1) {
        const t = i / (n - 1); // 0 at the tail, 1 at the ball
        const a = trail[i - 1]; const b = trail[i];
        const w = Math.max(1, TRAIL.width * Math.pow(t, 1.3) * (pass === 0 ? 2 : 1));
        ctx.strokeStyle = pass === 0
          ? `rgba(255, 236, 190, ${0.16 * t})`
          : `rgba(255, 250, 235, ${0.55 * Math.pow(t, 1.2)})`;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  function drawBall(b) {
    const r = BALL.radius;
    const lift = b.z || 0;
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(b.x + 2, b.y + 5, r + 1 - Math.min(4, lift / 30), 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Squash/stretch along flight, area kept; shadow fixed.
    const speed = Math.hypot(b.vx, b.vy);
    const ang = speed > 30 ? Math.atan2(b.vy, b.vx) : 0;
    let a = 1 + Math.min(0.16, speed / 4500);
    let c = 1 / a;
    const sq = b.squash || 0;
    a *= 1 - 0.22 * sq;
    c *= 1 + 0.22 * sq;
    ctx.save();
    ctx.translate(b.x, b.y - lift);
    ctx.rotate(ang);
    ctx.scale(a, c);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ballPanel;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = PALETTE.ballPanel;
    const spin = (b.x + b.y) / 17;
    for (let i = 0; i < 5; i += 1) {
      const a2 = spin + i * Math.PI * 2 / 5;
      ctx.beginPath(); ctx.arc(Math.cos(a2) * r * 0.58, Math.sin(a2) * r * 0.58, 2.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, 0, 3.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(34,38,43,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, spin, spin + Math.PI * 1.35); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(-3.5, -4.5, 3.4, 1.8, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawBarks(state) {
    // Bark bubbles follow speaker, fade after reading time.
    ctx.font = `bold 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const bark of state.barks) {
      const p = state.players[bark.player];
      if (!p) continue;
      const age = state.time - bark.born;
      const pop = Math.min(1, age / 0.12);
      const fade = Math.max(0, Math.min(1, (bark.life - age) / 0.3));
      const alpha = Math.min(pop, fade);
      if (alpha <= 0) continue;
      const tw = ctx.measureText(bark.text).width;
      const w = tw + 20; const h = 26;
      const anchorX = p.x;
      const top = p.y - PLAYER.radius - 34;
      const cx = Math.max(w / 2 + 8, Math.min(FIELD.width - w / 2 - 8, anchorX));
      const cy = Math.max(h / 2 + 4, top - h - 8);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy + h / 2);
      ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
      ctx.translate(-cx, -(cy + h / 2));
      ctx.fillStyle = '#fdfdf8';
      ctx.strokeStyle = 'rgba(20, 28, 36, 0.85)';
      ctx.lineWidth = 1.5;
      roundRect(cx - w / 2, cy - h / 2, w, h, 9);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy + h / 2 - 1);
      ctx.lineTo(cx + 6, cy + h / 2 - 1);
      ctx.lineTo(Math.max(cx - w / 2 + 4, Math.min(cx + w / 2 - 4, anchorX)), cy + h / 2 + 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1c2430';
      ctx.fillText(bark.text, cx, cy + 0.5);
      ctx.restore();
    }
  }

  function drawToasts(state) {
    // Toast cards slide in right, stack, leave on timer.
    const x = FIELD.width - 16 - TOAST.width;
    let y = 76;
    ctx.textBaseline = 'middle';
    for (const toast of state.toasts) {
      const age = state.time - toast.born;
      const enter = Math.min(1, age / TOAST.slide);
      const fade = Math.max(0, Math.min(1, (TOAST.hold + TOAST.fade - age) / TOAST.fade));
      const alpha = Math.min(enter, fade);
      if (alpha <= 0) { y += 64; continue; }
      const slideX = (1 - enter) * 320;
      const h = 56;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(slideX, 0);
      ctx.fillStyle = PALETTE.panel;
      roundRect(x, y, TOAST.width, h, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = toast.colour;
      ctx.fillRect(x, y, 5, h);
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(toast.title, x + 16, y + 18);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `15px ${FONT}`;
      ctx.fillText(toast.sub, x + 16, y + 40);
      const remain = Math.max(0, Math.min(1, (TOAST.hold - age) / TOAST.hold));
      ctx.fillStyle = PALETTE.banner;
      ctx.fillRect(x + 16, y + h - 5, (TOAST.width - 32) * remain, 2);
      ctx.restore();
      y += h + 8;
    }
  }

  function drawParticles(particles) {
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.colour;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawSetpieceAim(state) {
    const sp = state.setpiece;
    if (!sp) return;
    const taker = state.players[sp.taker];
    const team = teamOf(state, sp.team);
    const b = state.ball;
    ctx.strokeStyle = team.colour;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(taker.x, taker.y + 18, 21, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ax = Math.cos(sp.aim); const ay = Math.sin(sp.aim);
    const len = 96;
    const ex = b.x + ax * len; const ey = b.y + ay * len;
    ctx.strokeStyle = team.colour;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(b.x + ax * 16, b.y + ay * 16);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.moveTo(ex + ax * 14, ey + ay * 14);
    ctx.lineTo(ex - ay * 8, ey + ax * 8);
    ctx.lineTo(ex + ay * 8, ey - ax * 8);
    ctx.closePath();
    ctx.fill();
  }

  function drawScoreboard(state) {
    const w = 560; const h = 56;
    const x = (FIELD.width - w) / 2; const y = 10;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`SUNSET CUP · ${state.cup ? state.cup.label.toUpperCase() : 'QUARTER-FINAL'}`, x + w / 2, y + 13);
    ctx.font = `bold 25px ${FONT}`;
    ctx.fillStyle = teamOf(state, 'home').colour;
    ctx.textAlign = 'right';
    ctx.fillText(teamOf(state, 'home').short, x + 150, y + 38);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.fillText(`${state.score.home}  –  ${state.score.away}`, x + w / 2, y + 38);
    ctx.fillStyle = teamOf(state, 'away').colour;
    ctx.textAlign = 'left';
    ctx.fillText(teamOf(state, 'away').short, x + w - 150, y + 38);
    // Clock pill; hidden at full time (stats panel covers it).
    if (state.phase !== 'over') {
      ctx.fillStyle = 'rgba(10, 26, 18, 0.88)';
      roundRect(x + w / 2 - 54, y + h + 6, 108, 28, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.stroke();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(fmtClock(state.clock), x + w / 2, y + h + 21);
      // Match progress bar under the clock.
      const elapsed = 1 - state.clock / MATCH_SECONDS;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x + w / 2 - 60, y + h + 44, 120, 4);
      ctx.fillStyle = PALETTE.banner;
      ctx.fillRect(x + w / 2 - 60, y + h + 44, 120 * Math.min(1, elapsed), 4);
    }
  }

  function centrePanel(title, lines, accent) {
    const w = 560;
    const h = 92 + lines.length * 34;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = accent || 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent || PALETTE.text;
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillText(title, FIELD.width / 2, y + 52);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `17px ${FONT}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, y + 102 + i * 34);
    });
  }

  /** Match-stats HUD (top-left, in the stands, never over the pitch): shots,
   * possession and passes, counted from play. The top-right chip names the
   * picked shape, tactic, team and difficulty. */
  function drawMatchStats(state) {
    const st = state.stats;
    const possTotal = st.possession.home + st.possession.away;
    const possHome = possTotal > 0 ? Math.round((st.possession.home / possTotal) * 100) : 50;
    ctx.fillStyle = PALETTE.panel;
    roundRect(16, 12, 330, 48, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const cols = [
      { label: 'SHOTS', value: `${state.shots.home} – ${state.shots.away}` },
      { label: 'xG', value: `${st.xg.home.toFixed(2)} – ${st.xg.away.toFixed(2)}` },
      { label: 'POSSESSION', value: `${possHome}%` },
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    cols.forEach((c, i) => {
      const cx = 16 + 55 + i * 110;
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `11px ${FONT}`;
      ctx.fillText(c.label, cx, 26);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(c.value, cx, 45);
    });
    // The picked shape and tactic, top-right.
    const formIdx = FORMATIONS.findIndex((f) => f.slots === state.slots.home);
    const form = FORMATIONS[formIdx >= 0 ? formIdx : 0];
    ctx.fillStyle = PALETTE.panel;
    roundRect(934, 12, 330, 48, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText(`${state.cup ? state.cup.label : 'Quarter-final'} · ${form.label} · ${state.tactic.label}`, 1248, 28);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`${state.homeTeam.name} vs ${teamOf(state, 'away').name} · ${DIFFICULTY[state.difficulty].label}`, 1248, 48);
    // Stamina chip (game-dna stamina-rest): the controlled player's meter.
    const cp = state.players[state.controlled];
    if (cp && typeof cp.stamina === 'number') {
      const frac = Math.max(0, Math.min(1, cp.stamina / STAMINA.max));
      ctx.fillStyle = PALETTE.panel;
      roundRect(16, 66, 330, 22, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.stroke();
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `bold 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(cp.name ? cp.name.toUpperCase() : 'STAMINA', 28, 77);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(96, 71, 180, 10);
      ctx.fillStyle = frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#ffd166' : '#ff5a3c';
      ctx.fillRect(96, 71, 180 * frac, 10);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(cp.stamina)}%`, 334, 77);
    }
    // Momentum: the current and previous 5-second bins, home right, away left.
    const bins = state.momentum || [];
    const binIdx = Math.max(0, Math.min(bins.length - 1,
      Math.floor((MATCH_SECONDS - state.clock) / 5)));
    const recent = (bins[binIdx] || 0) + (bins[binIdx - 1] || 0);
    const swing = Math.max(-1, Math.min(1, recent / 2.5));
    ctx.fillStyle = PALETTE.panel;
    roundRect(16, 92, 330, 20, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 10px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('MOMENTUM', 28, 102);
    const barX = 112; const barW = 200;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(barX, 98, barW, 8);
    ctx.fillStyle = swing >= 0 ? teamOf(state, 'home').colour : teamOf(state, 'away').colour;
    if (swing >= 0) ctx.fillRect(barX + barW / 2, 98, (barW / 2) * swing, 8);
    else ctx.fillRect(barX + barW / 2 + (barW / 2) * swing, 98, (barW / 2) * -swing, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(barX + barW / 2 - 1, 96, 2, 12);
  }

  /** Live commentary ticker (game-dna dialogue-box, adapted): one line at the
   * foot of the screen, sliding in with a Motion easeOut and leaving on its
   * own timer — it never waits for input. */
  function drawTicker(state) {
    const line = state.commentary;
    if (!line || !line.text) return;
    const age = state.time - line.born;
    if (age < 0 || age > COMMENTARY.hold) return;
    const slide = age < 0.25 ? (1 - easeOutCubic(age / 0.25)) * 48 : 0;
    const fade = Math.min(1, age / 0.12) * Math.min(1, (COMMENTARY.hold - age) / 0.4);
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.translate(-slide, 0);
    ctx.fillStyle = PALETTE.panel;
    roundRect(16, 676, 1248, 24, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.banner;
    roundRect(16, 676, 56, 24, 8);
    ctx.fill();
    ctx.fillStyle = '#1c2430';
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LIVE', 44, 688.5);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(line.text, 84, 688.5);
    ctx.restore();
  }

  function fmtMatchTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"`;
  }

  /** Full-time Match Centre: named scorers, MOTM, momentum, the stat bars
   * and a shot map — every number counted from the match just played. */
  function drawFullTime(state, best, cupResult) {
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
      { label: 'Pass accuracy', hv: passAcc('home'), av: passAcc('away'), suffix: '%' },
      { label: 'Passes', hv: st.passes.home, av: st.passes.away },
      { label: 'Tackles', hv: st.tackles.home, av: st.tackles.away },
      { label: 'Saves', hv: st.saves.home, av: st.saves.away },
    ];
    // Man of the match, same scoring the world uses for its Match Centre.
    let motm = null; let motmScore = -Infinity;
    for (const p of state.players) {
      const s = p.stats || { goals: 0, shots: 0, onTarget: 0, xg: 0, passes: 0, tackles: 0, saves: 0 };
      const score = s.goals * 3 + s.onTarget * 0.8 + s.xg + s.passes * 0.08 + s.tackles * 0.45 + s.saves * 0.9;
      if (score > motmScore) { motmScore = score; motm = p; }
    }
    const w = 1000; const h = 648;
    const x = (FIELD.width - w) / 2; const y = 36;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.banner;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 36px ${FONT}`;
    ctx.fillText(`FULL TIME · SUNSET CUP ${state.cup ? state.cup.label.toUpperCase() : ''}`, FIELD.width / 2, y + 40);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(`${home.name}  ${state.score.home} – ${state.score.away}  ${away.name}`, FIELD.width / 2, y + 84);
    const cupLine = cupResult && cupResult.champion
      ? 'CHAMPIONS — the Sunset Cup is yours!'
      : cupResult && cupResult.outcome === 'advanced'
        ? `Through to the ${CUP_ROUNDS[cupResult.round].label}`
        : cupResult && cupResult.outcome === 'draw'
          ? `Draw — replay the ${state.cup.label}`
          : cupResult ? 'Cup run over — start again from the quarter-final'
            : state.score.home > state.score.away ? `${home.name} win!`
              : state.score.home < state.score.away ? `${away.name} take it` : 'All square';
    ctx.fillStyle = cupResult && cupResult.champion ? PALETTE.banner : PALETTE.muted;
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText(cupLine, FIELD.width / 2, y + 118);

    // Left column: scorers and MOTM.
    const leftX = x + 36;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText('SCORERS', leftX, y + 156);
    const shown = state.scorers.slice(0, 6);
    if (shown.length === 0) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = `15px ${FONT}`;
      ctx.fillText('No goals — the keepers won.', leftX, y + 182);
    } else {
      shown.forEach((s, i) => {
        const t = teamOf(state, s.team);
        ctx.fillStyle = t.colour;
        ctx.font = `bold 15px ${FONT}`;
        ctx.fillText(`${fmtMatchTime(s.at)}  ${s.name || `No. ${s.num}`}`, leftX, y + 182 + i * 22);
        ctx.fillStyle = PALETTE.muted;
        ctx.font = `13px ${FONT}`;
        ctx.fillText(`${t.short} · xG ${s.xg ? s.xg.toFixed(2) : '—'}`, leftX + 170, y + 182 + i * 22);
      });
      if (state.scorers.length > shown.length) {
        ctx.fillStyle = PALETTE.muted;
        ctx.font = `14px ${FONT}`;
        ctx.fillText(`…and ${state.scorers.length - shown.length} more`, leftX, y + 182 + shown.length * 22);
      }
    }
    const motmY = y + 340;
    ctx.fillStyle = 'rgba(255,209,102,0.12)';
    roundRect(leftX, motmY, 272, 92, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('MAN OF THE MATCH', leftX + 16, motmY + 20);
    if (motm) {
      const mt = teamOf(state, motm.team);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 24px ${FONT}`;
      ctx.fillText(motm.name, leftX + 16, motmY + 50);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `14px ${FONT}`;
      const ms = motm.stats;
      ctx.fillText(`${mt.short} · ${ms.goals}G · ${ms.onTarget} on target · ${ms.saves} saves`, leftX + 16, motmY + 76);
    }
    // Momentum graph: one bar per 5-second bin, home up, away down.
    const momY = y + 462;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText('MOMENTUM', leftX, momY);
    const momX = leftX; const momW = 272; const momH = 92; const momTop = momY + 14;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(momX, momTop, momW, momH);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(momX, momTop + momH / 2);
    ctx.lineTo(momX + momW, momTop + momH / 2);
    ctx.stroke();
    const bins = state.momentum || [];
    const peak = Math.max(1, ...bins.map((v) => Math.abs(v)));
    const bw = momW / Math.max(1, bins.length);
    bins.forEach((v, i) => {
      const bh = (Math.abs(v) / peak) * (momH / 2 - 4);
      ctx.fillStyle = v >= 0 ? home.colour : away.colour;
      ctx.fillRect(momX + i * bw + 1, v >= 0 ? momTop + momH / 2 - bh : momTop + momH / 2, Math.max(2, bw - 2), Math.max(1, bh));
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    ctx.fillText(home.short, momX, momTop + momH + 14);
    ctx.textAlign = 'right';
    ctx.fillText(away.short, momX + momW, momTop + momH + 14);
    ctx.textAlign = 'left';

    // Centre column: stat bars.
    const centreX = x + 500;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText('MATCH CENTRE', centreX, y + 156);
    rows.forEach((row, i) => {
      const ry = y + 186 + i * 52;
      const total = row.hv + row.av;
      const share = total > 0 ? row.hv / total : 0.5;
      const fmt = row.fmt || ((v) => `${v}${row.suffix || ''}`);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(row.label, centreX, ry);
      const barW = 220; const barX = centreX - barW / 2; const barY = ry + 14;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(barX, barY, barW, 7);
      ctx.fillStyle = home.colour;
      ctx.fillRect(barX, barY, barW * share, 7);
      ctx.fillStyle = away.colour;
      ctx.fillRect(barX + barW * share, barY, barW * (1 - share), 7);
      ctx.font = `bold 17px ${FONT}`;
      ctx.fillStyle = home.colour;
      ctx.textAlign = 'right';
      ctx.fillText(fmt(row.hv), barX - 10, barY + 3);
      ctx.fillStyle = away.colour;
      ctx.textAlign = 'left';
      ctx.fillText(fmt(row.av), barX + barW + 10, barY + 3);
    });

    // Right column: shot map.
    const mapX = x + 700; const mapY = y + 176; const mapW = 264; const mapH = 330;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText('SHOT MAP', mapX, y + 156);
    ctx.fillStyle = '#2c7a44';
    ctx.fillRect(mapX, mapY, mapW, mapH);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mapX, mapY, mapW, mapH);
    ctx.beginPath();
    ctx.moveTo(mapX + mapW / 2, mapY);
    ctx.lineTo(mapX + mapW / 2, mapY + mapH);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mapX + mapW / 2, mapY + mapH / 2, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(mapX, mapY + mapH / 2 - 62, 42, 124);
    ctx.strokeRect(mapX + mapW - 42, mapY + mapH / 2 - 62, 42, 124);
    for (const shot of state.shotMap || []) {
      const sx = mapX + ((shot.x - PITCH.x) / PITCH.width) * mapW;
      const sy = mapY + ((shot.y - PITCH.y) / PITCH.height) * mapH;
      const r = 4 + shot.xg * 7;
      ctx.fillStyle = teamOf(state, shot.team).colour;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      if (shot.goal) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 3, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shot.onTarget) {
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.fillText('Bigger dot = better chance (xG)', mapX, mapY + mapH + 22);
    ctx.fillText('White ring = goal', mapX, mapY + mapH + 44);
    ctx.fillStyle = home.colour;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(`● ${home.name}`, mapX, mapY + mapH + 72);
    ctx.fillStyle = away.colour;
    ctx.fillText(`● ${away.name}`, mapX, mapY + mapH + 94);

    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('Press Enter for the next cup tie', FIELD.width / 2, y + h - 24);
    if (best) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `14px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`Best home win: ${best}`, x + w - 24, y + h - 24);
    }
  }

  /** Wrap one line of 13px text to at most two lines inside maxWidth. */
  function wrapTwo(text, maxWidth) {
    ctx.font = `13px ${FONT}`;
    const words = text.split(' ');
    const lines = [''];
    for (const word of words) {
      const trial = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (ctx.measureText(trial).width <= maxWidth || lines[lines.length - 1] === '') {
        lines[lines.length - 1] = trial;
      } else if (lines.length < 2) lines.push(word);
      else lines[1] += ` ${word}`;
    }
    return lines.slice(0, 2);
  }

  /** The team-select screen (game-dna squad-formation, adapted: pick a team,
   * a shape and a tactic on one screen, over the attract-mode match). The
   * clickable regions are kept for hit-testing. */
  function drawSelect(state, sel) {
    const pick = sel || { team: 0, formation: 0, tactic: 1, row: 0 };
    selectRegions.length = 0;
    ctx.fillStyle = 'rgba(8, 20, 13, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const px = 80; const py = 28; const pw = 1120; const ph = 664;
    ctx.fillStyle = PALETTE.panel;
    roundRect(px, py, pw, ph, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 42px ${FONT}`;
    ctx.fillText('SUNSET CUP — CHOOSE YOUR TEAM', FIELD.width / 2, py + 42);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `17px ${FONT}`;
    const cupRound = pick.cupRound ?? (state.cup ? state.cup.round : 0);
    ctx.fillText(`${CUP_ROUNDS[cupRound].label}: ${TEAMS[pick.team].name} vs ${teamOf(state, 'away').name} — win to advance, draw to replay`, FIELD.width / 2, py + 72);
    // Cup bracket strip: quarter-final, semi-final, final.
    CUP_ROUNDS.forEach((round, i) => {
      const bx = FIELD.width / 2 - 270 + i * 184; const bw = 168; const bh = 26; const by = py + 88;
      const current = i === cupRound;
      const done = i < cupRound;
      ctx.fillStyle = current ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.06)';
      roundRect(bx, by, bw, bh, 8);
      ctx.fill();
      ctx.strokeStyle = current ? PALETTE.banner : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = current ? 2.5 : 1;
      roundRect(bx, by, bw, bh, 8);
      ctx.stroke();
      ctx.fillStyle = current ? PALETTE.banner : PALETTE.muted;
      ctx.font = `bold 14px ${FONT}`;
      ctx.fillText(`${done ? '✓ ' : ''}${round.label.toUpperCase()}`, bx + bw / 2, by + bh / 2 + 1);
      if (i < CUP_ROUNDS.length - 1) {
        ctx.fillStyle = PALETTE.muted;
        ctx.fillText('›', bx + bw + 8, by + bh / 2 + 1);
      }
    });

    // Team cards.
    const cardW = 256; const cardH = 196; const cardY = py + 126; const gap = 16;
    TEAMS.forEach((team, i) => {
      const cx = 104 + i * (cardW + gap);
      const chosen = pick.team === i;
      const active = pick.row === 0;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRect(cx, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.fillStyle = team.colour;
      ctx.fillRect(cx, cardY, cardW, 8);
      ctx.strokeStyle = chosen ? PALETTE.banner : (active ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.18)');
      ctx.lineWidth = chosen ? 3 : 1.5;
      roundRect(cx, cardY, cardW, cardH, 12);
      ctx.stroke();
      if (chosen) {
        ctx.fillStyle = PALETTE.banner;
        ctx.beginPath();
        ctx.arc(cx + cardW - 20, cardY + 20, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1c2430';
        ctx.font = `bold 15px ${FONT}`;
        ctx.fillText('✓', cx + cardW - 20, cardY + 21);
      }
      ctx.fillStyle = team.colour;
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText(team.name, cx + cardW / 2, cardY + 42);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `15px ${FONT}`;
      ctx.fillText(`${team.short} · ${team.style}`, cx + cardW / 2, cardY + 68);
      const ratings = [['SPD', team.spd], ['ATK', team.atk], ['DEF', team.def]];
      ratings.forEach(([label, value], r) => {
        const ry = cardY + 96 + r * 20;
        ctx.fillStyle = PALETTE.muted;
        ctx.font = `bold 12px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(label, cx + 18, ry);
        for (let p = 0; p < 5; p += 1) {
          ctx.fillStyle = p < value ? team.colour : 'rgba(255,255,255,0.18)';
          ctx.beginPath();
          ctx.arc(cx + 58 + p * 20, ry - 1, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.text;
      const lines = wrapTwo(team.desc, cardW - 28);
      lines.forEach((line, li) => ctx.fillText(line, cx + cardW / 2, cardY + 164 + li * 16));
      selectRegions.push({ kind: 'team', index: i, x: cx, y: cardY, w: cardW, h: cardH });
    });

    // Row highlight helper.
    function rowBox(y, h) {
      if (pick.row === 0) return; // the team cards carry their own highlight
      ctx.strokeStyle = 'rgba(255,209,102,0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      roundRect(96, y - 8, 1088, h + 16, 10);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Formation row, with a mini pitch of the picked shape.
    const formY = py + 340;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText('FORMATION', 104, formY);
    FORMATIONS.forEach((form, i) => {
      const fx = 104 + i * 226; const fw = 210; const fh = 52;
      const chosen = pick.formation === i;
      ctx.fillStyle = chosen ? 'rgba(255,209,102,0.16)' : 'rgba(255,255,255,0.06)';
      roundRect(fx, formY + 12, fw, fh, 10);
      ctx.fill();
      ctx.strokeStyle = chosen ? PALETTE.banner : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = chosen ? 2.5 : 1.5;
      roundRect(fx, formY + 12, fw, fh, 10);
      ctx.stroke();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 19px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(form.label, fx + fw / 2, formY + 30);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `13px ${FONT}`;
      ctx.fillText(form.tag, fx + fw / 2, formY + 52);
      selectRegions.push({ kind: 'formation', index: i, x: fx, y: formY + 12, w: fw, h: fh });
    });
    if (pick.row === 1) rowBox(formY, 64);
    // Mini pitch: the picked shape as dots.
    const mpX = 806; const mpY = formY - 6; const mpW = 176; const mpH = 92;
    ctx.fillStyle = '#2c7a44';
    ctx.fillRect(mpX, mpY, mpW, mpH);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mpX, mpY, mpW, mpH);
    ctx.beginPath();
    ctx.moveTo(mpX + mpW / 2, mpY);
    ctx.lineTo(mpX + mpW / 2, mpY + mpH);
    ctx.stroke();
    const slots = FORMATIONS[pick.formation].slots;
    const homeColour = TEAMS[pick.team].colour;
    for (const slot of slots) {
      ctx.fillStyle = homeColour;
      ctx.beginPath();
      ctx.arc(mpX + 10 + slot.x * (mpW - 20), mpY + 8 + slot.y * (mpH - 16), 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(FORMATIONS[pick.formation].desc, mpX, mpY + mpH + 18);

    // Tactic row.
    const tacY = py + 442;
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText('TACTIC', 104, tacY);
    TACTICS.forEach((tac, i) => {
      const tx = 104 + i * 226; const tw = 210; const th = 52;
      const chosen = pick.tactic === i;
      ctx.fillStyle = chosen ? 'rgba(255,209,102,0.16)' : 'rgba(255,255,255,0.06)';
      roundRect(tx, tacY + 12, tw, th, 10);
      ctx.fill();
      ctx.strokeStyle = chosen ? PALETTE.banner : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = chosen ? 2.5 : 1.5;
      roundRect(tx, tacY + 12, tw, th, 10);
      ctx.stroke();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 19px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(tac.label, tx + tw / 2, tacY + 38);
      selectRegions.push({ kind: 'tactic', index: i, x: tx, y: tacY + 12, w: tw, h: th });
    });
    if (pick.row === 2) rowBox(tacY, 64);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(TACTICS[pick.tactic].desc, 806, tacY + 38);

    // Venue row: time of day and weather. Row 3 is time, row 4 is weather;
    // row 5 is the kick-off button. Default is sunset, clear.
    const venY = py + 512;
    const timeIdx = pick.time ?? 1; const rainIdx = pick.rain ?? 0;
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('TIME', 104, venY + 12);
    TIMES.forEach((t, i) => {
      const tx = 180 + i * 84; const tw = 76; const th = 24;
      const chosen = timeIdx === i;
      ctx.fillStyle = chosen ? 'rgba(255,209,102,0.16)' : 'rgba(255,255,255,0.06)';
      roundRect(tx, venY, tw, th, 8);
      ctx.fill();
      ctx.strokeStyle = chosen ? PALETTE.banner : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = chosen ? 2 : 1;
      roundRect(tx, venY, tw, th, 8);
      ctx.stroke();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(t.label, tx + tw / 2, venY + 13);
      selectRegions.push({ kind: 'time', index: i, x: tx, y: venY, w: tw, h: th });
    });
    if (pick.row === 3) {
      ctx.strokeStyle = 'rgba(255,209,102,0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      roundRect(172, venY - 6, 268, 36, 10);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('WEATHER', 462, venY + 12);
    WEATHERS.forEach((w, i) => {
      const wx = 546 + i * 84; const ww = 76; const wh = 24;
      const chosen = rainIdx === i;
      ctx.fillStyle = chosen ? 'rgba(255,209,102,0.16)' : 'rgba(255,255,255,0.06)';
      roundRect(wx, venY, ww, wh, 8);
      ctx.fill();
      ctx.strokeStyle = chosen ? PALETTE.banner : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = chosen ? 2 : 1;
      roundRect(wx, venY, ww, wh, 8);
      ctx.stroke();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(w.label, wx + ww / 2, venY + 13);
      selectRegions.push({ kind: 'rain', index: i, x: wx, y: venY, w: ww, h: wh });
    });
    if (pick.row === 4) {
      ctx.strokeStyle = 'rgba(255,209,102,0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      roundRect(538, venY - 6, 184, 36, 10);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${TIMES[timeIdx].label} · ${WEATHERS[rainIdx].label}`, 716, venY + 12);

    // Kick-off button.
    const kbX = (FIELD.width - 320) / 2; const kbY = py + 552; const kbW = 320; const kbH = 58;
    ctx.fillStyle = pick.row === 5 ? '#ffd166' : '#e8b64c';
    roundRect(kbX, kbY, kbW, kbH, 12);
    ctx.fill();
    if (pick.row === 5) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      roundRect(kbX - 4, kbY - 4, kbW + 8, kbH + 8, 14);
      ctx.stroke();
    }
    ctx.fillStyle = '#1c2430';
    ctx.font = `bold 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('KICK OFF', FIELD.width / 2, kbY + kbH / 2 + 1);
    selectRegions.push({ kind: 'kickoff', index: 0, x: kbX, y: kbY, w: kbW, h: kbH });

    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(`Difficulty: ${DIFFICULTY[state.difficulty].label} — change it on the title screen (1 / 2 / 3)`, FIELD.width / 2, py + 624);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('↑ ↓ choose a row  ·  ← → change  ·  Enter confirm  ·  or click', FIELD.width / 2, py + 648);
  }

  function draw(state, screen, best, ui) {
    const uiInfo = ui || {};
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    ctx.clearRect(-ox / scale, -oy / scale, FIELD.width + (2 * ox) / scale, FIELD.height + (2 * oy) / scale);
    // Backdrop for the strip a shake leaves uncovered at one edge.
    ctx.fillStyle = PALETTE.standDark;
    ctx.fillRect(-ox / scale, -oy / scale, FIELD.width + (2 * ox) / scale, FIELD.height + (2 * oy) / scale);
    // Screen shake, play field only: amplitude decays linearly over shakeLen
    // frames, swinging direction every two frames, whole pixels only.
    ctx.save();
    if (shakeFrame < shakeLen && shakeAmp > 0) {
      const a = Math.max(1, Math.round(shakeAmp * (1 - shakeFrame / shakeLen)));
      const sx = a * (shakeFrame % 4 < 2 ? 1 : -1);
      const sy = a >= 2 ? ((shakeFrame % 2 === 0 ? 1 : -1) * Math.max(1, a >> 1)) : 0;
      ctx.translate(sx, sy);
      shakeFrame += 1;
    } else { shakeAmp = 0; shakeFrame = 0; shakeLen = 0; }
    drawStands(state.time, state.phase === 'goal' ? 1 : 0, state.venue);
    drawPitch(state.venue);
    if (state.venue && state.venue.rain) drawRain(state.time, false);
    drawMotes(state.time, false);
    drawGoals(state);
    // Players sorted so the lower ones draw last (a hint of depth).
    const players = state.players.slice().sort((a, b) => a.y - b.y);
    for (const p of players) drawPlayer(state, p, screen === SCREEN_PLAY && state.players[state.controlled] === p);
    drawTrail(state.trail);
    drawBall(state.ball);
    if (state.phase === 'setpiece') drawSetpieceAim(state);
    drawParticles(state.particles);
    if (state.venue && state.venue.rain) drawRain(state.time, true);
    drawMotes(state.time, true);
    drawBarks(state);
    // Charge bar over the controlled player while a shot is being held.
    if (screen === SCREEN_PLAY && uiInfo.charge > 0) {
      const cp = state.players[state.controlled];
      if (cp) {
        const bw = 64; const bh = 7;
        const bx = cp.x - bw / 2; const by = cp.y - PLAYER.radius - 46;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = uiInfo.charge > 0.85 ? '#ff5a3c' : uiInfo.charge > 0.5 ? '#ffd166' : '#7ec850';
        ctx.fillRect(bx, by, bw * Math.min(1, uiInfo.charge), bh);
      }
    }
    ctx.restore();
    // Goal flash (game-dna E-05 finisher wash): 2 frames, 0.7 then 0.35,
    // over the field only — the scoreboard and banners below never flash.
    if (flashFrames > 0) {
      ctx.fillStyle = `rgba(255, 214, 130, ${flashFrames === 2 ? 0.7 : 0.35})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      flashFrames -= 1;
    }

    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(8, 20, 13, 0.62)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      // Low sun above the title: the name of the game, made visible.
      const sun = ctx.createRadialGradient(FIELD.width / 2, 108, 6, FIELD.width / 2, 108, 210);
      sun.addColorStop(0, 'rgba(255, 170, 70, 0.9)');
      sun.addColorStop(0.4, 'rgba(255, 122, 61, 0.32)');
      sun.addColorStop(1, 'rgba(255, 122, 61, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      ctx.arc(FIELD.width / 2, 108, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 74px ${FONT}`;
      ctx.fillText('SUNSET STRIKERS', FIELD.width / 2, 218);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `600 24px ${FONT}`;
      ctx.fillText(`Sunset Cup ${state.cup ? state.cup.label : 'Quarter-final'}  ·  5-a-side  ·  2-minute match`, FIELD.width / 2, 272);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `18px ${FONT}`;
      ctx.fillText('WASD / arrows — move     Space — shoot     X — pass     V — through ball', FIELD.width / 2, 330);
      ctx.fillText('Q — switch player     C — tackle     Shift — sprint     P — pause     M — mute', FIELD.width / 2, 358);
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(`Difficulty: ${DIFFICULTY[uiInfo.difficulty || 'normal'].label}  —  press 1 Amateur · 2 Pro · 3 Legend`, FIELD.width / 2, 392);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText('Press Enter or click to pick your team', FIELD.width / 2, 420);
      if (best) {
        ctx.fillStyle = PALETTE.muted;
        ctx.font = `16px ${FONT}`;
        ctx.fillText(`Best home win: ${best}`, FIELD.width / 2, 462);
      }
      return;
    }

    if (screen === SCREEN_SELECT) {
      drawSelect(state, uiInfo.select);
      return;
    }

    if (screen !== SCREEN_OVER) drawScoreboard(state);

    if (screen === SCREEN_PLAY) {
      drawMatchStats(state);
      drawTicker(state);
    }

    // Set-piece banner: the restart's name and the taker's team, dimming the
    // field so the aim arrow reads.
    if (state.phase === 'setpiece' && state.setpiece && screen === SCREEN_PLAY) {
      const sp = state.setpiece;
      const team = teamOf(state, sp.team);
      ctx.fillStyle = 'rgba(8, 20, 13, 0.35)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 64px ${FONT}`;
      ctx.fillText(sp.label, FIELD.width / 2, FIELD.height / 2 - 40);
      ctx.fillStyle = team.colour;
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillText(`${team.name} — ${state.players[sp.taker] ? state.players[sp.taker].name : ''} to take it · aim with WASD, X to pass, Space to shoot`, FIELD.width / 2, FIELD.height / 2 + 14);
    }

    // Replay label: the goal just scored is playing back from the position
    // buffer. The chip sits below the scoreboard, clear of the stats panels.
    if (state.phase === 'replay' && screen === SCREEN_PLAY) {
      ctx.fillStyle = PALETTE.panel;
      roundRect(FIELD.width / 2 - 75, 118, 150, 34, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.stroke();
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⏪ REPLAY', FIELD.width / 2, 135);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `14px ${FONT}`;
      ctx.fillText('press any key to skip', FIELD.width / 2, 168);
    }

    if (state.phase === 'goal' && screen === SCREEN_PLAY) {
      const scorerTeam = teamOf(state, state.scorer || 'home');
      const scorerPlayer = state.players[state.scorerPlayer];
      // Big-banner polish (game-dna big-banner): the GOAL! text slides in from
      // the left over a translucent full-width band, holds, then wipes out as
      // the celebration ends. Progress 0 at the goal, 1 at the resume.
      const progress = 1 - state.goalTimer / CELEBRATION_SECONDS;
      const enter = Math.min(1, progress / 0.1);
      const exit = Math.min(1, (1 - progress) / 0.1);
      const alpha = Math.min(enter, exit);
      const slideX = (1 - enter) * -520;
      ctx.fillStyle = 'rgba(8, 20, 13, 0.28)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      // Deterministic confetti + light rays: the celebration payoff, timed
      // from goal progress so staged frames stay reproducible.
      const confetti = ['#ffd166', '#ff6b35', '#37b6a8', '#f4f6f8', scorerTeam.colour];
      for (let i = 0; i < 150; i += 1) {
        const h1 = Math.sin(i * 127.1) * 43758.5453;
        const h2 = Math.sin(i * 311.7) * 12543.123;
        const fx = (h1 - Math.floor(h1)) * FIELD.width;
        const fy = ((h2 - Math.floor(h2)) * FIELD.height + progress * (260 + (i % 7) * 35)) % FIELD.height;
        ctx.save();
        ctx.translate(fx + Math.sin(progress * 9 + i) * 14, fy);
        ctx.rotate(progress * 7 + i);
        ctx.globalAlpha = alpha * (0.45 + (i % 5) * 0.11);
        ctx.fillStyle = confetti[i % confetti.length];
        ctx.fillRect(-4, -2, 8, 4);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(FIELD.width / 2, FIELD.height / 2 - 28);
      ctx.globalAlpha = alpha * 0.16;
      ctx.fillStyle = '#ffe9a8';
      for (let i = 0; i < 12; i += 1) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(620, -34); ctx.lineTo(620, 34); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      const band = ctx.createLinearGradient(0, 0, FIELD.width, 0);
      band.addColorStop(0, 'rgba(8,20,13,0)');
      band.addColorStop(0.22, 'rgba(8,20,13,0.78)');
      band.addColorStop(0.5, 'rgba(8,20,13,0.88)');
      band.addColorStop(0.78, 'rgba(8,20,13,0.78)');
      band.addColorStop(1, 'rgba(8,20,13,0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = band;
      ctx.fillRect(0, FIELD.height / 2 - 88, FIELD.width, 176);
      ctx.fillStyle = scorerTeam.colour;
      ctx.fillRect(FIELD.width / 2 - 260, FIELD.height / 2 - 88, 520, 5);
      ctx.fillRect(FIELD.width / 2 - 260, FIELD.height / 2 + 83, 520, 5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold ${Math.round(84 * (0.82 + enter * 0.18))}px ${FONT}`;
      ctx.fillText('GOAL!', FIELD.width / 2 + slideX, FIELD.height / 2 - 30);
      ctx.fillStyle = scorerTeam.colour;
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(`${scorerPlayer ? `${scorerPlayer.name} · ` : ''}${scorerTeam.name}  ${state.score.home} – ${state.score.away}`, FIELD.width / 2 + slideX, FIELD.height / 2 + 36);
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.globalAlpha = 1;
    }

    if (screen === SCREEN_PAUSED) {
      centrePanel('PAUSED', ['WASD / arrows — move', 'Space — shoot · X — pass · V — through ball', 'Q — switch player · C — tackle · Shift — sprint', 'Press P or Enter to resume'], null);
    } else if (screen === SCREEN_OVER) {
      drawFullTime(state, best, uiInfo.cupResult);
    } else if (screen === SCREEN_PLAY) {
      // The hint line steps aside while the ticker is up — the two share the
      // foot of the screen and must never print over each other.
      const tickAge = state.commentary && state.commentary.text ? state.time - state.commentary.born : Infinity;
      if (tickAge < 0 || tickAge > COMMENTARY.hold) {
        ctx.fillStyle = 'rgba(244,246,248,0.55)';
        ctx.font = `13px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(`You are ${teamOf(state, 'home').name} — the ringed player. V through ball · Q switch · C tackle · Space shoot.`, 16, FIELD.height - 12);
      }
    }

    // Milestone toasts, last, after the HUD — never on the title screen,
    // where attract-mode goals would announce to nobody.
    if (screen !== SCREEN_TITLE) drawToasts(state);
  }

  return {
    draw,
    toLogical,
    /** Which team-select region (if any) a logical point lands on. */
    hitSelect(x, y) {
      for (const r of selectRegions) {
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { kind: r.kind, index: r.index };
      }
      return null;
    },
    /** Trauma-based shake: the biggest recent hit wins, then it decays. */
    shake(mag) {
      if (mag > shakeAmp) {
        shakeAmp = mag;
        shakeLen = mag >= 10 ? 18 : 10;
        shakeFrame = 0;
      }
    },
    /** Full goal flash; two frames, 0.7 then 0.35. */
    flash() { flashFrames = 2; },
  };
}
