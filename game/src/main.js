// Aurora Courier - canvas renderer, input, sound and screenshot staging.
// The rules live in logic.js; this file only shows them and feeds keys in.
import {
  MISSIONS, WORLD, buildCourse, newFlight, stepFlight,
  clamp, gradeFor, headingLabel, terrainHeight,
} from './logic.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;
canvas.width = W; canvas.height = H;

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) document.body.classList.add('shot');

let screen = 'title';            // title | flying | ended
let missionIndex = 0;
let mission = MISSIONS[0];
let course = buildCourse(mission);
let flight = newFlight(mission);
let camera = 'chase';            // chase | cockpit
let paused = false, muted = false;
let keys = {};
let mouseSteer = null;
let touchThrottle = 0;   // -1/0/+1 while a touch throttle button is held
let touchBrake = false;
let steerPointerId = null, buttonPointerId = null;
let best = Number(localStorage.getItem('aurora-courier-best') || 0);
let lastTime = performance.now();
let exhaust = [];

function startMission(index) {
  missionIndex = index;
  mission = MISSIONS[index];
  course = buildCourse(mission, 7 + index * 13);
  flight = newFlight(mission);
  screen = 'flying'; paused = false; exhaust = [];
  lastRings = 0; lastState = 'flying'; endToken++;
  ensureAudio();
}

function stageShot(name) {
  if (name === 'title') { stageWorld(0, 2, 0); screen = 'title'; return; }
  if (name === 'canyon') {
    missionIndex = 1; mission = MISSIONS[1];
    course = buildCourse(mission, 20);
    flight = newFlight(mission);
    const ring = course.rings[5];
    Object.assign(flight, {
      x: ring.x - 52, y: ring.y + 7, z: ring.z - 238, speed: 121,
      throttle: 0.68, pitch: 2, roll: 17, heading: 12, fuel: 57, hull: 96, vy: -1.6, streak: 5,
      score: 1180, ringsHit: 5, ringsMissed: 0, nextRing: 5, time: 64,
      message: 'CANYON GATE AHEAD · ROCK BOTH SIDES', messageUntil: 999,
    });
    course.rings.forEach((r, i) => { r.passed = i < 5; });
    screen = 'flying'; return;
  }
  if (name === 'landing') {
    missionIndex = 2; mission = MISSIONS[2];
    course = buildCourse(mission, 33);
    flight = newFlight(mission);
    Object.assign(flight, {
      x: 2, y: 0, z: course.runwayZ + 86, speed: 41, throttle: 0.04,
      pitch: 0, roll: -2, heading: 1, gear: true, flaps: true, state: 'rollout',
      fuel: 41, hull: 92, score: 2280, ringsHit: 5, ringsMissed: 1, nextRing: 6, time: 91,
      message: 'TOUCHDOWN — ROLLING OUT · BRAKE!', messageUntil: 999,
    });
    course.rings.forEach((r, i) => { r.passed = i < 5; r.missed = i === 5; });
    screen = 'flying'; return;
  }
  if (name === 'cockpit') {
    stageWorld(0, 5, 4); camera = 'cockpit'; flight.score = 1740;
    flight.streak = 5; flight.time = 58; return;
  }
  stageWorld(0, 2, 0); // cover: chase view, gold ring dead ahead
}

function stageWorld(index, ringIndex, hit) {
  missionIndex = index; mission = MISSIONS[index];
  course = buildCourse(mission, 7 + index * 13);
  flight = newFlight(mission);
  const ring = course.rings[ringIndex];
  Object.assign(flight, {
    x: ring.x - 9, y: ring.y - 4, z: ring.z - 195, speed: 124,
    throttle: 0.72, pitch: 5, roll: -13, vy: 3.4, streak: 2,
    heading: Math.atan2(9, 195) * 180 / Math.PI, fuel: 76, hull: 100,
    score: 860, ringsHit: ringIndex, nextRing: ringIndex, time: 38,
    message: 'GOLD RING AHEAD · LINE UP THE NOSE', messageUntil: 999,
  });
  course.rings.forEach((r, i) => { r.passed = i < ringIndex; });
  screen = 'flying';
}

// ---------- sound: engine hum, ring chime, touchdown thump ----------
let audio = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (audio || muted) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator(); engineOsc.type = 'sawtooth';
    engineGain = audio.createGain(); engineGain.gain.value = 0.015;
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(audio.destination);
    engineOsc.start();
  } catch (e) { audio = null; }
}
function chime(freq, dur = 0.22, vol = 0.06) {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
}
let lastRings = 0, lastState = 'flying', endToken = 0;

// ---------- input ----------
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.repeat) return;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase()))
    e.preventDefault();
  if (screen === 'title' && ['1', '2', '3'].includes(e.key)) startMission(Number(e.key) - 1);
  if (screen === 'title' && e.key === 'Enter') startMission(0);
  if (screen === 'ended' && (e.key.toLowerCase() === 'r' || e.key === 'Enter'))
    startMission(missionIndex);
  if (screen === 'ended' && e.key === 'Escape') screen = 'title';
  if (screen === 'ended' && ['1', '2', '3'].includes(e.key)) startMission(Number(e.key) - 1);
  if (screen === 'flying') {
    if (e.key.toLowerCase() === 'g') { flight.gear = !flight.gear; chime(flight.gear ? 520 : 330, 0.12); }
    if (e.key.toLowerCase() === 'f') { flight.flaps = !flight.flaps; chime(flight.flaps ? 440 : 300, 0.12); }
    if (e.key.toLowerCase() === 'c') camera = camera === 'chase' ? 'cockpit' : 'chase';
    if (e.key.toLowerCase() === 'p') paused = !paused;
    if (e.key === 'Escape') screen = 'title';
  }
  if (e.key.toLowerCase() === 'm') {
    muted = !muted;
    if (engineGain) engineGain.gain.value = muted ? 0 : 0.015;
  }
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * W;
  const y = (e.clientY - r.top) / r.height * H;
  if (screen === 'title') {
    for (let i = 0; i < 3; i++)
      if (x > 150 + i * 340 && x < 450 + i * 340 && y > 440 && y < 616) startMission(i);
    return;
  }
  if (screen === 'ended') { startMission(missionIndex); return; }
  for (const b of TOUCH_BUTTONS) {
    if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) {
      buttonPointerId = e.pointerId;
      if (b.id === 'thrUp') touchThrottle = 1;
      else if (b.id === 'thrDown') touchThrottle = -1;
      else if (b.id === 'brake') touchBrake = true;
      else if (b.id === 'gear') { flight.gear = !flight.gear; chime(flight.gear ? 520 : 330, 0.12); }
      else if (b.id === 'flaps') { flight.flaps = !flight.flaps; chime(flight.flaps ? 440 : 300, 0.12); }
      else if (b.id === 'cam') camera = camera === 'chase' ? 'cockpit' : 'chase';
      else if (b.id === 'pause') paused = !paused;
      return;
    }
  }
  steerPointerId = e.pointerId;
  mouseSteer = { x, y };
});
canvas.addEventListener('pointermove', (e) => {
  if (!mouseSteer || e.pointerId !== steerPointerId) return;
  const r = canvas.getBoundingClientRect();
  mouseSteer = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
});
function releasePointer(e) {
  if (e.pointerId === steerPointerId) { mouseSteer = null; steerPointerId = null; }
  if (e.pointerId === buttonPointerId) {
    touchThrottle = 0; touchBrake = false; buttonPointerId = null;
  }
}
addEventListener('pointerup', releasePointer);
addEventListener('pointercancel', releasePointer);

function readInput() {
  const input = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };
  if (keys['arrowup']) input.pitch += 1;
  if (keys['arrowdown']) input.pitch -= 1;
  if (keys['arrowleft'] || keys['a']) input.roll -= 1;
  if (keys['arrowright'] || keys['d']) input.roll += 1;
  if (keys['w'] || keys['shift']) input.throttleDelta += 1;
  if (keys['s'] || keys['control']) input.throttleDelta -= 1;
  if (keys[' ']) input.brake = true;
  if (touchThrottle) input.throttleDelta += touchThrottle;
  if (touchBrake) input.brake = true;
  if (mouseSteer) {
    input.roll = clamp((mouseSteer.x - W / 2) / 260, -1, 1);
    input.pitch = clamp((H / 2 - mouseSteer.y) / 220, -1, 1);
  }
  return input;
}

