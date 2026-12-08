// The game's rules and state, with no drawing and no browser in it: two 5-a-side
// teams, a ball with real physics, goal detection, a match clock and kickoffs.
// step() advances one fixed step and returns what happened as bit flags, so the caller
// can react (sound, banner) without the world knowing about screens or sound.
// Nothing here allocates after createWorld returns.

import { ALLY_SKILL, BALL, BARK, CELEBRATION_SECONDS, DIFFICULTY, FIELD, FORMATION, GOAL, MATCH_SECONDS, PITCH, PLAYER, SHOT, STEP, TACKLE, TEAM, TOAST, TRAIL } from './config.js';
import { createRandom } from './random.js';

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

export function createWorld(random, options) {
  const difficulty = (options && options.difficulty) || 'normal';
  const state = {
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, spin: 0, squash: 0 },
    /** Net wobble after a goal: which net ('left' | 'right') and its amplitude 0..1. */
    netSide: null,
    netAmp: 0,
    difficulty,
    /** Home always plays at ALLY_SKILL; the dial only moves the opposition. */
    skill: { home: ALLY_SKILL, away: DIFFICULTY[difficulty] || DIFFICULTY.normal },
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
    /** Ribbon trail (game-dna ribbon-trails): recent ball positions, oldest
     * first; drawn tapered and fading by the renderer. Cleared on kickoff. */
    trail: [],
    /** Milestone toasts (game-dna toasts): {title, sub, colour, born}. */
    toasts: [],
    /** Bark bubbles (game-dna bark-bubbles): {player, text, born, life}. */
    barks: [],
    /** Seconds until another "Mine!" call may fire. */
    barkCd: 0,
    /** A team that trailed at any point: taking the lead later is a comeback. */
    wasBehind: { home: false, away: false },
  };
  // Bark decisions run on their own seeded stream, never the match random:
  // a shout must never change a result (game-dna bark-bubbles rule).
  const barkRandom = createRandom(987654321);
  for (let t = 0; t < 2; t += 1) {
    const team = t === 0 ? 'home' : 'away';
    for (let i = 0; i < 5; i += 1) {
      state.players.push({
        team, role: FORMATION[i].role, num: i + 1,
        x: 0, y: 0, vx: 0, vy: 0, facing: team === 'home' ? 0 : Math.PI,
        kickCooldown: 0, decideIn: random() * 0.15, hasBall: false,
        tackleCd: 0, tackleIn: 0, lungeX: 1, lungeY: 0, stumble: 0, wantTackle: false,
        homeX: 0, homeY: 0,
      });
    }
  }

  function placeTeams(kickoffTeam) {
    const tmp = { x: 0, y: 0 };
    for (const p of state.players) {
      slotPos(p.team, FORMATION[p.num - 1], tmp);
      p.x = tmp.x; p.y = tmp.y; p.vx = 0; p.vy = 0; p.hasBall = false; p.kickCooldown = 0;
      p.tackleCd = 0; p.tackleIn = 0; p.stumble = 0;
      p.homeX = tmp.x; p.homeY = tmp.y;
      p.facing = p.team === 'home' ? 0 : Math.PI;
    }
    // Kickoff: the kicking team's nearest forward takes the ball at the centre spot.
    // A teleported ball leaves no trail across the pitch (ribbon-trails: clear).
    state.trail.length = 0;
    const b = state.ball;
    b.x = PITCH.x + PITCH.width / 2; b.y = PITCH.y + PITCH.height / 2;
    b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0; b.spin = 0;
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
    state.trail.length = 0;
    state.toasts.length = 0;
    state.barks.length = 0;
    state.barkCd = 0;
    state.wasBehind.home = false; state.wasBehind.away = false;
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

  /** Kick dust (game-dna hit-sparks, ground version): tan puffs that hug the
   * grass at the kicker's feet and drift back against the kick. */
  function spawnDust(x, y, dirX, dirY, power) {
    const n = 8 + Math.floor(power / 120);
    for (let i = 0; i < n && state.particles.length < MAX_PARTICLES; i += 1) {
      const back = Math.atan2(dirY, dirX) + Math.PI + (random() - 0.5) * 1.6;
      const sp = 20 + random() * 70;
      state.particles.push({
        x: x + (random() - 0.5) * 14, y: y + 8 + random() * 6,
        vx: Math.cos(back) * sp, vy: -8 - random() * 26,
        life: 0.4 + random() * 0.25, max: 0.65,
        colour: i % 2 === 0 ? '#d8c9a3' : '#c9b98a', size: 3 + random() * 4,
      });
    }
  }

  /** Impact sparks (game-dna hit-sparks): a short bright starburst along the
   * kick direction on the frame a hard kick lands. */
  function spawnSparks(x, y, dirX, dirY) {
    const base = Math.atan2(dirY, dirX);
    for (let i = 0; i < 8 && state.particles.length < MAX_PARTICLES; i += 1) {
      const a = base + (random() - 0.5) * 1.1;
      const sp = 240 + random() * 320;
      state.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.13 + random() * 0.07, max: 0.2,
        colour: i % 3 === 0 ? '#ffffff' : '#ffd166', size: 2 + random() * 1.5,
      });
    }
  }

  /** Milestone toast (game-dna toasts): one card per milestone, top-right,
   * sliding in and leaving on its own timer line. Never per frame. */
  function pushToast(title, sub, colour) {
    if (state.toasts.length >= 3) state.toasts.shift();
    state.toasts.push({ title, sub, colour, born: state.time });
  }

  /** Bark bubble (game-dna bark-bubbles): a short line over one player.
   * At most two at once; the oldest goes when a new one arrives. */
  function pushBark(playerIdx, text, life) {
    if (state.barks.length >= 2) state.barks.shift();
    state.barks.push({ player: playerIdx, text, born: state.time, life });
  }

  function kickBall(p, dirX, dirY, power, lift, spin, kind) {
    const b = state.ball;
    const len = Math.hypot(dirX, dirY) || 1;
    b.vx = (dirX / len) * power;
    b.vy = (dirY / len) * power;
    b.vz = lift;
    b.spin = spin || 0;
    p.hasBall = false;
    p.kickCooldown = 0.35;
    p.facing = Math.atan2(dirY, dirX);
    spawnPuff(b.x, b.y);
    // Squash-and-stretch (game-dna): a struck ball stretches along its flight.
    b.squash = -1;
    if (kind === 'shot') { spawnDust(p.x, p.y, dirX, dirY, power); spawnSparks(b.x, b.y, dirX, dirY); }
    else if (kind === 'pass') spawnDust(p.x, p.y, dirX, dirY, power);
    return EVENT_KICK;
  }

  /** Tackle duel (Touchline, smallest version): lunge at the carrier. A lunge
   * that reaches the ball knocks it loose and stumbles the carrier; a lunge
   * that misses leaves the tackler stumbling. */
  function tryTackle(p, dirX, dirY) {
    if (p.role === 'GK' || p.tackleCd > 0 || p.hasBall || p.tackleIn > 0) return;
    const len = Math.hypot(dirX, dirY) || 1;
    p.lungeX = dirX / len; p.lungeY = dirY / len;
    p.tackleIn = TACKLE.lungeTime;
    p.tackleCd = TACKLE.cooldown;
  }

  function checkSteal(p) {
    const c = carrier();
    if (!c || c.team === p.team) return 0;
    const b = state.ball;
    if (dist(p.x, p.y, b.x, b.y) >= PLAYER.radius + BALL.radius + TACKLE.range) return 0;
    // Reaching the ball is not winning it: timing decides (stealChance).
    // A mistimed lunge ends here, and the tackler stumbles for it.
    if (random() >= TACKLE.stealChance) { p.tackleIn = 0; p.stumble = TACKLE.stumbleTime; return 0; }
    c.hasBall = false;
    c.kickCooldown = 0.6;
    c.stumble = 0.5;
    const dx = b.x - p.x; const dy = b.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    b.vx = (dx / len) * TACKLE.stealPop;
    b.vy = (dy / len) * TACKLE.stealPop;
    b.vz = 60;
    p.tackleIn = 0;
    p.kickCooldown = 0.25;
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
    return kickBall(p, leadX - p.x, leadY - p.y, PLAYER.passPower, 40, 0, 'pass');
  }

  /**
   * Shoot at the opponent's goal. AI: aim at the far post from the keeper, with
   * a spread set by the team's aim skill and power that grows with distance
   * (Touchline's shootAt). Human: power comes from the charge (0..1) and the
   * aim offset off the centre bends the ball — spin for the Magnus curve.
   */
  function shootBall(p, aimY, charge) {
    const gx = attackX(p.team);
    const gy = goalCentreY();
    const skill = state.skill[p.team];
    state.shots[p.team] += 1;
    if (charge === undefined) {
      // AI shot: far post from the keeper, spread by skill, power by distance.
      const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK');
      const side = keeper && keeper.y > gy ? -1 : 1;
      const dGoal = dist(p.x, p.y, gx, gy);
      const spread = skill.aim * clamp(dGoal / 260, 0.5, 2.4);
      const aim = clamp(gy + side * (GOAL.mouth / 2 - 20) + (random() - 0.5) * 2 * spread,
        gy - GOAL.mouth / 2 + 8, gy + GOAL.mouth / 2 - 8);
      const power = clamp(SHOT.minPower + (SHOT.maxPower - SHOT.minPower) * (dGoal / 460), SHOT.minPower, SHOT.maxPower);
      const spin = clamp((aim - gy) / (GOAL.mouth / 2), -1, 1) * 0.6;
      return kickBall(p, gx - p.x, aim - p.y, power, 130, spin, 'shot');
    }
    const power = SHOT.minPower + (SHOT.maxPower - SHOT.minPower) * clamp(charge, 0, 1);
    const aim = aimY !== undefined ? aimY : gy;
    const spin = clamp((aim - gy) / (GOAL.mouth / 2), -1, 1) * 1.2;
    return kickBall(p, gx - p.x, aim - p.y, power, 130, spin, 'shot');
  }

  /** One AI brain tick for a player who is not human-controlled. */
  function aiThink(p, dt) {
    p.decideIn -= dt;
    if (p.decideIn > 0) return;
    const skill = state.skill[p.team];
    p.decideIn = skill.decide + random() * 0.08;
    const b = state.ball;
    const c = carrier();
    const myGoalX = p.team === 'home' ? PITCH.x : PITCH.x + PITCH.width;
    const oppGoalX = attackX(p.team);
    const gy = goalCentreY();

    if (p.role === 'GK') {
      // Predictive keeper: Predicted = Current + Velocity x Prediction Time,
      // the prediction time set by the team's difficulty (AI-Mini-Soccer). When
      // a struck ball is flying at the goal line, cut it off at the time it
      // arrives there instead (Touchline's time-to-line read).
      const skill = state.skill[p.team];
      const dBall = dist(p.x, p.y, b.x, b.y);
      if (dBall < 150 && Math.abs(b.y - gy) < GOAL.mouth) {
        p.tx = b.x; p.ty = b.y; p.wantKick = 'clear';
      } else {
        const speed = Math.hypot(b.vx, b.vy);
        let ty;
        if (speed > 140 && Math.sign(b.vx) === (p.team === 'home' ? 1 : -1)) {
          const t = (myGoalX - b.x) / b.vx;
          ty = (t > 0 && t < 1.5) ? b.y + b.vy * t : b.y + b.vy * skill.gkPredict;
        } else {
          ty = b.y + b.vy * skill.gkPredict;
        }
        p.tx = myGoalX + (p.team === 'home' ? 34 : -34);
        p.ty = clamp(ty, gy - GOAL.mouth / 2 + 10, gy + GOAL.mouth / 2 - 10);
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
        if (dGoal < skill.shootRange && random() < 0.75) { p.wantKick = 'shoot'; p.tx = oppGoalX; p.ty = gy; }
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

    // Defending: the nearest N chase the ball's intercept point (Touchline:
    // lead it by t = clamp(speed/500, 0, 1) * 0.45, never where it is now),
    // the rest hold a shifted formation — and defenders mark the nearest
    // dangerous opponent, goal-side, instead of standing on their slot.
    const dBall = dist(p.x, p.y, b.x, b.y);
    const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK');
    const sorted = mates.slice().sort((a, b2) => dist(a.x, a.y, b.x, b.y) - dist(b2.x, b2.y, b.x, b.y));
    const chasing = sorted.indexOf(p) < skill.chasers;
    if (chasing) {
      p.chase = true;
      const ballSpeed = Math.hypot(b.vx, b.vy);
      const lead = clamp(ballSpeed / 500, 0, 1) * 0.45;
      p.tx = clamp(b.x + b.vx * lead, PITCH.x, PITCH.x + PITCH.width);
      p.ty = clamp(b.y + b.vy * lead, PITCH.y, PITCH.y + PITCH.height);
      p.wantKick = dBall < 90 ? 'tackle' : null;
      // Tackle attempt: close to an opposing carrier, cooldown ready.
      const c2 = carrier();
      p.wantTackle = Boolean(c2 && c2.team !== p.team && dBall < 70 && p.tackleCd <= 0 && random() < 0.05);
    } else {
      p.chase = false;
      p.wantTackle = false;
      const shift = (b.x - (PITCH.x + PITCH.width / 2)) * 0.25;
      let tx = clamp(p.homeX + shift, PITCH.x + 30, PITCH.x + PITCH.width - 30);
      let ty = clamp(p.homeY + (b.y - (PITCH.y + PITCH.height / 2)) * 0.2, PITCH.y + 30, PITCH.y + PITCH.height - 30);
      if (p.role === 'DF') {
        // Mark the nearest opponent, standing between them and our goal.
        let mark = null; let markD = Infinity;
        for (const o of state.players) {
          if (o.team === p.team) continue;
          const d = dist(p.x, p.y, o.x, o.y);
          if (d < markD) { markD = d; mark = o; }
        }
        if (mark && markD < 230) {
          // Stand between the mark and our own goal (direction mark -> goal).
          const gx = (myGoalX - mark.x) || 1; const gyr = (gy - mark.y) || 0;
          const gl = Math.hypot(gx, gyr);
          tx = tx * 0.45 + (mark.x + (gx / gl) * 32) * 0.55;
          ty = ty * 0.45 + (mark.y + (gyr / gl) * 32) * 0.55;
        }
      }
      p.tx = clamp(tx, PITCH.x + 30, PITCH.x + PITCH.width - 30);
      p.ty = clamp(ty, PITCH.y + 30, PITCH.y + PITCH.height - 30);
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
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.stumble > 0) p.stumble -= dt;
    // Lunge in progress: burst toward the lunge direction, steal on contact,
    // stumble if it runs out without winning the ball.
    if (p.tackleIn > 0) {
      p.tackleIn -= dt;
      p.vx = p.lungeX * TACKLE.lungeSpeed;
      p.vy = p.lungeY * TACKLE.lungeSpeed;
      p.facing = Math.atan2(p.lungeY, p.lungeX);
      const ev = checkSteal(p);
      if (ev) return ev;
      if (p.tackleIn <= 0) p.stumble = TACKLE.stumbleTime;
      return 0;
    }
    const controlled = state.players[state.controlled] === p && input;
    if (controlled) {
      const mx = input.mx; const my = input.my;
      // Tackle (C key): only without the ball, only when the cooldown is ready.
      if (input.tackle && !p.hasBall && p.tackleCd <= 0) {
        let dx = mx; let dy = my;
        if (!dx && !dy) {
          const c = carrier();
          if (c) { dx = c.x - p.x; dy = c.y - p.y; }
          else { dx = Math.cos(p.facing); dy = Math.sin(p.facing); }
        }
        tryTackle(p, dx, dy);
        if (p.tackleIn > 0) return 0;
      }
      // Dribbling slows a player down: a carrier can be caught from behind.
      const carry = p.hasBall ? 0.82 : 1;
      const stumbleSlow = p.stumble > 0 ? TACKLE.stumbleSlow : 1;
      const speed = (input.sprint ? PLAYER.sprint : PLAYER.speed) * carry * stumbleSlow;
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
          // Aim assist: bend the shot a quarter of the way toward the far post
          // from the keeper, so a charged shot picks a corner instead of the middle.
          const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK');
          const farY = keeper && keeper.y > goalCentreY()
            ? goalCentreY() - GOAL.mouth / 2 + 12
            : goalCentreY() + GOAL.mouth / 2 - 12;
          aimY = clamp(aimY * 0.75 + farY * 0.25, goalCentreY() - GOAL.mouth / 2 + 12, goalCentreY() + GOAL.mouth / 2 - 12);
          return shootBall(p, aimY, input.charge !== undefined ? input.charge : SHOT.minCharge);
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
    if (p.wantTackle && !p.hasBall && p.tackleCd <= 0) {
      const c = carrier();
      if (c) tryTackle(p, c.x - p.x, c.y - p.y);
      p.wantTackle = false;
    }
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
    const skill = state.skill[p.team];
    const chaseBoost = p.chase ? skill.press : 1;
    const stumbleSlow = p.stumble > 0 ? TACKLE.stumbleSlow : 1;
    // Keepers are slower than outfield players on purpose: a keeper who covers
    // the whole mouth kills scoring (round 3 rebalance — the predictive keeper
    // cut normal from 3.23 to 1.67 goals/match on its own).
    const gkSlow = p.role === 'GK' ? 0.72 : 1;
    const speed = p.role === 'GK' ? PLAYER.speed * skill.speed * gkSlow : PLAYER.speed * 0.94 * carry * chaseBoost * skill.speed * stumbleSlow;
    steer(p, p.tx ?? p.homeX, p.ty ?? p.homeY, speed, dt);
    return 0;
  }

  function stepBall(dt) {
    const b = state.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // Differentiated friction (Cabezones): a lofted ball barely slows in the
    // air, a rolling one grips the grass. Spin bends the ball sideways — the
    // Magnus effect — and dies away as the ball travels.
    const airborne = b.z > 0;
    const damp = Math.exp(-(airborne ? BALL.airFriction : BALL.groundFriction) * dt);
    b.vx *= damp; b.vy *= damp;
    if (Math.abs(b.spin) > 0.05) {
      const ax = -b.vy * b.spin * BALL.magnus;
      const ay = b.vx * b.spin * BALL.magnus;
      b.vx += ax * dt; b.vy += ay * dt;
      b.spin *= Math.exp(-BALL.spinDecay * dt);
      if (Math.abs(b.spin) < 0.05) b.spin = 0;
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > BALL.maxSpeed) { b.vx *= BALL.maxSpeed / sp; b.vy *= BALL.maxSpeed / sp; }
    if (b.z > 0 || b.vz !== 0) {
      b.vz -= 1400 * dt; b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 120) { b.vz = -b.vz * 0.35; b.squash = 1; }
        else b.vz = 0;
      }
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

  /** Age the toast and bark overlays by one step (game-dna toasts /
   * bark-bubbles), in every phase — including the goal celebration, where
   * the world is frozen but the overlays still age. */
  function ageOverlays(dt) {
    // Toasts and barks leave on their own timers.
    for (let i = state.toasts.length - 1; i >= 0; i -= 1) {
      if (state.time - state.toasts[i].born > TOAST.hold + TOAST.fade) state.toasts.splice(i, 1);
    }
    for (let i = state.barks.length - 1; i >= 0; i -= 1) {
      if (state.time - state.barks[i].born > state.barks[i].life) state.barks.splice(i, 1);
    }
    if (state.barkCd > 0) state.barkCd -= dt;
  }

  function step(dt, input) {
    let events = 0;
    state.time += dt;
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      state.netAmp *= Math.exp(-1.6 * dt);
      updateParticles(dt);
      ageOverlays(dt);
      if (state.goalTimer <= 0) {
        state.kickoffTeam = state.scorer === 'home' ? 'away' : 'home';
        placeTeams(state.kickoffTeam);
        state.phase = 'play';
        state.scorer = null;
        selectControlled();
      }
      return events;
    }
    if (state.phase === 'over') { updateParticles(dt); ageOverlays(dt); return events; }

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
            // Bark bubble (game-dna bark-bubbles): a receiver sometimes calls
            // for the ball — guarded by a cooldown and its own random stream,
            // so it can never change a result.
            if (p.role !== 'GK' && state.barkCd <= 0 && barkRandom() < BARK.callChance) {
              pushBark(state.players.indexOf(p), 'Mine!', BARK.callLife);
              state.barkCd = BARK.cooldown;
            }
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
    // Ribbon trail (game-dna ribbon-trails): record the ball while it flies
    // fast and loose; a carried ball never reaches the speed gate. Points age
    // out after TRAIL.life, so the ribbon fades instead of snapping off.
    const ballSpeed = Math.hypot(b.vx, b.vy);
    if (!carrier() && ballSpeed > TRAIL.minSpeed) {
      state.trail.push({ x: b.x, y: b.y - (b.z || 0), age: 0 });
      if (state.trail.length > TRAIL.maxPoints) state.trail.shift();
    }
    for (let i = state.trail.length - 1; i >= 0; i -= 1) {
      state.trail[i].age += dt;
      if (state.trail[i].age > TRAIL.life) state.trail.splice(i, 1);
    }
    ageOverlays(dt);
    // Squash-and-stretch pulse decays back to round (game-dna squash-stretch).
    b.squash *= Math.exp(-5 * dt);
    if (Math.abs(b.squash) < 0.02) b.squash = 0;
    state.netAmp *= Math.exp(-1.6 * dt);
    if (goalTeam) {
      const other = goalTeam === 'home' ? 'away' : 'home';
      // A team that trailed at any point and later takes the lead did it the
      // hard way: remember the deficit now, toast the comeback at the lead.
      if (state.score[goalTeam] < state.score[other]) state.wasBehind[goalTeam] = true;
      state.score[goalTeam] += 1;
      // Milestone toasts (game-dna toasts): brace at two, hat-trick at three,
      // comeback when a team that trailed takes the lead. One card each.
      const goals = state.score[goalTeam];
      const colour = TEAM[goalTeam].colour;
      if (goals === 2) pushToast('BRACE!', `${TEAM[goalTeam].name} — two goals`, colour);
      else if (goals === 3) pushToast('HAT-TRICK!', `${TEAM[goalTeam].name} — three goals`, colour);
      else if (goals > 3) pushToast(`${goals} GOALS!`, `${TEAM[goalTeam].name} — unstoppable`, colour);
      if (state.score[goalTeam] > state.score[other] && state.wasBehind[goalTeam]) {
        pushToast('COMEBACK!', `${TEAM[goalTeam].name} take the lead`, colour);
        state.wasBehind[goalTeam] = false;
      }
      // Bark bubble (game-dna bark-bubbles): the scorer shouts as the net
      // ripples — the nearest scoring-team player to the goal mouth.
      let scorerIdx = 0; let scorerD = Infinity;
      for (let i = 0; i < state.players.length; i += 1) {
        const p = state.players[i];
        if (p.team !== goalTeam) continue;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < scorerD) { scorerD = d; scorerIdx = i; }
      }
      pushBark(scorerIdx, 'YES!', BARK.shoutLife);
      state.scorer = goalTeam;
      state.phase = 'goal';
      state.goalTimer = CELEBRATION_SECONDS;
      // Net wobble (game-dna verlet-cloth, light version): the scored-in net
      // ripples from the goal, pinned at its posts, decaying over the celebration.
      state.netSide = goalTeam === 'home' ? 'right' : 'left';
      state.netAmp = 1;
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

  /** Switch the opposition's difficulty (title screen). */
  function setDifficulty(level) {
    state.difficulty = level;
    state.skill.away = DIFFICULTY[level] || DIFFICULTY.normal;
  }

  reset();
  return { state, reset, step, attract, selectControlled, carrier, placeTeams, setDifficulty };
}
