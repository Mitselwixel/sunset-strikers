// Headless batch runner (soccer-js pattern): simulate full AI-vs-AI matches
// with no browser, sweep the difficulty dial, and report the balance numbers
// so tuning is measured, not guessed.
//
//   node scripts/batch.mjs <world.js path> <difficulty> <matches> [seedBase]
//
// The world module is loaded from the path given, so the same runner measures
// the old commit (via a git worktree) and the new one. Both teams are AI:
// the input is null, so no player is human-controlled. Home (Ember) always
// plays at ALLY_SKILL; the difficulty only moves the opposition (Azure).
import { pathToFileURL } from 'node:url';
import { createRandom } from '../game/src/random.js';

const worldPath = process.argv[2];
const difficulty = process.argv[3] || 'normal';
const matches = Number.parseInt(process.argv[4] || '30', 10);
const seedBase = Number.parseInt(process.argv[5] || '1000', 10);

const { createWorld } = await import(pathToFileURL(worldPath).href);
const STEP = 1 / 60;
const MAX_STEPS = 24000; // 400 s of simulated time, far past a 120 s match

const totals = { home: 0, away: 0, shotsHome: 0, shotsAway: 0, withGoal: 0, fouls: 0, cards: 0 };
let homeWin = 0; let draw = 0; let awayWin = 0;

for (let m = 0; m < matches; m += 1) {
  const world = createWorld(createRandom(seedBase + m), { difficulty });
  let steps = 0;
  while (world.state.phase !== 'over' && steps < MAX_STEPS) {
    world.step(STEP, null);
    steps += 1;
  }
  if (world.state.phase !== 'over') throw new Error(`match ${m} never ended after ${MAX_STEPS} steps`);
  const s = world.state.score;
  totals.home += s.home; totals.away += s.away;
  totals.shotsHome += world.state.shots.home; totals.shotsAway += world.state.shots.away;
  totals.fouls += (world.state.stats.fouls?.home || 0) + (world.state.stats.fouls?.away || 0);
  totals.cards += (world.state.stats.cards?.home || 0) + (world.state.stats.cards?.away || 0);
  if (s.home + s.away > 0) totals.withGoal += 1;
  if (s.home > s.away) homeWin += 1;
  else if (s.home < s.away) awayWin += 1;
  else draw += 1;
}

const out = {
  world: worldPath,
  difficulty,
  matches,
  homeGoalsPerMatch: +(totals.home / matches).toFixed(2),
  awayGoalsPerMatch: +(totals.away / matches).toFixed(2),
  totalGoalsPerMatch: +((totals.home + totals.away) / matches).toFixed(2),
  homeShotsPerMatch: +(totals.shotsHome / matches).toFixed(1),
  awayShotsPerMatch: +(totals.shotsAway / matches).toFixed(1),
  foulsPerMatch: +(totals.fouls / matches).toFixed(2),
  cardsPerMatch: +(totals.cards / matches).toFixed(2),
  homeWin, draw, awayWin,
  pctMatchesWithGoal: Math.round((totals.withGoal / matches) * 100),
};
console.log(JSON.stringify(out));
