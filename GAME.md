# Aurora Courier — design notes

One aeroplane, three sorties, one runway. The fantasy is the last
mail run of the day: sunset fjord, aurora overhead, rings to thread,
and Skyhaven's lit runway waiting at the end of every mission.

## The loop
Take off already airborne, thread the numbered aurora rings in order
(gold every third, centre bonus for precision), manage throttle
against fuel and stall, then slow down, drop gear and flaps, and put
it on the centreline. Score = rings + landing quality + fuel and
hull left + beating par. Grade S to D.

## Why it is a flight game, not a dodger
- Speed is a resource: throttle, dive, flaps, gear and brake all
  trade against each other, and control authority fades near stall.
- Banked turns, crosswind drift, terrain scrape damage and fuel
  burn turn each sortie into decisions, not just steering.
- The landing is judged like a landing: gear, centreline, touchdown
  speed and sink rate, each failure named.

## Missions
1. Aurora Ring Run — 8 rings, clear sunset, learn the aeroplane.
2. Canyon Courier — 9 low gates, rock walls that bite, less fuel.
3. Storm Landing — 6 rings in rain, 11 kt crosswind, windsock tells
   the truth, least fuel.

## Iteration (morning round)
Camera and scenery now turn with heading and the horizon rolls in a
bank; canyon walls / fjord shoulders are drawn from terrainHeight in
strata bands; touchdown enters a braking rollout before the end panel;
next-ring beacon, PAPI glidepath lights, course-progress strip, touch
buttons for throttle/gear/flaps/camera, slimmer cockpit pillars with a
visible yoke, engine hum silent on pause/title, fuel burn up a notch.
Screenshots: fjord ring chase, canyon gate chase, storm rollout,
cockpit — all four gameplay, all with altitude/speed/heading HUD.

## Iteration (final round)
Ring streak bonus with HUD readout, next-gate halo and sparkles,
vertical-speed readout on the ALT tape, touchdown-zone bars and
distance-remaining boards, glowing runway edge lights, snow-lit
summits, strata contour lines, wingtip contrails, landing-light pool,
cockpit annunciator lamps and a lower yoke that keeps gauge numerals
readable. Self-test now 53 checks including streak growth and break.

## Presentation
Chase view shows the built aircraft (roundels, mail sacks, canopy,
nav lights, gear legs, exhaust, ground shadow); cockpit view shows
lit gauges and a yoke. HUD always carries altitude, speed and
heading, plus the next ring or runway distance.