// ---------- projection ----------
const FOCAL = 640;
function horizonY() { return 318 + flight.pitch * 3.4 + clamp((flight.y - 130) * 0.12, -22, 26); }
function headingSigned() {
  return (flight.heading > 180 ? flight.heading - 360 : flight.heading);
}
// The camera looks where the nose points: world points are rotated into
// heading space, so banking into a turn swings rings, runway and ridges
// across the windscreen instead of sliding them sideways.
function project(x, y, z) {
  const dx = x - flight.x, dz = z - flight.z;
  const h = headingSigned() * Math.PI / 180;
  const camZ = dx * Math.sin(h) + dz * Math.cos(h);
  if (camZ < 6) return null;
  const camX = dx * Math.cos(h) - dz * Math.sin(h);
  const s = FOCAL / camZ;
  return { x: W / 2 + camX * s, y: horizonY() - (y - flight.y) * s, s, dz: camZ };
}
function poly(points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function hash(n) { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }

// ---------- scenery ----------
function drawSky(t) {
  const storm = mission.storm;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (storm) { g.addColorStop(0, '#26343f'); g.addColorStop(0.45, '#4d6470'); g.addColorStop(0.62, '#7d8b84'); }
  else if (mission.canyon) { g.addColorStop(0, '#2c2a55'); g.addColorStop(0.36, '#7c4a63'); g.addColorStop(0.56, '#e07a45'); g.addColorStop(0.68, '#f7bd72'); }
  else { g.addColorStop(0, '#17264f'); g.addColorStop(0.34, '#3a5a8c'); g.addColorStop(0.55, '#e08a52'); g.addColorStop(0.66, '#f4c177'); }
  ctx.fillStyle = g; ctx.fillRect(-140, -140, W + 280, H + 280);
  // stars up high, aurora ribbons on the clear missions
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 70; i++) {
    const x = hash(i) * W, y = hash(i + 99) * 190;
    if (!storm) ctx.fillRect(x, y, hash(i + 7) > 0.8 ? 2.4 : 1.3, 1.3);
  }
  if (!storm) {
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = -40; x <= W + 40; x += 32) {
        const y = 66 + band * 34 + Math.sin(x * 0.006 + t * 0.35 + band * 1.7) * 26 +
          Math.sin(x * 0.017 - t * 0.2) * 9;
        x === -40 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ['rgba(94,255,190,.34)', 'rgba(80,200,255,.25)', 'rgba(190,120,255,.18)'][band];
      ctx.lineWidth = 22 - band * 5; ctx.lineCap = 'round'; ctx.stroke();
      ctx.strokeStyle = ['rgba(190,255,225,.5)', 'rgba(170,235,255,.38)', 'rgba(230,190,255,.3)'][band];
      ctx.lineWidth = 5; ctx.stroke();
    }
  }
  // low sun (or a pale storm disc) and layered fjord ridges
  const sunX = W * 0.74 - flight.x * 0.25 - headingSigned() * 7.5, sunY = horizonY() - 118;
  const sun = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sun.addColorStop(0, storm ? 'rgba(220,228,220,.8)' : 'rgba(255,236,180,.95)');
  sun.addColorStop(0.25, storm ? 'rgba(190,200,195,.25)' : 'rgba(255,170,90,.5)');
  sun.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = sun; ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  ctx.fillStyle = storm ? '#cfd8cf' : '#ffe9b0';
  ctx.beginPath(); ctx.arc(sunX, sunY, 27, 0, 7); ctx.fill();
  ridgeLayer(0.16, 118, storm ? '#3d525c' : '#42557e', 31);
  ridgeLayer(0.34, 84, storm ? '#2f443e' : '#2e4a5e', 77);
}
function ridgeLayer(parallax, height, colour, seed) {
  const base = horizonY() + 8;
  const pts = [];
  for (let x = -20; x <= W + 20; x += 26) {
    const n = hash(seed + Math.floor((x + flight.x * parallax * 8 + flight.z * parallax * 0.05 + headingSigned() * parallax * 46) / 90));
    const peak = height * (0.45 + n * 0.75) * (0.7 + 0.3 * Math.sin(x * 0.01 + seed));
    pts.push([x, base - peak, peak]);
  }
  ctx.beginPath(); ctx.moveTo(-20, base);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(W + 20, base); ctx.closePath();
  ctx.fillStyle = colour; ctx.fill();
  // snow catching the last light on the tallest summits
  ctx.fillStyle = mission.storm ? 'rgba(230,238,240,.35)' : 'rgba(255,240,220,.55)';
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y, peak] = pts[i];
    if (peak > height * 1.0 && y <= pts[i - 1][1] && y <= pts[i + 1][1])
      poly([{ x: x - 12, y: y + 10 }, { x: x + 12, y: y + 10 }, { x, y: y - 1 }], ctx.fillStyle);
  }
}

