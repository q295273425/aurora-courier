# Aurora Courier

A small mail plane, three sorties, and one runway called Skyhaven.
**Aurora Courier** is a complete flight game in static browser files:
chase or cockpit view over a sunset fjord, a red-rock canyon and a
rainy crosswind coast, threading glowing aurora rings and then landing
the mail home before the fuel or the hull runs out.

- **Three missions, three different goals.** *Aurora Ring Run* threads
  8 rings over the fjord under the northern lights; *Canyon Courier*
  carries the mail low through 9 canyon gates where scraping rock
  costs hull; *Storm Landing* crosses rain and an 11-knot crosswind
  to Skyhaven where only a slow, centred, gear-down, wings-level touchdown
  counts. Gold rings pay 300 against 180, dead-centre passes pay more.
- **Flying that rewards discipline.** Throttle sets speed, diving adds
  it, flaps and gear drag it away; controls go soft near the stall
  (42 kt), banked turns bleed height, full throttle drinks fuel, and
  an empty tank means gliding to the meadow. Damage, fuel, par time
  and landing quality all feed the score and the S–D grade.
- **Landings and crashes read as what happened.** Gear up, off the
  edge, too fast, or slammed in each get their own verdict; a greased
  centreline touchdown earns Skyhaven's applause and the best bonus —
  and touchdown is not the end: the courier rolls out down the runway,
  brakes biting, before the delivery panel comes up. PAPI lights beside
  the threshold show the glidepath honestly.
- **Instruments that look flown.** Heading tape, altitude and speed
  tapes, throttle/fuel/hull bars, gear/flap/wind lamps, a stall
  warning, and in cockpit view (C) lit gauges — artificial horizon,
  knots, altitude, heading — a moving yoke and a throttle quadrant.
- **The world turns with the nose.** The camera looks where the
  heading points and the horizon rolls in a bank, so turns swing rings,
  ridges and the runway across the windscreen. Canyon walls and fjord
  shoulders are drawn in strata bands from the same terrain height that
  damages the hull — the rock you see is the rock that bites. A beacon
  pillar marks the next ring, and a course-progress strip tracks every
  gate to the Skyhaven flag.
- **Clean runs pay.** Consecutive rings build a streak bonus (up to
  +150 a gate) shown in the HUD; one miss breaks the chain. The next
  gate wears a rotating dashed halo with sparkles, the ALT tape shows
  live vertical speed, and the runway carries touchdown-zone bars and
  distance-remaining boards for the rollout.
- **Look and sound.** Layered fjord ridges with snow-lit summits, aurora
  ribbons, a perspective river and fields, pines, lit houses, a
  control tower, windsock, sequenced runway edge lights, birds and a
  striped balloon; the courier plane banks, pitches, blinks its nav
  lights, gear legs, exhaust, wingtip contrails, a fluttering scarf,
  landing-light pool and a height-cue shadow; the cockpit adds
  GEAR/FLAP/STALL/FUEL annunciator lamps over glass-lit gauges.
  Engine hum
  follows the throttle; rings chime. All synthesized, zero network
  requests, no external assets.

Controls: arrows / A D steer, W S throttle, Space brake, F flaps,
G gear, C cockpit/chase, P pause, M mute, hold the mouse to steer, or
use the on-screen touch buttons (hold THR +/−, tap GEAR / FLAPS / CAM).
The engine hum follows the throttle and stops on pause and title.
Best score persists locally.

Play locally: `node serve.ts` then open http://localhost:8080
(or just open `game/index.html`).
Hand in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
Self-test: `node tools/selftest.mjs` (rules, every landing failure
mode, and an autopilot that flies all three missions ring to ring
and lands with the real physics).

Source layout: `game/src/logic.js` (pure rules shared by browser and
self-test: missions, courses, flight physics, ring scoring, fuel and
damage, terrain, landing judgement), `game/src/main.js` (chase and
cockpit rendering, terrain and sky, HUD instruments, sound, input,
screenshot staging), `game/style.css`, `game/index.html`.

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/q295273425/aurora-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/q295273425/aurora-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Built for the [make.fun flight game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).
