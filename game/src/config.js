// Every tuning number and colour in one place. The pitch is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on screen size.
// Sunset Strikers: 5-a-side arcade soccer, Ember FC (home, left) vs Azure Rovers (away, right).

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle, inside the stands border. */
export const PITCH = { x: 70, y: 96, width: 1140, height: 556 };
/** Goal mouths: centred on the pitch's vertical middle. */
export const GOAL = { mouth: 150, depth: 30, post: 5 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match, in seconds of play (the clock pauses for goal celebrations). */
export const MATCH_SECONDS = 120;
/** How long the GOAL! banner and confetti last before the kickoff resumes. */
export const CELEBRATION_SECONDS = 2.6;

export const PLAYER = {
  radius: 16,
  speed: 255,
  sprint: 335,
  accel: 2600,
  /** How hard a shot leaves the foot. */
  shotPower: 720,
  /** A pass is softer, so a teammate can take it. */
  passPower: 420,
  /** Dribble touch: how far ahead of the carrier the ball sits. */
  dribbleGap: 15,
};

export const BALL = {
  radius: 10,
  /** Rolling friction, per second (velocity *= exp(-friction * dt)). */
  friction: 1.05,
  /** Ground friction, per second — a rolling ball slows down fast. */
  groundFriction: 1.33,
  /** Air friction, per second — a lofted ball keeps almost all of its pace. */
  airFriction: 0.15,
  /** How fast ball spin dies, per second (spin *= exp(-spinDecay * dt)). */
  spinDecay: 2.77,
  /** Magnus: lateral acceleration per unit of spin and speed (1/s^2). */
  magnus: 0.35,
  /** Speed below which the ball counts as loose for a trap. */
  trapSpeed: 240,
  maxSpeed: 900,
};

/** Charge-shot tuning: holding shoot builds power over CHARGE_TIME seconds. */
export const SHOT = {
  minPower: 500,
  maxPower: 860,
  chargeTime: 0.6,
  /** A tap still leaves with at least this much charge (0..1). */
  minCharge: 0.32,
};

/** Tackle duel (Touchline, smallest working version): a lunge at the carrier. */
export const TACKLE = {
  /** How close the tackler must get to the ball to win it, px. */
  range: 24,
  /** Burst speed during the lunge, px/s. */
  lungeSpeed: 440,
  /** How long the lunge lasts, seconds. */
  lungeTime: 0.2,
  /** Seconds before the next attempt. */
  cooldown: 2.2,
  /** Slow time after a missed tackle, seconds. */
  stumbleTime: 0.45,
  /** Speed multiplier while stumbling. */
  stumbleSlow: 0.55,
  /** How hard the ball pops loose on a steal, px/s. */
  stealPop: 430,
  /** Chance a lunge that reaches the ball actually wins it (timing). */
  stealChance: 0.45,
};

/** Game-feel tuning (game-dna: shake, hit-stop, flash). */
export const FEEL = {
  shakeGoal: 11,
  shakeShot: 4,
  hitStopKick: 0.05,
  hitStopGoal: 0.12,
  flashGoal: 0.5,
};

/** Ribbon trail (game-dna ribbon-trails): a tapered ribbon behind a fast
 * loose ball — a bright core over a soft glow, fading in 0.22 s. Drawing
 * only: it never moves the ball or changes a rule. */
export const TRAIL = {
  /** Seconds a trail point lives (the module's life, 220 ms). */
  life: 0.22,
  /** px/s before the ball leaves a trail (a carrier never reaches it). */
  minSpeed: 350,
  maxPoints: 14,
  /** Ribbon width at the ball, tapering to 1 px at the tail. */
  width: 7,
};

/** Sunset dust motes (game-dna weather-particles, dust kind): warm specks
 * drifting in the floodlight over the whole ground, in two depths — most
 * behind the players, a few faint ones in front. Pure function of the world
 * clock, so a staged frame is always the same frame. */
export const MOTES = {
  count: 56,
  /** How many of them draw in front of the players (the rest draw behind). */
  front: 14,
  /** Slow drift with the evening wind, px/s (back layer; front drifts faster). */
  drift: 12,
};

/** Milestone toasts (game-dna toasts): top-right cards for a brace, a
 * hat-trick and a comeback — one card per milestone, never per frame. */
export const TOAST = {
  hold: 2.8,
  slide: 0.26,
  fade: 0.3,
  width: 300,
};

/** Bark bubbles (game-dna bark-bubbles): the scorer shouts on a goal, a
 * receiver sometimes calls for the ball. Decided by their own seeded random,
 * never the match random, so a bark can never change a result. */
export const BARK = {
  cooldown: 4,
  callChance: 0.25,
  shoutLife: 1.8,
  callLife: 1.2,
};

/**
 * Difficulty, after Touchline's table: the dial only ever moves the opposition
 * (Azure Rovers). Home (Ember FC) always plays at ALLY_SKILL, so the player
 * feels the difference instead of their own team changing under them.
 * speed: movement multiplier. decide: AI think interval, seconds.
 * aim: shot spread, px. shootRange: how close to shoot, px. press: chase speed.
 * gkPredict: goalkeeper prediction time, seconds (Predicted = Current + v * t).
 * chasers: how many outfielders press the ball at once.
 */
export const DIFFICULTY = {
  easy: { label: 'Amateur', speed: 0.92, decide: 0.28, aim: 42, shootRange: 340, press: 0.85, gkPredict: 0.18, chasers: 2 },
  normal: { label: 'Pro', speed: 0.98, decide: 0.24, aim: 28, shootRange: 420, press: 0.9, gkPredict: 0.08, chasers: 2 },
  hard: { label: 'Legend', speed: 1.03, decide: 0.17, aim: 21, shootRange: 400, press: 1.05, gkPredict: 0.30, chasers: 3 },
};

/** The player's own team-mates play at a fixed, competent level. */
export const ALLY_SKILL = { speed: 0.99, decide: 0.22, aim: 28, shootRange: 420, press: 0.92, gkPredict: 0.12, chasers: 2 };

export const TEAM = {
  home: { name: 'Ember FC', short: 'EMB', colour: '#ff6b35', dark: '#c73e1d', trim: '#ffd166' },
  away: { name: 'Azure Rovers', short: 'AZR', colour: '#2f7de1', dark: '#1b4f9c', trim: '#aee2ff' },
};

/** Formation slots, as fractions of the pitch from the team's own goal (x) and width (y). */
export const FORMATION = [
  { role: 'GK', x: 0.03, y: 0.5 },
  { role: 'DF', x: 0.28, y: 0.26 },
  { role: 'DF', x: 0.28, y: 0.74 },
  { role: 'FW', x: 0.55, y: 0.32 },
  { role: 'FW', x: 0.55, y: 0.68 },
];

export const PALETTE = {
  stands: '#12291c',
  standDark: '#0d1f14',
  /** Sunset sky over the far stand: purple dusk melting into orange horizon. */
  skyTop: '#3a1e3e',
  skyHorizon: '#e2703a',
  pitchA: '#41a55f',
  pitchB: '#38965a',
  line: 'rgba(255,255,255,0.85)',
  net: 'rgba(255,255,255,0.55)',
  post: '#f4f6f8',
  ball: '#f8f9fa',
  ballPanel: '#22262b',
  text: '#f4f6f8',
  muted: '#b9c4b0',
  panel: 'rgba(10, 26, 18, 0.82)',
  banner: '#ffd166',
  shadow: 'rgba(0,0,0,0.28)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (biggest home win) is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-strikers.best';
