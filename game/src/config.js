// Tuning/colours; fixed 1280x720 logical pitch, renderer scales it.
export const FIELD = { width: 1280, height: 720 };
export const PITCH = { x: 70, y: 96, width: 1140, height: 556 };
export const GOAL = { mouth: 150, depth: 30, post: 5 };
export const STEP = 1 / 60;
export const MATCH_SECONDS = 120;
export const CELEBRATION_SECONDS = 2.6;

export const PLAYER = { radius: 16, speed: 255, sprint: 335, accel: 2600, shotPower: 720, passPower: 420, dribbleGap: 15 };
export const BALL = { radius: 10, friction: 1.05, groundFriction: 1.33, airFriction: 0.15, spinDecay: 2.77, magnus: 0.35, trapSpeed: 240, maxSpeed: 900 };
export const SHOT = { minPower: 500, maxPower: 860, chargeTime: 0.6, minCharge: 0.32 };
export const TACKLE = { range: 24, lungeSpeed: 440, lungeTime: 0.2, cooldown: 2.2, stumbleTime: 0.45, stumbleSlow: 0.55, stealPop: 430, stealChance: 0.52 };
export const STAMINA = { max: 100, sprintDrain: 10, lungeCost: 8, regenIdle: 12, regenMove: 8, tiredBelow: 25, tiredMul: 0.92, exhaustedBelow: 10, exhaustedMul: 0.85 };
export const SETPIECE = { aimTime: 2.5, aiWait: 0.8, lift: 120 };
export const FOUL = { behind: 0.42, side: 0.25, front: 0.1, wall: 92 };

export const VENUES = {
  day: {
    label: 'Day',
    skyTop: '#2f6fb2', skyHorizon: '#bfe3f5', stands: '#1d3a24', standDark: '#122a18',
    pitchA: '#4db877', pitchB: '#45ab6e', flood: 0.12,
  },
  sunset: {
    label: 'Sunset',
    skyTop: '#3a1e3e', skyHorizon: '#e2703a', stands: '#12291c', standDark: '#0d1f14',
    pitchA: '#41a55f', pitchB: '#38965a', flood: 0.5,
  },
  night: {
    label: 'Night',
    skyTop: '#0b1026', skyHorizon: '#1c2a52', stands: '#0d1a12', standDark: '#081208',
    pitchA: '#2f7a48', pitchB: '#2a6e42', flood: 0.8,
  },
};
export const TIMES = [{ id: 'day', label: 'Day' }, { id: 'sunset', label: 'Sunset' }, { id: 'night', label: 'Night' }];
export const WEATHERS = [{ id: 'clear', label: 'Clear' }, { id: 'rain', label: 'Rain' }];
export const RAIN = { count: 110, front: 44, fall: 640, wind: 90 };
export const FEEL = { shakeGoal: 11, shakeShot: 4, hitStopKick: 0.05, hitStopGoal: 0.12, flashGoal: 0.5 };
export const TRAIL = { life: 0.22, minSpeed: 350, maxPoints: 14, width: 7 };
export const MOTES = { count: 56, front: 14, drift: 12 };
export const TOAST = { hold: 2.8, slide: 0.26, fade: 0.3, width: 300 };
export const BARK = { cooldown: 4, callChance: 0.25, shoutLife: 1.8, callLife: 1.2 };

export const DIFFICULTY = {
  easy: { label: 'Amateur', speed: 0.92, decide: 0.28, aim: 42, shootRange: 340, press: 0.85, gkPredict: 0.18, chasers: 2 },
  normal: { label: 'Pro', speed: 0.98, decide: 0.24, aim: 28, shootRange: 420, press: 0.9, gkPredict: 0.08, chasers: 2 },
  hard: { label: 'Legend', speed: 1.03, decide: 0.17, aim: 21, shootRange: 400, press: 1.05, gkPredict: 0.30, chasers: 3 },
};

export const ALLY_SKILL = { speed: 0.99, decide: 0.22, aim: 28, shootRange: 420, press: 0.92, gkPredict: 0.12, chasers: 2 };