function drawGround() {
  const hy = horizonY();
  const g = ctx.createLinearGradient(0, hy, 0, H);
  if (mission.storm) { g.addColorStop(0, '#4c6658'); g.addColorStop(1, '#24382c'); }
  else if (mission.canyon) { g.addColorStop(0, '#9a6a44'); g.addColorStop(1, '#4c3423'); }
  else { g.addColorStop(0, '#3f7d74'); g.addColorStop(0.35, '#2e6b5e'); g.addColorStop(1, '#173d33'); }
  ctx.fillStyle = g; ctx.fillRect(-140, hy, W + 280, H - hy + 140);
  // perspective field / water strips marching toward the pilot
  for (let i = 26; i >= 0; i--) {
    const dz = 42 * Math.pow(1.24, i);
    const z = flight.z + dz;
    const seg = Math.floor(z / 160);
    const near = project(-420, 0, z), far = project(420, 0, z + 160);
    if (!near || !far) continue;
    const left = project(-420, 0, z), right = project(420, 0, z);
    const leftFar = project(-420, 0, z + 160), rightFar = project(420, 0, z + 160);
    const palette = mission.canyon
      ? ['#8a5f3c', '#a57147', '#77512f', '#96683f']
      : ['#2f7a68', '#3c8a5e', '#276b74', '#4a925f'];
    ctx.globalAlpha = 0.5;
    poly([{ x: left.x, y: left.y }, { x: 0, y: left.y },
      { x: 0, y: leftFar.y }, { x: leftFar.x, y: leftFar.y }], palette[seg % 4]);
    poly([{ x: W, y: right.y }, { x: right.x, y: right.y },
      { x: rightFar.x, y: rightFar.y }, { x: W, y: rightFar.y }], palette[(seg + 2) % 4]);
    ctx.globalAlpha = 1;
    // the river / canyon floor line down the middle
    const riverCx = 78 + Math.sin(z * 0.0016) * 46;
    const riverCxF = 78 + Math.sin((z + 160) * 0.0016) * 46;
    const riverL = project(riverCx - 8, 0, z), riverR = project(riverCx + 8, 0, z);
    const riverLF = project(riverCxF - 8, 0, z + 160), riverRF = project(riverCxF + 8, 0, z + 160);
    poly([riverL, riverR, riverRF, riverLF],
      mission.canyon ? 'rgba(70,130,150,.42)' : 'rgba(84,168,205,.5)');
    void near; void far;
  }
  ctx.strokeStyle = 'rgba(230,245,220,.16)'; ctx.lineWidth = 2;
  for (const fx of [-320, -220, -130, -55, 55, 130, 220, 320]) {
    const a = project(fx, 0, flight.z + 60), b = project(fx, 0, flight.z + 2600);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
}

function drawTreesAndHouses() {
  for (let i = 34; i >= 0; i--) {
    const seg = Math.floor(flight.z / 120) + i;
    const z = seg * 120 + hash(seg) * 70;
    for (let k = 0; k < 3; k++) {
      const side = hash(seg * 3 + k) > 0.5 ? 1 : -1;
      const x = side * (70 + hash(seg * 7 + k) * 300);
      if (z > course.runwayZ - 260 && Math.abs(x) < 90) continue;
      const p = project(x, 0, z);
      if (!p || p.x < -60 || p.x > W + 60) continue;
      const s = clamp(p.s * 13, 1.5, 46);
      if (hash(seg + k * 31) > 0.86 && p.dz < 1500) drawHouse(p.x, p.y, s);
      else drawPine(p.x, p.y, s, mission.canyon);
    }
  }
  // Skyhaven buildings beside the runway, lit windows
  const spots = [[-88, 120], [96, 210], [-120, 330], [130, 420]];
  for (const [x, off] of spots) {
    const p = project(x, 0, course.runwayZ + off);
    if (p && p.dz < 2600) drawHouse(p.x, p.y, clamp(p.s * 20, 3, 42), true);
  }
  const tower = project(74, 0, course.runwayZ + 90);
  if (tower && tower.dz < 2600) {
    const s = clamp(tower.s, 0.02, 1.05);
    ctx.fillStyle = '#e8e2d4'; ctx.fillRect(tower.x - 7 * s, tower.y - 74 * s, 14 * s, 74 * s);
    ctx.fillStyle = '#22384a'; ctx.fillRect(tower.x - 13 * s, tower.y - 92 * s, 26 * s, 20 * s);
    ctx.fillStyle = '#ffd977'; ctx.fillRect(tower.x - 10 * s, tower.y - 88 * s, 20 * s, 9 * s);
    ctx.fillStyle = '#d94f3d'; ctx.fillRect(tower.x - 13 * s, tower.y - 98 * s, 26 * s, 6 * s);
  }
}
function drawPine(x, y, s, dry) {
  ctx.fillStyle = '#4a3520'; ctx.fillRect(x - s * 0.05, y - s * 0.28, s * 0.1, s * 0.28);
  ctx.fillStyle = dry ? '#5d6b35' : '#1d5138';
  for (let i = 0; i < 3; i++) {
    const w = s * (0.62 - i * 0.16), top = y - s * (0.42 + i * 0.3);
    poly([{ x: x - w / 2, y: top + s * 0.34 }, { x: x + w / 2, y: top + s * 0.34 },
      { x, y: top }], ctx.fillStyle);
  }
}
function drawHouse(x, y, s, lit = false) {
  ctx.fillStyle = lit ? '#f0e6d2' : '#e3d5ba';
  ctx.fillRect(x - s * 0.55, y - s * 0.62, s * 1.1, s * 0.62);
  poly([{ x: x - s * 0.68, y: y - s * 0.62 }, { x: x + s * 0.68, y: y - s * 0.62 },
    { x, y: y - s * 1.05 }], '#a83f2e');
  ctx.fillStyle = '#ffcf6e';
  ctx.fillRect(x - s * 0.34, y - s * 0.44, s * 0.2, s * 0.2);
  ctx.fillRect(x + s * 0.14, y - s * 0.44, s * 0.2, s * 0.2);
}


// Canyon walls / fjord shoulders drawn from the same terrainHeight()
// that damages the hull, in stepped strata bands, so the rock the pilot
// sees is exactly the rock that bites. Far segments first.
function drawTerrainWalls() {
  const inner = mission.canyon ? 95 : 175;
  const bands = mission.canyon ? [inner, 116, 158, 215, 295, 400, 520]
    : [inner, 235, 315, 420, 540];
  const strata = mission.canyon
    ? ['#c08552', '#8a5636', '#b57643', '#75482c', '#9c653c', '#654026']
    : ['#477a5c', '#2f5c48', '#3c6b52', '#274e42'];
  const steps = [46, 74, 112, 164, 238, 344, 496, 716, 1030, 1480, 2120, 3000];
  for (let i = steps.length - 1; i > 0; i--) {
    const zNear = flight.z + steps[i - 1], zFar = flight.z + steps[i];
    for (const side of [-1, 1]) {
      for (let b = 0; b < bands.length - 1; b++) {
        const xa = side * bands[b], xb = side * bands[b + 1];
        const seg = Math.floor(zNear / 220);
        const shade = strata[(b + (side > 0 ? 1 : 0)) % strata.length];
        const p1 = project(xa, terrainHeight(xa, zNear, mission), zNear);
        const p2 = project(xb, terrainHeight(xb, zNear, mission), zNear);
        const p3 = project(xb, terrainHeight(xb, zFar, mission), zFar);
        const p4 = project(xa, terrainHeight(xa, zFar, mission), zFar);
        if (!p1 || !p2 || !p3 || !p4) continue;
        poly([p1, p2, p3, p4], shade);
        // dark contour along each strata step so the rock reads layered
        ctx.strokeStyle = mission.canyon ? 'rgba(62,36,20,.45)' : 'rgba(16,44,34,.4)';
        ctx.lineWidth = clamp(p1.s * 1.1, 0.7, 3);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p4.x, p4.y); ctx.stroke();
        // sunlit rim on the top edge of the outermost band
        if (b === bands.length - 2) {
          ctx.strokeStyle = mission.canyon ? 'rgba(255,196,130,.55)' : 'rgba(190,235,200,.4)';
          ctx.lineWidth = clamp(p1.s * 2.2, 1, 5);
          ctx.beginPath(); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.stroke();
        }
      }
      // scrub / pines clinging to the shoulder line
      const seg = Math.floor(zNear / 220);
      const pineZ = seg * 220 + 40 + hash(seg * 11 + side) * 150;
      if (hash(seg * 3 + side) > 0.35 && pineZ > flight.z + 30 && pineZ < zFar + 220) {
        const sx = side * (inner + 26 + hash(seg * 7 + side) * 70);
        const p = project(sx, terrainHeight(sx, pineZ, mission), pineZ);
        if (p && p.x > -50 && p.x < W + 50)
          drawPine(p.x, p.y, clamp(p.s * 11, 1.5, 34), mission.canyon);
      }
    }
  }
}

