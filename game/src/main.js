// SOLMARA RESCUE WING — game director. Owns the state machine (title, flying,
// paused, help, won, lost), keyboard and mouse input, the seven-mission route
// up Lake Vessara, scoring, the supply crate, the rival rescue plane, camera
// modes and screenshot staging (?shot=hero|cockpit|approach|drop renders the
// game itself in a posed moment, exactly as a player would see it).

import { clamp, terrainHeight, fjordCenterX, MISSIONS, WORLD } from './world.js';
import { createPlane, stepFlight } from './flight.js';
import { Renderer } from './render.js';
import { drawHud, drawTitle, drawHelp, drawPause, drawFinish } from './hud.js';
import { RescueAudio } from './audio.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const audio = new RescueAudio();
renderer.resize();
window.addEventListener('resize', () => renderer.resize());

const state = {
  mode: 'title',
  plane: createPlane(),
  camera: 'chase',
  time: 0,
  elapsed: 0,
  score: 0,
  missionIndex: 0,
  crate: null,
  crateDropped: false,
  toast: '',
  toastUntil: 0,
  flashUntil: 0,
  finishText: '',
  bestScore: Number(localStorage.getItem('solmara-best') || 0),
  startButton: null,
  rival: null,
  nearMissCooldown: 0,
};
window.__game = state;

function resetRival() {
  state.rival = {
    plane: {
      x: fjordCenterX(1400) + 700, y: 430, z: 1400,
      heading: 0, pitch: 0.02, roll: -0.42,
      gear: false, flaps: 0, propAngle: 0, throttle: 0.7,
    },
    angle: 0.6,
    trail: [],
  };
}
resetRival();

function toast(text, seconds = 2.6) {
  state.toast = text;
  state.toastUntil = state.time + seconds;
}

function resetRoute() {
  state.plane = createPlane();
  state.elapsed = 0;
  state.score = 0;
  state.missionIndex = 0;
  state.crate = null;
  state.crateDropped = false;
  state.camera = 'chase';
  resetRival();
}

function startRoute() {
  resetRoute();
  state.mode = 'flying';
  audio.ensureStarted();
  toast('TAKE OFF — full throttle, rotate at 55 kt', 3.4);
}

function completeMission(bonusText) {
  const mission = MISSIONS[state.missionIndex];
  if (!mission) return;
  state.score += mission.points;
  state.missionIndex += 1;
  audio.ringChime(state.missionIndex);
  if (state.missionIndex >= MISSIONS.length) {
    finishRoute(true, 'Crate delivered, summit photographed, home before the light goes.');
    return;
  }
  toast(`${bonusText || mission.title.split('—')[0].trim()}  +${mission.points}`, 2.8);
}

function finishRoute(won, text) {
  state.mode = won ? 'won' : 'lost';
  state.finishText = text;
  if (won) {
    const timeBonus = Math.max(0, Math.round(900 - state.elapsed * 2));
    state.score += timeBonus;
    audio.missionFanfare();
  }
  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    localStorage.setItem('solmara-best', String(state.bestScore));
  }
}

