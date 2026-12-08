// Boot/loop: fixed 1/60 steps; title is attract mode.
// ?seed=N fixes match; ?shot=menu|play|goal|end stages a scene, sets __shotReady.
import { BADGES, BEST_KEY, CAREER_KEY, CUP_KEY, CUP_ROUNDS, DIFFICULTY, FEEL, FORMATIONS, STEP, TACTICS, TEAMS, TIMES, WEATHERS, applyCareerResult, nextCupRound, normalizeCareer } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FOUL, EVENT_GOAL, EVENT_KICK, EVENT_OVER, EVENT_SAVE, EVENT_WHISTLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, ACTION_SUB, ACTION_SWITCH, ACTION_TACKLE, ACTION_THROUGH, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_SELECT, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25; // longer stalls (hidden tab) are dropped
const SELECT_FIELDS = ['team', 'formation', 'tactic', 'time', 'rain'];
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const canvas = document.getElementById('game');
const status = document.getElementById('status');
let difficulty = 'normal';
let world = createWorld(createRandom(seed), { difficulty });
const renderer = createRenderer(canvas);
const audio = createAudio();
function readStored(key) {
  try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
}
function saveStored(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* lasts this visit only */ }
}
const readBest = () => readStored(BEST_KEY);
const saveBest = (value) => saveStored(BEST_KEY, value);
function readCup() {
  const round = Number.parseInt(readStored(CUP_KEY), 10);
  return Number.isInteger(round) ? Math.max(0, Math.min(CUP_ROUNDS.length - 1, round)) : 0;
}
const saveCup = (round) => saveStored(CUP_KEY, String(round));
function readCareer() {
  try { return normalizeCareer(JSON.parse(readStored(CAREER_KEY) || 'null')); }
  catch { return normalizeCareer(null); }
}
const saveCareer = (career) => saveStored(CAREER_KEY, JSON.stringify(career));

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, {
      select: scene.select, cupResult: scene.cupResult, career: scene.career, newBadges: scene.newBadges,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toLogical(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let career = readCareer();
  let newBadges = [];
  let accumulator = 0;
  let last = performance.now();
  const selection = { team: 0, formation: 0, tactic: 1, time: 1, rain: 0, row: 0, cupRound: readCup() };
  let cupResult = null;
  world.setSelection(selection);
  let hitStop = 0;

  function announce(message) {
    status.textContent = message;
  }
  function openSelect() {
    screen = SCREEN_SELECT;
    world.setSelection(selection);
    announce(`Sunset Cup ${CUP_ROUNDS[selection.cupRound].label}. Pick your team, formation and tactics, then kick off.`);
    input.takeClick();
    input.takeMenu();
  }

  function startGame() {
    audio.unlock();
    audio.click();
    audio.whistle(false);
    cupResult = null;
    newBadges = [];
    world.setSelection(selection);
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Sunset Cup ${world.state.cup.label}. Kick off. ${world.state.homeTeam.name} versus ${world.state.awayTeam.name}, two minute match.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    const s = world.state.score;
    cupResult = nextCupRound(world.state.cup.round, s);
    selection.cupRound = cupResult.round;
    saveCup(selection.cupRound);
    if (s.home > s.away) {
      const line = `${world.state.homeTeam.short} ${s.home}–${s.away} ${world.state.awayTeam.short}`;
      if (!best) saveBest(line);
      best = readBest();
    }
    let runHome = 0; let runAway = 0; let trailed = false;
    for (const goal of world.state.scorers) {
      if (goal.team === 'home') runHome += 1; else runAway += 1;
      if (runHome < runAway) trailed = true;
    }
    const applied = applyCareerResult(career, {
      score: s,
      champion: Boolean(cupResult.champion),
      hatTrick: world.state.players.some((p) => p.team === 'home' && p.stats.goals >= 3),
      comeback: trailed,
      fouls: world.state.stats.fouls.home,
      cards: world.state.stats.cards.home,
    });
    career = applied.career;
    newBadges = applied.newBadges;
    saveCareer(career);
    const cupLine = cupResult.champion
      ? 'Sunset Cup champions!'
      : cupResult.outcome === 'advanced'
        ? `Through to the ${CUP_ROUNDS[cupResult.round].label}.`
        : cupResult.outcome === 'draw'
          ? `The ${world.state.cup.label} will be replayed.`
          : 'Cup run over.';
    const badgeLine = newBadges.length
      ? ` New badge${newBadges.length > 1 ? 's' : ''}: ${newBadges.map((id) => BADGES.find((b) => b.id === id)?.label).join(', ')}.`
      : '';
    announce(`Full time. ${world.state.homeTeam.name} ${s.home}, ${world.state.awayTeam.name} ${s.away}. ${cupLine}${badgeLine}`);
  }

  function handleEvents(events) {
    if (events & EVENT_KICK) {
      audio.kick();
      hitStop = Math.max(hitStop, FEEL.hitStopKick);
      renderer.shake(FEEL.shakeShot);
    }
    if (events & EVENT_SAVE) audio.save();
    if (events & EVENT_FOUL) {
      audio.foul();
      if (world.state.setpiece?.card) audio.card(world.state.setpiece.card === 'red');
      announce(world.state.commentary.text);
    }
    if (events & EVENT_GOAL) {
      audio.cheer();
      hitStop = Math.max(hitStop, FEEL.hitStopGoal);
      renderer.shake(FEEL.shakeGoal);
      renderer.flash();
      const s = world.state.score;
      announce(`Goal! ${world.state.players[world.state.scorerPlayer]?.name || 'Goal'} — ${world.state.homeTeam.name} ${s.home}, ${world.state.awayTeam.name} ${s.away}.`);
    }
    if (events & EVENT_WHISTLE) audio.whistle(true);
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (hitStop > 0) {
      hitStop -= frameDt;
      accumulator = 0;
      renderer.draw(world.state, screen, best, { charge: input.charge(), difficulty, select: selection, cupResult, career, newBadges });
      return;
    }
    accumulator += frameDt;
    let actions = input.takeActions();
    if (screen === SCREEN_TITLE) {
      const diff = input.takeDifficulty();
      if (diff && diff !== difficulty) {
        difficulty = diff;
        world.setDifficulty(diff);
        announce(`Difficulty ${DIFFICULTY[diff].label}. The cup opposition plays ${diff === 'easy' ? 'slower and softer' : diff === 'hard' ? 'faster and sharper' : 'at full pace'}.`);
      }
      input.takeDigit(); // drain a stray 1..4 so it never fires as a team pick later
    }
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) {
        openSelect();
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
    } else if (screen === SCREEN_SELECT) {
      // Clicks hit-test the cards first; a click never also confirms a row.
      const click = input.takeClick();
      if (click) {
        const hit = renderer.hitSelect(click.x, click.y);
        if (hit?.kind === 'kickoff') startGame();
        else if (hit) {
          selection[hit.kind] = hit.index;
          selection.row = SELECT_FIELDS.indexOf(hit.kind);
        }
        actions &= ~(ACTION_CONFIRM | ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
      const digit = input.takeDigit();
      if (digit && digit >= 1 && digit <= 4) { selection.team = digit - 1; selection.row = 0; }
      for (const key of input.takeMenu()) {
        if (key === 'up') selection.row = (selection.row + 5) % 6;
        else if (key === 'down') selection.row = (selection.row + 1) % 6;
        else if (key === 'left' || key === 'right') {
          if (selection.row < 5) {
            const dir = key === 'left' ? -1 : 1;
            const counts = [TEAMS.length, FORMATIONS.length, TACTICS.length, TIMES.length, WEATHERS.length];
            const field = SELECT_FIELDS[selection.row];
            const n = counts[selection.row];
            selection[field] = (selection[field] + dir + n) % n;
          }
        }
      }
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_TITLE;
        announce('Sunset Strikers. Press 1, 2 or 3 for difficulty, Enter or click to pick your team.');
      } else if (actions & ACTION_CONFIRM) {
        if (selection.row === 5) startGame();
        else selection.row += 1;
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
      if (screen === SCREEN_SELECT) world.setSelection(selection);
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) {
        openSelect();
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
    } else if (screen === SCREEN_PLAY) {
      // Any confirm/shoot/pass skips the replay.
      if (world.state.phase === 'replay' && (actions & (ACTION_CONFIRM | ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH))) {
        world.skipReplay();
        actions &= ~(ACTION_CONFIRM | ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
      if (actions & ACTION_SWITCH) {
        if (world.switchControlled()) announce(`Now controlling ${world.state.players[world.state.controlled].name}.`);
        actions &= ~ACTION_SWITCH;
      }
      if ((actions & ACTION_SUB) && ['play', 'setpiece'].includes(world.state.phase)) {
        announce(world.makeSubstitution('home') ? world.state.commentary.text : 'No substitutes left.');
        actions &= ~ACTION_SUB;
      }
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_SELECT) {
      while (accumulator >= STEP) {
        world.attract(STEP);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      const dir = input.direction();
      const pointer = input.pointer();
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        const frameInput = {
          mx: dir.x, my: dir.y,
          sprint: input.sprint(),
          shoot: Boolean(actions & ACTION_SHOOT),
          pass: Boolean(actions & ACTION_PASS),
          through: Boolean(actions & ACTION_THROUGH),
          tackle: Boolean(actions & ACTION_TACKLE),
          charge: input.shootCharge(),
          aimX: pointer ? pointer.x : undefined,
          aimY: pointer ? pointer.y : undefined,
        };
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_TACKLE);
        const events = world.step(STEP, frameInput);
        handleEvents(events);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    // Replay paints the buffered frame, not the frozen world.
    const st = world.state;
    const view = st.phase === 'replay' && st.replayFrame
      ? { ...st, players: st.replayFrame.players, referee: st.replayFrame.referee, ball: st.replayFrame.ball, score: st.replayFrame.score, shots: st.replayFrame.shots, clock: st.replayFrame.clock, trail: [] }
      : st;
    renderer.draw(view, screen, best, { charge: input.charge(), difficulty, select: selection, cupResult, career, newBadges });
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Strikers. Press 1, 2 or 3 for difficulty, Enter or click to pick your team.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
