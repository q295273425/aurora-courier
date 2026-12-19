// Aurora Courier - canvas renderer, input, sound and screenshot staging.
// The rules live in logic.js; this file only shows them and feeds keys in.
import {
  MISSIONS, WORLD, buildCourse, newFlight, stepFlight,
  clamp, gradeFor, headingLabel,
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
  if (name === 'landing') {
    missionIndex = 2; mission = MISSIONS[2];
    course = buildCourse(mission, 33);
    flight = newFlight(mission);
    Object.assign(flight, {
      x: 3, y: 13, z: course.runwayZ - 112, speed: 74, throttle: 0.34,
      pitch: -4, roll: -5, heading: 358, gear: true, flaps: true,
      fuel: 41, hull: 92, score: 1490, ringsHit: 5, ringsMissed: 1, nextRing: 6, time: 83,
      message: 'GEAR DOWN · FLAPS SET · RUNWAY AHEAD', messageUntil: 999,
    });
    course.rings.forEach((r, i) => { r.passed = i < 5; r.missed = i === 5; });
    screen = 'flying'; return;
  }
  if (name === 'cockpit') {
    stageWorld(0, 5, 4); camera = 'cockpit'; return;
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
    throttle: 0.72, pitch: 5, roll: -13, heading: 14, fuel: 76, hull: 100,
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
  mouseSteer = { x, y };
});
canvas.addEventListener('pointermove', (e) => {
  if (!mouseSteer) return;
  const r = canvas.getBoundingClientRect();
  mouseSteer = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
});
addEventListener('pointerup', () => { mouseSteer = null; });

function readInput() {
  const input = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };
  if (keys['arrowup']) input.pitch += 1;
  if (keys['arrowdown']) input.pitch -= 1;
  if (keys['arrowleft'] || keys['a']) input.roll -= 1;
  if (keys['arrowright'] || keys['d']) input.roll += 1;
  if (keys['w'] || keys['shift']) input.throttleDelta += 1;
  if (keys['s'] || keys['control']) input.throttleDelta -= 1;
  if (keys[' ']) input.brake = true;
  if (mouseSteer) {
    input.roll = clamp((mouseSteer.x - W / 2) / 260, -1, 1);
    input.pitch = clamp((H / 2 - mouseSteer.y) / 220, -1, 1);
  }
  return input;
}

// ---------- projection ----------
const FOCAL = 640;
function horizonY() { return 318 + flight.pitch * 3.4 + clamp((flight.y - 130) * 0.12, -22, 26); }
function project(x, y, z) {
  const dz = z - flight.z;
  if (dz < 6) return null;
  const s = FOCAL / dz;
  return { x: W / 2 + (x - flight.x) * s, y: horizonY() - (y - flight.y) * s, s, dz };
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
  else { g.addColorStop(0, '#17264f'); g.addColorStop(0.34, '#3a5a8c'); g.addColorStop(0.55, '#e08a52'); g.addColorStop(0.66, '#f4c177'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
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
    }
  }
  // low sun (or a pale storm disc) and layered fjord ridges
  const sunX = W * 0.74 - flight.x * 0.25, sunY = horizonY() - 118;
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
  ctx.beginPath(); ctx.moveTo(-20, base);
  for (let x = -20; x <= W + 20; x += 26) {
    const n = hash(seed + Math.floor((x + flight.x * parallax * 8 + flight.z * parallax * 0.05) / 90));
    const peak = height * (0.45 + n * 0.75) * (0.7 + 0.3 * Math.sin(x * 0.01 + seed));
    ctx.lineTo(x, base - peak);
  }
  ctx.lineTo(W + 20, base); ctx.closePath();
  ctx.fillStyle = colour; ctx.fill();
}