// --- input ------------------------------------------------------------------
const keys = new Set();
let mouseSteer = null;

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) event.preventDefault();
  if (event.repeat) { keys.add(code); return; }
  keys.add(code);
  audio.ensureStarted();
  if (state.mode === 'title' && (code === 'Enter' || code === 'Space')) { startRoute(); return; }
  if ((state.mode === 'won' || state.mode === 'lost') && (code === 'KeyR' || code === 'Enter')) { startRoute(); return; }
  if (code === 'KeyH') {
    if (state.mode === 'help') state.mode = state.beforeHelp || 'flying';
    else { state.beforeHelp = state.mode; state.mode = 'help'; }
    return;
  }
  if (code === 'KeyP' || code === 'Escape') {
    if (state.mode === 'flying') state.mode = 'paused';
    else if (state.mode === 'paused' || state.mode === 'help') state.mode = 'flying';
    return;
  }
  if (state.mode !== 'flying') return;
  const p = state.plane;
  if (code === 'KeyC') {
    state.camera = state.camera === 'chase' ? 'cockpit' : state.camera === 'cockpit' ? 'orbit' : 'chase';
    toast(`CAMERA — ${state.camera.toUpperCase()}`, 1.4);
  }
  if (code === 'KeyG') {
    p.gear = !p.gear;
    toast(p.gear ? 'GEAR DOWN' : 'GEAR UP', 1.4);
    audio.tone(p.gear ? 320 : 240, 0.18, 0.07, 'triangle');
  }
  if (code === 'KeyF') {
    p.flaps = (p.flaps + 1) % 3;
    toast(['FLAPS UP', 'FLAPS 1', 'FLAPS FULL'][p.flaps], 1.4);
  }
  if (code === 'KeyM') toast(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', 1.2);
  if (code === 'KeyR') startRoute();
  if (code === 'Space') primaryAction();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  if (state.mode === 'title' && state.startButton) {
    const b = state.startButton;
    if (event.clientX >= b.x && event.clientX <= b.x + b.w && event.clientY >= b.y && event.clientY <= b.y + b.h) {
      startRoute();
      return;
    }
  }
  mouseSteer = { x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
  try { canvas.setPointerCapture(event.pointerId); } catch { /* synthetic pointers in tests */ }
});
canvas.addEventListener('pointermove', (event) => {
  if (!mouseSteer) return;
  mouseSteer.dx = clamp((event.clientX - mouseSteer.x) / 160, -1, 1);
  mouseSteer.dy = clamp((event.clientY - mouseSteer.y) / 160, -1, 1);
});
canvas.addEventListener('pointerup', () => { mouseSteer = null; });
canvas.addEventListener('pointercancel', () => { mouseSteer = null; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (state.mode === 'flying') {
    state.plane.throttle = clamp(state.plane.throttle - Math.sign(event.deltaY) * 0.07, 0, 1);
  }
}, { passive: false });

function readInput() {
  const input = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0 };
  if (keys.has('ArrowUp')) input.pitch -= 1;
  if (keys.has('ArrowDown')) input.pitch += 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.roll += 1;
  if (keys.has('KeyQ')) input.rudder -= 1;
  if (keys.has('KeyE')) input.rudder += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyW')) input.throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyS')) input.throttleDelta -= 1;
  if (mouseSteer) {
    input.roll += mouseSteer.dx;
    input.pitch += mouseSteer.dy;
  }
  input.pitch = clamp(input.pitch, -1, 1);
  input.roll = clamp(input.roll, -1, 1);
  return input;
}

// SPACE: drop the crate on the drop mission, photograph the summit on the
// photo mission. Both are judged on position when the crate lands / shutter fires.
function primaryAction() {
  const mission = MISSIONS[state.missionIndex];
  const p = state.plane;
  if (!mission) return;
  if (mission.id === 'drop' && !state.crate && !state.crateDropped) {
    state.crate = {
      x: p.x, y: p.y - 3, z: p.z,
      vx: Math.sin(p.heading) * p.speed * 0.55,
      vz: Math.cos(p.heading) * p.speed * 0.55,
      vy: -1, landed: false,
    };
    state.crateDropped = true;
    audio.dropWhoosh();
    toast('CRATE AWAY — watch the parachute', 2.2);
  } else if (mission.id === 'photo') {
    const dx = WORLD.summit.x - p.x, dz = WORLD.summit.z - p.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    let rel = bearing - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    state.flashUntil = state.time + 0.35;
    audio.shutter();
    if (dist < mission.target.r && Math.abs(rel) < 0.85) {
      const framing = Math.round(400 * (1 - Math.abs(rel) / 0.85));
      state.score += framing;
      completeMission(`SUMMIT PHOTOGRAPHED · framing +${framing}`);
    } else {
      toast(dist >= mission.target.r ? 'TOO FAR — get within 1.2 km of the summit' : 'SUMMIT OUT OF FRAME — face the peak', 2.4);
    }
  }
}

// --- mission logic ------------------------------------------------------------
function checkMissions(dt) {
  const mission = MISSIONS[state.missionIndex];
  const p = state.plane;
  if (!mission) return;
  if (mission.id === 'takeoff') {
    if (!p.onGround && p.y > 190) completeMission('AIRBORNE OVER TARNWICK');
  } else if (mission.ring) {
    const r = mission.ring;
    const dist = Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z);
    if (dist < r.r * 0.92) {
      const centreBonus = Math.round(300 * (1 - dist / (r.r * 0.92)));
      state.score += centreBonus;
      completeMission(`${mission.title.split('—')[1].trim()} THREADED · centre +${centreBonus}`);
    }
  } else if (mission.id === 'land') {
    const r = WORLD.runway;
    const onStrip = Math.abs(p.x - r.x) < r.width / 2 + 6 && p.z > r.z0 && p.z < r.z1;
    if (p.onGround && onStrip && p.speed < 13) {
      const smoothness = Math.round(clamp(p.hull, 0, 100) * 3);
      state.score += smoothness;
      completeMission(`TOUCHDOWN AT TARNWICK · hull bonus +${smoothness}`);
    } else if (p.onGround && p.speed < 4 && !onStrip) {
      toast('DOWN, BUT NOT ON THE STRIP — taxi or take off again', 2.6);
    }
  }
  void dt;
}

