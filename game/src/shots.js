// ?shot scenes: simulate real AI matches until the needed frame occurs.

import { PITCH, STEP, nextCupRound } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_SELECT } from './render.js';

const MENU_SECONDS = 6;
const MAX_MATCHES = 80;
const MAX_STEPS_PER_MATCH = 24000;
const CAREER_SHOT = {
  matches: 14, wins: 9, draws: 2, losses: 3, gf: 31, ga: 18, cups: 1, cleanSheets: 5,
  badges: ['first-win', 'clean-sheet', 'hat-trick', 'comeback', 'fair-play'],
};

// Simulate under `selection` until `until(state)`; true if found.
function search(world, selection, until) {
  world.setSelection(selection);
  for (let match = 0; match < MAX_MATCHES; match += 1) {
    world.reset();
    for (let i = 0; i < MAX_STEPS_PER_MATCH; i += 1) {
      world.step(STEP, null);
      if (until(world.state)) return true;
      if (world.state.phase === 'over') break;
    }
  }
  return false;
}

/** Stage the named screenshot scene. */
export function stageShot(name, world) {
  if (name === 'play') {
    // Dead-ball frame: referee, wall/penalty, xG and fouls.
    const selection = { team: 0, formation: 0, tactic: 0, time: 1, rain: 0, cupRound: 1 };
    const deadBall = (s) => s.phase === 'setpiece'
      && (s.setpiece?.kind === 'free-kick' || s.setpiece?.kind === 'penalty')
      && s.setpiece.team === 'home'
      && s.clock < 100 && s.clock > 25
      && s.ball.x > PITCH.x + PITCH.width * 0.60
      && s.ball.x < PITCH.x + PITCH.width * 0.92
      && s.ball.y > PITCH.y + 95 && s.ball.y < PITCH.y + PITCH.height - 125
      && Math.abs(s.score.home - s.score.away) <= 1
      && s.players.filter((p) => !p.sentOff && p.y > PITCH.y + 35 && p.y < PITCH.y + PITCH.height - 35).length >= 8
      && s.shots.home + s.shots.away >= 2
      && s.stats.possession.home >= 1.5 && s.stats.possession.away >= 1.5
      && s.stats.fouls.home + s.stats.fouls.away >= 1;
    if (search(world, selection, deadBall)) return { screen: SCREEN_PLAY, best: '' };
    const attacking = (s) => s.phase === 'play'
      && s.clock < 88 && s.clock > 28
      && s.ball.x > PITCH.x + PITCH.width * 0.68
      && s.ball.x < PITCH.x + PITCH.width * 0.9
      && s.players.some((p) => p.team === 'home' && p.hasBall)
      && s.shots.home + s.shots.away >= 3
      && s.stats.xg.home >= 0.3
      && Math.abs((s.momentum[Math.floor((120 - s.clock) / 5)] || 0)
        + (s.momentum[Math.floor((120 - s.clock) / 5) - 1] || 0)) > 0.35
      && s.time - s.commentary.born < 2.5
      && !s.commentary.text.includes('THROW-IN');
    if (!search(world, selection, attacking)) {
      search(world, selection, (s) => s.phase === 'play' && s.clock < 80
        && s.ball.x > PITCH.x + PITCH.width * 0.55);
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'goal') {
    // Home goal frozen mid-celebration.
    const selection = { team: 0, formation: 0, tactic: 0, time: 1, rain: 0, cupRound: 1 };
    search(world, selection, (s) => s.phase === 'goal' && s.scorer === 'home'
      && (s.players[s.scorerPlayer]?.y < 270 || s.players[s.scorerPlayer]?.y > 480));
    for (let i = 0; i < Math.floor(0.45 / STEP) && world.state.phase === 'goal'; i += 1) {
      world.step(STEP, null);
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'end') {
    // Home cup-final win with a rich Match Centre.
    const selection = { team: 0, formation: 0, tactic: 1, time: 1, rain: 0, cupRound: 2 };
    const richFinal = (s) => s.phase === 'over'
      && s.score.home > s.score.away
      && s.score.home + s.score.away >= 3
      && s.shots.home >= 3 && s.shots.away >= 2
      && s.stats.xg.home >= s.stats.xg.away * 0.65;
    if (!search(world, selection, richFinal)) {
      search(world, selection, (s) => s.phase === 'over' && s.score.home > s.score.away);
    }
    const cupResult = nextCupRound(world.state.cup.round, world.state.score);
    return {
      screen: SCREEN_OVER, best: '', cupResult,
      career: { ...CAREER_SHOT, matches: 15, wins: 10, gf: 34, ga: 20, cups: 2, badges: [...CAREER_SHOT.badges, 'cup-champion'] },
      newBadges: ['cup-champion'],
    };
  }
  // Menu: Solar Strikers picked for the semi-final, attract match behind.
  const selection = { team: 1, formation: 1, tactic: 0, time: 1, rain: 0, cupRound: 1 };
  world.setSelection(selection);
  world.reset();
  for (let i = 0; i < Math.floor(MENU_SECONDS / STEP); i += 1) world.attract(STEP);
  return {
    screen: SCREEN_SELECT,
    best: '',
    select: { ...selection, row: 0 },
    career: CAREER_SHOT,
  };
}
