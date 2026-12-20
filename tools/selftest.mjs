// Aurora Courier self-test: rules, landing judgement, and an autopilot
// that flies each mission ring to ring and lands, proving a full sortie
// is winnable with the real physics. Run: node tools/selftest.mjs
import {
  MISSIONS, WORLD, buildCourse, newFlight, stepFlight,
  judgeLanding, gradeFor, headingLabel, terrainHeight, clamp,
} from '../game/src/logic.js';

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; } else { failed++; console.log('FAIL', name, detail); }
}
function near(name, a, b, tol = 1e-6) { check(name, Math.abs(a - b) <= tol, a + ' vs ' + b); }

// Courses are deterministic and sane.
for (const [i, m] of MISSIONS.entries()) {
  const a = buildCourse(m, 7 + i * 13), b = buildCourse(m, 7 + i * 13);
  check(m.id + ' course deterministic', JSON.stringify(a) === JSON.stringify(b));
  check(m.id + ' ring count', a.rings.length === m.rings);
  check(m.id + ' rings ordered', a.rings.every((r, j) => j === 0 || r.z > a.rings[j - 1].z));
  check(m.id + ' runway after rings', a.runwayZ > a.rings[a.rings.length - 1].z + 400);
  check(m.id + ' ring altitudes in band',
    a.rings.every((r) => r.y >= m.ringAlt[0] - 30 && r.y <= m.ringAlt[1] + 5));
  check(m.id + ' has gold rings', a.rings.some((r) => r.gold));
}

// Throttle, stall and fuel behave like a small aeroplane.
{
  const m = MISSIONS[0], c = buildCourse(m), f = newFlight(m);
  for (let i = 0; i < 600; i++) stepFlight(f, m, c, { throttleDelta: 1 }, 1 / 60);
  check('full throttle is fast', f.speed > 140, String(f.speed));
  check('fuel burns', f.fuel < m.fuel - 5, String(f.fuel));
  const g = newFlight(m); g.throttle = 0; g.speed = 60; g.y = 200;
  for (let i = 0; i < 600; i++) stepFlight(g, m, c, { pitch: 1 }, 1 / 60);
  check('slow + nose up stalls or sinks', g.stall || g.vy < 0 || g.y < 200,
    JSON.stringify({ stall: g.stall, vy: g.vy, y: g.y, speed: g.speed }));
}

// Landing judgement: each failure mode, and a greased one pays best.
{
  const base = { gear: true, x: 0, speed: 70, vy: -2 };
  check('greased landing', judgeLanding({ ...base }).state === 'landed');
  check('gear up crashes', judgeLanding({ ...base, gear: false }).state === 'crashed');
  check('off centre crashes', judgeLanding({ ...base, x: WORLD.runwayHalfWidth + 4 }).state === 'crashed');
  check('too fast crashes', judgeLanding({ ...base, speed: WORLD.touchdownMaxSpeed + 20 }).state === 'crashed');
  check('sideways crashes', judgeLanding({ ...base, heading: 90, roll: 0 }).state === 'crashed');
  check('banked crashes', judgeLanding({ ...base, heading: 0, roll: 45 }).state === 'crashed');
  check('slammed crashes', judgeLanding({ ...base, vy: -WORLD.touchdownMaxSink - 3 }).state === 'crashed');
  check('centred+gentle pays more than sloppy',
    judgeLanding({ ...base }).bonus > judgeLanding({ gear: true, x: 13, speed: 90, vy: -6.5 }).bonus);
}

// Terrain bites in the canyon, not over the fjord.
check('fjord centre is water level', terrainHeight(0, 2000, MISSIONS[0]) === 0);
check('canyon wall is high', terrainHeight(260, 2000, MISSIONS[1]) > 80);
check('heading labels', headingLabel(0) === 'N' && headingLabel(90) === 'E' && headingLabel(359) === 'N');
check('grades ordered', gradeFor(99999, MISSIONS[0]).startsWith('S') &&
  gradeFor(0, MISSIONS[0]).startsWith('D'));