function stepCrate(dt) {
  const crate = state.crate;
  if (!crate || crate.landed) return;
  crate.vy = Math.max(crate.vy - 9.81 * dt * 0.55, -7.5);   // parachute descent
  crate.vx *= (1 - dt * 0.55);
  crate.vz *= (1 - dt * 0.55);
  crate.x += (crate.vx + 2.4) * dt;                            // valley wind drift
  crate.z += (crate.vz - 1.6) * dt;
  crate.y += crate.vy * dt;
  const ground = Math.max(terrainHeight(crate.x, crate.z), 0);
  if (crate.y <= ground + 1.6) {
    crate.y = ground + 1.6;
    crate.landed = true;
    audio.thump(true);
    const mission = MISSIONS[state.missionIndex];
    const dist = Math.hypot(crate.x - WORLD.hut.x, crate.z - WORLD.hut.z);
    if (mission && mission.id === 'drop') {
      if (dist < 120) {
        const accuracy = Math.round(600 * (1 - dist / 120));
        state.score += accuracy;
        completeMission(`SUPPLIES DELIVERED · ${Math.round(dist)} m from the hut, accuracy +${accuracy}`);
      } else {
        toast(`CRATE LANDED ${Math.round(dist)} m FROM THE HUT — press R to retry the route`, 3.6);
        state.crateDropped = false;
        state.crate = null;
      }
    }
  }
}

function stepRival(dt) {
  const rival = state.rival;
  rival.angle += dt * 0.052;
  const cx = fjordCenterX(2150), cz = 2150, radius = 680;
  const p = rival.plane;
  p.x = cx + Math.sin(rival.angle) * radius;
  p.z = cz + Math.cos(rival.angle) * radius;
  p.y = 430 + Math.sin(state.time * 0.35) * 36;
  p.heading = rival.angle + Math.PI / 2 + Math.PI;
  p.roll = -0.42;
  p.propAngle += dt * 34;
  rival.trail.push({ x: p.x, y: p.y - 1, z: p.z });
  if (rival.trail.length > 90) rival.trail.shift();
  // Near-miss bonus for passing close to Kite 2 without touching.
  const dist = Math.hypot(p.x - state.plane.x, p.y - state.plane.y, p.z - state.plane.z);
  if (state.mode === 'flying' && dist > 26 && dist < 85 && state.time > state.nearMissCooldown) {
    state.nearMissCooldown = state.time + 14;
    state.score += 150;
    toast('NEAR MISS WITH KITE 2  +150', 2.2);
    audio.ringChime(3);
  }
}

function handleFlightEvent(event) {
  if (!event) return;
  const p = state.plane;
  if (event.type === 'liftoff') {
    toast('AIRBORNE', 1.6);
  } else if (event.type === 'touchdown') {
    audio.thump(event.quality !== 'gentle');
    if (event.quality === 'firm') toast('FIRM ARRIVAL — hull took a knock', 2.2);
  } else if (event.type === 'belly') {
    audio.thump(false);
    toast('BELLY LANDING — gear was up!', 2.6);
  } else if (event.type === 'crash') {
    audio.thump(false);
    if (p.hull <= 0) finishRoute(false, 'The Solmara came down hard in the valley. The lake crew will fish her out.');
    else toast('HARD IMPACT — hull badly bent', 2.6);
  } else if (event.type === 'destroyed') {
    finishRoute(false, 'The Solmara came down hard in the valley. The lake crew will fish her out.');
  }
}

// Title-screen autopilot: the Solmara cruises the fjord behind the menu.
function stepTitleFlight(dt) {
  const p = state.plane;
  const t = state.time;
  p.x = fjordCenterX(600) + Math.sin(t * 0.07) * 260;
  p.z = 600 + Math.sin(t * 0.045) * 900;
  p.y = 330 + Math.sin(t * 0.23) * 42;
  p.heading = Math.sin(t * 0.045 + 0.6) * 0.8 + 0.25;
  p.pitch = Math.sin(t * 0.23 + 0.8) * 0.05;
  p.roll = Math.sin(t * 0.11) * 0.34;
  p.speed = 58;
  p.throttle = 0.72;
  p.rpm = 0.72;
  p.gear = false;
  p.flaps = 0;
  p.propAngle += dt * 38;
  p.onGround = false;
}

