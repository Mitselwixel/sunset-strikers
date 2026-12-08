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
  /** Speed below which the ball counts as loose for a trap. */
  trapSpeed: 240,
  maxSpeed: 900,
};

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
