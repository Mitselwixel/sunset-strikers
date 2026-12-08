// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the stands
// colour. Flat shapes and canvas text for the HUD and the panels. The crowd dots are
// placed once at boot from a seeded shuffle, so they never flicker between frames.

import { BALL, CELEBRATION_SECONDS, DIFFICULTY, FIELD, FONT, GOAL, MATCH_SECONDS, MOTES, PALETTE, PITCH, PLAYER, TEAM, TOAST, TRAIL } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1; let ox = 0; let oy = 0; let dpr = 1;
  // Game feel (game-dna E-05 hit-stop-shake-flash): trauma-based screen shake
  // and a goal flash, both decaying every frame they are drawn. The shake is
  // a linear decay over a fixed frame count with a swinging direction and
  // whole-pixel offsets; the HUD is drawn after the shake, never shaken.
  let shakeAmp = 0;
  let shakeFrame = 0;
  let shakeLen = 0;
  let flashFrames = 0;

  // The crowd: dots in the stands ring around the pitch, each with a fixed seat and a
  // shirt colour, plus a phase so the wave rolls through them over time.
  const crowd = [];
  {
    const rnd = createRandom(20261207);
    const colours = ['#e8e4d8', '#d94f3d', '#3d7dd9', '#f2c94c', '#7ec850', '#e88bb0', '#8a6fd6'];
    for (let i = 0; i < 700; i += 1) {
      const side = Math.floor(rnd() * 4);
      let x; let y;
      if (side === 0) { x = 8 + rnd() * (FIELD.width - 16); y = 8 + rnd() * (PITCH.y - 20); }
      else if (side === 1) { x = 8 + rnd() * (FIELD.width - 16); y = PITCH.y + PITCH.height + 12 + rnd() * (FIELD.height - PITCH.y - PITCH.height - 20); }
      else if (side === 2) { x = 8 + rnd() * (PITCH.x - 22); y = PITCH.y + rnd() * PITCH.height; }
      else { x = PITCH.x + PITCH.width + 14 + rnd() * (FIELD.width - PITCH.x - PITCH.width - 22); y = PITCH.y + rnd() * PITCH.height; }
      crowd.push({ x, y, c: colours[Math.floor(rnd() * colours.length)], ph: rnd() * Math.PI * 2 });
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

  function drawStands(time, excite) {
    // Sunset sky over the stands: purple dusk melting into a warm orange
    // horizon behind the far stand, then the dark green bowl. The name of the
    // game is Sunset Strikers, so the sky has to say sunset.
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.13, PALETTE.skyHorizon);
    sky.addColorStop(0.22, PALETTE.stands);
    sky.addColorStop(1, PALETTE.standDark);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Floodlight masts above the far stand, with a warm glow spilling down.
    for (const gx of [150, FIELD.width - 150]) {
      const glow = ctx.createRadialGradient(gx, 26, 4, gx, 26, 200);
      glow.addColorStop(0, 'rgba(255, 224, 150, 0.5)');
      glow.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(gx - 200, 0, 400, 230);
      ctx.fillStyle = '#0b1a11';
      ctx.fillRect(gx - 2.5, 12, 5, 54);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(gx - 26, 6, 52, 7);
    }
    // Walkway bands so the bowl reads as a stadium, not a flat border.
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, PITCH.y - 52, FIELD.width, 6);
    ctx.fillRect(0, PITCH.y + PITCH.height + 46, FIELD.width, 6);
    // Crowd reaction (game-dna): the dots bounce gently all match, and erupt
    // — higher, faster — while a goal is celebrated (excite 0..1).
    for (const fan of crowd) {
      const jump = Math.max(0, Math.sin(time * (2.2 + excite * 3.5) + fan.ph)) * (2.5 + excite * 7);
      ctx.fillStyle = fan.c;
      ctx.fillRect(fan.x, fan.y - jump, 5, 5);
    }
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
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
    // Penalty boxes and six-yard boxes, both ends.
    for (const left of [true, false]) {
      const x0 = left ? PITCH.x : PITCH.x + PITCH.width;
      const dir = left ? 1 : -1;
      ctx.strokeRect(left ? x0 : x0 - 150, PITCH.y + PITCH.height / 2 - 130, 150, 260);
      ctx.strokeRect(left ? x0 : x0 - 62, PITCH.y + PITCH.height / 2 - 78, 62, 156);
      // Penalty spot.
      ctx.beginPath();
      ctx.arc(x0 + dir * 104, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      // Corner arcs.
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
      // Net wobble (game-dna verlet-cloth, light version): the scored-in net
      // ripples from its posts, decaying with netAmp; the other net stays still.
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

  function drawPlayer(p, controlled) {
    const team = TEAM[p.team];
    // Shadow.
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + PLAYER.radius * 0.75, PLAYER.radius * 0.9, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Kick crouch (game-dna squash-stretch anticipation): the kicker squashes
    // about his feet for the first frames after a kick.
    ctx.save();
    if (p.kickCooldown > 0.25) {
      ctx.translate(p.x, p.y + PLAYER.radius);
      ctx.scale(1.1, 0.9);
      ctx.translate(-p.x, -(p.y + PLAYER.radius));
    }
    if (controlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      // Marker above the controlled player.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x - 7, p.y - PLAYER.radius - 12);
      ctx.lineTo(p.x + 7, p.y - PLAYER.radius - 12);
      ctx.lineTo(p.x, p.y - PLAYER.radius - 4);
      ctx.closePath();
      ctx.fill();
    }
    // Shirt.
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.role === 'GK' ? '#ffd166' : team.dark;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(p.facing) * (PLAYER.radius + 3), p.y + Math.sin(p.facing) * (PLAYER.radius + 3));
    ctx.stroke();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 0.5);
    ctx.restore();
  }

  // Sunset dust motes (game-dna weather-particles, dust kind): warm specks
  // drifting with the evening wind, in two depths. Their place is a pure
  // function of the world clock, so a staged frame is always the same frame.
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
    // The scoreboard stays clear of drifting dust (weather-particles uiMode).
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

  function drawTrail(trail) {
    // Ribbon trail (game-dna ribbon-trails): a tapered curve through the
    // ball's recent positions — a soft glow under a bright core, fading with
    // age. Drawing only; the ball's path never changes.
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
    // Squash-and-stretch (game-dna): the ball stretches along its flight and
    // squashes flat on a bounce — area kept (sx*sy = 1), the shadow never moves.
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
    // Halo so the ball reads against the green at a glance.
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
    ctx.beginPath();
    ctx.arc(-2.5, -1.5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBarks(state) {
    // Bark bubbles (game-dna bark-bubbles): a short line over the speaker,
    // popping in, following them, fading after its reading time. White card,
    // dark text, tail pointing at the speaker's head.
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
      const top = p.y - PLAYER.radius - 14;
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
      // Tail down toward the speaker.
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
    // Milestone toasts (game-dna toasts): cards slide in from the right edge
    // under the scoreboard, stack, and leave on a timer line. One per event.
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
      // Timer line: drains as the card's hold runs out.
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
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillStyle = TEAM.home.colour;
    ctx.textAlign = 'right';
    ctx.fillText(TEAM.home.short, x + 150, y + h / 2 + 1);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.fillText(`${state.score.home}  –  ${state.score.away}`, x + w / 2, y + h / 2 + 1);
    ctx.fillStyle = TEAM.away.colour;
    ctx.textAlign = 'left';
    ctx.fillText(TEAM.away.short, x + w - 150, y + h / 2 + 1);
    // Clock in its own pill under the board, so it reads at a glance.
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
    drawStands(state.time, state.phase === 'goal' ? 1 : 0);
    drawPitch();
    drawMotes(state.time, false);
    drawGoals(state);
    // Players sorted so the lower ones draw last (a hint of depth).
    const players = state.players.slice().sort((a, b) => a.y - b.y);
    for (const p of players) drawPlayer(p, screen === SCREEN_PLAY && state.players[state.controlled] === p);
    drawTrail(state.trail);
    drawBall(state.ball);
    drawParticles(state.particles);
    drawMotes(state.time, true);
    drawBarks(state);
    // Charge bar over the controlled player while a shot is being held.
    if (screen === SCREEN_PLAY && uiInfo.charge > 0) {
      const cp = state.players[state.controlled];
      if (cp) {
        const bw = 64; const bh = 7;
        const bx = cp.x - bw / 2; const by = cp.y - PLAYER.radius - 26;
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
      ctx.fillText('Ember FC  vs  Azure Rovers  ·  5-a-side  ·  2-minute match', FIELD.width / 2, 272);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `18px ${FONT}`;
      ctx.fillText('WASD / arrows — move     Space — shoot     X — pass     C — tackle     Shift — sprint', FIELD.width / 2, 330);
      ctx.fillText('Click — shoot towards the pointer     P — pause     M — mute', FIELD.width / 2, 358);
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(`Difficulty: ${DIFFICULTY[uiInfo.difficulty || 'normal'].label}  —  press 1 Amateur · 2 Pro · 3 Legend`, FIELD.width / 2, 392);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText('Press Enter or click to kick off', FIELD.width / 2, 420);
      if (best) {
        ctx.fillStyle = PALETTE.muted;
        ctx.font = `16px ${FONT}`;
        ctx.fillText(`Best home win: ${best}`, FIELD.width / 2, 462);
      }
      return;
    }

    drawScoreboard(state);

    if (state.phase === 'goal' && screen === SCREEN_PLAY) {
      const scorer = TEAM[state.scorer || 'home'];
      // Big-banner polish (game-dna big-banner): the GOAL! text slides in from
      // the left over a translucent full-width band, holds, then wipes out as
      // the celebration ends. Progress 0 at the goal, 1 at the resume.
      const progress = 1 - state.goalTimer / CELEBRATION_SECONDS;
      const enter = Math.min(1, progress / 0.1);
      const exit = Math.min(1, (1 - progress) / 0.1);
      const alpha = Math.min(enter, exit);
      const slideX = (1 - enter) * -520;
      ctx.fillStyle = 'rgba(8, 20, 13, 0.35)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = 'rgba(8, 20, 13, 0.6)';
      ctx.fillRect(0, FIELD.height / 2 - 84, FIELD.width, 168);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PALETTE.banner;
      ctx.font = `bold 84px ${FONT}`;
      ctx.fillText('GOAL!', FIELD.width / 2 + slideX, FIELD.height / 2 - 30);
      ctx.fillStyle = scorer.colour;
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(`${scorer.name}  ${state.score.home} – ${state.score.away}`, FIELD.width / 2 + slideX, FIELD.height / 2 + 36);
      ctx.globalAlpha = 1;
    }

    if (screen === SCREEN_PAUSED) {
      centrePanel('PAUSED', ['WASD / arrows — move', 'Space — shoot · X — pass · Shift — sprint', 'Press P or Enter to resume'], null);
    } else if (screen === SCREEN_OVER) {
      const home = state.score.home; const away = state.score.away;
      const result = home > away ? 'Ember FC win the derby!' : home < away ? 'Azure Rovers take it — run it back!' : 'All square — a derby draw!';
      centrePanel('FULL TIME', [`${TEAM.home.name}  ${home} – ${away}  ${TEAM.away.name}`, result, 'Press Enter to play again'], PALETTE.banner);
    } else if (screen === SCREEN_PLAY) {
      ctx.fillStyle = 'rgba(244,246,248,0.55)';
      ctx.font = `13px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('You are Ember FC — the ringed player. Press C to tackle, Space to shoot.', 16, FIELD.height - 12);
    }

    // Milestone toasts, last, after the HUD — never on the title screen,
    // where attract-mode goals would announce to nobody.
    if (screen !== SCREEN_TITLE) drawToasts(state);
  }

  return {
    draw,
    toLogical,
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