// --- screenshot staging -------------------------------------------------------
// ?shot=hero|cockpit|approach|drop poses the real game in its strongest
// moments (same renderer, same HUD) so the entry screenshots are honest
// renders of play, taken by the maker.
function stageShot(name) {
  resetRoute();
  state.mode = 'flying';
  const p = state.plane;
  if (name === 'hero') {
    state.missionIndex = 1;
    state.score = 1250;
    state.elapsed = 96;
    p.x = fjordCenterX(430) - 40; p.y = 248; p.z = 430;
    p.heading = 0.12; p.pitch = 0.045; p.roll = -0.22;
    p.speed = 58; p.throttle = 0.78; p.rpm = 0.78; p.gear = false;
  } else if (name === 'cockpit') {
    state.missionIndex = 6;
    state.score = 5940;
    state.elapsed = 402;
    state.camera = 'cockpit';
    p.x = WORLD.runway.x - 8; p.y = 102; p.z = 585;
    p.heading = Math.PI - 0.03; p.pitch = -0.09; p.roll = 0.04;
    p.speed = 34; p.throttle = 0.34; p.rpm = 0.34; p.gear = true; p.flaps = 2;
  } else if (name === 'approach') {
    state.missionIndex = 6;
    state.score = 5940;
    state.elapsed = 388;
    p.x = WORLD.runway.x + 390; p.y = 235; p.z = 1080;
    p.heading = Math.PI + 0.52; p.pitch = -0.045; p.roll = -0.22;
    p.speed = 37; p.throttle = 0.42; p.rpm = 0.42; p.gear = true; p.flaps = 1;
  } else if (name === 'drop') {
    state.missionIndex = 4;
    state.score = 4380;
    state.elapsed = 296;
    p.x = WORLD.hut.x - 195; p.y = 612; p.z = WORLD.hut.z - 278;
    p.heading = 0.62; p.pitch = 0.02; p.roll = -0.18;
    p.speed = 50; p.throttle = 0.66; p.rpm = 0.66; p.gear = false;
    state.crate = { x: WORLD.hut.x - 72, y: 548, z: WORLD.hut.z - 108, vx: 8, vz: 12, vy: -7, landed: false };
    state.crateDropped = true;
    toast('CRATE AWAY — watch the parachute', 30);
  }
  p.onGround = false;
  p.vy = Math.sin(p.pitch) * p.speed;
  state.staged = name;
}

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(shotParam);

// --- main loop ----------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.08, (now - last) / 1000);
  last = now;
  state.time += dt;
  const p = state.plane;

  if (state.mode === 'title') {
    stepTitleFlight(dt);
    stepRival(dt);
  } else if (state.mode === 'flying' && state.staged) {
    // Screenshot staging holds the posed moment (prop turning, rival and
    // water alive) so the maker's screenshots frame the intended scene.
    p.propAngle += dt * 40;
    stepRival(dt);
  } else if (state.mode === 'flying') {
    state.elapsed += dt;
    const event = stepFlight(p, readInput(), dt, state.time);
    handleFlightEvent(event);
    checkMissions(dt);
    stepCrate(dt);
    stepRival(dt);
    audio.update(p.rpm, p.speed, p.stalled);
    if (p.fuel <= 0 && p.onGround && p.speed < 2 && state.missionIndex < MISSIONS.length) {
      finishRoute(false, 'Out of fuel on the valley floor. The dock crew brings a jerry can and strong coffee.');
    }
  } else if (state.mode === 'won' || state.mode === 'lost') {
    stepRival(dt);
    p.propAngle += dt * (p.onGround ? 2 : 20);
  }

  renderer.draw(state);
  const ctx = renderer.ctx;
  if (state.mode === 'title') drawTitle(ctx, renderer.width, renderer.height, state);
  else {
    drawHud(ctx, renderer.width, renderer.height, state, renderer);
    if (state.mode === 'help') drawHelp(ctx, renderer.width, renderer.height);
    if (state.mode === 'paused') drawPause(ctx, renderer.width, renderer.height);
    if (state.mode === 'won' || state.mode === 'lost') drawFinish(ctx, renderer.width, renderer.height, state);
  }
}
requestAnimationFrame(frame);