export const TEAM = {
  home: { name: 'Ember FC', short: 'EMB', colour: '#ff6b35', dark: '#c73e1d', trim: '#ffd166' },
  away: {
    name: 'Azure Rovers', short: 'AZR', colour: '#2f7de1', dark: '#1b4f9c', trim: '#aee2ff',
    squad: ['Ren Calder', 'Ivo Marin', 'Pavel Shore', 'Luka Frost', 'Adrian Vale', 'Nils Ferro', 'Owen Lark'],
  },
};

export const TEAMS = [
  {
    id: 'ember', name: 'Ember FC', short: 'EMB', colour: '#ff6b35', dark: '#c73e1d', trim: '#ffd166',
    spd: 3, atk: 3, def: 3, style: 'Balanced', desc: 'The sunset side — solid at everything, special at nothing.',
    squad: ['Milo Hart', 'Theo Vale', 'Juno Park', 'Rafi Cole', 'Nico Reyes', 'Luca Fern', 'Ezra Bloom'],
    skill: ALLY_SKILL,
  },
  {
    id: 'solar', name: 'Solar Strikers', short: 'SOL', colour: '#ffc93c', dark: '#a86f00', trim: '#fff3c4',
    spd: 5, atk: 4, def: 2, style: 'Pace', desc: 'Blistering pace, shoots early, leaves gaps behind.',
    squad: ['Sol Mercer', 'Kai Bright', 'Leo Voss', 'Finn Arlo', 'Dario Sun', 'Ilya Dawn', 'Maro Flint'],
    skill: { ...ALLY_SKILL, speed: 1.05, aim: 24, shootRange: 460, press: 0.95 },
  },
  {
    id: 'harbour', name: 'Harbour United', short: 'HAR', colour: '#37b6a8', dark: '#1d7a6e', trim: '#c8fff4',
    spd: 2, atk: 2, def: 5, style: 'Wall', desc: 'A wall at the back — a keeper who reads everything.',
    squad: ['Bram Holt', 'Owen Tide', 'Silas Reed', 'Noah Quay', 'Eli Mariner', 'Tomas Reef', 'Hugo Vale'],
    skill: { ...ALLY_SKILL, speed: 0.97, aim: 30, shootRange: 400, press: 0.95, gkPredict: 0.25 },
  },
  {
    id: 'cinder', name: 'Cinder Wolves', short: 'CIN', colour: '#b678e8', dark: '#6d3a9e', trim: '#ecd9ff',
    spd: 3, atk: 5, def: 3, style: 'Power', desc: 'Heavy shots from anywhere — the keeper hates them.',
    squad: ['Ash Corvin', 'Rook Hale', 'Vera Flint', 'Kian Pyre', 'Dante Wolf', 'Orin Slate', 'Rune Ash'],
    skill: { ...ALLY_SKILL, aim: 22, shootRange: 480, press: 1.0, speed: 0.98 },
  },
];

export const FORMATION = [
  { role: 'GK', x: 0.03, y: 0.5 }, { role: 'DF', x: 0.28, y: 0.26 }, { role: 'DF', x: 0.28, y: 0.74 },
  { role: 'FW', x: 0.55, y: 0.32 }, { role: 'FW', x: 0.55, y: 0.68 },
];
export const FORMATIONS = [
  { id: '442', label: '4-4-2', tag: 'Balanced', desc: 'Two banks, two up front — the shape the team knows.', slots: FORMATION },
  {
    id: '433', label: '4-3-3', tag: 'Attacking', desc: 'Midfield pushed high, one striker on the shoulder.',
    slots: [
      { role: 'GK', x: 0.03, y: 0.5 }, { role: 'DF', x: 0.22, y: 0.5 }, { role: 'MF', x: 0.45, y: 0.28 },
      { role: 'MF', x: 0.45, y: 0.72 }, { role: 'FW', x: 0.62, y: 0.5 },
    ],
  },
  {
    id: '352', label: '3-5-2', tag: 'Defensive', desc: 'Three at the back, one lone striker to hold up.',
    slots: [
      { role: 'GK', x: 0.03, y: 0.5 }, { role: 'DF', x: 0.24, y: 0.24 }, { role: 'DF', x: 0.24, y: 0.5 },
      { role: 'DF', x: 0.24, y: 0.76 }, { role: 'FW', x: 0.55, y: 0.5 },
    ],
  },
];