function drawClouds(t) {
  for (let i = 0; i < 9; i++) {
    const z = flight.z + 500 + ((i * 733 + Math.floor(flight.z / 900) * 900) % 4200);
    const x = (hash(i * 17 + Math.floor(z / 900)) - 0.5) * 760;
    const y = 292 + hash(i * 29) * 62;
    const p = project(x, y, z);
    if (!p) continue;
    const s = clamp(p.s * 105, 8, 125);
    ctx.fillStyle = mission.storm ? 'rgba(52,66,74,.62)' : 'rgba(255,240,225,.4)';
    for (const [dx, dy, r] of [[0, 0, 1], [-0.8, 0.16, 0.66], [0.8, 0.14, 0.72], [0.25, -0.3, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + dx * s + Math.sin(t * 0.2 + i) * 4, p.y + dy * s * 0.55, s * r, s * r * 0.46, 0, 0, 7);
      ctx.fill();
    }
  }
}

function drawRings(t) {
  // far to near so the next ring sits on top
  for (let i = course.rings.length - 1; i >= 0; i--) {
    const ring = course.rings[i];
    const p = project(ring.x, ring.y, ring.z);
    if (!p || p.dz > 3400) continue;
    const r = Math.max(4, WORLD.ringRadius * p.s);
    const isNext = i === flight.nextRing;
    const colour = ring.passed ? '#57e389' : ring.missed ? '#8a4a44'
      : ring.gold ? '#ffc93d' : '#3fe0ff';
    ctx.save();
    ctx.globalAlpha = ring.passed || ring.missed ? 0.4 : 1;
    ctx.shadowColor = colour; ctx.shadowBlur = isNext ? 26 : 10;
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp(r * 0.13, 2, 15) * (isNext ? 1 + Math.sin(t * 5) * 0.12 : 1);
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.94, 0, 0, 7); ctx.stroke();
    ctx.shadowBlur = 0;
    if (isNext) {
      // rotating dashed halo and drifting sparkles: the target gate
      // should be the first thing the eye lands on
      ctx.save();
      ctx.setLineDash([r * 0.22, r * 0.16]); ctx.lineDashOffset = -t * r * 0.9;
      ctx.strokeStyle = ring.gold ? 'rgba(255,220,120,.75)' : 'rgba(150,240,255,.7)';
      ctx.lineWidth = clamp(r * 0.05, 1.5, 5);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.16, r * 1.09, 0, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff7d6';
      for (let k = 0; k < 8; k++) {
        const a = t * 1.6 + k * Math.PI / 4;
        const sx = p.x + Math.cos(a) * r * 1.16, sy = p.y + Math.sin(a) * r * 1.09;
        const tw = 2.2 + Math.sin(t * 6 + k * 2.1) * 1.4;
        poly([{ x: sx, y: sy - tw * 2 }, { x: sx + tw, y: sy },
          { x: sx, y: sy + tw * 2 }, { x: sx - tw, y: sy }], '#fff7d6');
      }
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = Math.max(1, ctx.lineWidth * 0.32);
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.94, 0, 0, 7); ctx.stroke();
    // little pennants top and bottom, and the ring number
    ctx.fillStyle = colour;
    poly([{ x: p.x - r * 0.16, y: p.y - r * 0.94 }, { x: p.x + r * 0.16, y: p.y - r * 0.94 },
      { x: p.x, y: p.y - r * 1.22 }], colour);
    if (r > 26) {
      ctx.fillStyle = 'rgba(10,24,38,.72)';
      ctx.beginPath(); ctx.arc(p.x, p.y - r - 16, 15, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui';
      ctx.textAlign = 'center'; ctx.fillText(String(i + 1), p.x, p.y - r - 10);
    }
    ctx.restore();
    if (isNext && p.dz > 90) {
      // beacon pillar so the next gate reads through haze and distance
      const base = project(ring.x, 0, ring.z);
      if (base) {
        const bw = clamp(r * 0.32, 3, 30);
        const grad = ctx.createLinearGradient(0, p.y, 0, base.y);
        grad.addColorStop(0, ring.gold ? 'rgba(255,201,61,.34)' : 'rgba(63,224,255,.3)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - bw / 2, p.y, bw, Math.max(0, base.y - p.y));
      }
      // dotted guide from the nose to the ring centre
      ctx.save(); ctx.setLineDash([3, 13]); ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 3; ctx.beginPath();
      ctx.moveTo(W / 2, camera === 'cockpit' ? 470 : 452); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.restore();
    }
  }
}

function drawRunway(t) {
  const z0 = course.runwayZ, z1 = z0 + course.runwayLength;
  const a = project(-WORLD.runwayHalfWidth - 7, 0, z0);
  const b = project(WORLD.runwayHalfWidth + 7, 0, z0);
  const c = project(WORLD.runwayHalfWidth + 7, 0, z1);
  const d = project(-WORLD.runwayHalfWidth - 7, 0, z1);
  if ((!a || !b) && c && d) {
    // on the runway already: asphalt from the bottom corners to the far end
    poly([{ x: -60, y: H + 20 }, { x: W + 60, y: H + 20 }, c, d], '#39424c');
  } else if (!a || !b) return;
  else if (c && d) {
    poly([a, b, c, d], '#39424c');
    poly([a, b, { x: b.x, y: b.y + 3 }, { x: a.x, y: a.y + 3 }], '#232a31');
  } else {
    poly([a, b, { x: W, y: H }, { x: 0, y: H }], '#39424c');
  }
  // centreline dashes, threshold piano keys, edge lights, PAPI
  for (let i = 0; i < 12; i++) {
    const z = z0 + 26 + i * 42;
    const p = project(0, 0, z), q = project(0, 0, z + 20);
    if (!p || !q) continue;
    ctx.strokeStyle = '#f5f2e6'; ctx.lineWidth = clamp(p.s * 1.6, 1, 9);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  for (let i = -3; i <= 3; i++) {
    if (!i) continue;
    const p = project(i * 4.4, 0, z0 + 8), q = project(i * 4.4, 0, z0 + 52);
    if (!p || !q) continue;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = clamp(p.s * 2.2, 1, 12);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  for (let i = 0; i <= 10; i++) {
    const z = z0 + i * (course.runwayLength / 10);
    for (const side of [-1, 1]) {
      const p = project(side * (WORLD.runwayHalfWidth + 9), 0, z);
      if (!p) continue;
      const blink = Math.sin(t * 4 - i * 0.9) > 0;
      ctx.fillStyle = blink ? '#ffe27a' : '#c9a94e';
      ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = blink ? 13 : 4;
      ctx.beginPath(); ctx.arc(p.x, p.y - 2, clamp(p.s * 1.5, 1.6, 7), 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  // approach light row reaching toward the pilot, so final reads at a glance
  for (let i = 1; i <= 7; i++) {
    const p = project(0, 0, z0 - i * 46);
    if (!p) continue;
    ctx.fillStyle = Math.sin(t * 5 - i) > 0 ? '#fff3b0' : '#d9b95c';
    ctx.beginPath(); ctx.arc(p.x, p.y - 2, clamp(p.s * 1.7, 2, 9), 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,176,.75)'; ctx.lineWidth = clamp(p.s * 0.9, 1, 5);
    ctx.beginPath();
    ctx.moveTo(p.x - clamp(p.s * 7, 4, 42), p.y - 2);
    ctx.lineTo(p.x + clamp(p.s * 7, 4, 42), p.y - 2); ctx.stroke();
  }
  // PAPI: two white, two red when on the glidepath; all red = too low
  for (let i = 0; i < 4; i++) {
    const p = project(-(WORLD.runwayHalfWidth + 17 + i * 5), 0, z0 + 66);
    if (!p || p.dz > 2200) continue;
    const glide = flight.y / Math.max(40, z0 - flight.z);
    ctx.fillStyle = glide > 0.055 + i * 0.012 ? '#ffffff' : '#ff4d4d';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(p.x, p.y - 3, clamp(p.s * 1.7, 2, 8), 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // touchdown-zone bars either side of the centreline
  for (const off of [120, 180, 240]) {
    for (const side of [-1, 1]) {
      const p = project(side * 7.5, 0, z0 + off), q = project(side * 7.5, 0, z0 + off + 34);
      if (!p || !q || p.dz < 80) continue;
      ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = clamp(p.s * 3.4, 1, 9);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
  }
  // distance-remaining boards counting down the rollout
  for (let i = 0; i < 4; i++) {
    const p = project(WORLD.runwayHalfWidth + 28, 0, z0 + 130 + i * 110);
    if (!p || p.dz > 1500 || p.dz < 120) continue;
    const bw = clamp(p.s * 11, 5, 36), bh = bw * 0.72;
    ctx.fillStyle = '#14181d'; ctx.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
    ctx.strokeStyle = 'rgba(255,226,122,.8)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x - bw / 2, p.y - bh, bw, bh);
    ctx.fillStyle = '#ffe27a'; ctx.font = 'bold ' + Math.max(7, bh * 0.62) + 'px system-ui';
    ctx.textAlign = 'center'; ctx.fillText(String(4 - i), p.x, p.y - bh * 0.28);
  }
  const label = project(0, 0, z0 + 210);
  if (label && label.dz < 1100) {
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = 'bold ' + clamp(label.s * 15, 10, 25) + 'px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('SKYHAVEN 09', label.x, label.y);
  }
  // windsock showing the crosswind honestly
  const sock = project(-52, 0, z0 + 60);
  if (sock && sock.dz < 1800) {
    const s = clamp(sock.s, 0.05, 1.05);
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.moveTo(sock.x, sock.y); ctx.lineTo(sock.x, sock.y - 46 * s); ctx.stroke();
    const blow = mission.wind * 2.2;
    poly([{ x: sock.x, y: sock.y - 46 * s },
      { x: sock.x + (16 + blow) * s, y: sock.y - (42 + Math.sin(t * 6) * 2) * s },
      { x: sock.x, y: sock.y - 36 * s }], '#ff7a3d');
  }
}

function drawBirdsAndBalloon(t) {
  for (let i = 0; i < 5; i++) {
    const bx = ((t * 26 + i * 290) % (W + 240)) - 120;
    const by = 150 + i * 34 + Math.sin(t * 2 + i * 2) * 9;
    const flap = Math.sin(t * 9 + i * 1.7) * 7;
    ctx.strokeStyle = 'rgba(20,34,52,.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx - 15, by + flap); ctx.quadraticCurveTo(bx - 5, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 5, by - 5, bx + 15, by + flap); ctx.stroke();
  }
  const p = mission.storm ? null : project(-310, 215, flight.z + 1750);
  if (p) {
    const s = clamp(p.s * 60, 10, 74);
    const stripes = ['#d94f3d', '#f4c177', '#3a7ca5', '#f0e6d2', '#d94f3d'];
    const bob = Math.sin(t * 0.7) * 5;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.x, p.y + bob, s, s * 1.12, 0, 0, 7); ctx.clip();
    stripes.forEach((colour, i) => {
      ctx.fillStyle = colour;
      ctx.fillRect(p.x - s + i * (2 * s / 5), p.y + bob - s * 1.12, 2 * s / 5, s * 2.24);
    });
    ctx.restore();
    ctx.strokeStyle = 'rgba(90,50,30,.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + bob, s, s * 1.12, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(p.x - s * 0.26, p.y + bob + s * 1.22, s * 0.52, s * 0.42);
  }
}

// ---------- the aircraft ----------
function drawPlane(t) {
  const cx = W / 2 + flight.roll * 1.1;
  const cy = 492 - flight.pitch * 2.2 + Math.sin(t * 2.1) * 3;
  // ground shadow: the pilot's height cue
  const shadow = project(flight.x, 0, flight.z + 30);
  if (shadow && flight.y > 3) {
    ctx.fillStyle = 'rgba(8,24,20,' + clamp(0.34 - flight.y * 0.0012, 0.12, 0.34) + ')';
    ctx.beginPath();
    ctx.ellipse(clamp(shadow.x, 90, W - 90), clamp(shadow.y, horizonY() + 16, H - 26),
      clamp(190 - flight.y * 0.45, 42, 180), clamp(30 - flight.y * 0.07, 8, 30), 0, 0, 7);
    ctx.fill();
  }
  // exhaust puffs
  exhaust.push({ x: cx + (Math.random() - 0.5) * 16, y: cy + 58, r: 5, a: 0.35 });
  if (flight.state === 'rollout' && flight.speed > 12)
    for (const wx of [-54, 54])
      exhaust.push({ x: cx + wx + (Math.random() - 0.5) * 22, y: cy + 104,
        r: 8, a: 0.4, dust: true });
  exhaust = exhaust.filter((p) => p.a > 0.02).slice(-26);
  for (const p of exhaust) { p.y += 2.6; p.r += 1.1; p.a *= 0.9; }
  for (const p of exhaust) {
    ctx.fillStyle = p.dust ? 'rgba(196,164,120,' + p.a + ')'
      : 'rgba(240,244,248,' + p.a + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }

  // wingtip contrails streaming back at cruise speed
  if (flight.speed > 88 && flight.state === 'flying') {
    for (const side of [-1, 1]) {
      const tipX = cx + side * 252, tipY = cy + 30 + flight.roll * side * 2.4;
      for (let k = 0; k < 6; k++) {
        const back = k * 27, spread = 3 + k * 3.2;
        ctx.fillStyle = 'rgba(245,250,255,' + (0.26 - k * 0.04) + ')';
        ctx.beginPath();
        ctx.ellipse(tipX - side * back * 0.16, tipY + back, spread * 1.7, spread, 0, 0, 7);
        ctx.fill();
      }
    }
  }
  // landing light pooling on the runway once the gear is down
  if (flight.gear && (flight.state === 'rollout' || flight.y < 60)) {
    const beam = ctx.createRadialGradient(cx, cy + 150, 8, cx, cy + 150, 300);
    beam.addColorStop(0, 'rgba(255,244,190,.34)');
    beam.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.ellipse(cx, cy + 150, 300, 130, 0, 0, 7); ctx.fill();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(flight.roll * Math.PI / 180 * 0.92);
  const squash = 1 - Math.abs(flight.pitch) * 0.006;
  ctx.scale(1, squash);
  // main wing with painted tips and ailerons
  const wing = ctx.createLinearGradient(-260, 0, 260, 0);
  wing.addColorStop(0, '#b93a2c'); wing.addColorStop(0.16, '#e4573d');
  wing.addColorStop(0.5, '#f6ead2'); wing.addColorStop(0.84, '#e4573d');
  wing.addColorStop(1, '#b93a2c');
  poly([{ x: -258, y: 22 }, { x: -64, y: -8 }, { x: 64, y: -8 }, { x: 258, y: 22 },
    { x: 238, y: 48 }, { x: -238, y: 48 }], wing);
  ctx.fillStyle = 'rgba(34,56,74,.85)';
  ctx.fillRect(-238, 40, 150, 5); ctx.fillRect(88, 40, 150, 5);
  // roundels
  for (const sx of [-168, 168]) {
    ctx.fillStyle = '#f6ead2'; ctx.beginPath(); ctx.arc(sx, 24, 21, 0, 7); ctx.fill();
    ctx.fillStyle = '#2e6b8c'; ctx.beginPath(); ctx.arc(sx, 24, 14, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffc93d'; ctx.beginPath(); ctx.arc(sx, 24, 6.5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = 'rgba(34,56,74,.9)'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('SKY-09', -104, 34);
  // fuselage, seen from behind-above: nose far, tail near
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#c94a34'); body.addColorStop(0.5, '#f2dfba'); body.addColorStop(1, '#c94a34');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(34, -92, 46, -30, 40, 34);
  ctx.bezierCurveTo(36, 82, 20, 108, 0, 112);
  ctx.bezierCurveTo(-20, 108, -36, 82, -40, 34);
  ctx.bezierCurveTo(-46, -30, -34, -92, 0, -118);
  ctx.fill();
  ctx.fillStyle = '#2e6b8c'; ctx.fillRect(-7, -104, 14, 196);       // spine stripe
  // canopy with a lit pilot silhouette
  const glass = ctx.createLinearGradient(0, -84, 0, -18);
  glass.addColorStop(0, '#bfe8ff'); glass.addColorStop(1, '#2c5a7c');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -48, 25, 40, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#22384a';
  ctx.beginPath(); ctx.arc(0, -52, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#f4c177'; ctx.fillRect(-11, -66, 22, 7);          // scarf / cap
  // the scarf itself, streaming and fluttering behind the canopy
  ctx.strokeStyle = '#f4c177'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(8, -58);
  ctx.quadraticCurveTo(24, -48 + Math.sin(t * 9) * 4, 34, -34 + Math.sin(t * 9 + 1.4) * 6);
  ctx.stroke();
  ctx.strokeStyle = '#d94f3d'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(8, -58);
  ctx.quadraticCurveTo(24, -48 + Math.sin(t * 9) * 4, 34, -34 + Math.sin(t * 9 + 1.4) * 6);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.beginPath(); ctx.ellipse(-9, -66, 6, 16, -0.4, 0, 7); ctx.fill();
  // mail sacks strapped behind the seat
  ctx.fillStyle = '#8a6a42';
  ctx.beginPath(); ctx.ellipse(-19, 16, 15, 20, 0.3, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(19, 16, 15, 20, -0.3, 0, 7); ctx.fill();
  ctx.fillStyle = '#f6ead2'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('MAIL', 0, 20);
  // tailplane and fin
  poly([{ x: -104, y: 88 }, { x: -26, y: 70 }, { x: 26, y: 70 }, { x: 104, y: 88 },
    { x: 92, y: 108 }, { x: -92, y: 108 }], '#e4573d');
  poly([{ x: -6, y: 108 }, { x: 0, y: 44 }, { x: 8, y: 108 }], '#b93a2c');
  ctx.fillStyle = '#ffc93d'; ctx.beginPath(); ctx.arc(0, 76, 8, 0, 7); ctx.fill();
  // propeller blur at the far nose
  ctx.save(); ctx.globalAlpha = 0.34; ctx.fillStyle = '#eef4f8';
  ctx.beginPath(); ctx.ellipse(0, -120, 74, 11, Math.sin(t * 40) * 0.14, 0, 7); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#22384a'; ctx.beginPath(); ctx.arc(0, -118, 9, 0, 7); ctx.fill();
  // gear legs when down, nav lights blinking
  if (flight.gear) {
    ctx.strokeStyle = '#22384a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-34, 42); ctx.lineTo(-52, 92); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(34, 42); ctx.lineTo(52, 92); ctx.stroke();
    ctx.fillStyle = '#18242e';
    ctx.beginPath(); ctx.ellipse(-54, 100, 13, 17, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(54, 100, 13, 17, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#cfd8dc';
    ctx.beginPath(); ctx.arc(-54, 100, 5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(54, 100, 5, 0, 7); ctx.fill();
  }
  const blink = Math.sin(t * 6) > 0.2;
  ctx.fillStyle = blink ? '#ff4d4d' : '#7c2a2a';
  ctx.beginPath(); ctx.arc(-254, 30, 7, 0, 7); ctx.fill();
  ctx.fillStyle = blink ? '#4dff88' : '#2a7c44';
  ctx.beginPath(); ctx.arc(254, 30, 7, 0, 7); ctx.fill();
  ctx.restore();
}

function drawCockpit(t) {
  // nose and prop ahead of the windscreen
  ctx.fillStyle = '#c94a34';
  poly([{ x: W / 2 - 92, y: H }, { x: W / 2 - 30, y: 452 }, { x: W / 2 + 30, y: 452 },
    { x: W / 2 + 92, y: H }], '#c94a34');
  ctx.fillStyle = '#2e6b8c'; ctx.fillRect(W / 2 - 9, 452, 18, 268);
  ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = '#eef4f8';
  ctx.beginPath(); ctx.ellipse(W / 2, 446, 190, 20, Math.sin(t * 40) * 0.1, 0, 7); ctx.fill();
  ctx.restore();
  // pillars and glareshield
  ctx.fillStyle = '#1d2b38';
  poly([{ x: 0, y: 0 }, { x: 78, y: 0 }, { x: 176, y: H }, { x: 0, y: H }], '#1d2b38');
  poly([{ x: W, y: 0 }, { x: W - 78, y: 0 }, { x: W - 176, y: H }, { x: W, y: H }], '#1d2b38');
  ctx.fillStyle = 'rgba(120,200,240,.35)';
  ctx.fillRect(78, 0, 4, H); ctx.fillRect(W - 82, 0, 4, H);
  ctx.fillStyle = '#1d2b38';
  ctx.fillRect(0, 0, W, 30);
  const dash = ctx.createLinearGradient(0, 520, 0, H);
  dash.addColorStop(0, '#2c3e4e'); dash.addColorStop(1, '#141f29');
  ctx.fillStyle = dash;
  ctx.beginPath();
  ctx.moveTo(210, H); ctx.lineTo(300, 540); ctx.quadraticCurveTo(W / 2, 492, W - 300, 540);
  ctx.lineTo(W - 210, H); ctx.closePath(); ctx.fill();
  // lit gauges: horizon, speed, altitude, compass, fuel
  gauge(430, 598, 54, 'HORIZON', (c) => {
    c.save(); c.beginPath(); c.arc(0, 0, 46, 0, 7); c.clip();
    c.rotate(-flight.roll * Math.PI / 180);
    c.fillStyle = '#4a90c4'; c.fillRect(-52, -52 + flight.pitch * 1.6, 104, 52);
    c.fillStyle = '#8a6a42'; c.fillRect(-52, flight.pitch * 1.6, 104, 52);
    c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-52, flight.pitch * 1.6); c.lineTo(52, flight.pitch * 1.6); c.stroke();
    c.restore();
    c.strokeStyle = '#ffc93d'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-26, 0); c.lineTo(-8, 0); c.lineTo(0, 7); c.lineTo(8, 0); c.lineTo(26, 0); c.stroke();
  });
  dialGauge(580, 598, 50, 'KNOTS', flight.speed, 200);
  dialGauge(710, 598, 50, 'ALT ×10', flight.y / 10, 34);
  dialGauge(838, 598, 50, 'HEADING', flight.heading / 10, 36);
  // annunciator lamps over the gauges: gear, flaps, stall, fuel
  const lamps = [['GEAR', flight.gear, '#57e389'], ['FLAP', flight.flaps, '#ffc93d'],
    ['STALL', flight.stall, '#ff5a4d'], ['FUEL', flight.fuel < 22, '#ffb04d']];
  lamps.forEach(([text, on, colour], i) => {
    const lx = W / 2 - 132 + i * 68;
    ctx.fillStyle = on ? colour : 'rgba(70,90,108,.55)';
    ctx.shadowColor = colour; ctx.shadowBlur = on ? 12 : 0;
    ctx.beginPath(); ctx.roundRect(lx, 516, 60, 24, 6); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = on ? '#14202c' : 'rgba(210,225,235,.55)';
    ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(text, lx + 30, 533);
  });
  // yoke, low enough that the gauge numerals stay readable over it
  ctx.save(); ctx.translate(W / 2, 668); ctx.rotate(flight.roll * Math.PI / 180 * 0.7);
  ctx.strokeStyle = '#51697f'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-98, -30); ctx.quadraticCurveTo(0, 16, 98, -30); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,233,176,.75)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-98, -36); ctx.quadraticCurveTo(0, 9, 98, -36); ctx.stroke();
  ctx.fillStyle = '#6d8aa5';
  ctx.beginPath(); ctx.ellipse(-98, -30, 14, 22, 0.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(98, -30, 14, 22, -0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffc93d'; ctx.beginPath(); ctx.arc(0, -8, 12, 0, 7); ctx.fill();
  ctx.fillStyle = '#22384a'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('✈', 0, -1);
  ctx.restore();
  // throttle quadrant with a red knob
  ctx.fillStyle = '#141f29'; ctx.fillRect(316, 544, 34, 118);
  ctx.fillStyle = '#3fe0ff'; ctx.fillRect(328, 556, 10, 94);
  ctx.fillStyle = '#d94f3d';
  ctx.beginPath(); ctx.arc(333, 650 - flight.throttle * 94, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('THR', 333, 536);
}
function gauge(x, y, r, label, draw) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#0d1620'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#c9b98a'; ctx.lineWidth = 4; ctx.stroke();
  draw(ctx);
  ctx.fillStyle = 'rgba(200,235,255,.14)';
  ctx.beginPath(); ctx.ellipse(-r * 0.34, -r * 0.42, r * 0.42, r * 0.2, -0.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, r - 16);
  ctx.restore();
}
function dialGauge(x, y, r, label, value, max) {
  gauge(x, y, r, label, (c) => {
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      c.beginPath();
      c.moveTo(Math.cos(a) * (r - 13), Math.sin(a) * (r - 13));
      c.lineTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6)); c.stroke();
    }
    const a = Math.PI * 0.75 + clamp(value / max, 0, 1) * Math.PI * 1.5;
    c.strokeStyle = '#ffcf6e'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * (r - 16), Math.sin(a) * (r - 16)); c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 19px system-ui'; c.textAlign = 'center';
    c.fillText(String(Math.round(label === 'ALT ×10' ? value * 10 : label === 'HEADING' ? value * 10 : value)), 0, 24);
  });
}

// Touch / mouse buttons, always drawn while flying so the controls are
// discoverable without a keyboard: hold THR, tap GEAR / FLAPS / CAM.
const TOUCH_BUTTONS = [
  { id: 'thrDown', label: 'THR −', x: 338, y: H - 50, w: 84, h: 40 },
  { id: 'thrUp', label: 'THR +', x: 430, y: H - 50, w: 84, h: 40 },
  { id: 'gear', label: 'GEAR', x: 522, y: H - 50, w: 84, h: 40 },
  { id: 'flaps', label: 'FLAPS', x: 614, y: H - 50, w: 84, h: 40 },
  { id: 'brake', label: 'BRAKE', x: 706, y: H - 50, w: 84, h: 40 },
  { id: 'cam', label: 'CAM', x: 798, y: H - 50, w: 72, h: 40 },
  { id: 'pause', label: '❚❚', x: 878, y: H - 50, w: 56, h: 40 },
];
function drawTouchButtons() {
  for (const b of TOUCH_BUTTONS) {
    const active = (b.id === 'gear' && flight.gear) || (b.id === 'flaps' && flight.flaps) ||
      (b.id === 'thrUp' && touchThrottle > 0) || (b.id === 'thrDown' && touchThrottle < 0) ||
      (b.id === 'brake' && touchBrake);
    panel(b.x, b.y, b.w, b.h, active ? 0.88 : 0.55);
    ctx.fillStyle = active ? '#8dffb0' : '#dff4ff';
    ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 27);
  }
}

// ---------- HUD ----------
function panel(x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = 'rgba(10,24,38,' + alpha + ')';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(150,220,255,.4)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function drawHUD(t) {
  // heading tape across the top
  panel(W / 2 - 230, 14, 460, 52);
  ctx.save(); ctx.beginPath(); ctx.roundRect(W / 2 - 222, 18, 444, 44, 10); ctx.clip();
  ctx.fillStyle = '#dff4ff'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'center';
  const tapeBase = Math.round(flight.heading / 15) * 15;
  for (let d = -60; d <= 60; d += 15) {
    const heading = ((tapeBase + d) % 360 + 360) % 360;
    const x = W / 2 + (d - (flight.heading - tapeBase)) * 3.05;
    ctx.fillRect(x, 48, 2, 9);
    ctx.fillText(heading % 45 === 0 ? headingLabel(heading) : String(heading).padStart(3, '0'), x, 42);
  }
  ctx.restore();
  ctx.fillStyle = '#ffc93d';
  poly([{ x: W / 2 - 9, y: 66 }, { x: W / 2 + 9, y: 66 }, { x: W / 2, y: 80 }], '#ffc93d');

  tape(26, 'ALT', Math.round(flight.y), 'm',
    Math.abs(flight.vy) < 0.05 ? '■ 0.0 m/s'
      : (flight.vy > 0 ? '▲ +' : '▼ ') + flight.vy.toFixed(1) + ' m/s');
  tape(W - 126, 'SPD', Math.round(flight.speed), 'kt', flight.stall ? 'STALL' : '');

  // objective + score
  panel(24, 84, 330, 78);
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(mission.name.toUpperCase(), 42, 114);
  ctx.fillStyle = '#dff4ff'; ctx.font = '17px system-ui';
  const ringText = flight.state === 'rollout'
    ? 'Rolling out · brake with Space'
    : flight.nextRing < course.rings.length
    ? 'Ring ' + (flight.nextRing + 1) + ' of ' + course.rings.length +
      ' · ' + Math.max(0, Math.round(course.rings[flight.nextRing].z - flight.z)) + ' m'
    : 'Runway ' + Math.max(0, Math.round(course.runwayZ - flight.z)) + ' m · gear G · flaps F';
  ctx.fillText(ringText, 42, 142);
  panel(W - 286, 84, 262, 78);
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'right';
  ctx.fillText('SCORE ' + flight.score, W - 44, 114);
  ctx.fillStyle = '#dff4ff'; ctx.font = '17px system-ui';
  ctx.fillText('Rings ' + flight.ringsHit + ' ✓ · ' +
    (flight.streak >= 2 ? 'streak ×' + flight.streak + ' · '
      : flight.ringsMissed + ' missed · ') +
    Math.floor(flight.time / 60) + ':' + String(Math.floor(flight.time % 60)).padStart(2, '0'), W - 44, 142);

  // throttle / fuel / hull, gear and flap lamps
  panel(24, H - 132, 300, 108);
  bar(44, H - 104, 'THROTTLE', flight.throttle, '#3fe0ff');
  bar(44, H - 74, 'FUEL', flight.fuel / 100, flight.fuel < 22 ? '#ff5a4d' : '#ffc93d');
  bar(44, H - 44, 'HULL', flight.hull / 100, flight.hull < 35 ? '#ff5a4d' : '#57e389');
  lamp(W - 272, H - 104, 'GEAR', flight.gear, '#57e389');
  lamp(W - 148, H - 104, 'FLAPS', flight.flaps, '#ffc93d');
  lamp(W - 272, H - 58, 'WIND ' + mission.wind + 'kt', mission.wind > 0, '#3fe0ff');
  lamp(W - 148, H - 58, camera.toUpperCase(), true, '#c9a6ff');

  if (flight.message && flight.time < flight.messageUntil) {
    ctx.font = 'bold 30px system-ui'; ctx.textAlign = 'center';
    const w = ctx.measureText(flight.message).width + 52;
    panel(W / 2 - w / 2, 128, w, 50, 0.72);
    ctx.fillStyle = '#fff3cf'; ctx.fillText(flight.message, W / 2, 163);
  }
  if (flight.stall && Math.sin(t * 10) > -0.2) {
    ctx.fillStyle = '#ff5a4d'; ctx.font = 'bold 34px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN, THROTTLE UP', W / 2, 262);
  }
  if (flight.fuel < 18 && flight.state === 'flying') {
    ctx.fillStyle = '#ffb04d'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('LOW FUEL — Skyhaven or the meadow, decide now', W / 2, 292);
  }
  drawTouchButtons();
  // course progress: ring dots and the runway flag along the bottom
  const progY = 96, progX = 420, progW = 440;
  ctx.strokeStyle = 'rgba(190,230,255,.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(progX, progY); ctx.lineTo(progX + progW, progY); ctx.stroke();
  course.rings.forEach((ring, i) => {
    const x = progX + progW * ring.z / (course.runwayZ + course.runwayLength);
    ctx.fillStyle = ring.passed ? '#57e389' : ring.missed ? '#8a4a44'
      : i === flight.nextRing ? '#ffc93d' : '#3fe0ff';
    ctx.beginPath(); ctx.arc(x, progY, i === flight.nextRing ? 7 : 5, 0, 7); ctx.fill();
  });
  ctx.fillStyle = '#fff7e0'; ctx.font = '15px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('⚑', progX + progW + 16, progY + 5);
  const px = progX + progW * clamp(flight.z / (course.runwayZ + course.runwayLength), 0, 1);
  ctx.fillStyle = '#fff'; ctx.font = '16px system-ui';
  ctx.fillText('✈', px, progY - 10);
  if (paused) {
    ctx.fillStyle = 'rgba(8,18,30,.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 52px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to fly on', W / 2, H / 2);
  }
}
function tape(x, label, value, unit, note) {
  panel(x, 196, 100, 196);
  ctx.fillStyle = '#9fd8f2'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(label, x + 50, 226);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 40px system-ui';
  ctx.fillText(String(value), x + 50, 276);
  ctx.font = '17px system-ui'; ctx.fillStyle = '#dff4ff';
  ctx.fillText(unit, x + 50, 302);
  // scrolling ticks
  ctx.fillStyle = 'rgba(190,230,255,.65)';
  for (let i = -3; i <= 3; i++) {
    const y = 352 + i * 11 - (value % 6);
    ctx.fillRect(x + (i === 0 ? 18 : 32), y, i === 0 ? 64 : 36, 2.5);
  }
  if (note) {
    ctx.fillStyle = note === 'STALL' ? '#ff5a4d' : '#ffe9b0';
    ctx.font = 'bold ' + (note.length > 7 ? 13 : 16) + 'px system-ui';
    ctx.fillText(note, x + 50, 384);
  }
}
function bar(x, y, label, frac, colour) {
  ctx.fillStyle = '#dff4ff'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 5);
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  ctx.beginPath(); ctx.roundRect(x + 92, y - 9, 150, 17, 8); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x + 92, y - 9, Math.max(8, 150 * clamp(frac, 0, 1)), 17, 8); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui';
  ctx.fillText(Math.round(frac * 100) + '%', x + 92, y + 5);
}
function lamp(x, y, label, on, colour) {
  panel(x, y - 20, 112, 40, 0.66);
  ctx.fillStyle = on ? colour : 'rgba(210,225,235,.4)';
  ctx.beginPath(); ctx.arc(x + 18, y, 8, 0, 7); ctx.fill();
  ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 32, y + 5);
}

// ---------- title and end screens ----------
function drawTitle(t) {
  drawWorld(t);
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(8,18,38,.42)'); shade.addColorStop(0.55, 'rgba(8,18,38,.08)');
  shade.addColorStop(1, 'rgba(8,18,38,.62)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffc93d'; ctx.font = 'bold 24px system-ui';
  ctx.fillText('✈  SKYHAVEN MAIL SERVICE  ✈', W / 2, 76);
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#fff7e0'; ctx.font = '900 96px system-ui';
  ctx.fillText('AURORA COURIER', W / 2, 168);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#dff4ff'; ctx.font = '25px system-ui';
  ctx.fillText('Thread the aurora rings, mind the fuel, and grease the landing at Skyhaven.', W / 2, 212);
  ctx.font = 'bold 20px system-ui'; ctx.fillStyle = '#ffe9b0';
  ctx.fillText('Arrows / A D steer · W S throttle · Space brake · F flaps · G gear · C cockpit · drag mouse to steer', W / 2, 252);
  if (best) {
    ctx.fillStyle = '#9fd8f2'; ctx.font = '19px system-ui';
    ctx.fillText('Best score so far: ' + best, W / 2, 288);
  }
  const icons = ['◎', '⛰', '🌧'];
  MISSIONS.forEach((m, i) => {
    const x = 150 + i * 340;
    panel(x, 440, 300, 176, 0.78);
    ctx.fillStyle = ['#3fe0ff', '#ffc93d', '#c9a6ff'][i];
    ctx.font = '44px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(icons[i], x + 150, 496);
    ctx.fillStyle = '#fff7e0'; ctx.font = 'bold 23px system-ui';
    ctx.fillText(m.name.split('· ')[1], x + 150, 534);
    ctx.fillStyle = '#dff4ff'; ctx.font = '16.5px system-ui';
    wrap(m.brief, x + 150, 560, 264, 21);
    ctx.fillStyle = '#ffc93d'; ctx.font = 'bold 17px system-ui';
    ctx.fillText('Press ' + (i + 1) + ' or click', x + 150, 602);
  });
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '17px system-ui';
  ctx.fillText('Gold rings pay triple-ish. Slow + gear down + centred = a landing Skyhaven applauds.', W / 2, 664);
}
function wrap(text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' '); let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxWidth) {
      ctx.fillText(line.trim(), cx, yy); line = ''; yy += lineHeight;
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), cx, yy);
}
function drawEnded(t) {
  drawWorld(t);
  ctx.fillStyle = 'rgba(8,18,30,.48)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 360, 128, 720, 452, 0.88);
  ctx.textAlign = 'center';
  const won = flight.state === 'landed';
  ctx.font = '64px system-ui';
  ctx.fillText(won ? '🛬' : flight.state === 'ditched' ? '🌾' : '💥', W / 2, 216);
  ctx.fillStyle = won ? '#8dffb0' : '#ffb04d'; ctx.font = '900 58px system-ui';
  ctx.fillText(won ? 'DELIVERED!' : flight.state === 'ditched' ? 'DOWN IN THE MEADOW' : 'CRASHED', W / 2, 286);
  ctx.fillStyle = '#fff7e0'; ctx.font = '23px system-ui';
  wrap(flight.message, W / 2, 330, 620, 30);
  ctx.font = 'bold 30px system-ui'; ctx.fillStyle = '#ffe9b0';
  ctx.fillText('Score ' + flight.score + '   ·   Grade ' + gradeFor(flight.score, mission), W / 2, 404);
  ctx.font = '21px system-ui'; ctx.fillStyle = '#dff4ff';
  ctx.fillText('Rings ' + flight.ringsHit + '/' + course.rings.length +
    '  ·  Fuel left ' + Math.round(flight.fuel) + '%  ·  Hull ' + Math.round(Math.max(0, flight.hull)) +
    '%  ·  Time ' + Math.round(flight.time) + 's (par ' + mission.par + 's)', W / 2, 448);
  ctx.fillText(missionIndex < 2 && won
    ? 'Next: ' + MISSIONS[missionIndex + 1].name + ' — press ' + (missionIndex + 2) + ' to fly it now'
    : 'Every landing you walk away from is a good one. Mostly.', W / 2, 492);
  ctx.fillStyle = '#ffc93d'; ctx.font = 'bold 23px system-ui';
  ctx.fillText('R / Enter / click — fly it again      Esc — title', W / 2, 540);
}

function drawRain(t) {
  if (!mission.storm) return;
  ctx.strokeStyle = 'rgba(200,225,240,.5)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 130; i++) {
    const x = (hash(i * 13) * (W + 200) + t * 320) % (W + 200) - 100;
    const y = (hash(i * 29) * H + t * 760) % H;
    ctx.moveTo(x, y); ctx.lineTo(x - 9, y + 26);
  }
  ctx.stroke();
  if (Math.sin(t * 0.7) > 0.985) { ctx.fillStyle = 'rgba(240,248,255,.35)'; ctx.fillRect(0, 0, W, H); }
}

function drawWorld(t) {
  ctx.save();
  if (screen === 'flying') {
    ctx.translate(W / 2, horizonY());
    ctx.rotate(-flight.roll * Math.PI / 180 * 0.38);
    ctx.translate(-W / 2, -horizonY());
  }
  if (flight.shake > 0.02)
    ctx.translate((Math.random() - 0.5) * flight.shake * 15, (Math.random() - 0.5) * flight.shake * 11);
  drawSky(t);
  drawGround();
  drawTerrainWalls();
  drawTreesAndHouses();
  drawRunway(t);
  drawRings(t);
  drawClouds(t);
  drawBirdsAndBalloon(t);
  if (!(camera === 'cockpit' && screen === 'flying')) drawPlane(t);
  if (screen === 'flying' && flight.speed > 132) {
    ctx.strokeStyle = 'rgba(240,248,255,.4)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const a = hash(i * 7 + Math.floor(t * 9)) * Math.PI * 2;
      const r0 = 330 + hash(i * 13 + Math.floor(t * 9)) * 260;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0 * 0.62);
      ctx.lineTo(W / 2 + Math.cos(a) * (r0 + 52), H / 2 + Math.sin(a) * (r0 + 52) * 0.62);
      ctx.stroke();
    }
  }
  drawRain(t);
  ctx.restore();
  if (camera === 'cockpit' && screen === 'flying') drawCockpit(t);
}

