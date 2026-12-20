// Aurora Courier - pure flight rules, shared by the browser game and the
// Node self-test. No DOM, no canvas: missions, flight physics, ring
// scoring, fuel and damage, wind, and the runway landing judgement.

export const WORLD = {
  ceiling: 320,          // metres of altitude the little courier can reach
  stallSpeed: 42,        // knots: below this the wing stops helping
  maxSpeed: 196,         // knots at full throttle in a dive
  cruiseSpeed: 118,
  ringRadius: 26,        // metres: how close to a ring centre still counts
  runwayHalfWidth: 16,   // metres either side of the centreline
  touchdownMaxSink: 7.5, // m/s of descent a landing gear forgives
  touchdownMaxSpeed: 96, // knots
};

export const MISSIONS = [
  {
    id: 'rings', name: 'Mission 1 · Aurora Ring Run',
    brief: 'Thread 8 aurora rings over the fjord, then land.',
    rings: 8, fuel: 100, wind: 0, storm: 0, par: 140,
    ringAlt: [90, 210], ringSwing: 95, gateEvery: 620,
  },
  {
    id: 'canyon', name: 'Mission 2 · Canyon Courier',
    brief: 'Carry the mail low through canyon gates. Rock hurts.',
    rings: 9, fuel: 88, wind: 3, storm: 0, par: 145,
    ringAlt: [45, 120], ringSwing: 130, gateEvery: 560, canyon: true,
  },
  {
    id: 'storm', name: 'Mission 3 · Storm Landing',
    brief: 'Rain, crosswind, short runway. Slow and centred.',
    rings: 6, fuel: 78, wind: 11, storm: 1, par: 125,
    ringAlt: [80, 190], ringSwing: 80, gateEvery: 600,
  },
];

// Deterministic ring layout per mission, so every pilot flies the same
// course and a screenshot staging can aim at a known ring.
export function buildCourse(mission, seed = 7) {
  let s = seed * 2654435761 % 4294967296;
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const rings = [];
  for (let i = 0; i < mission.rings; i++) {
    const t = mission.rings === 1 ? 0 : i / (mission.rings - 1);
    rings.push({
      index: i,
      z: 700 + i * mission.gateEvery,
      x: Math.round(Math.sin(i * 1.35 + seed) * mission.ringSwing * (0.55 + rnd() * 0.45)),
      y: Math.round(mission.ringAlt[0] + (mission.ringAlt[1] - mission.ringAlt[0]) *
        (0.5 + 0.5 * Math.sin(i * 1.9 + seed * 2)) * (0.7 + rnd() * 0.3)),
      gold: i % 3 === 2,
      passed: false, missed: false,
    });
    void t;
  }
  const runwayZ = 700 + mission.rings * mission.gateEvery + 900;
  return { rings, runwayZ, runwayLength: 520 };
}

