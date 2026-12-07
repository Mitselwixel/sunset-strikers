// The game's rules and state, with no drawing and no browser in it: two 5-a-side
// teams, a ball with real physics, goal detection, a match clock and kickoffs.
// step() advances one fixed step and returns what happened as bit flags, so the caller
// can react (sound, banner) without the world knowing about screens or sound.
// Nothing here allocates after createWorld returns.

import { BALL, CELEBRATION_SECONDS, FIELD, FORMATION, GOAL, MATCH_SECONDS, PITCH, PLAYER, STEP, TEAM } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_KICK = 4;
export const EVENT_SAVE = 8;
export const EVENT_WHISTLE = 16;

const MAX_PARTICLES = 240;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { const dx = bx - ax; const dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }

/** Where a formation slot sits on the pitch for the team attacking the given side. */
function slotPos(team, slot, out) {
  const fx = team === 'home' ? slot.x : 1 - slot.x;
  out.x = PITCH.x + fx * PITCH.width;
  out.y = PITCH.y + slot.y * PITCH.height;
  return out;
}

export function createWorld(random) {
  const state = {
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0 },
    score: { home: 0, away: 0 },
    clock: MATCH_SECONDS,
    phase: 'play', // play | goal | over
    goalTimer: 0,
    scorer: null, // 'home' | 'away' | null
    controlled: 3, // index into players[] of the human-controlled Ember player
    kickoffTeam: 'home',
    particles: [],
    time: 0,
    shots: { home: 0, away: 0 },
  };
  for (let t = 0; t < 2; t += 1) {
    const team = t === 0 ? 'home' : 'away';
    for (let i = 0; i < 5; i += 1) {
      state.players.push({
        team, role: FORMATION[i].role, num: i + 1,
        x: 0, y: 0, vx: 0, vy: 0, facing: team === 'home' ? 0 : Math.PI,
        kickCooldown: 0, decideIn: random() * 0.15, hasBall: false,
        homeX: 0, homeY: 0,
      });
    }
  }

  function placeTeams(kickoffTeam) {
    const tmp = { x: 0, y: 0 };
    for (const p of state.players) {
      slotPos(p.team, FORMATION[p.num - 1], tmp);
      p.x = tmp.x; p.y = tmp.y; p.vx = 0; p.vy = 0; p.hasBall = false; p.kickCooldown = 0;
      p.homeX = tmp.x; p.homeY = tmp.y;
      p.facing = p.team === 'home' ? 0 : Math.PI;
    }
    // Kickoff: the kicking team's nearest forward takes the ball at the centre spot.
    const b = state.ball;
    b.x = PITCH.x + PITCH.width / 2; b.y = PITCH.y + PITCH.height / 2;
    b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0;
    const kicker = state.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
    kicker.x = b.x - (kickoffTeam === 'home' ? 24 : -24);
    kicker.y = b.y;
    kicker.hasBall = true;
  }

  function reset() {
    state.score.home = 0; state.score.away = 0;
    state.clock = MATCH_SECONDS;
    state.phase = 'play';
    state.goalTimer = 0; state.scorer = null;
    state.kickoffTeam = 'home';
    state.particles.length = 0;
    state.time = 0;
    state.shots.home = 0; state.shots.away = 0;
    placeTeams('home');
    selectControlled();
  }

  function goalCentreY() { return PITCH.y + PITCH.height / 2; }
  function attackX(team) { return team === 'home' ? PITCH.x + PITCH.width : PITCH.x; }

  function nearestPlayer(team, x, y, excludeGK) {
    let best = null; let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== team) continue;
      if (excludeGK && p.role === 'GK') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function selectControlled() {
    const b = state.ball;
    const p = nearestPlayer('home', b.x, b.y, true);
    if (p) state.controlled = state.players.indexOf(p);
  }

  function carrier() {
    for (const p of state.players) if (p.hasBall) return p;
    return null;
  }

  function spawnConfetti(x, y, colour) {
    for (let i = 0; i < 90 && state.particles.length < MAX_PARTICLES; i += 1) {
      const a = random() * Math.PI * 2;
      const sp = 120 + random() * 320;
      state.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 140,
        life: 1.1 + random() * 0.7, max: 1.8,
        colour: i % 3 === 0 ? colour : (i % 3 === 1 ? '#ffd166' : '#f4f6f8'),
        size: 3 + random() * 4,
      });
    }
  }

  function spawnPuff(x, y) {
    for (let i = 0; i < 6 && state.particles.length < MAX_PARTICLES; i += 1) {
      const a = random() * Math.PI * 2;
      state.particles.push({
        x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 - 20,
        life: 0.35, max: 0.35, colour: '#cfe8c0', size: 2 + random() * 3,
      });
    }
  }

  function kickBall(p, dirX, dirY, power, lift) {
    const b = state.ball;
    const len = Math.hypot(dirX, dirY) || 1;
    b.vx = (dirX / len) * power;
    b.vy = (dirY / len) * power;
    b.vz = lift;
    p.hasBall = false;
    p.kickCooldown = 0.35;
    p.facing = Math.atan2(dirY, dirX);
    spawnPuff(b.x, b.y);
    return EVENT_KICK;
  }

  /** The carrier's best pass: the teammate most open in the given direction. */
  function passBall(p, dirX, dirY) {
    let best = null; let bestScore = -Infinity;
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len; const ny = dirY / len;
    for (const mate of state.players) {
      if (mate.team !== p.team || mate === p) continue;
      const dx = mate.x - p.x; const dy = mate.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 40 || d > 620) continue;
      const align = (dx * nx + dy * ny) / d;
      if (align < 0.1) continue;
      // Openness: further from the nearest opponent scores better.
      let nearestOpp = Infinity;
      for (const opp of state.players) {
        if (opp.team === p.team) continue;
        nearestOpp = Math.min(nearestOpp, dist(mate.x, mate.y, opp.x, opp.y));
      }
      const score = align * 2 + Math.min(nearestOpp, 200) / 200 + (mate.x > p.x === (p.team === 'home') ? 0.3 : 0);
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (!best) return 0;
    // Lead the pass slightly along the receiver's motion.
    const leadX = best.x + best.vx * 0.25;
    const leadY = best.y + best.vy * 0.25;
    return kickBall(p, leadX - p.x, leadY - p.y, PLAYER.passPower, 40);
  }

  /** Shoot at the opponent's goal, with a little vertical spread. */
  function shootBall(p, aimY) {
    const gx = attackX(p.team);
    const gy = aimY !== undefined ? aimY : goalCentreY() + (random() - 0.5) * (GOAL.mouth * 0.55);
    state.shots[p.team] += 1;
    return kickBall(p, gx - p.x, gy - p.y, PLAYER.shotPower, 130);
  }

  /** One AI brain tick for a player who is not human-controlled. */
  function aiThink(p, dt) {
    p.decideIn -= dt;
    if (p.decideIn > 0) return;
    p.decideIn = 0.12 + random() * 0.08;
    const b = state.ball;
    const c = carrier();
    const myGoalX = p.team === 'home' ? PITCH.x : PITCH.x + PITCH.width;
    const oppGoalX = attackX(p.team);
    const gy = goalCentreY();

    if (p.role === 'GK') {
      // Hold the line, track the ball; rush out and clear when it gets close.
      const dBall = dist(p.x, p.y, b.x, b.y);
      if (dBall < 150 && Math.abs(b.y - gy) < GOAL.mouth) {
        p.tx = b.x; p.ty = b.y; p.wantKick = 'clear';
      } else {
        p.tx = myGoalX + (p.team === 'home' ? 34 : -34);
        p.ty = clamp(b.y, gy - GOAL.mouth / 2 + 10, gy + GOAL.mouth / 2 - 10);
        p.wantKick = null;
      }
      return;
    }

    if (c && c.team === p.team) {
      if (c === p) {
        // I have the ball: drive at goal, shoot in range, pass when crowded.
        const dGoal = dist(p.x, p.y, oppGoalX, gy);
        let nearestOpp = Infinity;
        for (const opp of state.players) {
          if (opp.team !== p.team) nearestOpp = Math.min(nearestOpp, dist(p.x, p.y, opp.x, opp.y));
        }
        if (dGoal < 300 && random() < 0.75) { p.wantKick = 'shoot'; p.tx = oppGoalX; p.ty = gy; }
        else if (nearestOpp < 70 && random() < 0.7) { p.wantKick = 'pass'; p.tx = oppGoalX; p.ty = gy; }
        else { p.wantKick = null; p.tx = oppGoalX; p.ty = gy + (random() - 0.5) * 160; }
      } else {
        // Support: push up into space ahead of the carrier.
        const ahead = p.team === 'home' ? 1 : -1;
        p.tx = clamp(c.x + ahead * 190, PITCH.x + 40, PITCH.x + PITCH.width - 40);
        p.ty = clamp(c.y + (p.homeY - (PITCH.y + PITCH.height / 2)) * 0.55, PITCH.y + 30, PITCH.y + PITCH.height - 30);
        p.wantKick = null;
      }
      return;
    }

    // Defending: the two nearest chase the ball, the rest hold a shifted formation.
    const dBall = dist(p.x, p.y, b.x, b.y);
    const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK');
    const sorted = mates.slice().sort((a, b2) => dist(a.x, a.y, b.x, b.y) - dist(b2.x, b2.y, b.x, b.y));
    const chasing = sorted.indexOf(p) < 2;
    if (chasing) {
      p.chase = true;
      p.tx = b.x + b.vx * 0.18; p.ty = b.y + b.vy * 0.18;
      p.wantKick = dBall < 90 ? 'tackle' : null;
    } else {
      p.chase = false;
      const shift = (b.x - (PITCH.x + PITCH.width / 2)) * 0.25;
      p.tx = clamp(p.homeX + shift, PITCH.x + 30, PITCH.x + PITCH.width - 30);
      p.ty = clamp(p.homeY + (b.y - (PITCH.y + PITCH.height / 2)) * 0.2, PITCH.y + 30, PITCH.y + PITCH.height - 30);
      p.wantKick = null;
    }
  }

  /** Steer a player toward (tx, ty) at up to `speed`, with acceleration. */
  function steer(p, tx, ty, speed, dt) {
    const dx = tx - p.x; const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
    const wantX = (dx / d) * speed; const wantY = (dy / d) * speed;
    p.vx += clamp(wantX - p.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.vy += clamp(wantY - p.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.facing = Math.atan2(p.vy, p.vx);
  }

  function stepPlayer(p, dt, input) {
    const b = state.ball;
    if (p.kickCooldown > 0) p.kickCooldown -= dt;
    const controlled = state.players[state.controlled] === p && input;
    if (controlled) {
      const mx = input.mx; const my = input.my;
      // Dribbling slows a player down: a carrier can be caught from behind.
      const carry = p.hasBall ? 0.82 : 1;
      const speed = (input.sprint ? PLAYER.sprint : PLAYER.speed) * carry;
      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        p.vx += clamp((mx / len) * speed - p.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
        p.vy += clamp((my / len) * speed - p.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
        p.facing = Math.atan2(my, mx);
      } else { p.vx *= 0.82; p.vy *= 0.82; }
      if (p.hasBall && p.kickCooldown <= 0) {
        if (input.shoot) {
          const gx = attackX(p.team);
          let aimY = goalCentreY();
          if (input.aimX !== undefined) {
            // Aim at the pointer when it is past the carrier toward goal.
            const t = (gx - p.x) / (input.aimX - p.x || 1);
            if (t > 0) aimY = clamp(p.y + (input.aimY - p.y) * t, goalCentreY() - GOAL.mouth / 2 + 12, goalCentreY() + GOAL.mouth / 2 - 12);
          } else if (my !== 0) aimY = clamp(goalCentreY() + my * 55, goalCentreY() - GOAL.mouth / 2 + 12, goalCentreY() + GOAL.mouth / 2 - 12);
          return shootBall(p, aimY);
        }
        if (input.pass) {
          const dx = input.aimX !== undefined ? input.aimX - p.x : (p.team === 'home' ? 1 : -1);
          const dy = input.aimX !== undefined ? input.aimY - p.y : (input.my || 0);
          return passBall(p, dx, dy);
        }
      }
      return 0;
    }

    aiThink(p, dt);
    if (p.wantKick === 'shoot' && p.hasBall && p.kickCooldown <= 0) return shootBall(p);
    if (p.wantKick === 'pass' && p.hasBall && p.kickCooldown <= 0) return passBall(p, attackX(p.team) - p.x, goalCentreY() - p.y);
    if (p.wantKick === 'clear' && p.hasBall && p.kickCooldown <= 0) {
      return kickBall(p, attackX(p.team) - p.x, (goalCentreY() - p.y) + (random() - 0.5) * 200, PLAYER.shotPower * 0.8, 120);
    }
    if (p.wantKick === 'tackle' && p.hasBall && p.kickCooldown <= 0) {
      // A defender who wins it clears it upfield at once.
      return kickBall(p, attackX(p.team) - p.x, (random() - 0.5) * 300, PLAYER.passPower, 60);
    }
    const carry = p.hasBall ? 0.82 : 1;
    const chaseBoost = p.chase ? 1.08 : 1;
    const speed = p.role === 'GK' ? PLAYER.speed : PLAYER.speed * 0.94 * carry * chaseBoost;
    steer(p, p.tx ?? p.homeX, p.ty ?? p.homeY, speed, dt);
    return 0;
  }

  function stepBall(dt) {
    const b = state.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const damp = Math.exp(-BALL.friction * dt);
    b.vx *= damp; b.vy *= damp;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > BALL.maxSpeed) { b.vx *= BALL.maxSpeed / sp; b.vy *= BALL.maxSpeed / sp; }
    if (b.z > 0 || b.vz !== 0) {
      b.vz -= 1400 * dt; b.z += b.vz * dt;
      if (b.z <= 0) { b.z = 0; if (Math.abs(b.vz) > 120) b.vz = -b.vz * 0.35; else b.vz = 0; }
    }
    const gy = goalCentreY();
    const top = PITCH.y + BALL.radius; const bottom = PITCH.y + PITCH.height - BALL.radius;
    if (b.y < top) { b.y = top; b.vy = Math.abs(b.vy) * 0.6; }
    if (b.y > bottom) { b.y = bottom; b.vy = -Math.abs(b.vy) * 0.6; }
    // Goal posts: small circles at each mouth corner.
    const posts = [
      { x: PITCH.x, y: gy - GOAL.mouth / 2 }, { x: PITCH.x, y: gy + GOAL.mouth / 2 },
      { x: PITCH.x + PITCH.width, y: gy - GOAL.mouth / 2 }, { x: PITCH.x + PITCH.width, y: gy + GOAL.mouth / 2 },
    ];
    for (const post of posts) {
      const d = dist(b.x, b.y, post.x, post.y);
      if (d < BALL.radius + GOAL.post && d > 0.01) {
        const nx = (b.x - post.x) / d; const ny = (b.y - post.y) / d;
        b.x = post.x + nx * (BALL.radius + GOAL.post);
        b.y = post.y + ny * (BALL.radius + GOAL.post);
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; b.vx *= 0.7; b.vy *= 0.7; }
      }
    }
    const inMouth = b.y > gy - GOAL.mouth / 2 + 2 && b.y < gy + GOAL.mouth / 2 - 2;
    if (b.x < PITCH.x - BALL.radius) {
      if (inMouth && b.z < 26) return 'away'; // ball in the left (home) goal: away scores
      b.x = PITCH.x - BALL.radius; b.vx = Math.abs(b.vx) * 0.6;
    }
    if (b.x > PITCH.x + PITCH.width + BALL.radius) {
      if (inMouth && b.z < 26) return 'home';
      b.x = PITCH.x + PITCH.width + BALL.radius; b.vx = -Math.abs(b.vx) * 0.6;
    }
    return null;
  }

  function step(dt, input) {
    let events = 0;
    state.time += dt;
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      updateParticles(dt);
      if (state.goalTimer <= 0) {
        state.kickoffTeam = state.scorer === 'home' ? 'away' : 'home';
        placeTeams(state.kickoffTeam);
        state.phase = 'play';
        state.scorer = null;
        selectControlled();
      }
      return events;
    }
    if (state.phase === 'over') { updateParticles(dt); return events; }

    // Ball-carrier tracking: a slow ball touching a player is trapped and dribbled.
    const b = state.ball;
    const c = carrier();
    if (c) {
      const fx = Math.cos(c.facing); const fy = Math.sin(c.facing);
      b.x = c.x + fx * (PLAYER.radius + PLAYER.dribbleGap);
      b.y = c.y + fy * (PLAYER.radius + PLAYER.dribbleGap);
      b.vx = c.vx; b.vy = c.vy;
      b.z = 0; b.vz = 0;
    } else {
      for (const p of state.players) {
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < PLAYER.radius + BALL.radius + 2) {
          const sp = Math.hypot(b.vx, b.vy);
          if (sp < BALL.trapSpeed || p.role === 'GK') {
            p.hasBall = true;
            if (p.team === 'home' && p.role !== 'GK') selectControlled();
            break;
          }
          // A fast ball deflects off the player instead of being trapped.
          const nx = (b.x - p.x) / (d || 1); const ny = (b.y - p.y) / (d || 1);
          b.x = p.x + nx * (PLAYER.radius + BALL.radius + 2);
          b.y = p.y + ny * (PLAYER.radius + BALL.radius + 2);
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 1.6 * dot * nx; b.vy -= 1.6 * dot * ny; }
          if (p.role === 'GK') events |= EVENT_SAVE;
        }
      }
    }

    for (const p of state.players) {
      events |= stepPlayer(p, dt, input);
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.x = clamp(p.x, PITCH.x - GOAL.depth - 10, PITCH.x + PITCH.width + GOAL.depth + 10);
      p.y = clamp(p.y, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
      // Keep players out of the goal nets' side walls, inside the mouth only.
      const gy = goalCentreY();
      if (p.x < PITCH.x && (p.y < gy - GOAL.mouth / 2 || p.y > gy + GOAL.mouth / 2)) p.x = PITCH.x;
      if (p.x > PITCH.x + PITCH.width && (p.y < gy - GOAL.mouth / 2 || p.y > gy + GOAL.mouth / 2)) p.x = PITCH.x + PITCH.width;
    }

    // Separate overlapping players so the pack does not stack into one dot.
    for (let i = 0; i < state.players.length; i += 1) {
      for (let j = i + 1; j < state.players.length; j += 1) {
        const a = state.players[i]; const c2 = state.players[j];
        const d = dist(a.x, a.y, c2.x, c2.y);
        const min = PLAYER.radius * 2 - 2;
        if (d < min && d > 0.01) {
          const push = (min - d) / 2;
          const nx = (c2.x - a.x) / d; const ny = (c2.y - a.y) / d;
          a.x -= nx * push; a.y -= ny * push;
          c2.x += nx * push; c2.y += ny * push;
        }
      }
    }

    const goalTeam = stepBall(dt);
    if (goalTeam) {
      state.score[goalTeam] += 1;
      state.scorer = goalTeam;
      state.phase = 'goal';
      state.goalTimer = CELEBRATION_SECONDS;
      const gx = goalTeam === 'home' ? PITCH.x + PITCH.width : PITCH.x;
      spawnConfetti(gx, goalCentreY(), TEAM[goalTeam].colour);
      events |= EVENT_GOAL;
      return events;
    }

    updateParticles(dt);
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = 'over';
      events |= EVENT_OVER | EVENT_WHISTLE;
    }
    return events;
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const pt = state.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { state.particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.vx *= 0.98;
    }
  }

  /** Attract mode for the title screen: both teams play themselves, clock held. */
  function attract(dt) {
    const saved = state.clock;
    const events = step(dt, null);
    state.clock = saved;
    if (state.phase === 'over') reset();
    return events;
  }

  reset();
  return { state, reset, step, attract, selectControlled, carrier, placeTeams };
}
