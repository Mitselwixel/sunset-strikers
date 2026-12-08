# Sunset Strikers

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Mitselwixel/sunset-strikers/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Mitselwixel/sunset-strikers/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A 5-a-side arcade soccer game that plays offline in a desktop browser from its
own static files — built for the
[make.fun](https://make.fun/c/best-soccer-game-20261207-1600) "Best Soccer
Game" bounty.

**Win the Sunset Cup.** Every match is a cup tie: quarter-final, semi-final,
then the final. Win to advance, draw to replay the tie, lose and the run ends.
The cup stage is saved between visits, each round brings a different named
opponent, and lifting the trophy starts a fresh cup. A persistent **career
cabinet** also tracks matches, wins, goals, cups and clean sheets across
visits, with six unlockable badges — First Win, Clean Sheet, Hat-Trick,
Comeback, Fair Play and Cup Champion — shown before kick-off and at full time.
Matches last two minutes
under a sunset sky (or day / night, clear / rain — your pick), in a floodlit
broadcast stadium with tiered crowds, banner rails, floodlight towers and LED
hoardings. A golden-hour
broadcast grade washes the checker-mown pitch in warm light, with long
player shadows and rim-lit kits. Hosts **Bimo** (green cap and shirt,
glasses) and **Blob** (white, pink cheeks, riding Bimo's shoulder) welcome
you at team select, celebrate goals and lift the cup with you; the player
you control wears Bimo's green cap with Blob aboard. The footballers
themselves are athletic broadcast figures seen from behind in panelled
jerseys with collars, sleeve trim, shorts, striped socks and boots; every
shirt carries a clear surname above a big back number from the named squad.
Goalkeepers wear contrasting kits, and the referee is separately dressed. They sprint, lean,
tackle and celebrate, with
real ball physics: friction (rain makes the surface slicker, so passes and
shots skid on), spin and Magnus curve,
squash-and-stretch, predictive goalkeepers who read fast shots toward the
goal line, and an AI side that dribbles,
passes, presses and shoots.

Before kick-off, pick your side: four teams with different ratings and named
squads — five starters plus a two-player bench (Ember FC, Solar Strikers,
Harbour United, Cinder Wolves),
three 5-a-side formations (2-2, 1-2-1, 3-1), three tactics (attacking, balanced,
defensive) and the venue. The shape and tactic really change how your team
plays. Three difficulties (Amateur / Pro / Legend, keys 1/2/3) move only the
opposition — reaction time, pressing, finishing, keeper prediction.

On the pitch: charge shots and bend them (watch the sweet-spot marker),
slip through balls into space (the target ring shows where it is going),
burst past a defender with an **E skill flick** — beat him cleanly and it
is a nutmeg, with stamina cost and cooldown; AI carriers use the same move,
labelled on screen when it lands — switch player, tackle, sprint
on a stamina meter (a crisp three-pass chain restores a little stamina and
momentum; intercepting a pass launches a brief counterattack speed surge), and use a two-player bench
(B brings on fresh legs for your tiredest outfielder, with a fourth-official
board; the opposition substitutes too). Take real restarts —
throw-ins, corners and goal kicks with an aim arrow. A referee shadows play:
rough lunges are whistled as fouls, with defensive walls at free kicks,
penalties from the spot, yellow/red cards and sendings-off. Goals bring confetti, a
named-scorer banner and card (time, xG and live rating), crowd eruption and a
letterboxed render-only replay. A broadcast
camera tracks the ball and pushes in for dead balls, goals and replays, while
a live radar minimap keeps every player in view; nameplates identify the
controlled player and the ball carrier, and a synthesised crowd bed runs under whistles, card stings
and save reactions.
The live HUD
tracks shots, expected goals (xG), fouls, possession, momentum, win probability,
stamina, skill-move count and the controlled player's **live rating** (★, counted from goals,
chances, passes, tackles, saves, skill moves, fouls and cards; a gold star
marks any player in hot form at 7.8 or better), with a
commentary ticker calling the big moments by player name. The broadcast clock
counts up from kick-off, matching scorer times. Full time opens the
**Match Centre**: named scorers with their xG, man of the match with his
rating, the top three ratings, key moments (goals, cards and nutmegs), a momentum
graph, stat bars (shots, on target, xG, possession, pass accuracy, passes,
tackles, fouls/cards, saves) and a shot map — every number counted from the match just
played.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server — `node serve.ts` serves it on http://localhost:8080). No network
requests, no build step, no external assets; every sound is synthesised in
code.

| Control | Action |
| --- | --- |
| Enter / click (title) | Open the team-select screen |
| ↑ ↓ ← → (team select) | Choose a row, change the pick |
| 1–4 (team select) | Pick a team directly |
| Enter (team select) | Confirm the row / kick off |
| Esc (team select) | Back to the title screen |
| WASD / arrow keys | Move (you control the ringed player) |
| Space (hold) | Charge a shot — release to shoot, harder and with more bend the longer you hold |
| X | Pass to the most open teammate |
| V | Through ball — lead a runner into space |
| E | Skill flick — burst past a defender (nutmeg if he is beaten cleanly) |
| Q | Switch controlled player |
| B | Substitute — fresh legs for the tiredest outfielder (two per match) |
| C | Tackle |
| Click | Shoot towards the pointer |
| Shift | Sprint (drains stamina) |
| 1 / 2 / 3 (title) | Difficulty: Amateur / Pro / Legend (opposition only) |
| P / Esc | Pause / resume |
| M | Mute |
| Enter / Space / X / V (replay) | Skip the goal replay |
| Enter (full time) | Continue the cup — next tie, replay a draw, restart after a loss, or start a new cup as champions |

## Layout

- `game/` — the playable game as static files (`index.html` + ES modules under `src/`)
- `game/src/world.js` — rules: physics, AI, cup progression, set pieces, stamina, xG/momentum/shot-map analytics, commentary
- `game/src/render.js` — canvas drawing: pitch, stands, crowd, scoreboard, cup bracket, team select, HUD, Match Centre
- `game/src/shots.js` — screenshot scenes staged from simulated real matches
- `game/src/audio.js` — synthesised sound effects (WebAudio, no audio files)
- `scripts/batch.mjs` — headless batch runner: AI-vs-AI matches per difficulty, for tuning
- `screenshots/` — real renders of the game's own code
- `main.ts` — hands the game in to make.fun (copies `game/` and `screenshots/`, writes `dossier.json`)
- `vendor/makefun-game.ts` — the make.fun dossier library, copied from the kit unchanged

## License

MIT — see [LICENSE](LICENSE).