export function newFlight(mission) {
  return {
    x: 0, y: 130, z: 0,               // metres: lateral, altitude, along course
    heading: 0,                        // degrees, 0 = straight down the course
    pitch: 0, roll: 0,                 // degrees, smoothed for the camera
    speed: 104, throttle: 0.62,        // knots, 0..1
    vy: 0,                             // m/s climb
    fuel: mission.fuel, hull: 100,
    score: 0, ringsHit: 0, ringsMissed: 0, nextRing: 0, streak: 0,
    gear: false, flaps: false, time: 0,
    state: 'flying',                   // flying | rollout | landed | crashed | ditched
    rolloutT: 0, landingReason: '',
    message: '', messageUntil: 0, shake: 0, stall: false,
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// One physics step. input: {pitch:-1..1, roll:-1..1, throttleDelta, brake}
export function stepFlight(f, mission, course, input, dt) {
  if (f.state === 'rollout') {
    // Touchdown is not the end: the courier rolls out down Skyhaven,
    // brakes bite, the nose settles, and only then does the panel come.
    f.time += dt; f.rolloutT += dt;
    f.throttle = Math.max(0, f.throttle - dt * 1.6);
    const decel = (input.brake ? 34 : 15) + f.speed * 0.06;
    f.speed = Math.max(0, f.speed - decel * dt);
    const headingRad = (f.heading > 180 ? f.heading - 360 : f.heading) * Math.PI / 180;
    const mps = f.speed * 0.514;
    f.z += Math.cos(headingRad) * mps * dt;
    f.x = clamp(f.x + Math.sin(headingRad) * mps * dt, -WORLD.runwayHalfWidth, WORLD.runwayHalfWidth);
    f.y = 0; f.vy = 0;
    f.pitch *= Math.pow(0.08, dt); f.roll *= Math.pow(0.08, dt);
    if (f.z > course.runwayZ + course.runwayLength + 30) {
      // Ran out of Skyhaven: the mail survives, the landing bonus does not.
      f.state = 'ditched';
      f.score = Math.max(0, f.score - (f.landingBonus || 0));
      f.message = 'Rolled off the end of Skyhaven into the rough. Brake earlier next time.';
      return f;
    }
    f.fuel = Math.max(0, f.fuel - dt * 0.05);
    if (f.speed < 7 || f.rolloutT > 6) {
      f.state = 'landed'; f.message = f.landingReason || f.message;
    }
    return f;
  }
  if (f.state !== 'flying') return f;
  f.time += dt;
  f.throttle = clamp(f.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);

  // Throttle sets a target speed; diving adds, climbing and flaps/gear drag.
  const drag = (f.flaps ? 16 : 0) + (f.gear ? 7 : 0) + (input.brake ? 26 : 0);
  const target = 34 + f.throttle * 128 - drag - f.pitch * 0.55;
  f.speed += clamp(target - f.speed, -26 * dt, 18 * dt);
  f.speed = clamp(f.speed, 0, WORLD.maxSpeed);
  f.stall = f.speed < WORLD.stallSpeed && f.y > 4;

  // Controls answer less at low speed, which is the discipline of the game.
  const authority = clamp((f.speed - 26) / 80, 0.18, 1);
  const wantRoll = (input.roll || 0) * 52;
  const wantPitch = (input.pitch || 0) * 24 - (f.stall ? 13 : 0);
  f.roll += clamp(wantRoll - f.roll, -95 * dt * authority - 20 * dt, 95 * dt * authority + 20 * dt);
  f.pitch += clamp(wantPitch - f.pitch, -55 * dt, 55 * dt);
  if (!input.roll) f.roll *= Math.pow(0.12, dt);          // wings level themselves
  if (!input.pitch) f.pitch *= Math.pow(0.25, dt);

  const turnRate = f.roll * 0.62 * authority;             // banked turns
  f.heading = ((f.heading + turnRate * dt) % 360 + 360) % 360;
  const headingRad = (f.heading > 180 ? f.heading - 360 : f.heading) * Math.PI / 180;
  const metresPerSecond = f.speed * 0.514;
  const windPush = mission.wind * Math.sin(f.time * 0.45) * (mission.storm ? 1.6 : 0.7);

  const prevZ = f.z;
  f.z += Math.cos(headingRad) * metresPerSecond * dt;
  f.x += (Math.sin(headingRad) * metresPerSecond + windPush) * dt;
  f.x = clamp(f.x, -340, 340);

  const climb = Math.sin(f.pitch * Math.PI / 180) * metresPerSecond -
    (f.stall ? 9 : 0) - Math.abs(f.roll) * 0.045;
  f.vy += clamp(climb - f.vy, -22 * dt, 22 * dt);
  f.y += f.vy * dt;

  // Fuel: full throttle drinks, idle sips. Empty tanks glide, then ditch.
  f.fuel = Math.max(0, f.fuel - dt * (0.2 + f.throttle * 0.62));
  if (f.fuel <= 0) f.throttle = Math.max(0, f.throttle - dt * 0.8);

  // Rings: judged the moment the nose crosses the ring plane.
  const ring = course.rings[f.nextRing];
  if (ring && prevZ < ring.z && f.z >= ring.z) {
    const dist = Math.hypot(f.x - ring.x, f.y - ring.y);
    if (dist <= WORLD.ringRadius) {
      ring.passed = true; f.ringsHit++;
      // A clean run pays: each consecutive ring adds a streak bonus,
      // so one miss costs the chain as well as the gate.
      f.streak = (f.streak || 0) + 1;
      const centreBonus = Math.round((1 - dist / WORLD.ringRadius) * 120);
      const streakBonus = Math.min(f.streak - 1, 6) * 25;
      const gained = (ring.gold ? 300 : 180) + centreBonus + streakBonus;
      f.score += gained;
      f.message = (ring.gold ? 'GOLD RING +' : 'RING +') + gained +
        (dist < 7 ? ' · DEAD CENTRE' : '') +
        (f.streak >= 3 ? ' · STREAK ×' + f.streak : '');
    } else {
      ring.missed = true; f.ringsMissed++; f.streak = 0;
      f.message = 'RING MISSED — the next one still counts';
    }
    f.messageUntil = f.time + 2.2;
    f.nextRing++;
  }

  // Terrain: canyon walls and fjord ridges bite below their shoulder line.
  const ridge = terrainHeight(f.x, f.z, mission);
  if (ridge > 2 && f.y < ridge + 3 && f.z < course.runwayZ - 60) {
    f.hull -= dt * 26; f.shake = Math.min(1, f.shake + dt * 3);
    f.y = ridge + 3; f.vy = Math.max(f.vy, 2);
    f.message = 'SCRAPING ROCK — CLIMB'; f.messageUntil = f.time + 1.4;
    if (f.hull <= 0) { f.state = 'crashed'; f.message = 'The courier broke up on the ridge.'; }
  }

  // The runway: crossing its threshold low, slow, centred, gear down.
  if (f.z >= course.runwayZ && f.z <= course.runwayZ + course.runwayLength && f.y <= 6) {
    const verdict = judgeLanding(f);
    f.state = verdict.state === 'landed' ? 'rollout' : verdict.state;
    f.landingReason = verdict.reason;
    f.message = verdict.state === 'landed' ? 'TOUCHDOWN — ROLLING OUT · BRAKE!' : verdict.reason;
    f.messageUntil = f.time + 3;
    if (verdict.state === 'landed') {
      f.score += verdict.bonus + Math.round(f.fuel) * 4 + Math.round(f.hull) * 2 +
        Math.max(0, Math.round((mission.par - f.time) * 6));
      f.y = 0; f.vy = 0; f.rolloutT = 0; f.landingBonus = verdict.bonus;
    }
  } else if (f.y <= 0) {
    f.y = 0;
    const onRunway = f.z >= course.runwayZ - 40 && f.z <= course.runwayZ + course.runwayLength &&
      Math.abs(f.x) <= WORLD.runwayHalfWidth;
    if (onRunway && f.gear && f.speed <= WORLD.touchdownMaxSpeed) {
      const verdict = judgeLanding(f);
      f.state = verdict.state === 'landed' ? 'rollout' : verdict.state;
      f.landingReason = verdict.reason;
      f.message = verdict.state === 'landed' ? 'TOUCHDOWN — ROLLING OUT · BRAKE!' : verdict.reason;
      f.messageUntil = f.time + 3;
      if (verdict.state === 'landed') { f.score += verdict.bonus + Math.round(f.fuel) * 4; f.rolloutT = 0; f.landingBonus = verdict.bonus; }
    } else if (f.z < course.runwayZ - 40 && Math.abs(f.x) < 60 && f.gear && f.speed < 70 && f.vy > -6) {
      f.state = 'ditched'; f.message = 'Put down in the meadow short of Skyhaven. Mail intact, pride dented.';
    } else {
      f.state = 'crashed';
      f.message = !f.gear ? 'Belly-first into the ground — the gear was still up.'
        : 'Came down too fast and too steep.';
    }
  }
  if (f.z > course.runwayZ + course.runwayLength + 500 && f.state === 'flying') {
    f.message = 'Overshot Skyhaven — turn back (bank hard) or the fuel decides.';
    f.messageUntil = f.time + 2;
    f.fuel = Math.max(0, f.fuel - dt * 2);
  }
  f.y = clamp(f.y, 0, WORLD.ceiling);
  f.shake = Math.max(0, f.shake - dt * 1.6);
  return f;
}

// Ridge height under a point, in metres. Zero over the fjord and the field.
export function terrainHeight(x, z, mission) {
  const side = Math.max(0, Math.abs(x) - (mission.canyon ? 95 : 175));
  const wave = 0.72 + 0.28 * Math.sin(z * 0.004 + Math.abs(x) * 0.01);
  return Math.min(150, side * (mission.canyon ? 1.15 : 0.8) * wave);
}

export function judgeLanding(f) {
  const headingOff = Math.abs(((f.heading || 0) + 180) % 360 - 180);
  if (headingOff > 28 || Math.abs(f.roll || 0) > 30)
    return { state: 'crashed', bonus: 0, reason: 'Touched down sideways and banked — Skyhaven does not count that.' };
  if (!f.gear) return { state: 'crashed', bonus: 0, reason: 'Gear up on touchdown — Skyhaven heard that one.' };
  if (Math.abs(f.x) > WORLD.runwayHalfWidth)
    return { state: 'crashed', bonus: 0, reason: 'Off the runway edge at ' + Math.round(Math.abs(f.x)) + ' m from centre.' };
  if (f.speed > WORLD.touchdownMaxSpeed)
    return { state: 'crashed', bonus: 0, reason: 'Touched down at ' + Math.round(f.speed) + ' kt and ran out of runway.' };
  if (f.vy < -WORLD.touchdownMaxSink)
    return { state: 'crashed', bonus: 0, reason: 'Slammed in at ' + Math.abs(f.vy).toFixed(1) + ' m/s. The gear folded.' };
  const centred = 1 - Math.abs(f.x) / WORLD.runwayHalfWidth;
  const gentle = 1 - Math.abs(Math.min(0, f.vy)) / WORLD.touchdownMaxSink;
  const bonus = 400 + Math.round(centred * 220 + gentle * 180);
  return {
    state: 'landed', bonus,
    reason: centred > 0.8 && gentle > 0.75 ? 'Greased it onto the centreline. Skyhaven applauds.'
      : 'Down safe at Skyhaven. The mail is home.',
  };
}

export function gradeFor(score, mission) {
  const top = mission.rings * 340 + 1000;
  if (score >= top * 0.92) return 'S · Aurora Ace';
  if (score >= top * 0.75) return 'A · Skyhaven Regular';
  if (score >= top * 0.55) return 'B · Reliable Courier';
  if (score >= top * 0.35) return 'C · Fair-weather Pilot';
  return 'D · The mail mostly arrived';
}

export function headingLabel(heading) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(((heading % 360) + 360) % 360 / 45) % 8];
}
