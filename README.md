# Sunset Strikers

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Mitselwixel/sunset-strikers/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Mitselwixel/sunset-strikers/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A 5-a-side arcade soccer game that plays offline in a desktop browser from its own
static files — built for the [make.fun](https://make.fun/c/best-soccer-game-20261207-1600)
"Best Soccer Game" bounty.

**Ember FC vs Azure Rovers**, under the floodlights, in front of a bouncing crowd.
Two-minute matches, real ball physics, an AI opponent that dribbles, passes and
shoots, goalkeepers who read the ball and cut off shots, goal celebrations with
confetti, and a full-time whistle with a result screen. Three difficulties
(Amateur / Pro / Legend, keys 1/2/3) move only the opposition — reaction time,
pressing, finishing, keeper prediction — so the same match plays differently at
each level. Hold Space to charge a shot and bend it with spin; a hard kick
freezes the world for a beat, the camera shakes, and a goal washes the field
in light.

Before kick-off, pick your side: four teams with different ratings (Ember FC,
Solar Strikers, Harbour United, Cinder Wolves), three formations (4-4-2, 4-3-3,
3-5-2) and three tactics (attacking, balanced, defensive) — the shape and the
tactic really change how your team plays. During the match a live stats strip
shows shots, possession and passes, a commentary ticker calls the big moments,
and full time brings a stats table with the scorers.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server — `node serve.ts` serves it on http://localhost:8080). No network requests,
no build step, no external assets; every sound is synthesised in code.

| Control | Action |
| --- | --- |
| Enter / click (title) | Open the team-select screen |
| ↑ ↓ ← → (team select) | Choose a row, change the pick |
| 1–4 (team select) | Pick a team directly |
| Enter (team select) | Confirm the row / kick off |
| Esc (team select) | Back to the title screen |
| WASD / arrow keys | Move (you control the ringed player nearest the ball) |
| Space (hold) | Charge a shot — release to shoot, harder and with more bend the longer you hold (aim with the pointer, or up/down to pick a corner) |
| X | Pass to the most open teammate |
| Click | Shoot towards the pointer |
| Shift | Sprint |
| 1 / 2 / 3 (title) | Difficulty: Amateur / Pro / Legend (opposition only) |
| P / Esc | Pause |
| M | Mute |
| Enter (full time) | Pick a team and play again |

Win the ball, work it up the pitch, and beat the keeper before the clock runs out.
The match ends at full time — the result screen shows the score and lets you run
it back.

## Layout

- `game/` — the playable game as static files (`index.html` + ES modules under `src/`)
- `game/src/world.js` — rules: physics, AI, goals, clock, kickoffs, teams/formations/tactics, match stats and the commentary ticker
- `game/src/render.js` — canvas drawing: pitch, stands, crowd, scoreboard, team-select screen, HUD stats, full-time stats table, screens
- `game/src/audio.js` — synthesised sound effects (WebAudio, no audio files)
- `scripts/batch.mjs` — headless batch runner: AI-vs-AI matches per difficulty, for tuning
- `screenshots/` — real renders of the game's own code
- `main.ts` — hands the game in to make.fun (copies `game/` and `screenshots/`, writes `dossier.json`)
- `vendor/makefun-game.ts` — the make.fun dossier library, copied from the kit unchanged

## License

MIT — see [LICENSE](LICENSE).
