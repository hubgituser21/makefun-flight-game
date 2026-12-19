# makefun-flight-game

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/hubgituser21/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/hubgituser21/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Ash Runners of Nusa Seruni** is a browser flight game. You fly a small amphibious floatplane, PK-ASR, around an invented volcanic archipelago while its volcano, Gunung Seruni, wakes up. You run supplies, drop crates and evacuate villagers from a jetty, all under falling ash.

![Short final into Lontar Field](screenshots/01-cover.jpg)

### The signature mechanic: ASH CLOUD

Volcanic ash cooks your engine. Inside the plume the exhaust temperature climbs:

- Power fades above 840 °C.
- At 950 °C the engine seizes and you are gliding.

An ash radar flashes ASH CLOUD AHEAD up to 900 m before you enter a cloud. Inside it, a big ASH CLOUD warning and the EGT gauge tell you how long you have left. Every sortie asks the same question: thread the gates through the veil, or climb and turn out and lose them?

### What's in it

- **7 sorties, 37 stages, 44 ring gates, 9 landings, 5 timed decisions.** The content counts are shown on the campaign screen.
- **Every sortie is flown to the end by a test autopilot**, through both options of every decision, before each release. Gate courses end with a steady turn onto the runway's centreline, so a player can fly them the way a real approach is flown.
- **Mission types:**
  - coast and ash gates
  - short-strip landings (Batu Hitam, 540 m, ends at a cliff)
  - water landings in lagoons and bays
  - parachute supply drops onto smoke markers
  - an evacuation: land in the bay, taxi to the jetty, board the villagers, take off heavy
  - a dead-stick glide after the engine seizes
  - lava-bomb dodging at dusk
- **Fuel and per-part damage.** Engine, both wings, floats and tail each have a health bar. A damaged wing makes the plane roll, and torn floats add drag. Fuel endurance is shown in minutes at the current power. Run dry on the water short of the jetty and the villagers row out and tow you in, for a penalty.
- **Forgiving stall:** a stall horn and an amber SLOW warning sound a few knots before the wing lets go, and the aircraft recovers on its own once you ease the nose down.
- **Numbered decision boxes:** press 1 or 2 before the timer runs out. Examples:
  - take all eight villagers and accept a long, heavy take-off run, or take five
  - climb out of the ash, or hold course and keep the gates
- **Campaign:** gold, silver and bronze medals against a reference score; credits buy 6 hangar upgrades (ash intake filter, long-range tank, reinforced floats, 300 hp engine, STOL wing cuffs, drop sight). Progress is saved in localStorage.
- **Cockpit HUD:**
  - speed tape, altitude tape and heading tape
  - 8 analog gauges: airspeed, attitude, altimeter, heading, vertical speed, tach, engine temp, fuel
  - mission checklist, fuel/EGT/damage panel
  - radio with painted portraits of four characters
  - minimap and keyboard bar
- **Everything is made in code:** terrain, the floatplane, palms, villages, ocean, sky, ash plume and Web Audio engine sounds. There are no asset files and no network requests. The only dependency is three.js 0.180.0, vendored in `game/vendor/`.

| | |
|---|---|
| ![Ash cloud](screenshots/02-ash-cloud.jpg) | ![Evacuation at the Seruni jetty](screenshots/03-evacuation.jpg) |
| ![Ember Run at dusk: lava down the north-east flank](screenshots/04-ember-run.jpg) | |

### Controls

| Key | Action |
|---|---|
| W / S | Pitch (W = nose down, S = pull up) |
| A / D | Roll |
| Q / E | Rudder, and steering on water or a runway |
| Shift / Ctrl | Throttle up / down (or the mouse wheel) |
| F | Flaps (up, 15°, 30°) |
| B | Brake |
| Space | Drop a crate |
| 1 / 2 | Choose an option in a decision box |
| X | Crank a dead engine |
| C | Camera (chase, far chase, wing) |
| P | Pause |
| R | Restart the sortie |

You can also hold the left mouse button and steer with the mouse.

## Run it

```sh
node serve.ts            # then open http://127.0.0.1:8080
```

Needs Node.js 22.18 or newer (it runs the TypeScript directly) and a WebGL browser. `game/` is plain static files, so any static file server works.

### Repository layout

- `game/` — the game: `index.html`, `styles.css`, `src/*.js` (one small module per system) and `vendor/` (three.js).
- `serve.ts` — a tiny local static server.
- `main.ts` — builds the make.fun dossier using `vendor/makefun-game.ts`, which is copied unchanged from the bounty kit.
- `screenshots/` — four unedited 1280×800 renders from the game's `?shot=` mode.
- `tools/`:
  - `shoot.mjs` takes the screenshots with headless Edge.
  - `playtest.mjs` runs an automated play-test of every sortie.
  - `sim-landing.mjs` is a headless flight-model check.
  - `autofly.mjs` flies every sortie to the end, through both options of each decision. Its autopilot (`autopilot-page.js`) runs inside the game page. It flies turning-circle paths into gates, runway and water approaches, drops, and glides with no engine.
  - `edge-render.mjs` starts headless Edge on the GPU (`ASH_RENDER=cpu` for software rendering) and always shuts it down.
  - `contact-sheet.mjs` lays the screenshots out the way the judge sees them.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