function drawGround() {
  const hy = horizonY();
  const g = ctx.createLinearGradient(0, hy, 0, H);
  if (mission.storm) { g.addColorStop(0, '#4c6658'); g.addColorStop(1, '#24382c'); }
  else if (mission.canyon) { g.addColorStop(0, '#9a6a44'); g.addColorStop(1, '#4c3423'); }
  else { g.addColorStop(0, '#3f7d74'); g.addColorStop(0.35, '#2e6b5e'); g.addColorStop(1, '#173d33'); }
  ctx.fillStyle = g; ctx.fillRect(0, hy, W, H - hy);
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
    const riverL = project(riverCx - 13, 0, z), riverR = project(riverCx + 13, 0, z);
    const riverLF = project(riverCxF - 13, 0, z + 160), riverRF = project(riverCxF + 13, 0, z + 160);
    poly([riverL, riverR, riverRF, riverLF],
      mission.canyon ? 'rgba(70,130,150,.7)' : 'rgba(84,168,205,.5)');
    void near; void far;
  }
  ctx.strokeStyle = 'rgba(230,245,220,.16)'; ctx.lineWidth = 2;
  for (const fx of [-320, -220, -130, -55, 55, 130, 220, 320]) {
    const a = project(fx, 0, flight.z + 60), b = project(fx, 0, flight.z + 2600);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  drawTreesAndHouses();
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

function drawClouds(t) {
  for (let i = 0; i < 9; i++) {
    const z = flight.z + 500 + ((i * 733 + Math.floor(flight.z / 900) * 900) % 4200);
    const x = (hash(i * 17 + Math.floor(z / 900)) - 0.5) * 760;
    const y = 268 + hash(i * 29) * 80;
    const p = project(x, y, z);
    if (!p) continue;
    const s = clamp(p.s * 105, 8, 125);
    ctx.fillStyle = mission.storm ? 'rgba(52,66,74,.7)' : 'rgba(255,240,225,.52)';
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
  if (!a || !b) return;
  if (c && d) {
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
      ctx.beginPath(); ctx.arc(p.x, p.y - 2, clamp(p.s * 1.5, 1.6, 7), 0, 7); ctx.fill();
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
    const s = clamp(sock.s, 0.05, 2.2);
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
  const p = project(-310, 215, flight.z + 1750);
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
  if (shadow) {
    ctx.fillStyle = 'rgba(8,24,20,.34)';
    ctx.beginPath();
    ctx.ellipse(clamp(shadow.x, 90, W - 90), clamp(shadow.y, horizonY() + 16, H - 26),
      clamp(190 - flight.y * 0.45, 42, 180), clamp(30 - flight.y * 0.07, 8, 30), 0, 0, 7);
    ctx.fill();
  }
  // exhaust puffs
  exhaust.push({ x: cx + (Math.random() - 0.5) * 16, y: cy + 58, r: 5, a: 0.35 });
  exhaust = exhaust.filter((p) => p.a > 0.02).slice(-26);
  for (const p of exhaust) { p.y += 2.6; p.r += 1.1; p.a *= 0.9; }
  for (const p of exhaust) {
    ctx.fillStyle = 'rgba(240,244,248,' + p.a + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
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
  poly([{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 300, y: H }, { x: 0, y: H }], '#1d2b38');
  poly([{ x: W, y: 0 }, { x: W - 150, y: 0 }, { x: W - 300, y: H }, { x: W, y: H }], '#1d2b38');
  ctx.fillRect(0, 0, W, 44);
  const dash = ctx.createLinearGradient(0, 520, 0, H);
  dash.addColorStop(0, '#2c3e4e'); dash.addColorStop(1, '#141f29');
  ctx.fillStyle = dash;
  ctx.beginPath();
  ctx.moveTo(210, H); ctx.lineTo(300, 540); ctx.quadraticCurveTo(W / 2, 492, W - 300, 540);
  ctx.lineTo(W - 210, H); ctx.closePath(); ctx.fill();
  // lit gauges: horizon, speed, altitude, compass, fuel
  gauge(430, 622, 56, 'HORIZON', (c) => {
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
  dialGauge(580, 622, 52, 'KNOTS', flight.speed, 200);
  dialGauge(710, 622, 52, 'ALT ×10', flight.y / 10, 34);
  dialGauge(838, 622, 52, 'HEADING', flight.heading / 10, 36);
  // yoke
  ctx.save(); ctx.translate(W / 2, 706); ctx.rotate(flight.roll * Math.PI / 180 * 0.7);
  ctx.strokeStyle = '#0f171f'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-92, -34); ctx.quadraticCurveTo(0, 22, 92, -34); ctx.stroke();
  ctx.fillStyle = '#ffc93d'; ctx.beginPath(); ctx.arc(0, -2, 13, 0, 7); ctx.fill();
  ctx.restore();
  // throttle quadrant with a red knob
  ctx.fillStyle = '#141f29'; ctx.fillRect(316, 566, 34, 128);
  ctx.fillStyle = '#3fe0ff'; ctx.fillRect(328, 578, 10, 104);
  ctx.fillStyle = '#d94f3d';
  ctx.beginPath(); ctx.arc(333, 682 - flight.throttle * 104, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('THR', 333, 558);
}
function gauge(x, y, r, label, draw) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#0d1620'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#c9b98a'; ctx.lineWidth = 4; ctx.stroke();
  draw(ctx);
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(label, 0, r - 9);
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
    const x = W / 2 + (d - (flight.heading - tapeBase)) * 3.4;
    ctx.fillRect(x, 48, 2, 9);
    ctx.fillText(heading % 45 === 0 ? headingLabel(heading) : String(heading).padStart(3, '0'), x, 42);
  }
  ctx.restore();
  ctx.fillStyle = '#ffc93d';
  poly([{ x: W / 2 - 9, y: 66 }, { x: W / 2 + 9, y: 66 }, { x: W / 2, y: 80 }], '#ffc93d');

  tape(26, 'ALT', Math.round(flight.y), 'm', flight.vy >= 0 ? '▲' : '▼');
  tape(W - 126, 'SPD', Math.round(flight.speed), 'kt', flight.stall ? 'STALL' : '');

  // objective + score
  panel(24, 84, 330, 78);
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(mission.name.toUpperCase(), 42, 114);
  ctx.fillStyle = '#dff4ff'; ctx.font = '17px system-ui';
  const ringText = flight.nextRing < course.rings.length
    ? 'Ring ' + (flight.nextRing + 1) + ' of ' + course.rings.length +
      ' · ' + Math.max(0, Math.round(course.rings[flight.nextRing].z - flight.z)) + ' m'
    : 'Runway ' + Math.max(0, Math.round(course.runwayZ - flight.z)) + ' m · gear G · flaps F';
  ctx.fillText(ringText, 42, 142);
  panel(W - 286, 84, 262, 78);
  ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'right';
  ctx.fillText('SCORE ' + flight.score, W - 44, 114);
  ctx.fillStyle = '#dff4ff'; ctx.font = '17px system-ui';
  ctx.fillText('Rings ' + flight.ringsHit + ' ✓ · ' + flight.ringsMissed + ' missed · ' +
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
    ctx.font = 'bold 16px system-ui'; ctx.fillText(note, x + 50, 384);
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
  if (flight.shake > 0.02)
    ctx.translate((Math.random() - 0.5) * flight.shake * 15, (Math.random() - 0.5) * flight.shake * 11);
  drawSky(t);
  drawGround();
  drawRunway(t);
  drawRings(t);
  drawClouds(t);
  drawBirdsAndBalloon(t);
  if (camera === 'cockpit' && screen === 'flying') drawCockpit(t);
  else drawPlane(t);
  drawRain(t);
  ctx.restore();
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
    if (flight.state !== 'flying' && lastState === 'flying') {
      chime(flight.state === 'landed' ? 660 : 140, 0.5, 0.09);
      if (flight.score > best) {
        best = flight.score;
        localStorage.setItem('aurora-courier-best', String(best));
      }
      const token = endToken;
      setTimeout(() => { if (screen === 'flying' && token === endToken) screen = 'ended'; }, 900);
    }
    lastState = flight.state;
    if (engineOsc && !muted) {
      engineOsc.frequency.value = 52 + flight.throttle * 88 + flight.speed * 0.22;
      engineGain.gain.value = 0.008 + flight.throttle * 0.02;
    }
  }
  if (screen === 'title') drawTitle(t);
  else if (screen === 'ended') drawEnded(t);
  else { drawWorld(t); drawHUD(t); }
  requestAnimationFrame(frame);
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