function frame(now) {
  const dt = clamp((now - lastTime) / 1000, 0, 0.05);
  lastTime = now;
  const t = now / 1000;
  if (screen === 'flying' && !paused && !shot) {
    stepFlight(flight, mission, course, readInput(), dt);
    if (flight.ringsHit !== lastRings) {
      lastRings = flight.ringsHit;
      chime(880, 0.18); setTimeout(() => chime(1318, 0.26), 90);
    }
    if (['landed', 'crashed', 'ditched'].includes(flight.state) &&
        ['flying', 'rollout'].includes(lastState)) {
      chime(flight.state === 'landed' ? 660 : 140, 0.5, 0.09);
      if (flight.score > best) {
        best = flight.score;
        localStorage.setItem('aurora-courier-best', String(best));
      }
      const token = endToken;
      setTimeout(() => { if (screen === 'flying' && token === endToken) screen = 'ended'; }, 900);
    }
    lastState = flight.state;
  }
  if (engineOsc && engineGain) {
    const running = screen === 'flying' && !paused && !muted &&
      (flight.state === 'flying' || flight.state === 'rollout');
    engineOsc.frequency.value = 52 + flight.throttle * 88 + flight.speed * 0.22;
    const target = running ? 0.008 + flight.throttle * 0.02 : 0;
    if (engineGain.gain.setTargetAtTime)
      engineGain.gain.setTargetAtTime(target, audio.currentTime, 0.08);
    else engineGain.gain.value = target;
  }
  if (screen === 'title') drawTitle(t);
  else if (screen === 'ended') drawEnded(t);
  else { drawWorld(t); drawHUD(t); }
  requestAnimationFrame(frame);
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
