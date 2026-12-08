// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time. On the
// title screen the match plays itself as an attract mode.
//
// ?seed=N fixes the match. ?shot=menu|play|goal|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, DIFFICULTY, FEEL, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_KICK, EVENT_OVER, EVENT_SAVE, EVENT_WHISTLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, ACTION_TACKLE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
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

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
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
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Kick off. Ember FC versus Azure Rovers, two minute match.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    const s = world.state.score;
    if (s.home > s.away) {
      const line = `Ember ${s.home}–${s.away} Azure`;
      if (!best) saveBest(line);
      best = readBest();
    }
    announce(`Full time. Ember FC ${s.home}, Azure Rovers ${s.away}.`);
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
      announce(`Goal! Ember FC ${s.home}, Azure Rovers ${s.away}.`);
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
      renderer.draw(world.state, screen, best, { charge: input.charge(), difficulty });
      return;
    }
    accumulator += frameDt;
    // One-shot actions are consumed here, once per frame, before the world steps.
    let actions = input.takeActions();
    // Difficulty (1/2/3) only moves the opposition; the title shows the pick.
    const diff = input.takeDifficulty();
    if (diff && diff !== difficulty) {
      difficulty = diff;
      world.setDifficulty(diff);
      announce(`Difficulty ${DIFFICULTY[diff].label}. Azure Rovers play ${diff === 'easy' ? 'slower and softer' : diff === 'hard' ? 'faster and sharper' : 'at full pace'}.`);
    }
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) {
        startGame();
        // The click that kicked off must not also fire a shot from the centre spot.
        actions &= ~(ACTION_SHOOT | ACTION_PASS);
      }
    } else if (screen === SCREEN_PLAY) {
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
    if (screen === SCREEN_TITLE) {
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
          tackle: Boolean(actions & ACTION_TACKLE),
          charge: input.shootCharge(),
          aimX: pointer ? pointer.x : undefined,
          aimY: pointer ? pointer.y : undefined,
        };
        actions &= ~(ACTION_SHOOT | ACTION_PASS | ACTION_TACKLE);
        const events = world.step(STEP, frameInput);
        handleEvents(events);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, { charge: input.charge(), difficulty });
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Strikers. Press 1, 2 or 3 for difficulty, Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
