// The screenshot scenes behind ?shot=menu|play|goal|end. Each one plays the
// real rules forward from a fresh world, both teams steered by the same AI
// that plays the game. If a simulated match does not produce the frame the
// shot needs (a home attack, a home goal, a home cup-final win), the next
// simulated match is tried — the frame is always a real match state, never
// hand-placed players or invented statistics, and the same seed always
// gives the same frame.

import { PITCH, STEP, nextCupRound } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_SELECT } from './render.js';

const MENU_SECONDS = 6;
const MAX_MATCHES = 80;
const MAX_STEPS_PER_MATCH = 24000;

/** Play simulated matches under `selection` until `until(state)` is true.
 * Returns true when the frame was found. */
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

/**
 * Set `world` to the named scene (menu, play, goal or end; any other name is
 * menu) and return the screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    // Sunset semi-final, home side attacking: the frame must show the cup
    // stage, live xG/momentum and a chance being made in the final third.
    const selection = { team: 0, formation: 0, tactic: 0, time: 1, rain: 0, cupRound: 1 };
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
    // A home goal in the semi-final, frozen mid-celebration so the named
    // scorer banner is fully in.
    const selection = { team: 0, formation: 0, tactic: 0, time: 1, rain: 0, cupRound: 1 };
    search(world, selection, (s) => s.phase === 'goal' && s.scorer === 'home');
    for (let i = 0; i < Math.floor(0.8 / STEP) && world.state.phase === 'goal'; i += 1) {
      world.step(STEP, null);
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'end') {
    // A cup final the home side wins, with a real Match Centre behind it:
    // at least three goals in the match and shots from both teams.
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
    return { screen: SCREEN_OVER, best: '', cupResult };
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
  };
}
