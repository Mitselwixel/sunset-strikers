// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time. On the
// title screen the match plays itself as an attract mode.
//
// ?seed=N fixes the match. ?shot=menu|play|goal|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, CUP_KEY, CUP_ROUNDS, DIFFICULTY, FEEL, FORMATIONS, STEP, TACTICS, TEAMS, TIMES, WEATHERS, nextCupRound } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_KICK, EVENT_OVER, EVENT_SAVE, EVENT_WHISTLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, ACTION_SWITCH, ACTION_TACKLE, ACTION_THROUGH, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_SELECT, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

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

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function readCup() {
  try {
    const round = Number.parseInt(window.localStorage.getItem(CUP_KEY) ?? '', 10);
    return Number.isInteger(round) ? Math.max(0, Math.min(CUP_ROUNDS.length - 1, round)) : 0;
  } catch {
    return 0;
  }
}

function saveCup(round) {
  try {
    window.localStorage.setItem(CUP_KEY, String(round));
  } catch {
    // Storage can be off: the cup run then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, { select: scene.select, cupResult: scene.cupResult });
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
  let accumulator = 0;
  let last = performance.now();
  // The team-select screen's picks: team, formation, tactic, venue, cup stage.
  const selection = { team: 0, formation: 0, tactic: 1, time: 1, rain: 0, row: 0, cupRound: readCup() };
  let cupResult = null;
  world.setSelection(selection);
  // Hit-stop (game-dna): the world freezes briefly on a hard kick and longer
  // on a goal, so the impact lands before play resumes.
  let hitStop = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and goals.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    audio.click();
    cupResult = null;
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
    const cupLine = cupResult.champion
      ? 'Sunset Cup champions!'
      : cupResult.outcome === 'advanced'
        ? `Through to the ${CUP_ROUNDS[cupResult.round].label}.`
        : cupResult.outcome === 'draw'
          ? `The ${world.state.cup.label} will be replayed.`
          : 'Cup run over.';
    announce(`Full time. ${world.state.homeTeam.name} ${s.home}, ${world.state.awayTeam.name} ${s.away}. ${cupLine}`);
  }

  function handleEvents(events) {
    if (events & EVENT_KICK) {
      audio.kick();
      hitStop = Math.max(hitStop, FEEL.hitStopKick);
      renderer.shake(FEEL.shakeShot);
    }
    if (events & EVENT_SAVE) audio.bounce();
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
      // Frozen: the frame still draws, the world does not advance.
      hitStop -= frameDt;
      accumulator = 0;
      renderer.draw(world.state, screen, best, { charge: input.charge(), difficulty, select: selection, cupResult });
      return;
    }
    accumulator += frameDt;
    // One-shot actions are consumed here, once per frame, before the world steps.
    let actions = input.takeActions();
    // Difficulty (1/2/3) only moves the opposition, and only on the title
    // screen — on the select screen the same keys pick a team.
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
        screen = SCREEN_SELECT;
        world.setSelection(selection);
        announce(`Sunset Cup ${CUP_ROUNDS[selection.cupRound].label}. Pick your team, formation and tactics, then kick off.`);
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
        // The click that opened this screen must not also pick a card on it.
        input.takeClick();
        input.takeMenu();
      }
    } else if (screen === SCREEN_SELECT) {
      // Clicks hit-test the cards first; a click never also confirms a row.
      const click = input.takeClick();
      if (click) {
        const hit = renderer.hitSelect(click.x, click.y);
        if (hit) {
          if (hit.kind === 'kickoff') startGame();
          else if (hit.kind === 'team') { selection.team = hit.index; selection.row = 0; }
          else if (hit.kind === 'formation') { selection.formation = hit.index; selection.row = 1; }
          else if (hit.kind === 'tactic') { selection.tactic = hit.index; selection.row = 2; }
          else if (hit.kind === 'time') { selection.time = hit.index; selection.row = 3; }
          else if (hit.kind === 'rain') { selection.rain = hit.index; selection.row = 4; }
        }
        actions &= ~(ACTION_CONFIRM | ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
      const digit = input.takeDigit();
      if (digit && digit >= 1 && digit <= 4) { selection.team = digit - 1; selection.row = 0; }
      for (const key of input.takeMenu()) {
        if (key === 'up') selection.row = (selection.row + 5) % 6;
        else if (key === 'down') selection.row = (selection.row + 1) % 6;
        else if (key === 'left' || key === 'right') {
          // Rows: 0 team, 1 formation, 2 tactic, 3 time of day, 4 weather.
          if (selection.row < 5) {
            const dir = key === 'left' ? -1 : 1;
            const fields = ['team', 'formation', 'tactic', 'time', 'rain'];
            const counts = [TEAMS.length, FORMATIONS.length, TACTICS.length, TIMES.length, WEATHERS.length];
            const field = fields[selection.row];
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
        screen = SCREEN_SELECT;
        world.setSelection(selection);
        announce(`Sunset Cup ${CUP_ROUNDS[selection.cupRound].label}. Pick your team, formation and tactics, then kick off.`);
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
        input.takeClick();
        input.takeMenu();
      }
    } else if (screen === SCREEN_PLAY) {
      // A goal replay is render-only: any confirm/shoot/pass skips it and the
      // conceding team kicks off. The click that skips is consumed here, so it
      // never also fires a shot.
      if (world.state.phase === 'replay' && (actions & (ACTION_CONFIRM | ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH))) {
        world.skipReplay();
        actions &= ~(ACTION_CONFIRM | ACTION_SHOOT | ACTION_PASS | ACTION_THROUGH | ACTION_SWITCH);
      }
      if (actions & ACTION_SWITCH) {
        if (world.switchControlled()) announce(`Now controlling ${world.state.players[world.state.controlled].name}.`);
        actions &= ~ACTION_SWITCH;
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
    // During a goal replay the renderer paints the position-buffer frame, not
    // the live (frozen) world — render-only, the world does not change.
    const st = world.state;
    const view = st.phase === 'replay' && st.replayFrame
      ? { ...st, players: st.replayFrame.players, ball: st.replayFrame.ball, score: st.replayFrame.score, shots: st.replayFrame.shots, clock: st.replayFrame.clock, trail: [] }
      : st;
    renderer.draw(view, screen, best, { charge: input.charge(), difficulty, select: selection, cupResult });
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
