// Rules/state only: 5-a-side physics, AI, restarts, fouls, analytics.

import { ANALYTICS, BALL, BARK, CELEBRATION_SECONDS, CUP_ROUNDS, DIFFICULTY, FORMATION, FORMATIONS, FOUL, GOAL, MATCH_SECONDS, PITCH, PLAYER, SETPIECE, SHOT, STAMINA, TACKLE, TACTICS, TEAM, TEAMS, TIMES, TOAST, TRAIL } from './config.js';
import { createRandom } from './random.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_KICK = 4;
export const EVENT_SAVE = 8;
export const EVENT_WHISTLE = 16;
export const EVENT_FOUL = 32;

const MAX_PARTICLES = 240;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { const dx = bx - ax; const dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }

function slotPos(state, team, idx, out) {
  const slot = state.slots[team][idx];
  const fx = team === 'home' ? slot.x : 1 - slot.x;
  out.x = PITCH.x + fx * PITCH.width;
  out.y = PITCH.y + slot.y * PITCH.height;
  return out;
}

function teamInfo(state, team) {
  return team === 'home' ? state.homeTeam : (state.awayTeam || TEAM.away);
}

function blankPlayerStats() {
  return { goals: 0, shots: 0, onTarget: 0, xg: 0, passes: 0, tackles: 0, saves: 0, fouls: 0, cards: 0 };
}

