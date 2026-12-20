// SOLMARA RESCUE WING — heads-up display and screens. Big high-contrast
// altitude / speed / heading readouts, compass ribbon, mission card with
// progress pips, score and timer, objective marker with distance, minimap of
// the fjord with the route, wind and thermal readouts, warnings, and the
// title / help / pause / finish screens over the living valley.

import { clamp, fjordCenterX, missionTarget, WORLD, MISSIONS } from './world.js';
import { WIND, knots, feet, headingDeg } from './flight.js';

function panel(ctx, x, y, w, h, alpha = 0.58) {
  ctx.fillStyle = `rgba(13,28,38,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function drawHud(ctx, w, h, state, renderer) {
  const p = state.plane;
  const mission = MISSIONS[state.missionIndex];
  ctx.textBaseline = 'alphabetic';

  // Mission card, top left.
  panel(ctx, 18, 16, 372, 104);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(`MISSION ${Math.min(state.missionIndex + 1, MISSIONS.length)} / ${MISSIONS.length}`, 36, 42);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 23px system-ui, sans-serif';
  ctx.fillText(mission ? mission.title : 'ROUTE COMPLETE', 36, 70);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(mission ? mission.hint : 'Free flight over Lake Vessara', 36, 94);
  MISSIONS.forEach((_, i) => {
    const x = 36 + i * 26;
    ctx.beginPath();
    ctx.arc(x, 110, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < state.missionIndex ? '#37e08b' : i === state.missionIndex ? '#ffc440' : 'rgba(255,255,255,0.28)';
    ctx.fill();
    if (i < state.missionIndex) {
      ctx.strokeStyle = '#0d2a1a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 3.5, 110);
      ctx.lineTo(x - 1, 113);
      ctx.lineTo(x + 4, 106.5);
      ctx.stroke();
    }
  });

  // Score and timer, top right.
  panel(ctx, w - 252, 16, 234, 76);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText('SCORE', w - 150, 40);
  ctx.fillText('TIME', w - 40, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(String(state.score), w - 150, 74);
  ctx.fillText(formatTime(state.elapsed), w - 40, 74);

  drawCompass(ctx, w, p);
  // In the cockpit the lit instruments replace the data panel and minimap,
  // so nothing covers the gauges.
  if (state.camera !== 'cockpit') {
    drawFlightData(ctx, w, h, state);
    drawMinimap(ctx, w, h, state);
  }
  drawObjectiveMarker(ctx, w, h, state, renderer);
  drawWarnings(ctx, w, h, state);

  if (state.toast && state.time < state.toastUntil) {
    const alpha = clamp((state.toastUntil - state.time) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, w / 2 - 300, h * 0.16, 600, 64, 0.66);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '800 27px system-ui, sans-serif';
    ctx.fillText(state.toast, w / 2, h * 0.16 + 41);
    ctx.restore();
  }
  if (state.flash && state.time < state.flashUntil) {
    ctx.fillStyle = `rgba(255,255,255,${0.55 * clamp((state.flashUntil - state.time) / 0.35, 0, 1)})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawCompass(ctx, w, plane) {
  const heading = headingDeg(plane);
  const cx = w / 2, y = 20, halfW = 190;
  panel(ctx, cx - halfW, y, halfW * 2, 52, 0.5);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - halfW, y, halfW * 2, 52, 14);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round((heading + d) / 5) * 5;
    const offset = (deg - heading) * 3.1;
    deg = ((deg % 360) + 360) % 360;
    const x = cx + offset;
    if (x < cx - halfW + 8 || x > cx + halfW - 8) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#ffd9a0' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y + 34);
    ctx.lineTo(x, y + (major ? 46 : 42));
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0');
      ctx.fillStyle = deg === 0 ? '#ffc440' : '#ffffff';
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillText(label, x, y + 26);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffc440';
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 52);
  ctx.lineTo(cx + 8, y + 52);
  ctx.lineTo(cx, y + 64);
  ctx.closePath();
  ctx.fill();
}