export const TACTICS = [
  { id: 'attacking', label: 'Attacking', desc: 'Players push up, shots fly earlier.', ahead: 260, shootP: 0.85, rangeMul: 1.15 },
  { id: 'balanced', label: 'Balanced', desc: 'Hold the shape, pick the moment.', ahead: 190, shootP: 0.75, rangeMul: 1 },
  { id: 'defensive', label: 'Defensive', desc: 'Stay compact, shoot only when sure.', ahead: 120, shootP: 0.6, rangeMul: 0.85 },
];

export const COMMENTARY = { hold: 3.5 };

export const PALETTE = {
  stands: '#12291c', standDark: '#0d1f14', skyTop: '#3a1e3e', skyHorizon: '#e2703a',
  pitchA: '#41a55f', pitchB: '#38965a', line: 'rgba(255,255,255,0.85)', net: 'rgba(255,255,255,0.55)',
  post: '#f4f6f8', ball: '#f8f9fa', ballPanel: '#22262b', text: '#f4f6f8', muted: '#b9c4b0',
  panel: 'rgba(10, 26, 18, 0.82)', banner: '#ffd166', shadow: 'rgba(0,0,0,0.28)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'sunset-strikers.best';
export const CUP_KEY = 'sunset-strikers.cup';
export const CAREER_KEY = 'sunset-strikers.career';
export const BADGES = [
  { id: 'first-win', label: 'First Win', mark: '★' },
  { id: 'clean-sheet', label: 'Clean Sheet', mark: '◆' },
  { id: 'hat-trick', label: 'Hat-Trick', mark: '⚽' },
  { id: 'comeback', label: 'Comeback', mark: '↺' },
  { id: 'fair-play', label: 'Fair Play', mark: '♥' },
  { id: 'cup-champion', label: 'Cup Champion', mark: '♛' },
];
export function blankCareer() {
  return { matches: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0, cups: 0, cleanSheets: 0, badges: [] };
}
export function normalizeCareer(raw) {
  const c = blankCareer();
  if (!raw || typeof raw !== 'object') return c;
  for (const k of Object.keys(c)) {
    if (k !== 'badges') c[k] = Math.max(0, Math.floor(Number(raw[k]) || 0));
  }
  const valid = new Set(BADGES.map((b) => b.id));
  c.badges = [...new Set(Array.isArray(raw.badges) ? raw.badges.filter((id) => valid.has(id)) : [])];
  return c;
}
export function applyCareerResult(raw, result) {
  const career = normalizeCareer(raw);
  const { home, away } = result.score;
  career.matches += 1; career.gf += home; career.ga += away;
  if (home > away) career.wins += 1;
  else if (home === away) career.draws += 1;
  else career.losses += 1;
  if (away === 0) career.cleanSheets += 1;
  if (result.champion) career.cups += 1;
  const earned = [
    home > away && 'first-win', away === 0 && 'clean-sheet', result.hatTrick && 'hat-trick',
    result.comeback && home > away && 'comeback',
    home > away && !result.cards && result.fouls <= 1 && 'fair-play',
    result.champion && 'cup-champion',
  ].filter(Boolean);
  const newBadges = earned.filter((id) => !career.badges.includes(id));
  career.badges.push(...newBadges);
  return { career, newBadges };
}

export const CUP_ROUNDS = [
  { id: 'quarter-final', label: 'Quarter-final', short: 'QF' },
  { id: 'semi-final', label: 'Semi-final', short: 'SF' },
  { id: 'final', label: 'Final', short: 'FINAL' },
];

export function nextCupRound(round, score) {
  const current = Math.max(0, Math.min(CUP_ROUNDS.length - 1, round || 0));
  if (score.home > score.away) {
    return current === CUP_ROUNDS.length - 1
      ? { round: 0, outcome: 'champion', champion: true }
      : { round: current + 1, outcome: 'advanced', champion: false };
  }
  if (score.home === score.away) return { round: current, outcome: 'draw', champion: false };
  return { round: 0, outcome: 'eliminated', champion: false };
}

export const ANALYTICS = { momentumBins: 24 };