export function createWorld(random, options) {
  const opts = options || {};
  const difficulty = opts.difficulty || 'normal';
  const homeTeam = TEAMS.find((t) => t.id === opts.team) || TEAMS[0];
  const formation = FORMATIONS.find((f) => f.id === opts.formation) || FORMATIONS[0];
  const tactic = TACTICS.find((t) => t.id === opts.tactic) || TACTICS[1];
  const state = {
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, spin: 0, squash: 0 },
    netSide: null,
    netAmp: 0,
    difficulty,
    homeTeam,
    awayTeam: TEAM.away,
    cup: { ...CUP_ROUNDS[0], round: 0 },
    slots: { home: formation.slots, away: FORMATION },
    tactic,
    // Difficulty dial moves only the opposition.
    skill: { home: homeTeam.skill, away: DIFFICULTY[difficulty] || DIFFICULTY.normal },
    score: { home: 0, away: 0 },
    clock: MATCH_SECONDS,
    phase: 'play', // play | goal | setpiece | replay | over
    goalTimer: 0,
    scorer: null, // 'home' | 'away' | null
    scorerPlayer: -1,
    // Last touch decides restart possession.
    lastTouch: null,
    lastTouchPlayer: -1,
    venue: { time: 'sunset', rain: false },
    setpiece: null,
    pendingSet: null,
    referee: { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 + 110, card: null, cardUntil: 0 },
    // Set-piece grace: taker ignored by trap/deflect briefly after restart.
    graceTaker: -1, graceTimer: 0,
    setpieceChain: 0, lastSetpieceClock: 999,
    // Last 5 s of frames for render-only goal replay.
    replayBuf: [],
    replayFrame: null,
    replayIdx: 0,
    replayTimer: 0,
    controlled: 3, // index into players[] of the human-controlled Ember player
    kickoffTeam: 'home',
    particles: [],
    time: 0,
    shots: { home: 0, away: 0 },
    stats: {
      shotsOnTarget: { home: 0, away: 0 },
      passes: { home: 0, away: 0 },
      passAttempts: { home: 0, away: 0 },
      tackles: { home: 0, away: 0 },
      saves: { home: 0, away: 0 },
      fouls: { home: 0, away: 0 },
      cards: { home: 0, away: 0 },
      xg: { home: 0, away: 0 },
      possession: { home: 0, away: 0 },
    },
    shotMap: [],
    // Signed momentum bins: positive = home pressure.
    momentum: new Array(ANALYTICS.momentumBins).fill(0),
    scorers: [],
    commentary: { text: '', born: -99 },
    passFlight: null,
    shotFlight: null,
    lastShot: null,
    passChain: { team: null, n: 0 },
    notedHalf: false,
    trail: [],
    toasts: [],
    barks: [],
    barkCd: 0,
    wasBehind: { home: false, away: false },
  };
  // Barks use a separate seeded stream.
  const barkRandom = createRandom(987654321);
  for (let t = 0; t < 2; t += 1) {
    const team = t === 0 ? 'home' : 'away';
    for (let i = 0; i < 5; i += 1) {
      state.players.push({
        team, role: FORMATION[i].role, num: i + 1,
        name: (team === 'home' ? homeTeam.squad : TEAM.away.squad)[i],
        stats: blankPlayerStats(),
        x: 0, y: 0, vx: 0, vy: 0, facing: team === 'home' ? 0 : Math.PI,
        kickCooldown: 0, decideIn: random() * 0.15, hasBall: false,
        tackleCd: 0, tackleIn: 0, lungeX: 1, lungeY: 0, stumble: 0, wantTackle: false,
        booked: false, sentOff: false,
        homeX: 0, homeY: 0,
        stamina: STAMINA.max,
      });
    }
  }

  function assignNames() {
    for (const p of state.players) {
      const squad = p.team === 'home' ? state.homeTeam.squad : state.awayTeam.squad;
      p.name = squad[p.num - 1];
    }
  }

  function applyAwaySkill() {
    const base = DIFFICULTY[state.difficulty] || DIFFICULTY.normal;
    const teamSkill = state.awayTeam.skill;
    state.skill.away = teamSkill ? {
      ...base,
      speed: base.speed * (teamSkill.speed / 0.99),
      aim: Math.max(14, base.aim + (teamSkill.aim - 28) * 0.5),
      shootRange: Math.round((base.shootRange + teamSkill.shootRange) / 2),
      press: base.press * (teamSkill.press / 0.92),
      gkPredict: Math.max(base.gkPredict, teamSkill.gkPredict),
    } : base;
  }

  function addMomentum(team, value) {
    const elapsed = MATCH_SECONDS - state.clock;
    const bin = clamp(Math.floor(elapsed / (MATCH_SECONDS / ANALYTICS.momentumBins)), 0, ANALYTICS.momentumBins - 1);
    state.momentum[bin] += team === 'home' ? value : -value;
  }

  // xG from distance + angle subtended by goal.
  function expectedGoals(p) {
    const gx = attackX(p.team); const gy = goalCentreY();
    const a1 = Math.atan2(gy - GOAL.mouth / 2 - p.y, gx - p.x);
    const a2 = Math.atan2(gy + GOAL.mouth / 2 - p.y, gx - p.x);
    let angle = Math.abs(a2 - a1);
    if (angle > Math.PI) angle = Math.PI * 2 - angle;
    const d = dist(p.x, p.y, gx, gy);
    return clamp(0.02 + 0.72 * (angle / (angle + 0.55)) * Math.exp(-d / 650), 0.01, 0.92);
  }

  function markShotOnTarget() {
    const flight = state.shotFlight;
    if (!flight || flight.counted) return;
    flight.counted = true;
    state.stats.shotsOnTarget[flight.team] += 1;
    const shooter = state.players[flight.player];
    if (shooter) shooter.stats.onTarget += 1;
    const point = state.shotMap[flight.mapIndex];
    if (point) point.onTarget = true;
  }

  function matchCentre() {
    const passAccuracy = {};
    for (const team of ['home', 'away']) {
      const attempts = state.stats.passAttempts[team];
      passAccuracy[team] = attempts ? Math.round((state.stats.passes[team] / attempts) * 100) : 0;
    }
    let motm = null;
    state.players.forEach((p, player) => {
      const other = p.team === 'home' ? 'away' : 'home';
      let rating = 6 + p.stats.goals * 1.15 + p.stats.onTarget * 0.16 + p.stats.xg * 0.45
        + p.stats.passes * 0.035 + p.stats.tackles * 0.28 + p.stats.saves * 0.38
        - p.stats.fouls * 0.08 - p.stats.cards * 0.35;
      if (state.score[p.team] > state.score[other]) rating += 0.25;
      if (p.role === 'GK') rating -= state.score[other] * 0.22;
      rating = clamp(rating, 5, 10);
      if (!motm || rating > motm.rating) {
        motm = { player, name: p.name, team: p.team, role: p.role, rating, ...p.stats };
      }
    });
    return { motm, passAccuracy };
  }

  function placeTeams(kickoffTeam) {
    const tmp = { x: 0, y: 0 };
    for (const p of state.players) {
      if (p.sentOff) {
        p.x = p.team === 'home' ? 34 : 1246;
        p.y = PITCH.y + 70 + p.num * 34;
        p.vx = 0; p.vy = 0; p.hasBall = false;
        continue;
      }
      slotPos(state, p.team, p.num - 1, tmp);
      // Role from formation slots, so picked shape really plays that way.
      p.role = state.slots[p.team][p.num - 1].role;
      p.x = tmp.x; p.y = tmp.y; p.vx = 0; p.vy = 0; p.hasBall = false; p.kickCooldown = 0;
      p.tackleCd = 0; p.tackleIn = 0; p.stumble = 0;
      p.homeX = tmp.x; p.homeY = tmp.y;
      p.facing = p.team === 'home' ? 0 : Math.PI;
    }
    // Kickoff forward takes centre ball; clear trail (teleported ball).
    state.trail.length = 0;
    const b = state.ball;
    b.x = PITCH.x + PITCH.width / 2; b.y = PITCH.y + PITCH.height / 2;
    b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0; b.spin = 0;
    const kicker = state.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
    kicker.x = b.x - (kickoffTeam === 'home' ? 24 : -24);
    kicker.y = b.y;
    kicker.hasBall = true;
    state.lastTouch = kickoffTeam;
    state.lastTouchPlayer = state.players.indexOf(kicker);
  }

  function reset() {
    state.score.home = 0; state.score.away = 0;
    state.clock = MATCH_SECONDS;
    state.phase = 'play';
    state.goalTimer = 0; state.scorer = null; state.scorerPlayer = -1;
    state.lastTouch = null; state.lastTouchPlayer = -1;
    state.setpiece = null; state.pendingSet = null;
    state.referee = { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 + 110, card: null, cardUntil: 0 };
    state.graceTaker = -1; state.graceTimer = 0;
    state.setpieceChain = 0; state.lastSetpieceClock = 999;
    state.replayBuf.length = 0; state.replayFrame = null; state.replayIdx = 0; state.replayTimer = 0;
    state.kickoffTeam = 'home';
    state.particles.length = 0;
    state.trail.length = 0;
    state.toasts.length = 0;
    state.barks.length = 0;
    state.barkCd = 0;
    state.wasBehind.home = false; state.wasBehind.away = false;
    state.time = 0;
    // Full stamina on reset; venue survives into the new match.
    for (const p of state.players) {
      p.stamina = STAMINA.max; p.stats = blankPlayerStats();
      p.booked = false; p.sentOff = false;
    }
    assignNames();
    state.shots.home = 0; state.shots.away = 0;
    for (const key of Object.keys(state.stats)) {
      state.stats[key].home = 0; state.stats[key].away = 0;
    }
    state.shotMap.length = 0;
    state.momentum.fill(0);
    state.scorers.length = 0;
    state.passFlight = null; state.shotFlight = null; state.lastShot = null;
    state.passChain.team = null; state.passChain.n = 0;
    state.notedHalf = false;
    placeTeams('home');
    selectControlled();
    pushCommentary(`Kick-off! ${state.homeTeam.name} vs ${state.awayTeam.name} in the Sunset Cup ${state.cup.label}.`);
  }

  // Commentary: deterministic (no random), so it can never change a result.
  function pushCommentary(text) {
    state.commentary = { text, born: state.time };
  }

  // Default restart aim (taker/AI may rotate it).
  function defaultSetAim(kind, team, takerIdx) {
    const gy = goalCentreY();
    const gx = attackX(team);
    const taker = state.players[takerIdx];
    if (kind === 'corner') {
      const px = gx + (team === 'home' ? -104 : 104);
      return Math.atan2(gy - state.ball.y, px - state.ball.x);
    }
    if (kind === 'penalty' || (kind === 'free-kick' && dist(state.ball.x, state.ball.y, gx, gy) < 390)) {
      const side = taker && taker.num % 2 ? -1 : 1;
      return Math.atan2(gy + side * 48 - state.ball.y, gx - state.ball.x);
    }
    if (kind === 'throw-in' || kind === 'goal-kick') {
      // Restart to the mate nearest midfield (balance-tested).
      const cx = PITCH.x + PITCH.width / 2;
      let best = null; let bestD = Infinity;
      for (let i = 0; i < state.players.length; i += 1) {
        const p = state.players[i];
        if (p.team !== team || i === takerIdx || p.role === 'GK') continue;
        const d = dist(p.x, p.y, cx, gy);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best) return Math.atan2(best.y - state.ball.y, best.x - state.ball.x);
      return Math.atan2(gy - state.ball.y, gx - state.ball.x);
    }
    const tx = PITCH.x + PITCH.width * (team === 'home' ? 0.75 : 0.25);
    let best = null; let bestD = Infinity;
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      if (p.team !== team || i === takerIdx) continue;
      const d = dist(p.x, p.y, tx, gy);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) return Math.atan2(best.y - state.ball.y, best.x - state.ball.x);
    return Math.atan2(gy - state.ball.y, gx - state.ball.x);
  }

  // Start restart: taker to spot, clock stopped while aiming.
  function startSetpiece(spec) {
    const { kind, team, x, y, foulBy = -1, card = null } = spec;
    const taker = nearestPlayer(team, x, y, kind === 'goal-kick' ? false : true);
    const takerIdx = state.players.indexOf(taker);
    // Chained restarts reset shape to avoid deflection loops.
    state.setpieceChain = state.lastSetpieceClock - state.clock < 6 ? state.setpieceChain + 1 : 1;
    state.lastSetpieceClock = state.clock;
    const resetShape = state.setpieceChain >= 8;
    const slot = { x: 0, y: 0 };
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      p.hasBall = false;
      if (i === takerIdx || !resetShape || p.sentOff) continue;
      slotPos(state, p.team, p.num - 1, slot);
      p.x = p.x * 0.35 + slot.x * 0.65;
      p.y = p.y * 0.35 + slot.y * 0.65;
      p.vx = 0; p.vy = 0;
    }
    const b = state.ball;
    // Taker behind ball, opposite aim, so restarts do not deflect off them.
    const aim = defaultSetAim(kind, team, takerIdx);
    b.x = x; b.y = y;
    taker.x = x - Math.cos(aim) * 34;
    taker.y = y - Math.sin(aim) * 34;
    b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0; b.spin = 0;
    taker.hasBall = true;
    taker.vx = 0; taker.vy = 0;
    // Dead-ball staging: a wall for free kicks; keeper + clear box for penalties.
    let wall = [];
    const gy = goalCentreY(); const gx = attackX(team);
    if (kind === 'free-kick') {
      const dx = gx - x; const dy = gy - y; const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len; const uy = dy / len;
      const count = len < 390 ? 3 : 2;
      wall = state.players
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => p.team !== team && p.role !== 'GK' && !p.sentOff)
        .sort((a, b2) => dist(a.p.x, a.p.y, x, y) - dist(b2.p.x, b2.p.y, x, y))
        .slice(0, count)
        .map(({ p, i }, wi) => {
          const off = (wi - (count - 1) / 2) * 34;
          p.x = clamp(x + ux * FOUL.wall - uy * off, PITCH.x + 18, PITCH.x + PITCH.width - 18);
          p.y = clamp(y + uy * FOUL.wall + ux * off, PITCH.y + 18, PITCH.y + PITCH.height - 18);
          p.vx = 0; p.vy = 0; p.facing = Math.atan2(y - p.y, x - p.x);
          return i;
        });
    } else if (kind === 'penalty') {
      const edge = team === 'home' ? PITCH.x + PITCH.width - 150 : PITCH.x + 150;
      for (let i = 0; i < state.players.length; i += 1) {
        const p = state.players[i];
        if (p.sentOff || i === takerIdx) continue;
        if (p.team !== team && p.role === 'GK') {
          p.x = gx + (team === 'home' ? -8 : 8); p.y = gy;
        } else {
          p.x = edge + (team === 'home' ? -30 : 30);
          p.y = clamp(gy + (p.num - 3) * 58 + (p.team === team ? 18 : -18), PITCH.y + 34, PITCH.y + PITCH.height - 34);
        }
        p.vx = 0; p.vy = 0;
      }
    }
    if (kind === 'free-kick' || kind === 'penalty') {
      state.referee.x = clamp(x - Math.sin(aim) * 62, PITCH.x + 24, PITCH.x + PITCH.width - 24);
      state.referee.y = clamp(y + Math.cos(aim) * 62, PITCH.y + 24, PITCH.y + PITCH.height - 24);
      state.referee.card = card;
      state.referee.cardUntil = state.time + SETPIECE.aimTime;
    }
    state.trail.length = 0;
    state.passFlight = null; state.shotFlight = null;
    state.phase = 'setpiece';
    state.setpiece = {
      kind, team, taker: takerIdx, foulBy, card, wall,
      aim,
      timer: SETPIECE.aimTime,
      label: kind === 'throw-in' ? 'THROW-IN' : kind === 'corner' ? 'CORNER' : kind === 'goal-kick' ? 'GOAL KICK' : kind === 'penalty' ? 'PENALTY!' : 'FREE KICK',
    };
    if (team === 'home') state.controlled = takerIdx;
    pushCommentary(`${state.setpiece.label} for ${teamInfo(state, team).name}!`);
  }

  function executeSetpiece(mode) {
    const sp = state.setpiece;
    if (!sp) return 0;
    const taker = state.players[sp.taker];
    const dx = Math.cos(sp.aim); const dy = Math.sin(sp.aim);
    let ev = 0;
    const direct = sp.kind === 'penalty'
      || (sp.kind === 'free-kick' && mode !== 'pass' && dist(state.ball.x, state.ball.y, attackX(sp.team), goalCentreY()) < 430);
    if (direct) {
      const gx = attackX(sp.team); const gy = goalCentreY();
      const run = gx - state.ball.x;
      let aimY = Math.abs(run) > 1 && Math.sign(dx) === Math.sign(run)
        ? state.ball.y + (dy / dx) * run : gy + (taker.num % 2 ? -48 : 48);
      aimY = clamp(aimY, gy - GOAL.mouth / 2 + 10, gy + GOAL.mouth / 2 - 10);
      const charge = sp.kind === 'penalty' ? 0.72 : clamp(dist(state.ball.x, state.ball.y, gx, gy) / 520, 0.45, 0.85);
      ev = shootBall(taker, aimY, charge, sp.kind === 'penalty' ? 0.76 : expectedGoals(taker) * 0.65);
    } else if (sp.kind === 'throw-in' || sp.kind === 'free-kick') {
      // Throw-in: soft, to a named receiver, so it can be taken (not deflect out).
      let receiver = -1; let bestScore = -Infinity;
      for (let i = 0; i < state.players.length; i += 1) {
        const mate = state.players[i];
        if (mate.team !== sp.team || i === sp.taker || mate.role === 'GK' || mate.sentOff) continue;
        const vx = mate.x - state.ball.x; const vy = mate.y - state.ball.y;
        const d = Math.hypot(vx, vy) || 1;
        const score = (vx * dx + vy * dy) / d - d / 900;
        if (score > bestScore) { bestScore = score; receiver = i; }
      }
      state.passFlight = {
        team: sp.team, player: sp.taker, receiver, born: state.time, setpiece: true,
        through: false, targetX: state.ball.x + dx * 180, targetY: state.ball.y + dy * 180,
      };
      state.stats.passAttempts[sp.team] += 1;
      ev = kickBall(taker, dx, dy, PLAYER.passPower, 60, 0, 'pass');
    } else ev = kickBall(taker, dx, dy, PLAYER.shotPower * 0.8, SETPIECE.lift, 0, 'setpiece');
    state.phase = 'play';
    state.setpiece = null;
    // Grace stops the taker deflecting their own restart.
    state.graceTaker = sp.taker;
    state.graceTimer = 0.3;
    return ev;
  }

  /** Whistle a foul: free kick outside the box, penalty inside it. A reckless
   * or penalty-box foul is booked; a second booking sends the player off. */
  function callFoul(offenderIdx, victimIdx, reckless = false) {
    if (state.phase !== 'play') return 0;
    const offender = state.players[offenderIdx];
    const victim = state.players[victimIdx];
    if (!offender || !victim || offender.team === victim.team || offender.sentOff) return 0;
    const gy = goalCentreY();
    const inBox = Math.abs(victim.y - gy) <= 130 && (offender.team === 'home'
      ? victim.x <= PITCH.x + 150 : victim.x >= PITCH.x + PITCH.width - 150);
    const kind = inBox ? 'penalty' : 'free-kick';
    const card = reckless || inBox ? (offender.booked ? 'red' : 'yellow') : null;
    offender.stats.fouls += 1;
    state.stats.fouls[offender.team] += 1;
    offender.tackleIn = 0;
    offender.stumble = Math.max(offender.stumble, 0.5);
    victim.stumble = Math.max(victim.stumble, 0.35);
    if (card) {
      offender.stats.cards += 1;
      state.stats.cards[offender.team] += 1;
      if (card === 'red') {
        offender.sentOff = true;
        offender.hasBall = false;
        offender.x = offender.team === 'home' ? 34 : 1246;
        offender.y = PITCH.y + 70 + offender.num * 34;
        offender.vx = 0; offender.vy = 0;
      } else offender.booked = true;
      pushToast(card === 'red' ? 'RED CARD!' : 'YELLOW CARD', `${offender.name} — ${teamInfo(state, offender.team).name}`, card === 'red' ? '#ff5a3c' : '#ffd166');
    }
    const gx = attackX(victim.team);
    startSetpiece({
      kind,
      team: victim.team,
      x: inBox ? gx + (victim.team === 'home' ? -104 : 104) : clamp(victim.x, PITCH.x + 28, PITCH.x + PITCH.width - 28),
      y: inBox ? gy : clamp(victim.y, PITCH.y + 28, PITCH.y + PITCH.height - 28),
      foulBy: offenderIdx,
      card,
    });
    if (state.players[state.controlled]?.sentOff) selectControlled();
    addMomentum(victim.team, inBox ? 0.55 : 0.3);
    pushCommentary(inBox
      ? `Penalty to ${teamInfo(state, victim.team).name}! ${offender.name} brings down ${victim.name}.`
      : `Free kick to ${teamInfo(state, victim.team).name} — ${offender.name} fouls ${victim.name}.`);
    return EVENT_FOUL;
  }

  /** The kickoff after a goal (or after its replay): the other team kicks off. */
  function resumeAfterGoal() {
    state.kickoffTeam = state.scorer === 'home' ? 'away' : 'home';
    placeTeams(state.kickoffTeam);
    state.phase = 'play';
    state.scorer = null;
    state.replayFrame = null;
    selectControlled();
    pushCommentary('Play resumes.');
  }

  /** Skip the goal replay (any input): straight to the kickoff. */
  function skipReplay() {
    if (state.phase === 'replay') resumeAfterGoal();
  }

  /** Record a render-only replay frame. */
  function recordReplayFrame() {
    const buf = state.replayBuf;
    buf.push({
      players: state.players.map((p) => ({ x: p.x, y: p.y, facing: p.facing, team: p.team, num: p.num, role: p.role, crouch: p.crouch || 0, stamina: p.stamina, name: p.name, booked: p.booked, sentOff: p.sentOff })),
      referee: { ...state.referee },
      ball: { x: state.ball.x, y: state.ball.y, z: state.ball.z, vx: state.ball.vx, vy: state.ball.vy },
      score: { home: state.score.home, away: state.score.away },
      shots: { home: state.shots.home, away: state.shots.away },
      clock: state.clock,
    });
    if (buf.length > 300) buf.shift();
  }

  function goalCentreY() { return PITCH.y + PITCH.height / 2; }
  function attackX(team) { return team === 'home' ? PITCH.x + PITCH.width : PITCH.x; }

  function nearestPlayer(team, x, y, excludeGK) {
    let best = null; let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== team || p.sentOff) continue;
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

  /** Q switches control through the home outfielders nearest the ball. */
  function switchControlled() {
    const outfield = state.players
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.team === 'home' && p.role !== 'GK' && !p.sentOff)
      .sort((a, b) => dist(a.p.x, a.p.y, state.ball.x, state.ball.y) - dist(b.p.x, b.p.y, state.ball.x, state.ball.y));
    const at = outfield.findIndex(({ i }) => i === state.controlled);
    const next = outfield[(at + 1) % outfield.length];
    if (!next || next.i === state.controlled) return false;
    state.controlled = next.i;
    return true;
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

  /** Kick dust (game-dna hit-sparks). */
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

  /** Impact sparks (game-dna hit-sparks). */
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

  /** Milestone toast (game-dna toasts). */
  function pushToast(title, sub, colour) {
    if (state.toasts.length >= 3) state.toasts.shift();
    state.toasts.push({ title, sub, colour, born: state.time });
  }

  /** Bark bubble (game-dna bark-bubbles). */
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
    // The kicker touched it last: a restart goes to the other side.
    state.lastTouch = p.team;
    state.lastTouchPlayer = state.players.indexOf(p);
    spawnPuff(b.x, b.y);
    // Squash-and-stretch (game-dna): a struck ball stretches along its flight.
    b.squash = -1;
    if (kind === 'shot') { spawnDust(p.x, p.y, dirX, dirY, power); spawnSparks(b.x, b.y, dirX, dirY); }
    else if (kind === 'pass') spawnDust(p.x, p.y, dirX, dirY, power);
    return EVENT_KICK;
  }

  /** Tackle duel: lunge, steal on contact, stumble on a miss. */
  function tryTackle(p, dirX, dirY) {
    if (p.role === 'GK' || p.tackleCd > 0 || p.hasBall || p.tackleIn > 0) return;
    const len = Math.hypot(dirX, dirY) || 1;
    p.lungeX = dirX / len; p.lungeY = dirY / len;
    p.tackleIn = TACKLE.lungeTime;
    p.tackleCd = TACKLE.cooldown;
    // A lunge costs stamina (game-dna stamina-rest, adapted).
    p.stamina = Math.max(0, p.stamina - STAMINA.lungeCost);
  }

  function checkSteal(p) {
    const c = carrier();
    if (!c || c.team === p.team) return 0;
    const b = state.ball;
    if (dist(p.x, p.y, b.x, b.y) >= PLAYER.radius + BALL.radius + TACKLE.range) return 0;
    // Rough lunges are whistled before the steal is decided: from behind is
    // reckless, side-on is risky, front-on is usually fair.
    const behindDot = (p.x - c.x) * Math.cos(c.facing) + (p.y - c.y) * Math.sin(c.facing);
    const foulChance = behindDot < -8 ? FOUL.behind : behindDot > 8 ? FOUL.front : FOUL.side;
    if (random() < foulChance) return callFoul(state.players.indexOf(p), state.players.indexOf(c), behindDot < -8);
    // Reaching the ball is not winning it: timing decides (stealChance).
    // A mistimed lunge ends here, and the tackler stumbles for it.
    if (random() >= TACKLE.stealChance) { p.tackleIn = 0; p.stumble = TACKLE.stumbleTime; return 0; }
    c.hasBall = false;
    c.kickCooldown = 0.6;
    c.stumble = 0.5;
    state.stats.tackles[p.team] += 1;
    p.stats.tackles += 1;
    addMomentum(p.team, 0.18);
    // A steal deep in your own third starts the break: say so.
    const ownThird = p.team === 'home'
      ? p.x < PITCH.x + PITCH.width * 0.33
      : p.x > PITCH.x + PITCH.width * 0.67;
    pushCommentary(ownThird ? 'Counter-attack is on!' : 'Clean tackle! Ball won.');
    state.passChain.team = null; state.passChain.n = 0;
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

  /** Best pass; through balls lead the runner into space. */
  function passBall(p, dirX, dirY, through = false) {
    let best = null; let bestScore = -Infinity;
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len; const ny = dirY / len;
    for (const mate of state.players) {
      if (mate.team !== p.team || mate === p || mate.sentOff) continue;
      const dx = mate.x - p.x; const dy = mate.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 40 || d > 620) continue;
      const align = (dx * nx + dy * ny) / d;
      if (align < 0.1) continue;
      // Openness: further from the nearest opponent scores better.
      let nearestOpp = Infinity;
      for (const opp of state.players) {
        if (opp.team === p.team || opp.sentOff) continue;
        nearestOpp = Math.min(nearestOpp, dist(mate.x, mate.y, opp.x, opp.y));
      }
      const score = align * 2 + Math.min(nearestOpp, 200) / 200 + (mate.x > p.x === (p.team === 'home') ? 0.3 : 0)
        + (through ? clamp(((mate.x - p.x) * (p.team === 'home' ? 1 : -1)) / 300, -0.4, 0.8) : 0);
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (!best) return 0;
    // Lead the receiver; through balls are firmer and flatter.
    const attackDir = p.team === 'home' ? 1 : -1;
    const leadX = through
      ? clamp(best.x + best.vx * 0.25 + attackDir * 150, PITCH.x + 24, PITCH.x + PITCH.width - 24)
      : best.x + best.vx * 0.25;
    const leadY = through
      ? clamp(best.y + best.vy * 0.25, PITCH.y + 24, PITCH.y + PITCH.height - 24)
      : best.y + best.vy * 0.25;
    state.stats.passAttempts[p.team] += 1;
    state.passFlight = {
      team: p.team, player: state.players.indexOf(p), receiver: state.players.indexOf(best),
      born: state.time, through, targetX: leadX, targetY: leadY,
    };
    if (through) pushCommentary(`Through ball from ${p.name}!`);
    return kickBall(p, leadX - p.x, leadY - p.y, through ? 540 : PLAYER.passPower, through ? 24 : 40, 0, 'pass');
  }

  /** Shoot: AI picks a corner; human charge/aim bends the ball (Magnus). */
  function shootBall(p, aimY, charge, xgOverride) {
    const gx = attackX(p.team);
    const gy = goalCentreY();
    const skill = state.skill[p.team];
    const xg = xgOverride === undefined ? expectedGoals(p) : xgOverride;
    state.shots[p.team] += 1;
    state.stats.xg[p.team] += xg;
    p.stats.shots += 1;
    p.stats.xg += xg;
    state.shotMap.push({ team: p.team, player: state.players.indexOf(p), x: p.x, y: p.y, xg, onTarget: false, goal: false });
    addMomentum(p.team, 0.25 + xg * 1.4);
    // A shot in flight: a goal, a save or a post counts it on target.
    state.shotFlight = {
      team: p.team, player: state.players.indexOf(p), born: state.time,
      xg, mapIndex: state.shotMap.length - 1, counted: false,
    };
    state.lastShot = state.shotFlight;
    if (charge === undefined) {
      // AI shot: far post from the keeper, spread by skill, power by distance.
      const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK');
      const side = keeper && keeper.y > gy ? -1 : 1;
      const dGoal = dist(p.x, p.y, gx, gy);
      if (dGoal > 320) pushCommentary(`${p.name} lets fly from distance!`);
      const spread = skill.aim * clamp(dGoal / 260, 0.5, 2.4);
      const aim = clamp(gy + side * (GOAL.mouth / 2 - 20) + (random() - 0.5) * 2 * spread,
        gy - GOAL.mouth / 2 + 8, gy + GOAL.mouth / 2 - 8);
      const power = clamp(SHOT.minPower + (SHOT.maxPower - SHOT.minPower) * (dGoal / 460), SHOT.minPower, SHOT.maxPower);
      const spin = clamp((aim - gy) / (GOAL.mouth / 2), -1, 1) * 0.6;
      return kickBall(p, gx - p.x, aim - p.y, power, 130, spin, 'shot');
    }
    const power = SHOT.minPower + (SHOT.maxPower - SHOT.minPower) * clamp(charge, 0, 1);
    const aim = aimY !== undefined ? aimY : gy;
    if (charge >= 0.8) pushCommentary(`${p.name} unleashes a rocket!`);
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
      // Predictive keeper: intercept where the shot reaches the line.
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
      // Home tactic shapes support and shooting (game-dna tactic-rules).
      const tac = p.team === 'home' ? state.tactic : TACTICS[1];
      if (c === p) {
        // I have the ball: drive at goal, shoot in range, pass when crowded.
        const dGoal = dist(p.x, p.y, oppGoalX, gy);
        let nearestOpp = Infinity;
        for (const opp of state.players) {
          if (opp.team !== p.team && !opp.sentOff) nearestOpp = Math.min(nearestOpp, dist(p.x, p.y, opp.x, opp.y));
        }
        if (dGoal < skill.shootRange * tac.rangeMul && random() < tac.shootP) { p.wantKick = 'shoot'; p.tx = oppGoalX; p.ty = gy; }
        else if (nearestOpp < 70 && random() < 0.7) { p.wantKick = 'pass'; p.tx = oppGoalX; p.ty = gy; }
        else { p.wantKick = null; p.tx = oppGoalX; p.ty = gy + (random() - 0.5) * 160; }
      } else {
        // Support: push up into space ahead of the carrier.
        const ahead = p.team === 'home' ? 1 : -1;
        p.tx = clamp(c.x + ahead * tac.ahead, PITCH.x + 40, PITCH.x + PITCH.width - 40);
        p.ty = clamp(c.y + (p.homeY - (PITCH.y + PITCH.height / 2)) * 0.55, PITCH.y + 30, PITCH.y + PITCH.height - 30);
        p.wantKick = null;
      }
      return;
    }

    // Nearest chasers intercept; defenders mark goal-side.
    const dBall = dist(p.x, p.y, b.x, b.y);
    const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK' && !q.sentOff);
    const sorted = mates.slice().sort((a, b2) => dist(a.x, a.y, b.x, b.y) - dist(b2.x, b2.y, b.x, b.y));
    // A defensive home side sends one more man to press the ball.
    const chasers = p.team === 'home' && state.tactic.id === 'defensive' ? 3 : skill.chasers;
    const chasing = sorted.indexOf(p) < chasers;
    if (chasing) {
      p.chase = true;
      const ballSpeed = Math.hypot(b.vx, b.vy);
      const lead = clamp(ballSpeed / 500, 0, 1) * 0.45;
      p.tx = clamp(b.x + b.vx * lead, PITCH.x, PITCH.x + PITCH.width);
      p.ty = clamp(b.y + b.vy * lead, PITCH.y, PITCH.y + PITCH.height);
      p.wantKick = dBall < 90 ? 'tackle' : null;
      // Tackle attempt: close to an opposing carrier, cooldown ready.
      const c2 = carrier();
      p.wantTackle = Boolean(c2 && c2.team !== p.team && dBall < 84 && p.tackleCd <= 0 && random() < 0.18);
    } else {
      p.chase = false;
      p.wantTackle = false;
      // Tactic shifts the defensive block.
      const shiftMul = p.team === 'home'
        ? (state.tactic.id === 'defensive' ? 0.1 : state.tactic.id === 'attacking' ? 0.4 : 0.25)
        : 0.25;
      const shift = (b.x - (PITCH.x + PITCH.width / 2)) * shiftMul;
      let tx = clamp(p.homeX + shift, PITCH.x + 30, PITCH.x + PITCH.width - 30);
      let ty = clamp(p.homeY + (b.y - (PITCH.y + PITCH.height / 2)) * 0.2, PITCH.y + 30, PITCH.y + PITCH.height - 30);
      if (p.role === 'DF') {
        // Mark the nearest opponent, standing between them and our goal.
        let mark = null; let markD = Infinity;
        for (const o of state.players) {
          if (o.team === p.team || o.sentOff) continue;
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

  /** Stamina: sprint drains; tired legs slow, exhausted legs cannot sprint. */
  function staminaStep(p, dt, sprinting, moving) {
    if (sprinting && moving) p.stamina = Math.max(0, p.stamina - STAMINA.sprintDrain * dt);
    else p.stamina = Math.min(STAMINA.max, p.stamina + (moving ? STAMINA.regenMove : STAMINA.regenIdle) * dt);
    if (p.stamina < STAMINA.exhaustedBelow) return STAMINA.exhaustedMul;
    if (p.stamina < STAMINA.tiredBelow) return STAMINA.tiredMul;
    return 1;
  }

  function stepPlayer(p, dt, input) {
    const b = state.ball;
    if (p.sentOff) { p.vx = 0; p.vy = 0; return 0; }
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
      if (p.tackleIn <= 0) {
        const c = carrier();
        if (c && c.team !== p.team && dist(p.x, p.y, c.x, c.y) < 62 && random() < 0.38) {
          const behind = (p.x - c.x) * Math.cos(c.facing) + (p.y - c.y) * Math.sin(c.facing) < -8;
          return callFoul(state.players.indexOf(p), state.players.indexOf(c), behind);
        }
        p.stumble = TACKLE.stumbleTime;
      }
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
      // Sprinting drains stamina; exhausted legs (below 10) cannot sprint.
      const moving = mx !== 0 || my !== 0;
      const sprinting = Boolean(input.sprint) && p.stamina >= STAMINA.exhaustedBelow;
      const staminaMul = staminaStep(p, dt, sprinting, moving);
      const speed = (sprinting ? PLAYER.sprint : PLAYER.speed) * carry * stumbleSlow * staminaMul;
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
          // Aim assist bends shots toward the far post.
          const keeper = state.players.find((q) => q.team !== p.team && q.role === 'GK');
          const farY = keeper && keeper.y > goalCentreY()
            ? goalCentreY() - GOAL.mouth / 2 + 12
            : goalCentreY() + GOAL.mouth / 2 - 12;
          aimY = clamp(aimY * 0.75 + farY * 0.25, goalCentreY() - GOAL.mouth / 2 + 12, goalCentreY() + GOAL.mouth / 2 - 12);
          return shootBall(p, aimY, input.charge !== undefined ? input.charge : SHOT.minCharge);
        }
        if (input.pass || input.through) {
          const dx = input.aimX !== undefined ? input.aimX - p.x : (p.team === 'home' ? 1 : -1);
          const dy = input.aimX !== undefined ? input.aimY - p.y : (input.my || 0);
          return passBall(p, dx, dy, Boolean(input.through));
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
    // Press-sprint: nearby chasers burst at 1.08x and pay stamina.
    const myGoalX = p.team === 'home' ? PITCH.x : PITCH.x + PITCH.width;
    const dBall = dist(p.x, p.y, b.x, b.y);
    const pressSprint = p.role !== 'GK' && p.chase && dBall < 120 && Math.abs(p.x - myGoalX) > 150;
    const moving = Math.hypot(p.vx, p.vy) > 60;
    const staminaMul = staminaStep(p, dt, pressSprint, moving);
    // Keeper pace is batch-tuned so Normal stays near 2.5–3.0 goals/match.
    const gkSlow = p.role === 'GK' ? 0.88 : 1;
    const speed = p.role === 'GK'
      ? PLAYER.speed * skill.speed * gkSlow * staminaMul
      : PLAYER.speed * 0.94 * carry * chaseBoost * skill.speed * stumbleSlow * staminaMul * (pressSprint ? 1.08 : 1);
    steer(p, p.tx ?? p.homeX, p.ty ?? p.homeY, speed, dt);
    return 0;
  }

  function stepBall(dt) {
    const b = state.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // Air/ground friction plus Magnus spin.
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
    // Out of bounds is a restart, not a bounce.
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
        if (dot < 0) {
          b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; b.vx *= 0.7; b.vy *= 0.7;
          // A shot that rattles the woodwork was on target.
          if (state.shotFlight) {
            markShotOnTarget();
            pushCommentary('Off the post! So close!');
            state.shotFlight = null;
          }
        }
      }
    }
    const inMouth = b.y > gy - GOAL.mouth / 2 + 2 && b.y < gy + GOAL.mouth / 2 - 2;
    // Goal-line exits become corners or goal kicks by last touch.
    if (b.y < PITCH.y - BALL.radius) {
      state.pendingSet = { kind: 'throw-in', team: state.lastTouch === 'home' ? 'away' : 'home', x: clamp(b.x, PITCH.x + 40, PITCH.x + PITCH.width - 40), y: PITCH.y };
      return 'setpiece';
    }
    if (b.y > PITCH.y + PITCH.height + BALL.radius) {
      state.pendingSet = { kind: 'throw-in', team: state.lastTouch === 'home' ? 'away' : 'home', x: clamp(b.x, PITCH.x + 40, PITCH.x + PITCH.width - 40), y: PITCH.y + PITCH.height };
      return 'setpiece';
    }
    if (b.x < PITCH.x - BALL.radius) {
      if (inMouth && b.z < 26) return 'away'; // ball in the left (home) goal: away scores
      // Left goal line: the attacking side's touch gives the defence a goal
      // kick, the defence's touch gives the attack a corner.
      if (state.lastTouch === 'away') {
        state.pendingSet = { kind: 'goal-kick', team: 'home', x: PITCH.x + 62, y: gy };
      } else {
        state.pendingSet = { kind: 'corner', team: 'away', x: PITCH.x, y: b.y < gy ? PITCH.y : PITCH.y + PITCH.height };
      }
      return 'setpiece';
    }
    if (b.x > PITCH.x + PITCH.width + BALL.radius) {
      if (inMouth && b.z < 26) return 'home';
      if (state.lastTouch === 'home') {
        state.pendingSet = { kind: 'goal-kick', team: 'away', x: PITCH.x + PITCH.width - 62, y: gy };
      } else {
        state.pendingSet = { kind: 'corner', team: 'home', x: PITCH.x + PITCH.width, y: b.y < gy ? PITCH.y : PITCH.y + PITCH.height };
      }
      return 'setpiece';
    }
    return null;
  }

  /** Age toast/bark overlays in every phase. */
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
        // Celebration over: play the position-buffer replay, then kick off.
        state.phase = 'replay';
        state.replayIdx = 0;
        state.replayTimer = 3.5;
        state.replayFrame = state.replayBuf[0] || null;
      }
      return events;
    }
    if (state.phase === 'replay') {
      // Render-only: the world is frozen, the buffer plays back frame by frame.
      state.replayTimer -= dt;
      state.replayIdx += 1;
      state.replayFrame = state.replayBuf[Math.min(state.replayIdx, state.replayBuf.length - 1)] || null;
      updateParticles(dt);
      ageOverlays(dt);
      if (state.replayTimer <= 0) resumeAfterGoal();
      return events;
    }
    if (state.phase === 'setpiece') {
      // The clock is stopped: the taker aims, everyone else waits.
      const sp = state.setpiece;
      sp.timer -= dt;
      // Human aim moves the taker behind the ball.
      if (input && (input.mx !== 0 || input.my !== 0)) {
        sp.aim = Math.atan2(input.my, input.mx);
        const taker = state.players[sp.taker];
        taker.x = state.ball.x - Math.cos(sp.aim) * 34;
        taker.y = state.ball.y - Math.sin(sp.aim) * 34;
      }
      // AI executes after a short wait; timer is the failsafe.
      const aiTaker = !input || state.players[sp.taker].team === 'away';
      const wantExec = (input && (input.shoot || input.pass))
        || (aiTaker && sp.timer <= SETPIECE.aimTime - SETPIECE.aiWait);
      if (wantExec || sp.timer <= 0) {
        const mode = input && input.pass && !input.shoot ? 'pass' : 'shoot';
        events |= executeSetpiece(mode);
      } else {
        updateParticles(dt);
        ageOverlays(dt);
      }
      return events;
    }
    if (state.phase === 'over') { updateParticles(dt); ageOverlays(dt); return events; }

    // Referee shadows play from a readable offset; card display expires.
    if (state.referee.card && state.time > state.referee.cardUntil) state.referee.card = null;
    const refTx = clamp(state.ball.x - 105, PITCH.x + 28, PITCH.x + PITCH.width - 28);
    const refTy = clamp(state.ball.y + 118, PITCH.y + 28, PITCH.y + PITCH.height - 28);
    state.referee.x += clamp(refTx - state.referee.x, -150 * dt, 150 * dt);
    state.referee.y += clamp(refTy - state.referee.y, -150 * dt, 150 * dt);

    // Possession: whoever carries the ball owns the second.
    const holder = carrier();
    if (holder) {
      state.stats.possession[holder.team] += dt;
      addMomentum(holder.team, dt * 0.012);
    }
    // A flight that never lands stops counting after 3 s.
    if (state.passFlight && state.time - state.passFlight.born > 3) state.passFlight = null;
    if (state.shotFlight && state.time - state.shotFlight.born > 3) state.shotFlight = null;
    // One-minute note, once.
    if (!state.notedHalf && state.clock <= MATCH_SECONDS - 60) {
      state.notedHalf = true;
      pushCommentary(`One minute gone — ${state.homeTeam.short} ${state.score.home}–${state.score.away} ${state.awayTeam.short}.`);
    }

    // Ball-carrier tracking: a slow ball touching a player is trapped and dribbled.
    const b = state.ball;
    // The set-piece grace runs down here, in play only.
    if (state.graceTimer > 0) {
      state.graceTimer -= dt;
      if (state.graceTimer <= 0) state.graceTaker = -1;
    }
    const c = carrier();
    if (c) {
      const fx = Math.cos(c.facing); const fy = Math.sin(c.facing);
      b.x = c.x + fx * (PLAYER.radius + PLAYER.dribbleGap);
      b.y = c.y + fy * (PLAYER.radius + PLAYER.dribbleGap);
      b.vx = c.vx; b.vy = c.vy;
      b.z = 0; b.vz = 0;
    } else {
      for (let pi = 0; pi < state.players.length; pi += 1) {
        const p = state.players[pi];
        if (p.sentOff) continue;
        // Grace: taker cannot trap/deflect the restart.
        if (pi === state.graceTaker) continue;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < PLAYER.radius + BALL.radius + 2) {
          const sp = Math.hypot(b.vx, b.vy);
          const intendedReceiver = state.passFlight && state.passFlight.receiver === pi
            && (state.passFlight.through || state.passFlight.setpiece);
          if (sp < BALL.trapSpeed || p.role === 'GK' || (intendedReceiver && sp < 340)) {
            p.hasBall = true;
            // Trapping it is touching it last: a restart goes the other way.
            state.lastTouch = p.team;
            state.lastTouchPlayer = pi;
            // A keeper gathering a shot has made a save.
            if (p.role === 'GK' && state.shotFlight && state.shotFlight.team !== p.team) {
              markShotOnTarget();
              state.stats.saves[p.team] += 1;
              p.stats.saves += 1;
              addMomentum(p.team, 0.3);
              pushCommentary(`Safe hands from ${p.name}!`);
            }
            // A completed pass: the ball was in flight to a team-mate.
            if (state.passFlight && state.passFlight.team === p.team) {
              state.stats.passes[p.team] += 1;
              const passer = state.players[state.passFlight.player];
              if (passer) passer.stats.passes += 1;
              if (state.passFlight.through) addMomentum(p.team, 0.22);
              if (state.passChain.team === p.team) state.passChain.n += 1;
              else { state.passChain.team = p.team; state.passChain.n = 1; }
              if (state.passChain.n === 3) {
                pushCommentary(`Crisp passing from ${teamInfo(state, p.team).name}!`);
                state.passChain.n = 0;
              }
            } else if (state.passFlight) { state.passChain.team = null; state.passChain.n = 0; }
            state.passFlight = null;
            state.shotFlight = null;
            if (p.team === 'home' && p.role !== 'GK') selectControlled();
            // Receivers sometimes call for the ball (separate random stream).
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
          state.lastTouch = p.team;
          state.lastTouchPlayer = pi;
          if (p.role === 'GK') {
            events |= EVENT_SAVE;
            // A shot the keeper had to stop was on target.
            if (state.shotFlight && state.shotFlight.team !== p.team) {
              markShotOnTarget();
              state.stats.saves[p.team] += 1;
              p.stats.saves += 1;
              addMomentum(p.team, 0.35);
              pushCommentary(`Brilliant save by ${p.name}!`);
              state.shotFlight = null;
            }
          }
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
        if (a.sentOff || c2.sentOff) continue;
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
    // Ribbon trail for fast loose balls (game-dna ribbon-trails).
    const ballSpeed = Math.hypot(b.vx, b.vy);
    if (!carrier() && ballSpeed > TRAIL.minSpeed) {
      state.trail.push({ x: b.x, y: b.y - (b.z || 0), age: 0 });
      if (state.trail.length > TRAIL.maxPoints) state.trail.shift();
    }
    for (let i = state.trail.length - 1; i >= 0; i -= 1) {
      state.trail[i].age += dt;
      if (state.trail[i].age > TRAIL.life) state.trail.splice(i, 1);
    }
    // Record replay frame, including the goal frame.
    recordReplayFrame();
    ageOverlays(dt);
    // Squash-and-stretch pulse decays back to round (game-dna squash-stretch).
    b.squash *= Math.exp(-5 * dt);
    if (Math.abs(b.squash) < 0.02) b.squash = 0;
    state.netAmp *= Math.exp(-1.6 * dt);
    if (goalTeam === 'setpiece') {
      const spec = state.pendingSet;
      state.pendingSet = null;
      startSetpiece(spec);
      updateParticles(dt);
      return events;
    }
    if (goalTeam) {
      const other = goalTeam === 'home' ? 'away' : 'home';
      // Remember a deficit for the comeback toast.
      if (state.score[goalTeam] < state.score[other]) state.wasBehind[goalTeam] = true;
      // Scorer is the shooter, else last scoring-side touch.
      let scorerIdx = -1;
      if (state.shotFlight && state.shotFlight.team === goalTeam) scorerIdx = state.shotFlight.player;
      else if (state.lastTouchPlayer >= 0 && state.players[state.lastTouchPlayer].team === goalTeam) scorerIdx = state.lastTouchPlayer;
      if (scorerIdx < 0) {
        let scorerD = Infinity;
        for (let i = 0; i < state.players.length; i += 1) {
          const p = state.players[i];
          if (p.team !== goalTeam || p.sentOff) continue;
          const d = dist(p.x, p.y, b.x, b.y);
          if (d < scorerD) { scorerD = d; scorerIdx = i; }
        }
      }
      const scorer = state.players[scorerIdx];
      // Value the goal from its shot, rebound, or scorer position.
      const shotRef = state.shotFlight && state.shotFlight.team === goalTeam
        ? state.shotFlight
        : state.lastShot && state.lastShot.team === goalTeam && state.time - state.lastShot.born < 5
          ? state.lastShot : null;
      const goalXg = shotRef ? shotRef.xg : Math.min(0.45, expectedGoals(scorer));
      if (shotRef && !shotRef.counted) {
        shotRef.counted = true;
        state.stats.shotsOnTarget[goalTeam] += 1;
        state.players[shotRef.player].stats.onTarget += 1;
        const point = state.shotMap[shotRef.mapIndex];
        if (point) point.onTarget = true;
      }
      // Keep goals <= on target <= shots in Match Centre.
      if (state.stats.shotsOnTarget[goalTeam] <= state.score[goalTeam]) {
        state.stats.shotsOnTarget[goalTeam] += 1;
        scorer.stats.onTarget += 1;
      }
      if (state.shots[goalTeam] < state.stats.shotsOnTarget[goalTeam]) {
        state.shots[goalTeam] = state.stats.shotsOnTarget[goalTeam];
        scorer.stats.shots += 1;
        scorer.stats.xg += goalXg;
        state.stats.xg[goalTeam] += goalXg;
        state.shotMap.push({ team: goalTeam, player: scorerIdx, x: scorer.x, y: scorer.y, xg: goalXg, onTarget: true, goal: true });
      } else if (shotRef) {
        const point = state.shotMap[shotRef.mapIndex];
        if (point) point.goal = true;
      }
      state.score[goalTeam] += 1;
      scorer.stats.goals += 1;
      addMomentum(goalTeam, 1.1);
      state.shotFlight = null;
      state.lastShot = null;
      state.passFlight = null;
      // Milestone toasts: brace, hat-trick, comeback.
      const goals = state.score[goalTeam];
      const colour = teamInfo(state, goalTeam).colour;
      pushCommentary(`GOAL! ${scorer.name} scores for ${teamInfo(state, goalTeam).name}!`);
      if (goals === 2) pushToast('BRACE!', `${scorer.name} — ${teamInfo(state, goalTeam).name} have two`, colour);
      else if (goals === 3) pushToast('HAT-TRICK!', `${scorer.name} — three for ${teamInfo(state, goalTeam).name}`, colour);
      else if (goals > 3) pushToast(`${goals} GOALS!`, `${scorer.name} — unstoppable`, colour);
      if (state.score[goalTeam] > state.score[other] && state.wasBehind[goalTeam]) {
        pushToast('COMEBACK!', `${teamInfo(state, goalTeam).name} take the lead`, colour);
        state.wasBehind[goalTeam] = false;
      }
      // Bark bubble (game-dna bark-bubbles): the actual scorer shouts as the
      // net ripples.
      pushBark(scorerIdx, 'YES!', BARK.shoutLife);
      state.scorers.push({
        team: goalTeam, player: scorerIdx, num: scorer.num, name: scorer.name,
        at: MATCH_SECONDS - state.clock, xg: goalXg,
      });
      state.scorer = goalTeam;
      state.scorerPlayer = scorerIdx;
      state.phase = 'goal';
      state.goalTimer = CELEBRATION_SECONDS;
      // Scored-in net ripples during celebration.
      state.netSide = goalTeam === 'home' ? 'right' : 'left';
      state.netAmp = 1;
      const gx = goalTeam === 'home' ? PITCH.x + PITCH.width : PITCH.x;
      spawnConfetti(gx, goalCentreY(), teamInfo(state, goalTeam).colour);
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
    applyAwaySkill();
  }

  /** Apply team, formation, tactic, venue and cup-stage picks. */
  function setSelection(sel) {
    const team = TEAMS[sel.team] || TEAMS[0];
    const formation = FORMATIONS[sel.formation] || FORMATIONS[0];
    const tactic = TACTICS[sel.tactic] || TACTICS[1];
    const cupRound = clamp(sel.cupRound || 0, 0, CUP_ROUNDS.length - 1);
    state.homeTeam = team;
    state.cup = { ...CUP_ROUNDS[cupRound], round: cupRound };
    const opponentOrder = cupRound === 0
      ? [TEAM.away]
      : cupRound === 1
        ? [TEAMS[2], TEAMS[3], TEAMS[1], TEAMS[0]]
        : [TEAMS[1], TEAMS[3], TEAMS[2], TEAMS[0]];
    state.awayTeam = opponentOrder.find((candidate) => candidate.id !== team.id) || TEAM.away;
    state.skill.home = team.skill;
    applyAwaySkill();
    assignNames();
    state.slots.home = formation.slots;
    state.tactic = tactic;
    const time = TIMES[sel.time] || TIMES[1];
    state.venue = { time: time.id, rain: sel.rain === 1 };
  }

  reset();
  return { state, reset, step, attract, selectControlled, switchControlled, carrier, placeTeams, setDifficulty, setSelection, skipReplay, matchCentre, callFoul };
}