// Autopilot: steer at each ring centre, then slow, gear, flaps, land.
function autopilot(mission, seed) {
  const course = buildCourse(mission, seed);
  const f = newFlight(mission);
  for (let step = 0; step < 60 * 300 && (f.state === 'flying' || f.state === 'rollout'); step++) {
    const dt = 1 / 60;
    const ring = course.rings[f.nextRing];
    const target = ring ? { x: ring.x, y: ring.y, z: ring.z }
      : { x: 0, y: 0, z: course.runwayZ + 180 };
    const dz = Math.max(60, target.z - f.z);
    // Crab into the crosswind on final: aim upwind of the centreline.
    const aimX = ring ? target.x : target.x - mission.wind * 1.4;
    const wantHeading = clamp(Math.atan2(aimX - f.x, dz) * 180 / Math.PI, -38, 38);
    const headingNow = f.heading > 180 ? f.heading - 360 : f.heading;
    const roll = clamp((wantHeading - headingNow) / (ring ? 14 : 7), -1, 1);
    let wantY = target.y;
    if (!ring) wantY = clamp((course.runwayZ + 140 - f.z) * 0.085, 0, 90);
    const pitch = clamp((wantY - f.y) / 42 - f.vy * 0.035, -1, 1);
    let throttleDelta = 0;
    const wantSpeed = ring ? 122 : clamp(58 + Math.max(0, course.runwayZ - f.z) * 0.02, 62, 108);
    if (f.speed < wantSpeed - 3) throttleDelta = 1;
    if (f.speed > wantSpeed + 3) throttleDelta = -1;
    if (!ring && course.runwayZ - f.z < 1500) { f.gear = true; f.flaps = true; }
    stepFlight(f, mission, course,
      { pitch, roll, throttleDelta, brake: !ring && f.speed > wantSpeed + 12 }, dt);
  }
  return f;
}
for (const [i, m] of MISSIONS.entries()) {
  const f = autopilot(m, 7 + i * 13);
  console.log(m.id, 'autopilot:', f.state, 'rings', f.ringsHit + '/' + m.rings,
    'score', f.score, 'fuel', Math.round(f.fuel), 'hull', Math.round(f.hull),
    'time', Math.round(f.time) + 's');
  check(m.id + ' autopilot lands', f.state === 'landed', f.state + ' ' + f.message);
  check(m.id + ' autopilot threads most rings', f.ringsHit >= m.rings - 2,
    f.ringsHit + '/' + m.rings);
  check(m.id + ' autopilot keeps fuel and hull', f.fuel > 0 && f.hull > 40);
}

// Rollout: touchdown rolls down the runway and only then counts landed.
{
  const m = MISSIONS[0], c = buildCourse(m), f = newFlight(m);
  Object.assign(f, { x: 1, y: 3, z: c.runwayZ + 60, speed: 72, vy: -2.4,
    gear: true, flaps: true, throttle: 0.2, heading: 0, roll: 0 });
  let sawRollout = false, maxZ = f.z;
  for (let i = 0; i < 60 * 12 && f.state !== 'landed' && f.state !== 'crashed'; i++) {
    stepFlight(f, m, c, { brake: i > 90 }, 1 / 60);
    if (f.state === 'rollout') sawRollout = true;
    maxZ = Math.max(maxZ, f.z);
  }
  check('touchdown enters rollout', sawRollout);
  check('rollout travels down runway', maxZ > c.runwayZ + 100, String(Math.round(maxZ - c.runwayZ)));
  check('rollout ends landed, slow', f.state === 'landed' && f.speed < 8, f.state + ' ' + f.speed);
  check('rollout keeps verdict', /Skyhaven/.test(f.message), f.message);
}
// Canyon walls rise monotonically away from the centreline (drawn = damaging).
{
  const m = MISSIONS[1];
  const hs = [95, 140, 195, 265, 360].map((x) => terrainHeight(x, 2400, m));
  check('canyon wall monotonic', hs.every((h, i) => i === 0 || h >= hs[i - 1]), hs.join(','));
  check('canyon floor clear', terrainHeight(60, 2400, m) === 0);
  check('fjord shoulder lower than canyon', terrainHeight(300, 2400, MISSIONS[0]) <
    terrainHeight(300, 2400, m));
}

// Rolling off the far end costs the landing bonus.
{
  const m = MISSIONS[0], c = buildCourse(m), f = newFlight(m);
  Object.assign(f, { x: 0, y: 3, z: c.runwayZ + c.runwayLength - 30, speed: 94,
    vy: -2, gear: true, flaps: false, throttle: 0.3, heading: 0, roll: 0 });
  for (let i = 0; i < 60 * 12 && !['landed', 'ditched', 'crashed'].includes(f.state); i++)
    stepFlight(f, m, c, {}, 1 / 60);
  check('rollout overrun ditched, bonus lost', f.state === 'ditched', f.state);
}

// Ring streaks: consecutive gates pay a growing bonus, a miss breaks it.
{
  const m = MISSIONS[0], c = buildCourse(m), f = newFlight(m);
  const gains = [];
  for (let i = 0; i < 3; i++) {
    const ring = c.rings[f.nextRing], before = f.score;
    Object.assign(f, { x: ring.x, y: ring.y, z: ring.z - 4, heading: 0, speed: 120, vy: 0 });
    for (let k = 0; k < 10 && f.nextRing === i; k++) stepFlight(f, m, c, {}, 1 / 60);
    gains.push(f.score - before);
  }
  check('streak counts consecutive rings', f.streak === 3, String(f.streak));
  check('streak bonus grows the payout', gains[2] > gains[0], gains.join(','));
  const ring = c.rings[f.nextRing];
  Object.assign(f, { x: ring.x + 200, y: ring.y, z: ring.z - 4, heading: 0, speed: 120 });
  for (let k = 0; k < 10 && f.nextRing === 3; k++) stepFlight(f, m, c, {}, 1 / 60);
  check('a miss breaks the streak', f.streak === 0, String(f.streak));
}

console.log('selftest:', passed, 'passed,', failed, 'failed');
process.exit(failed ? 1 : 0);