function drawFlightData(ctx, w, h, state) {
  const p = state.plane;
  panel(ctx, 18, h - 148, 404, 130);
  const items = [
    ['SPEED', `${Math.round(knots(p))}`, 'kt'],
    ['ALTITUDE', `${Math.round(feet(p.y))}`, 'ft'],
    ['HEADING', `${String(Math.round(headingDeg(p))).padStart(3, '0')}°`, ''],
  ];
  items.forEach(([label, value, unit], i) => {
    const x = 38 + i * 134;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd9a0';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(label, x, h - 116);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px system-ui, sans-serif';
    ctx.fillText(value, x, h - 76);
    const vw = ctx.measureText(value).width;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText(unit, x + vw + 5, h - 76);
  });
  // Throttle, fuel and hull bars.
  const bars = [
    ['THR', p.throttle, '#ffb26a'],
    ['FUEL', p.fuel / 100, '#7ee2a8'],
    ['HULL', p.hull / 100, p.hull > 45 ? '#8fd8ff' : '#ff6a4d'],
  ];
  bars.forEach(([label, frac, col], i) => {
    const x = 38 + i * 134;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText(label, x, h - 48);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.roundRect(x + 42, h - 58, 74, 11, 5);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(x + 42, h - 58, 74 * clamp(frac, 0, 1), 11, 5);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '700 14px system-ui, sans-serif';
  const gearText = p.gear ? 'GEAR DOWN' : 'GEAR UP';
  const flapText = ['FLAPS UP', 'FLAPS 1', 'FLAPS FULL'][p.flaps];
  const thermalText = p.thermal > 0.8 ? ` · THERMAL +${p.thermal.toFixed(1)}` : '';
  ctx.fillText(`${gearText} · ${flapText} · WIND ${WIND.label}${thermalText}`, 38, h - 26);
  void w;
}

function drawMinimap(ctx, w, h, state) {
  const size = 196;
  const x0 = w - size - 18, y0 = h - size - 18;
  panel(ctx, x0, y0, size, size, 0.62);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0, y0, size, size, 14);
  ctx.clip();
  const mapX = (x) => x0 + size / 2 + x * 0.021;
  const mapY = (z) => y0 + size / 2 - (z - 700) * 0.0155;
  // Lake ribbon.
  ctx.strokeStyle = '#2ec4c6';
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = -5200; z <= 5800; z += 260) {
    const x = mapX(fjordCenterX(z)), y = mapY(z);
    if (z === -5200) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Route: rings, hut, summit, strip.
  const route = [
    ...MISSIONS.filter((m) => m.ring).map((m) => m.ring),
    { x: WORLD.hut.x, z: WORLD.hut.z },
    { x: WORLD.summit.x, z: WORLD.summit.z },
    { x: WORLD.runway.x, z: -280 },
  ];
  ctx.strokeStyle = 'rgba(255,196,64,0.75)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(mapX(WORLD.runway.x), mapY(-820));
  for (const pt of route) ctx.lineTo(mapX(pt.x), mapY(pt.z));
  ctx.stroke();
  ctx.setLineDash([]);
  route.forEach((pt, i) => {
    ctx.beginPath();
    ctx.arc(mapX(pt.x), mapY(pt.z), 5, 0, Math.PI * 2);
    ctx.fillStyle = i + 1 === state.missionIndex ? '#ffc440' : 'rgba(255,255,255,0.85)';
    ctx.fill();
  });
  // Village and strip marks.
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(mapX(WORLD.runway.x) - 2, mapY(380), 4, mapY(-950) - mapY(380));
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Tarnwick', mapX(900), mapY(-80));
  ctx.fillText('Aurivel', mapX(WORLD.summit.x) - 8, mapY(WORLD.summit.z) - 9);
  ctx.fillText('Lake Vessara', mapX(fjordCenterX(1200)) - 34, mapY(1200));
  // Plane arrow.
  const px = mapX(state.plane.x), py = mapY(state.plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(7, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = '#ff7a45';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('N ↑', x0 + 12, y0 + 20);
}

function drawObjectiveMarker(ctx, w, h, state, renderer) {
  const mission = MISSIONS[state.missionIndex];
  if (!mission || state.mode !== 'flying') return;
  const target = missionTarget(mission);
  const p = state.plane;
  const dist = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
  const pt = renderer.project(target.x, target.y, target.z);
  let x, y, onScreen = false;
  if (pt && pt.x > 40 && pt.x < w - 40 && pt.y > 90 && pt.y < h - 60) {
    x = pt.x; y = pt.y; onScreen = true;
  } else {
    // Edge arrow pointing toward the objective.
    const bearing = Math.atan2(target.x - p.x, target.z - p.z);
    let rel = bearing - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    x = clamp(w / 2 + Math.sin(rel) * w * 0.42, 56, w - 56);
    y = clamp(h * 0.42 - Math.cos(rel) * h * 0.18, 120, h - 190);
  }
  const pulse = 1 + Math.sin(state.time * 4) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#ffc440';
  ctx.lineWidth = 3.4;
  const s = 17 * pulse;
  ctx.strokeRect(-s / 2, -s / 2, s, s);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3cf';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 16px system-ui, sans-serif';
  const distText = dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  ctx.fillText(distText, x, y + 38);
  if (!onScreen) {
    ctx.fillStyle = '#ffd9a0';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(mission.title.split('—')[1]?.trim() || 'OBJECTIVE', x, y + 57);
  }
}

function drawWarnings(ctx, w, h, state) {
  const p = state.plane;
  const warnings = [];
  if (p.stalled) warnings.push(['STALL — NOSE DOWN, ADD POWER', '#ff4b3e']);
  if (!p.gear && state.missionIndex === MISSIONS.length - 1 && p.y < 320) warnings.push(['GEAR UP — PRESS G TO LAND', '#ffc440']);
  if (p.fuel < 18) warnings.push(['FUEL LOW', '#ffc440']);
  if (p.hull < 40) warnings.push(['HULL DAMAGED — LAND GENTLY', '#ff8a5c']);
  warnings.forEach(([text, col], i) => {
    if (Math.sin(state.time * 8) < -0.55 && i === 0) return;
    const y = h * 0.30 + i * 44;
    panel(ctx, w / 2 - 240, y, 480, 38, 0.66);
    ctx.textAlign = 'center';
    ctx.fillStyle = col;
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(text, w / 2, y + 26);
  });
}

// --- screens ----------------------------------------------------------------

export function drawTitle(ctx, w, h, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(10,30,48,0.30)');
  grad.addColorStop(0.55, 'rgba(10,30,48,0.05)');
  grad.addColorStop(1, 'rgba(10,30,48,0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText('L A K E   V E S S A R A   ·   G O L D E N   H O U R   R E S C U E', w / 2, h * 0.13);
  ctx.shadowColor = 'rgba(10,40,60,0.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText('SOLMARA RESCUE WING', w / 2, h * 0.13 + 88);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('Fly the PT-9 Solmara: thread the rings, drop supplies to the refuge,', w / 2, h * 0.13 + 132);
  ctx.fillText('photograph Mount Aurivel and bring her home to Tarnwick.', w / 2, h * 0.13 + 164);
  // Start button.
  const bw = 340, bh = 66, bx = w / 2 - bw / 2, by = h * 0.66;
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffe9a8';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 29px system-ui, sans-serif';
  ctx.fillText('▶  START RESCUE', w / 2, by + 43);
  state.startButton = { x: bx, y: by, w: bw, h: bh };
  panel(ctx, w / 2 - 430, h * 0.66 + 88, 860, 86, 0.55);
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('↑↓ pitch · ←→ bank · Shift/Ctrl throttle · G gear · F flaps · SPACE drop / photo', w / 2, h * 0.66 + 122);
  ctx.fillText('C camera (chase / cockpit / orbit) · drag mouse to steer · wheel throttle · P pause · H help', w / 2, h * 0.66 + 150);
  if (state.bestScore > 0) {
    ctx.fillStyle = '#ffd9a0';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText(`BEST SCORE ${state.bestScore}`, w / 2, h * 0.66 + 202);
  }
}

export function drawHelp(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,22,34,0.72)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 360, h / 2 - 270, 720, 540, 0.88);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.fillText('HOW TO FLY THE SOLMARA', w / 2, h / 2 - 208);
  const rows = [
    ['↑ / ↓', 'Pitch nose down / up (mouse drag works too)'],
    ['← / → or A / D', 'Bank and turn'],
    ['Shift / Ctrl or W / S', 'Throttle up / down (mouse wheel too)'],
    ['Q / E', 'Rudder — taxi steering and fine turns'],
    ['G', 'Landing gear up / down'],
    ['F', 'Flaps: up → 1 → full (slower, floatier)'],
    ['SPACE', 'Drop the supply crate / take the summit photo'],
    ['C', 'Camera: chase → cockpit → orbit'],
    ['P or Esc', 'Pause'], ['M', 'Mute'], ['R', 'Restart the route'],
  ];
  ctx.font = '600 20px system-ui, sans-serif';
  rows.forEach(([key, desc], i) => {
    const y = h / 2 - 152 + i * 38;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffc440';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(key, w / 2 - 24, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText(desc, w / 2 + 4, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Ride the east-slope thermal, mind the stall horn, and land slow with gear down.', w / 2, h / 2 + 228);
  ctx.fillText('Press H or Esc to close.', w / 2, h / 2 + 256);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,22,34,0.55)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 260, h / 2 - 130, 520, 260, 0.88);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText('PAUSED', w / 2, h / 2 - 40);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText('P or Esc — resume', w / 2, h / 2 + 14);
  ctx.fillText('R — restart route · H — help', w / 2, h / 2 + 50);
  ctx.fillText('The valley waits. The refuge still needs you.', w / 2, h / 2 + 92);
}

export function drawFinish(ctx, w, h, state) {
  ctx.fillStyle = state.mode === 'won' ? 'rgba(10,40,34,0.45)' : 'rgba(48,16,10,0.5)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 360, h / 2 - 240, 720, 480, 0.9);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.mode === 'won' ? '#7ee2a8' : '#ff8a5c';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText(state.mode === 'won' ? 'RESCUE COMPLETE' : 'SOLMARA DOWN', w / 2, h / 2 - 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 23px system-ui, sans-serif';
  ctx.fillText(state.finishText, w / 2, h / 2 - 102);
  const grade = state.score >= 6800 ? 'S — VALLEY LEGEND' : state.score >= 5600 ? 'A — RESCUE ACE' : state.score >= 4200 ? 'B — STEADY HAND' : state.score >= 2600 ? 'C — GETTING THERE' : 'D — THE LAKE FORGIVES';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', w / 2, h / 2 - 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText(String(state.score), w / 2, h / 2 + 30);
  ctx.fillStyle = '#ffc440';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(grade, w / 2, h / 2 + 82);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText(`Route time ${formatTime(state.elapsed)} · Missions ${Math.min(state.missionIndex, MISSIONS.length)}/${MISSIONS.length} · Hull ${Math.max(0, Math.round(state.plane.hull))}%`, w / 2, h / 2 + 128);
  ctx.fillText('Press R or Enter to fly the route again.', w / 2, h / 2 + 178);
}
