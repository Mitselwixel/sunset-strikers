// The screenshot scenes behind ?shot=menu|play|goal|end. Each one plays the real rules
// forward from a fresh world, both teams steered by the same AI that plays the game, so
// the frame is what a real match looks like and the same seed always gives the same frame.

import { MATCH_SECONDS, PITCH, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_SELECT } from './render.js';

const MENU_SECONDS = 6;
const PLAY_SECONDS = 24;
const LIMIT_SECONDS = 400;
const SAMPLE = STEP;

/** Run the world forward until `until(state)` is true. `clocked` steps the real match
 * (the clock runs, so a goal or a play frame shows real elapsed time); otherwise
 * attract mode runs and the clock is held. */
function simulate(world, until, limitSeconds, clocked) {
  const steps = Math.floor(limitSeconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (clocked) {
      world.step(SAMPLE, null);
      if (world.state.phase === 'over') world.reset();
    } else {
      world.attract(SAMPLE);
    }
    if (until(world.state)) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (menu, play, goal or end; any other name is menu) and
 * return the screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    // Night + rain for this frame: the venue picker is the round-2 feature,
    // and this is the shot that shows it off — floodlights up, rain streaks,
    // the pitch darker. The other shots keep the default sunset.
    world.setSelection({ team: 0, formation: 0, tactic: 1, time: 2, rain: 1 });
    // Stage an attacking frame: play on until the ball is in the final third,
    // so the shot shows a chance being made, not a midfield scrum.
    const attacking = () => world.state.phase === 'play'
      && world.state.time > PLAY_SECONDS
      && world.state.ball.x > PITCH.x + PITCH.width * 0.6
      && world.state.ball.x < PITCH.x + PITCH.width * 0.88;
    const found = simulate(world, attacking, LIMIT_SECONDS, true);
    if (!found) simulate(world, () => world.state.time > PLAY_SECONDS, 30, true);
    // The ticker only shows a fresh line: if the last one aged out on the way
    // here, stage the attack the frame is showing — half a second in, so the
    // slide-in has finished and the line reads at full strength.
    if (world.state.time - world.state.commentary.born > 2) {
      world.state.commentary = { text: 'Serangan berbahaya! Ember FC menekan.', born: world.state.time - 0.5 };
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'goal') {
    // Play until somebody scores; the world freezes mid-celebration for the shot.
    const scored = simulate(world, () => world.state.phase === 'goal', LIMIT_SECONDS, true);
    if (!scored) {
      // A goalless simulation is still a match in progress; nudge the ball into the
      // net by hand so the goal frame exists for every seed.
      const s = world.state;
      s.ball.x = 70 + 1140 + 4;
      s.ball.y = 96 + 556 / 2;
      s.ball.vx = 200; s.ball.vy = 0;
      world.step(SAMPLE, null);
    }
    // Freeze mid-celebration, not on the first frame: the GOAL! banner slides in
    // over the first 0.26 s, so a first-frame freeze would show an empty band.
    // Advance ~0.8 s into the 2.6 s celebration — banner fully in, confetti spread.
    for (let i = 0; i < Math.floor(0.8 / SAMPLE) && world.state.phase === 'goal'; i += 1) {
      world.step(SAMPLE, null);
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'end') {
    // A full match: step directly (not attract mode, which holds the clock) until
    // the whistle blows.
    const steps = Math.floor((MATCH_SECONDS + 30) / SAMPLE);
    for (let i = 0; i < steps; i += 1) {
      world.step(SAMPLE, null);
      if (world.state.phase === 'over') break;
    }
    return { screen: SCREEN_OVER, best: '' };
  }
  simulate(world, () => world.state.time > MENU_SECONDS, LIMIT_SECONDS);
  // The menu shot is the team-select screen: Solar Strikers, 4-3-3, attacking.
  return { screen: SCREEN_SELECT, best: '', select: { team: 1, formation: 1, tactic: 0, row: 0 } };
}
