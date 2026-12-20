// SOLMARA RESCUE WING — renderer. A hand-written painter's-algorithm 3D engine
// on Canvas2D: shaded terrain mesh over the fjord, turquoise water with sun
// glitter, pine forest, Tarnwick village, waterfall, clouds, valley mist, the
// PT-9 Solmara drawn as shaded polygons (spinning prop, floats, gear, flaps),
// golden mission rings, a rival rescue plane, and a lit cockpit with six
// working instruments. Chase, cockpit and orbit cameras.

import { clamp, lerp, terrainHeight, terrainColor, fjordCenterX, TREES, HOUSES, CLOUDS, WORLD, MISSIONS } from './world.js';

const SUN = normalize([-0.72, 0.30, 0.46]);
const HORIZON = [255, 227, 179];
const FOG = [214, 233, 240];

function normalize(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function rgb(c, a = 1) { return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }
function mixColor(c, target, t) {
  return [lerp(c[0], target[0], t), lerp(c[1], target[1], t), lerp(c[2], target[2], t)];
}
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255), g = clamp(((n >> 8) & 255) * f, 0, 255), b = clamp((n & 255) * f, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1280;
    this.height = 720;
    this.cam = { pos: [0, 300, -600], fwd: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], focal: 620 };
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = w;
    this.height = h;
  }

  // --- camera ---------------------------------------------------------------
  setCamera(state) {
    const p = state.plane;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    let pos, look, roll;
    if (state.camera === 'cockpit') {
      pos = [p.x + fx * 1.4, p.y + 1.7, p.z + fz * 1.4];
      const cp = Math.cos(p.pitch);
      look = [pos[0] + fx * cp * 400, pos[1] + Math.sin(p.pitch) * 400 - 14, pos[2] + fz * cp * 400];
      roll = p.roll;
    } else if (state.camera === 'orbit') {
      const a = state.time * 0.14 + p.heading;
      pos = [p.x + Math.sin(a) * 46, p.y + 13 + Math.sin(state.time * 0.3) * 4, p.z + Math.cos(a) * 46];
      look = [p.x, p.y + 1, p.z];
      roll = 0;
    } else {
      // Chase: close behind, slightly to starboard and above, looking past the
      // plane so the ring or runway ahead stays in frame with the aircraft
      // large in the lower centre, seen in rear three-quarter.
      const rx = fz, rz = -fx;
      pos = [p.x - fx * 23 + rx * 4.6, p.y + 6.8 - Math.sin(p.pitch) * 8, p.z - fz * 23 + rz * 4.6];
      const ground = terrainHeight(pos[0], pos[2]) + 4;
      if (pos[1] < ground) pos[1] = ground;
      look = [p.x + fx * 84, p.y + 1 + Math.sin(p.pitch) * 55, p.z + fz * 84];
      roll = p.roll * 0.42;
    }
    let fwd = normalize([look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]);
    let right = normalize(cross([0, 1, 0], fwd));
    if (Math.hypot(right[0], right[1], right[2]) < 0.01) right = [1, 0, 0];
    let up = cross(fwd, right);
    if (roll !== 0) {
      const c = Math.cos(roll), s = Math.sin(roll);
      const r2 = [right[0] * c - up[0] * s, right[1] * c - up[1] * s, right[2] * c - up[2] * s];
      const u2 = [right[0] * s + up[0] * c, right[1] * s + up[1] * c, right[2] * s + up[2] * c];
      right = r2; up = u2;
    }
    this.cam = { pos, fwd, right, up, focal: this.height / (2 * Math.tan(0.54)) };
  }

  project(x, y, z) {
    const c = this.cam;
    const rx = x - c.pos[0], ry = y - c.pos[1], rz = z - c.pos[2];
    const cz = rx * c.fwd[0] + ry * c.fwd[1] + rz * c.fwd[2];
    if (cz < 2) return null;
    const cx = rx * c.right[0] + ry * c.right[1] + rz * c.right[2];
    const cy = rx * c.up[0] + ry * c.up[1] + rz * c.up[2];
    return {
      x: this.width / 2 + (cx / cz) * c.focal,
      y: this.height / 2 - (cy / cz) * c.focal,
      depth: cz,
      scale: c.focal / cz,
    };
  }

  poly(points, fill, stroke = null) {
    const ctx = this.ctx;
    ctx.beginPath();
    points.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.6; ctx.stroke(); }
  }

  // Project a world polygon; returns null when any corner is behind the camera.
  worldPoly(coords, fill) {
    const pts = [];
    let depth = 0;
    for (const [x, y, z] of coords) {
      const pt = this.project(x, y, z);
      if (!pt) return null;
      pts.push(pt);
      depth += pt.depth;
    }
    return { pts, depth: depth / coords.length, fill };
  }

  draw(state) {
    this.setCamera(state);
    this.drawSky(state);
    this.drawBackdropPeaks(state);
    const drawables = [];
    this.collectTerrain(state, drawables);
    this.collectScenery(state, drawables);
    drawables.sort((a, b) => b.depth - a.depth);
    for (const d of drawables) d.draw();
    if (state.camera !== 'cockpit') this.drawPlaneShadow(state);
    if (state.crate) this.drawCrate(state);
    if (state.camera !== 'cockpit') {
      this.drawAircraft(state.plane, state.time, SOLMARA_LIVERY, 1);
    }
    this.drawRival(state);
    this.drawBirds(state);
    if (state.camera === 'cockpit') this.drawCockpit(state);
    this.drawVignette(state);
  }

  drawSky(state) {
    const ctx = this.ctx, w = this.width, h = this.height;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#5fb2e8');
    grad.addColorStop(0.42, '#a5dcf2');
    grad.addColorStop(0.68, '#e8f3e9');
    grad.addColorStop(0.85, '#ffe7bd');
    grad.addColorStop(1, '#ffd9a0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Sun disc, glow and a soft lens-flare chain toward frame centre.
    const sunPt = this.project(
      this.cam.pos[0] + SUN[0] * 8000,
      this.cam.pos[1] + SUN[1] * 8000,
      this.cam.pos[2] + SUN[2] * 8000,
    );
    if (sunPt) {
      const glow = ctx.createRadialGradient(sunPt.x, sunPt.y, 4, sunPt.x, sunPt.y, 340);
      glow.addColorStop(0, 'rgba(255,250,220,0.95)');
      glow.addColorStop(0.12, 'rgba(255,236,180,0.75)');
      glow.addColorStop(0.45, 'rgba(255,214,150,0.28)');
      glow.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunPt.x - 340, sunPt.y - 340, 680, 680);
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, 30, 0, Math.PI * 2);
      ctx.fillStyle = '#fffbe8';
      ctx.fill();
      for (let i = 1; i <= 4; i++) {
        const t = i * 0.22;
        const fx = lerp(sunPt.x, w / 2, t), fy = lerp(sunPt.y, h / 2, t);
        ctx.beginPath();
        ctx.arc(fx, fy, 12 + i * 13, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,225,170,${0.10 - i * 0.016})`;
        ctx.fill();
      }
    }
  }

  drawBackdropPeaks(state) {
    const ctx = this.ctx;
    const camHeading = Math.atan2(this.cam.fwd[0], this.cam.fwd[2]);
    for (const layer of [{ dist: 9800, base: 1250, color: 'rgba(150,185,215,0.38)', seed: 3.1 },
                         { dist: 8200, base: 950, color: 'rgba(120,160,195,0.42)', seed: 7.7 }]) {
      const pts = [];
      for (let i = -14; i <= 14; i++) {
        const az = camHeading + i * 0.09;
        const peak = layer.base + Math.abs(Math.sin(az * 5.3 + layer.seed)) * 750 + Math.sin(az * 13.7 + layer.seed) * 220;
        const top = this.project(
          this.cam.pos[0] + Math.sin(az) * layer.dist, peak,
          this.cam.pos[2] + Math.cos(az) * layer.dist,
        );
        const bot = this.project(
          this.cam.pos[0] + Math.sin(az) * layer.dist, -80,
          this.cam.pos[2] + Math.cos(az) * layer.dist,
        );
        if (top && bot) pts.push({ top, bot });
      }
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].bot.x, pts[0].bot.y);
      for (const p of pts) ctx.lineTo(p.top.x, p.top.y);
      ctx.lineTo(pts[pts.length - 1].bot.x, pts[pts.length - 1].bot.y);
      ctx.closePath();
      ctx.fillStyle = layer.color;
      ctx.fill();
    }
  }

  collectTerrain(state, drawables) {
    const step = 112, half = 3360;
    const cx = Math.round(this.cam.pos[0] / step) * step;
    const cz = Math.round(this.cam.pos[2] / step) * step;
    const n = Math.round((half * 2) / step);
    // Height grid is cached per snapped centre; the camera crosses a cell
    // boundary only every couple of seconds at cruise speed.
    if (!this.heightCache || this.heightCache.cx !== cx || this.heightCache.cz !== cz) {
      const heights = new Float32Array((n + 1) * (n + 1));
      for (let j = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
          heights[j * (n + 1) + i] = terrainHeight(cx - half + i * step, cz - half + j * step);
        }
      }
      this.heightCache = { cx, cz, heights };
    }
    const heights = this.heightCache.heights;
    const time = state.time;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x0 = cx - half + i * step, z0 = cz - half + j * step;
        const h00 = heights[j * (n + 1) + i], h10 = heights[j * (n + 1) + i + 1];
        const h01 = heights[(j + 1) * (n + 1) + i], h11 = heights[(j + 1) * (n + 1) + i + 1];
        const mx = x0 + step / 2, mz = z0 + step / 2;
        const mh = (h00 + h10 + h01 + h11) / 4;
        const centre = this.project(mx, Math.max(mh, 0), mz);
        if (!centre || centre.depth > 7200) continue;
        if (centre.x < -420 || centre.x > this.width + 420 || centre.y < -420 || centre.y > this.height + 420) continue;
        // Slope shading from the quad normal against the low sun.
        const nx = (h00 + h01 - h10 - h11) / (2 * step);
        const nz = (h00 + h10 - h01 - h11) / (2 * step);
        const inv = 1 / Math.hypot(nx, 1, nz);
        const shade = clamp(0.74 + 0.52 * ((nx * SUN[0] + SUN[1] + nz * SUN[2]) * inv), 0.58, 1.16);
        const slope = Math.hypot(nx, nz);
        const isWaterQuad = Math.max(h00, h10, h01, h11) < 2.5;
        drawables.push({
          depth: centre.depth,
          draw: () => {
            const corners = isWaterQuad
              ? [[x0, 0, z0], [x0 + step, 0, z0], [x0 + step, 0, z0 + step], [x0, 0, z0 + step]]
              : [[x0, h00, z0], [x0 + step, h10, z0], [x0 + step, h11, z0 + step], [x0, h01, z0 + step]];
            const wp = this.worldPoly(corners, null);
            if (!wp) return;
            let color;
            if (isWaterQuad) {
              const glitter = 0.5 + 0.5 * Math.sin(mx * 0.016 + mz * 0.011 + time * 1.5);
              const sunPath = Math.exp(-Math.pow(mx - fjordCenterX(mz) + 150, 2) / (300 * 300));
              color = mixColor([22, 172, 176], [255, 226, 170], glitter * sunPath * 0.42);
              color = mixColor(color, [64, 205, 205], 0.22 + 0.12 * Math.sin(mz * 0.0022 + time * 0.5));
            } else {
              color = terrainColor(mx, mz, mh, slope, shade);
            }
            const fogT = clamp((centre.depth - 2600) / 4600, 0, 0.82);
            color = mixColor(color, FOG, fogT);
            this.poly(wp.pts, rgb(color), rgb(color));
          },
        });
      }
    }
  }

  // --- scenery --------------------------------------------------------------
  collectScenery(state, drawables) {
    const cam = this.cam.pos;
    const near = (x, z, r) => Math.hypot(x - cam[0], z - cam[2]) < r;
    const add = (x, y, z, draw) => {
      const pt = this.project(x, y, z);
      if (pt) drawables.push({ depth: pt.depth, draw });
    };

    // Pine forest: layered cone billboards, capped to the nearest few hundred.
    const visibleTrees = [];
    for (const t of TREES) {
      if (!near(t.x, t.z, 2300)) continue;
      const pt = this.project(t.x, t.h, t.z);
      if (pt && pt.x > -80 && pt.x < this.width + 80) visibleTrees.push({ t, pt });
    }
    visibleTrees.sort((a, b) => b.pt.depth - a.pt.depth);
    for (const { t, pt } of visibleTrees.slice(0, 340)) {
      drawables.push({
        depth: pt.depth,
        draw: () => {
          const hgt = 23 * t.s * pt.scale;
          const wid = 8.2 * t.s * pt.scale;
          if (hgt < 3) return;
          const ctx = this.ctx;
          const fogT = clamp((pt.depth - 1500) / 2200, 0, 0.7);
          const dark = mixColor([26, 82, 44], FOG, fogT);
          const lit = mixColor([46, 128, 62], FOG, fogT);
          ctx.fillStyle = rgb(dark);
          ctx.beginPath();
          ctx.moveTo(pt.x - wid, pt.y);
          ctx.lineTo(pt.x, pt.y - hgt);
          ctx.lineTo(pt.x + wid, pt.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = rgb(lit);
          ctx.beginPath();
          ctx.moveTo(pt.x - wid * 0.55, pt.y - hgt * 0.38);
          ctx.lineTo(pt.x, pt.y - hgt);
          ctx.lineTo(pt.x + wid * 0.3, pt.y - hgt * 0.38);
          ctx.closePath();
          ctx.fill();
        },
      });
    }

    // Village houses, church, hangar.
    for (const house of HOUSES) {
      if (!near(house.x, house.z, 4200)) continue;
      add(house.x, house.y + house.h / 2, house.z, () => this.drawHouse(house));
    }
    add(700, 30, 470, () => this.drawHangar(state.time));

    // Runway, dock, boats, waterfall, hut, rings, clouds, mist.
    add(WORLD.runway.x, WORLD.runway.elev, -280, () => this.drawRunway(state));
    add(WORLD.dock.x, 4, WORLD.dock.z, () => this.drawDock(state.time));
    add(WORLD.waterfall.x, 300, WORLD.waterfall.z, () => this.drawWaterfall(state.time));
    add(WORLD.hut.x, 480, WORLD.hut.z, () => this.drawHut(state));
    MISSIONS.forEach((mission, i) => {
      if (!mission.ring || i < state.missionIndex || i > state.missionIndex + 1) return;
      const active = i === state.missionIndex;
      add(mission.ring.x, mission.ring.y, mission.ring.z, () => this.drawRing(mission.ring, i, active, false, state.time));
    });
    for (const cloud of CLOUDS) {
      const drift = (state.time * 6) % 9000;
      let cz = cloud.z + drift;
      if (cz > 6500) cz -= 13000;
      if (!near(cloud.x, cz, 9500)) continue;
      add(cloud.x, cloud.y, cz, () => this.drawCloud(cloud, cz));
    }
    add(fjordCenterX(400), 42, 400, () => this.drawMist(state.time));
  }

  box(x, y, z, w, h, d, rot, wallColor, roofColor) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const corner = (lx, ly, lz) => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
    const faces = [
      { pts: [corner(-w / 2, 0, d / 2), corner(w / 2, 0, d / 2), corner(w / 2, h, d / 2), corner(-w / 2, h, d / 2)], f: 1.0 },
      { pts: [corner(w / 2, 0, d / 2), corner(w / 2, 0, -d / 2), corner(w / 2, h, -d / 2), corner(w / 2, h, d / 2)], f: 0.78 },
      { pts: [corner(-w / 2, 0, -d / 2), corner(-w / 2, 0, d / 2), corner(-w / 2, h, d / 2), corner(-w / 2, h, -d / 2)], f: 0.88 },
      { pts: [corner(w / 2, 0, -d / 2), corner(-w / 2, 0, -d / 2), corner(-w / 2, h, -d / 2), corner(w / 2, h, -d / 2)], f: 0.66 },
    ];
    const drawn = [];
    for (const face of faces) {
      const wp = this.worldPoly(face.pts, shadeHex(wallColor, face.f));
      if (wp) drawn.push(wp);
    }
    drawn.sort((a, b) => b.depth - a.depth);
    for (const wp of drawn) this.poly(wp.pts, wp.fill);
    if (roofColor) {
      const rh = Math.min(w, d) * 0.42;
      const roofFaces = [
        [corner(-w / 2 - 1, h, d / 2 + 1), corner(w / 2 + 1, h, d / 2 + 1), corner(0, h + rh, d / 2 + 1)],
        [corner(w / 2 + 1, h, -d / 2 - 1), corner(-w / 2 - 1, h, -d / 2 - 1), corner(0, h + rh, -d / 2 - 1)],
        [corner(-w / 2 - 1, h, -d / 2 - 1), corner(-w / 2 - 1, h, d / 2 + 1), corner(0, h + rh, d / 2 + 1), corner(0, h + rh, -d / 2 - 1)],
        [corner(w / 2 + 1, h, d / 2 + 1), corner(w / 2 + 1, h, -d / 2 - 1), corner(0, h + rh, -d / 2 - 1), corner(0, h + rh, d / 2 + 1)],
      ];
      const roofs = [];
      roofFaces.forEach((pts, i) => {
        const wp = this.worldPoly(pts, shadeHex(roofColor, [0.95, 0.7, 1.08, 0.82][i]));
        if (wp) roofs.push(wp);
      });
      roofs.sort((a, b) => b.depth - a.depth);
      for (const wp of roofs) this.poly(wp.pts, wp.fill);
    }
  }

  drawHouse(house) {
    this.box(house.x, house.y, house.z, house.w, house.h, house.d, house.rot, house.wall, house.roof);
    const ctx = this.ctx;
    // Warm lit windows on the lake-facing side.
    for (let i = 0; i < 4; i++) {
      const wx = house.x - house.w / 2 - 0.4;
      const wz = house.z - house.d / 3 + i * (house.d / 4.5);
      const pt = this.project(wx, house.y + house.h * 0.55, wz);
      if (pt && pt.depth < 2600) {
        const s = Math.max(1.6, 2.6 * pt.scale);
        ctx.fillStyle = 'rgba(255,196,96,0.95)';
        ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s * 1.25);
      }
    }
    if (house.church) {
      this.box(house.x, house.y + house.h, house.z - house.d / 3, 9, 30, 9, house.rot, '#f8f2e2', null);
      const spireBase = house.y + house.h + 30;
      const c = Math.cos(house.rot), s = Math.sin(house.rot);
      const corner = (lx, lz) => [house.x + lx * c - lz * s, spireBase, house.z - house.d / 3 + lx * s + lz * c];
      const apex = [house.x, spireBase + 26, house.z - house.d / 3];
      for (const [a, b] of [[corner(-6, 6), corner(6, 6)], [corner(6, 6), corner(6, -6)], [corner(-6, -6), corner(-6, 6)]]) {
        const wp = this.worldPoly([a, b, apex], '#4c5b63');
        if (wp) this.poly(wp.pts, wp.fill);
      }
      const clock = this.project(house.x - 5, house.y + house.h + 20, house.z - house.d / 3);
      if (clock) {
        ctx.beginPath();
        ctx.arc(clock.x, clock.y, Math.max(2, 3.4 * clock.scale), 0, Math.PI * 2);
        ctx.fillStyle = '#fff7dd';
        ctx.fill();
        ctx.strokeStyle = '#5d6b73';
        ctx.stroke();
      }
    }
  }

  drawHangar(time) {
    this.box(688, terrainHeight(688, 470), 470, 54, 17, 40, 0.06, '#c9d4d2', '#147d82');
    const sign = this.project(660, terrainHeight(688, 470) + 13, 470);
    if (sign && sign.depth < 2400) {
      const ctx = this.ctx;
      ctx.font = `700 ${Math.max(9, 7 * sign.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0d4f54';
      ctx.fillText('SOLMARA RESCUE', sign.x, sign.y);
    }
    void time;
  }

  drawRunway(state) {
    const r = WORLD.runway;
    const ctx = this.ctx;
    const strip = this.worldPoly(
      [[r.x - r.width / 2, r.elev + 0.4, r.z0], [r.x + r.width / 2, r.elev + 0.4, r.z0],
       [r.x + r.width / 2, r.elev + 0.4, r.z1], [r.x - r.width / 2, r.elev + 0.4, r.z1]],
      '#5c6658',
    );
    if (strip) this.poly(strip.pts, strip.fill);
    // Mown centre band and threshold bars.
    const band = this.worldPoly(
      [[r.x - 13, r.elev + 0.55, r.z0 + 8], [r.x + 13, r.elev + 0.55, r.z0 + 8],
       [r.x + 13, r.elev + 0.55, r.z1 - 8], [r.x - 13, r.elev + 0.55, r.z1 - 8]],
      '#6d7a63',
    );
    if (band) this.poly(band.pts, band.fill);
    for (const zEnd of [r.z0 + 26, r.z1 - 26]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const bar = this.worldPoly(
          [[r.x + i * 6 - 1.6, r.elev + 0.7, zEnd - 14], [r.x + i * 6 + 1.6, r.elev + 0.7, zEnd - 14],
           [r.x + i * 6 + 1.6, r.elev + 0.7, zEnd + 14], [r.x + i * 6 - 1.6, r.elev + 0.7, zEnd + 14]],
          'rgba(250,250,244,0.92)',
        );
        if (bar) this.poly(bar.pts, bar.fill);
      }
    }
    // Centreline dashes.
    for (let z = r.z0 + 90; z < r.z1 - 60; z += 90) {
      const dash = this.worldPoly(
        [[r.x - 1.1, r.elev + 0.7, z], [r.x + 1.1, r.elev + 0.7, z],
         [r.x + 1.1, r.elev + 0.7, z + 34], [r.x - 1.1, r.elev + 0.7, z + 34]],
        'rgba(255,244,200,0.9)',
      );
      if (dash) this.poly(dash.pts, dash.fill);
    }
    // Edge lights, PAPI boxes and the windsock.
    for (let z = r.z0; z <= r.z1; z += 110) {
      for (const side of [-1, 1]) {
        const pt = this.project(r.x + side * (r.width / 2 + 3), r.elev + 1.2, z);
        if (pt) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(1.4, 0.55 * pt.scale), 0, Math.PI * 2);
          ctx.fillStyle = '#ffe9a8';
          ctx.fill();
        }
      }
    }
    const papiZ = r.z1 - 150;
    for (let i = 0; i < 4; i++) {
      const pt = this.project(r.x - r.width / 2 - 14 - i * 7, r.elev + 1.6, papiZ);
      if (!pt) continue;
      const s = Math.max(2.2, 1.5 * pt.scale);
      ctx.fillStyle = i < 2 ? '#ff5a3c' : '#fff6e0';
      ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
      ctx.strokeStyle = 'rgba(30,30,30,0.55)';
      ctx.strokeRect(pt.x - s / 2, pt.y - s / 2, s, s);
    }
    const sockBase = this.project(r.x + 52, r.elev, 120);
    const sockTop = this.project(r.x + 52, r.elev + 11, 120);
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#e8e8e8';
      ctx.lineWidth = Math.max(1, 0.3 * sockBase.scale);
      ctx.beginPath();
      ctx.moveTo(sockBase.x, sockBase.y);
      ctx.lineTo(sockTop.x, sockTop.y);
      ctx.stroke();
      const wave = Math.sin(state.time * 3.1) * 2.2 * sockTop.scale;
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y - 1.1 * sockTop.scale);
      ctx.lineTo(sockTop.x + 7.5 * sockTop.scale, sockTop.y + wave * 0.4);
      ctx.lineTo(sockTop.x, sockTop.y + 1.1 * sockTop.scale);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawDock(time) {
    const d = WORLD.dock;
    const deck = this.worldPoly(
      [[d.x - 70, 3, d.z - 7], [d.x + 26, 3, d.z - 7], [d.x + 26, 3, d.z + 7], [d.x - 70, 3, d.z + 7]],
      '#8a6b4a',
    );
    if (deck) this.poly(deck.pts, deck.fill);
    // Moored sailboats bobbing on the lake.
    const boats = [[430, -260, 0.4], [360, 90, -0.3], [520, 330, 0.9], [300, -620, 0.2]];
    for (const [bx, bz, rot] of boats) {
      const bob = Math.sin(time * 1.3 + bx) * 0.5;
      const c = Math.cos(rot), s = Math.sin(rot);
      const pt3 = (lx, ly, lz) => [bx + lx * c - lz * s, ly + bob, bz + lx * s + lz * c];
      const hull = this.worldPoly([pt3(-3, 1, -11), pt3(3, 1, -11), pt3(2, 2.4, 8), pt3(0, 2.8, 13), pt3(-2, 2.4, 8)], '#f2ede0');
      if (hull) this.poly(hull.pts, hull.fill);
      const sail = this.worldPoly([pt3(0, 3, 2), pt3(0, 19, 2), pt3(0, 4, -9)], 'rgba(255,252,244,0.96)');
      if (sail) this.poly(sail.pts, sail.fill);
      const jib = this.worldPoly([pt3(0, 3, 3), pt3(0, 16, 2.4), pt3(0, 4, 11)], 'rgba(255,214,170,0.95)');
      if (jib) this.poly(jib.pts, jib.fill);
    }
    // The spare seaplane tied up at the dock.
    const spare = {
      x: d.x - 34, y: 3.4 + Math.sin(time * 1.1) * 0.35, z: d.z + 26,
      heading: -1.25, pitch: 0.01, roll: Math.sin(time * 0.9) * 0.02,
      gear: false, flaps: 0, propAngle: 0.6, throttle: 0,
    };
    this.drawAircraft(spare, time, RIVAL_LIVERY, 0.92);
  }

  drawWaterfall(time) {
    const w = WORLD.waterfall;
    const topY = terrainHeight(w.x - 160, w.z) + 30;
    const ctx = this.ctx;
    for (let strand = -2; strand <= 2; strand++) {
      const x = w.x + strand * 17;
      const ribbon = this.worldPoly(
        [[x - 8, topY, w.z + strand * 9], [x + 8, topY, w.z + strand * 9],
         [x + 26, 4, w.z + strand * 13], [x - 2, 4, w.z + strand * 13]],
        strand % 2 ? 'rgba(225,246,255,0.82)' : 'rgba(255,255,255,0.92)',
      );
      if (ribbon) this.poly(ribbon.pts, ribbon.fill);
    }
    // Animated foam streaks and mist at the plunge pool.
    for (let i = 0; i < 7; i++) {
      const t = (time * 0.55 + i / 7) % 1;
      const pt = this.project(w.x + 12 + Math.sin(i * 2.4) * 26, lerp(topY, 8, t), w.z + Math.cos(i * 1.7) * 22);
      if (pt) {
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, Math.max(2, 9 * pt.scale), Math.max(1.4, 15 * pt.scale), 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - t * 0.5)})`;
        ctx.fill();
      }
    }
    const foam = this.project(w.x + 46, 3, w.z);
    if (foam) {
      ctx.beginPath();
      ctx.ellipse(foam.x, foam.y, 62 * foam.scale, 13 * foam.scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(240,252,255,0.75)';
      ctx.fill();
    }
  }

  drawHut(state) {
    const hut = WORLD.hut;
    const gy = terrainHeight(hut.x, hut.z);
    this.box(hut.x, gy, hut.z, 26, 13, 20, 0.35, '#e9dcc2', '#e4572e');
    const ctx = this.ctx;
    // Flat orange target rings on the bench beside the hut.
    for (const [rad, col] of [[46, 'rgba(228,87,46,0.85)'], [32, 'rgba(255,246,224,0.9)'], [18, 'rgba(228,87,46,0.9)']]) {
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const px = hut.x + Math.cos(a) * rad, pz = hut.z + Math.sin(a) * rad;
        const pt = this.project(px, terrainHeight(px, pz) + 1.2, pz);
        if (!pt) { pts.length = 0; break; }
        pts.push(pt);
      }
      if (pts.length) {
        ctx.beginPath();
        pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
        ctx.closePath();
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(2, 2.6 * (pts[0].scale || 1));
        ctx.stroke();
      }
    }
    // Chimney smoke and a rescue flag.
    for (let i = 0; i < 6; i++) {
      const t = (state.time * 0.16 + i / 6) % 1;
      const pt = this.project(hut.x + 6 + t * 26, gy + 19 + t * 34, hut.z - 4 - t * 10);
      if (pt) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(2, (4 + t * 11) * pt.scale), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(250,250,248,${0.5 * (1 - t)})`;
        ctx.fill();
      }
    }
    const flagBase = this.project(hut.x - 20, gy, hut.z + 16);
    const flagTop = this.project(hut.x - 20, gy + 22, hut.z + 16);
    if (flagBase && flagTop) {
      ctx.strokeStyle = '#ddd';
      ctx.lineWidth = Math.max(1, 0.3 * flagBase.scale);
      ctx.beginPath(); ctx.moveTo(flagBase.x, flagBase.y); ctx.lineTo(flagTop.x, flagTop.y); ctx.stroke();
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(flagTop.x, flagTop.y);
      ctx.lineTo(flagTop.x + 11 * flagTop.scale, flagTop.y + 2.4 * flagTop.scale + Math.sin(state.time * 4) * 1.4 * flagTop.scale);
      ctx.lineTo(flagTop.x, flagTop.y + 5 * flagTop.scale);
      ctx.closePath(); ctx.fill();
    }
    const label = this.project(hut.x, gy + 34, hut.z);
    if (label && label.depth < 1900) {
      ctx.font = `700 ${Math.max(10, 6.5 * label.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText('AURIVEL REFUGE', label.x, label.y);
    }
  }

  drawRing(ring, index, active, done, time) {
    const ctx = this.ctx;
    const normals = [[0, 0, 1], [0.18, 0, 1], [-0.45, 0, 1]];
    const n = normalize(normals[index] || [0, 0, 1]);
    const u = normalize(cross([0, 1, 0], n));
    const v = cross(n, u);
    const pulse = active ? 1 + Math.sin(time * 3.2) * 0.035 : 1;
    const radius = ring.r * pulse;
    const pts = [];
    for (let i = 0; i <= 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      const pt = this.project(
        ring.x + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * radius,
        ring.y + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * radius,
        ring.z + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * radius,
      );
      if (!pt) return;
      pts.push(pt);
    }
    const scale = pts[0].scale;
    // Translucent disc, then the glowing torus in three passes.
    ctx.beginPath();
    pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    ctx.closePath();
    ctx.fillStyle = done ? 'rgba(120,230,160,0.10)' : active ? 'rgba(255,196,64,0.13)' : 'rgba(255,214,120,0.06)';
    ctx.fill();
    const passes = active
      ? [[15, 'rgba(255,170,40,0.30)'], [8, 'rgba(255,196,64,0.85)'], [3.4, '#fff3cf']]
      : [[7, 'rgba(255,196,64,0.35)'], [3, 'rgba(255,240,200,0.6)']];
    for (const [widthM, col] of passes) {
      ctx.beginPath();
      pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
      ctx.closePath();
      ctx.strokeStyle = done ? 'rgba(110,220,150,0.8)' : col;
      ctx.lineWidth = Math.max(1.6, widthM * scale);
      ctx.stroke();
    }
    // Beads of light around the rim.
    for (let i = 0; i < 16; i++) {
      const pt = pts[Math.floor((i / 16) * 44)];
      const twinkle = 0.65 + 0.35 * Math.sin(time * 5 + i * 1.7);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1.8, 2.6 * scale * twinkle), 0, Math.PI * 2);
      ctx.fillStyle = done ? '#9fe8b4' : '#ffe9a8';
      ctx.fill();
    }
    if (active) {
      // Light pillar so the gate reads from far down the valley.
      const top = this.project(ring.x, ring.y + 330, ring.z);
      const bot = this.project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
      if (top && bot) {
        const grad = ctx.createLinearGradient(0, top.y, 0, bot.y);
        grad.addColorStop(0, 'rgba(255,205,90,0)');
        grad.addColorStop(0.5, 'rgba(255,205,90,0.13)');
        grad.addColorStop(1, 'rgba(255,205,90,0.04)');
        ctx.fillStyle = grad;
        const wHalf = Math.max(2, 4.5 * scale);
        ctx.fillRect(bot.x - wHalf, top.y, wHalf * 2, bot.y - top.y);
      }
    }
  }

  drawCloud(cloud, cz) {
    const ctx = this.ctx;
    for (let i = 0; i < cloud.puffs; i++) {
      const off = (i - cloud.puffs / 2) * cloud.s * 0.34;
      const pt = this.project(cloud.x + off, cloud.y + Math.sin(cloud.seed + i * 2.1) * 26, cz + Math.cos(cloud.seed + i) * 60);
      if (!pt) continue;
      const rx = cloud.s * 0.30 * pt.scale;
      const ry = rx * 0.42;
      if (rx < 4) continue;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y + ry * 0.3, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(205,222,240,0.42)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(pt.x - rx * 0.14, pt.y - ry * 0.22, rx * 0.9, ry * 0.95, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,250,240,0.68)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(pt.x - rx * 0.36, pt.y - ry * 0.62, rx * 0.52, ry * 0.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,238,210,0.62)';
      ctx.fill();
    }
  }

  drawMist(time) {
    const ctx = this.ctx;
    for (const zBase of [-1400, 300, 1900, 3300]) {
      for (let i = 0; i < 5; i++) {
        const z = zBase + i * 190 + Math.sin(time * 0.11 + i) * 30;
        const pt = this.project(fjordCenterX(z), 46 + i * 9, z);
        if (!pt || pt.depth > 6500) continue;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, 430 * pt.scale, 26 * pt.scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,248,232,0.20)';
        ctx.fill();
      }
    }
  }

  // --- aircraft -------------------------------------------------------------
  planeFrame(p) {
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    const ch = Math.cos(p.heading), sh = Math.sin(p.heading);
    const fwd = [sh * cp, sp, ch * cp];
    let right = [ch, 0, -sh];
    let up = cross(fwd, right);
    const c = Math.cos(p.roll), s = Math.sin(p.roll);
    const r2 = [right[0] * c - up[0] * s, right[1] * c - up[1] * s, right[2] * c - up[2] * s];
    const u2 = [right[0] * s + up[0] * c, right[1] * s + up[1] * c, right[2] * s + up[2] * c];
    right = r2; up = u2;
    return { fwd, right, up };
  }

  drawAircraft(p, time, livery, size = 1) {
    const { fwd, right, up } = this.planeFrame(p);
    const at = (lx, ly, lz) => [
      p.x + (right[0] * lx + up[0] * ly + fwd[0] * lz) * size,
      p.y + (right[1] * lx + up[1] * ly + fwd[1] * lz) * size,
      p.z + (right[2] * lx + up[2] * ly + fwd[2] * lz) * size,
    ];
    const faces = [];
    const face = (coords, color) => {
      const wp = this.worldPoly(coords.map(([x, y, z]) => at(x, y, z)), color);
      if (wp) faces.push(wp);
    };
    const body = livery.body, accent = livery.accent, dark = livery.dark;
    // Fuselage: tapered sections nose to tail (lz forward positive).
    const sections = [
      { z: 5.4, w: 0.62, top: 0.72, bot: -0.72 },
      { z: 4.2, w: 0.95, top: 1.05, bot: -0.95 },
      { z: 1.6, w: 1.08, top: 1.28, bot: -1.0 },
      { z: -1.8, w: 0.92, top: 1.05, bot: -0.82 },
      { z: -4.6, w: 0.42, top: 0.72, bot: -0.3 },
      { z: -5.6, w: 0.16, top: 0.5, bot: 0.05 },
    ];
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i], b = sections[i + 1];
      face([[-a.w, a.top, a.z], [a.w, a.top, a.z], [b.w, b.top, b.z], [-b.w, b.top, b.z]], shadeHex(body, 1.06));
      face([[a.w, a.top, a.z], [a.w, a.bot, a.z], [b.w, b.bot, b.z], [b.w, b.top, b.z]], shadeHex(body, 0.86));
      face([[-a.w, a.bot, a.z], [-a.w, a.top, a.z], [-b.w, b.top, b.z], [-b.w, b.bot, b.z]], shadeHex(body, 0.97));
      face([[-a.w, a.bot, a.z], [a.w, a.bot, a.z], [b.w, b.bot, b.z], [-b.w, b.bot, b.z]], shadeHex(accent, 0.8));
      // Rescue stripe along both flanks.
      face([[a.w + 0.02, 0.12, a.z], [a.w + 0.02, -0.34, a.z], [b.w + 0.02, -0.34, b.z], [b.w + 0.02, 0.12, b.z]], accent);
      face([[-a.w - 0.02, -0.34, a.z], [-a.w - 0.02, 0.12, a.z], [-b.w - 0.02, 0.12, b.z], [-b.w - 0.02, -0.34, b.z]], accent);
    }
    // Cabin windows band.
    face([[1.1, 1.16, 2.9], [1.1, 0.52, 2.9], [0.96, 0.52, -0.9], [0.96, 1.0, -0.9]], dark);
    face([[-1.1, 0.52, 2.9], [-1.1, 1.16, 2.9], [-0.96, 1.0, -0.9], [-0.96, 0.52, -0.9]], dark);
    face([[-0.8, 1.24, 3.35], [0.8, 1.24, 3.35], [1.02, 0.66, 2.85], [-1.02, 0.66, 2.85]], '#bfe6f2');
    // High wing with accent tips and flap panels that droop with the setting.
    const flapDrop = (p.flaps || 0) * 0.34;
    face([[-6.6, 1.62, 2.15], [6.6, 1.62, 2.15], [6.6, 1.5, 0.1], [-6.6, 1.5, 0.1]], shadeHex(body, 1.1));
    face([[-6.6, 1.62, 2.15], [-5.1, 1.62, 2.15], [-5.1, 1.5, 0.1], [-6.6, 1.5, 0.1]], accent);
    face([[5.1, 1.62, 2.15], [6.6, 1.62, 2.15], [6.6, 1.5, 0.1], [5.1, 1.5, 0.1]], accent);
    face([[-6.6, 1.5, 0.1], [6.6, 1.5, 0.1], [6.6, 1.34, 0.1], [-6.6, 1.34, 0.1]], shadeHex(body, 0.72));
    face([[-4.6, 1.48, 0.08], [-1.2, 1.48, 0.08], [-1.2, 1.48 - flapDrop, -0.85], [-4.6, 1.48 - flapDrop, -0.85]], shadeHex(accent, 0.92));
    face([[1.2, 1.48, 0.08], [4.6, 1.48, 0.08], [4.6, 1.48 - flapDrop, -0.85], [1.2, 1.48 - flapDrop, -0.85]], shadeHex(accent, 0.92));
    // Tailplane and fin.
    face([[-2.7, 0.62, -4.55], [2.7, 0.62, -4.55], [2.7, 0.55, -5.75], [-2.7, 0.55, -5.75]], shadeHex(body, 1.05));
    face([[0.09, 0.5, -4.3], [0.09, 2.45, -5.15], [0.09, 0.55, -5.85]], accent);
    face([[-0.09, 0.5, -4.3], [-0.09, 0.55, -5.85], [-0.09, 2.45, -5.15]], shadeHex(accent, 0.85));
    // Floats with accent tops.
    for (const side of [-1, 1]) {
      const fx = side * 1.55;
      face([[fx - 0.34, -1.95, 3.9], [fx + 0.34, -1.95, 3.9], [fx + 0.34, -1.95, -2.6], [fx - 0.34, -1.95, -2.6]], shadeHex(body, 1.04));
      face([[fx + 0.34, -1.95, 3.9], [fx + 0.34, -2.55, 3.2], [fx + 0.34, -2.55, -2.6], [fx + 0.34, -1.95, -2.6]], shadeHex(body, 0.84));
      face([[fx - 0.34, -2.55, 3.2], [fx - 0.34, -1.95, 3.9], [fx - 0.34, -1.95, -2.6], [fx - 0.34, -2.55, -2.6]], shadeHex(body, 0.94));
      face([[fx - 0.36, -2.06, 3.9], [fx + 0.36, -2.06, 3.9], [fx + 0.36, -2.3, 3.55], [fx - 0.36, -2.3, 3.55]], accent);
    }
    faces.sort((a, b) => b.depth - a.depth);
    for (const wp of faces) this.poly(wp.pts, wp.fill);

    const ctx = this.ctx;
    const line = (a, b, color, widthM) => {
      const pa = this.project(...at(...a));
      const pb = this.project(...at(...b));
      if (!pa || !pb) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, widthM * pa.scale);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    };
    // Wing and float struts.
    for (const side of [-1, 1]) {
      line([side * 0.9, -0.5, 1.9], [side * 3.4, 1.45, 1.5], '#5a5148', 0.14);
      line([side * 0.9, -0.5, 0.4], [side * 3.4, 1.45, 0.7], '#5a5148', 0.14);
      line([side * 0.8, -0.85, 2.6], [side * 1.55, -2.0, 2.9], '#5a5148', 0.16);
      line([side * 0.8, -0.85, -1.2], [side * 1.55, -2.0, -1.5], '#5a5148', 0.16);
    }
    // Wheels when the gear is down.
    if (p.gear) {
      for (const side of [-1, 1]) {
        const wheel = this.project(...at(side * 1.55, -2.95, 0.9));
        if (wheel) {
          ctx.beginPath();
          ctx.arc(wheel.x, wheel.y, Math.max(2, 0.52 * wheel.scale), 0, Math.PI * 2);
          ctx.fillStyle = '#22252a';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(wheel.x, wheel.y, Math.max(1, 0.22 * wheel.scale), 0, Math.PI * 2);
          ctx.fillStyle = '#cfd6da';
          ctx.fill();
        }
        line([side * 1.55, -2.5, 0.9], [side * 1.55, -2.95, 0.9], '#8b9299', 0.18);
      }
    }
    // Propeller: translucent disc plus two blurred blades, spinner cone.
    const hub = this.project(...at(0, 0.05, 5.75));
    if (hub) {
      const r = 1.85 * hub.scale;
      ctx.beginPath();
      ctx.ellipse(hub.x, hub.y, r * 0.92, r, p.roll, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(40,44,52,0.20)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,44,52,0.35)';
      ctx.lineWidth = Math.max(1, 0.06 * hub.scale);
      ctx.stroke();
      for (let i = 0; i < 2; i++) {
        const a = p.propAngle + i * Math.PI;
        const tip = this.project(...at(Math.cos(a) * 1.8, 0.05 + Math.sin(a) * 1.8, 5.78));
        if (tip) {
          ctx.strokeStyle = 'rgba(30,32,38,0.85)';
          ctx.lineWidth = Math.max(1.6, 0.3 * hub.scale);
          ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(hub.x, hub.y, Math.max(2, 0.34 * hub.scale), 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    // Navigation lights and strobe.
    const blink = Math.sin(time * 6.5) > 0.55;
    for (const [lx, col] of [[-6.6, '#ff4b3e'], [6.6, '#37e08b']]) {
      const pt = this.project(...at(lx, 1.55, 1.1));
      if (pt) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(1.8, 0.22 * pt.scale), 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      }
    }
    if (blink) {
      const tail = this.project(...at(0, 0.6, -5.9));
      if (tail) {
        ctx.beginPath();
        ctx.arc(tail.x, tail.y, Math.max(2, 0.3 * tail.scale), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.fill();
      }
    }
  }

  drawPlaneShadow(state) {
    const p = state.plane;
    const gy = Math.max(terrainHeight(p.x, p.z), 0);
    const heightAbove = p.y - gy;
    if (heightAbove > 420) return;
    const pt = this.project(p.x + heightAbove * 0.35, gy + 0.6, p.z - heightAbove * 0.18);
    if (!pt) return;
    const ctx = this.ctx;
    const alpha = clamp(0.42 - heightAbove / 900, 0.05, 0.42);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(-p.heading + Math.PI / 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.8 * pt.scale, 2.1 * pt.scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(24,42,40,${alpha})`;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.0 * pt.scale, 5.2 * pt.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawCrate(state) {
    const crate = state.crate;
    const ctx = this.ctx;
    const pt = this.project(crate.x, crate.y, crate.z);
    if (!pt) return;
    // Parachute canopy, lines and the orange supply crate swinging beneath.
    const canopy = this.project(crate.x, crate.y + 7.5, crate.z);
    if (canopy) {
      ctx.beginPath();
      ctx.ellipse(canopy.x, canopy.y, 7.2 * canopy.scale, 3.3 * canopy.scale, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#e4572e';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(canopy.x, canopy.y, 7.2 * canopy.scale, 3.3 * canopy.scale, 0, 0, Math.PI);
      ctx.fillStyle = 'rgba(255,246,224,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,50,40,0.75)';
      ctx.lineWidth = Math.max(1, 0.08 * pt.scale);
      for (const off of [-4.6, -1.6, 1.6, 4.6]) {
        ctx.beginPath();
        ctx.moveTo(canopy.x + off * canopy.scale, canopy.y);
        ctx.lineTo(pt.x, pt.y - 1.2 * pt.scale);
        ctx.stroke();
      }
    }
    const s = 2.2 * pt.scale;
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(pt.x - s, pt.y - s, s * 2, s * 2);
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(pt.x - s * 0.28, pt.y - s, s * 0.56, s * 2);
    ctx.fillRect(pt.x - s, pt.y - s * 0.28, s * 2, s * 0.56);
    ctx.strokeStyle = 'rgba(90,40,20,0.7)';
    ctx.strokeRect(pt.x - s, pt.y - s, s * 2, s * 2);
  }

  drawRival(state) {
    const rival = state.rival;
    if (!rival) return;
    const ctx = this.ctx;
    // Contrail ribbon behind the rival rescue plane.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    let started = false;
    for (const point of rival.trail) {
      const pt = this.project(point.x, point.y, point.z);
      if (!pt) continue;
      if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
      else ctx.lineTo(pt.x, pt.y);
    }
    if (started) ctx.stroke();
    this.drawAircraft(rival.plane, state.time, RIVAL_LIVERY, 0.96);
    const label = this.project(rival.plane.x, rival.plane.y + 9, rival.plane.z);
    if (label && label.depth < 1500) {
      ctx.font = `700 ${Math.max(10, 5.5 * label.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText('KITE 2 · RESCUE', label.x, label.y);
    }
  }

  drawBirds(state) {
    const ctx = this.ctx;
    const t = state.time;
    const bx = fjordCenterX(900) + Math.sin(t * 0.05) * 500;
    const bz = 900 + Math.cos(t * 0.037) * 700;
    const by = 330 + Math.sin(t * 0.4) * 18;
    ctx.strokeStyle = 'rgba(38,52,64,0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      const pt = this.project(bx + side * 16, by - Math.abs(side) * 2.5, bz - Math.abs(side) * 13);
      if (!pt || pt.depth > 3200) continue;
      const flap = Math.sin(t * 7 + i * 0.9) * 3.2 * pt.scale;
      const wing = 4.6 * pt.scale;
      ctx.beginPath();
      ctx.moveTo(pt.x - wing, pt.y + flap);
      ctx.quadraticCurveTo(pt.x - wing * 0.4, pt.y - 1.4 * pt.scale, pt.x, pt.y);
      ctx.quadraticCurveTo(pt.x + wing * 0.4, pt.y - 1.4 * pt.scale, pt.x + wing, pt.y + flap);
      ctx.stroke();
    }
  }

  // --- cockpit --------------------------------------------------------------
  drawCockpit(state) {
    const ctx = this.ctx, w = this.width, h = this.height;
    const p = state.plane;
    // Cowling and prop arc low in the windshield.
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.735, w * 0.125, h * 0.105, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#e4572e';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.685, w * 0.12, h * 0.26, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,44,52,0.13)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,52,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Windshield pillars and glareshield.
    ctx.fillStyle = '#2c343b';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w * 0.055, 0); ctx.lineTo(w * 0.16, h * 0.66); ctx.lineTo(0, h * 0.72);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w, 0); ctx.lineTo(w * 0.945, 0); ctx.lineTo(w * 0.84, h * 0.66); ctx.lineTo(w, h * 0.72);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 0, w, h * 0.045);
    const dashY = h * 0.665;
    const dashGrad = ctx.createLinearGradient(0, dashY, 0, h);
    dashGrad.addColorStop(0, '#39434c');
    dashGrad.addColorStop(0.12, '#232a31');
    dashGrad.addColorStop(1, '#171c21');
    ctx.fillStyle = dashGrad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, dashY + 26);
    ctx.quadraticCurveTo(w / 2, dashY - 30, w, dashY + 26);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,120,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, dashY + 26);
    ctx.quadraticCurveTo(w / 2, dashY - 30, w, dashY + 26);
    ctx.stroke();

    const knotsNow = p.speed * 1.94384;
    const feetNow = p.y * 3.28084;
    let heading = (p.heading * 180 / Math.PI) % 360;
    if (heading < 0) heading += 360;
    const cy = h * 0.845;
    const r = Math.min(w, h) * 0.085;
    const xs = [0.205, 0.335, 0.465, 0.595, 0.715, 0.83].map((f) => w * f);
    this.gauge(xs[0], cy, r, 'AIRSPEED', `${Math.round(knotsNow)} kt`, knotsNow / 180, knotsNow < 55 ? '#ff6a4d' : '#7ee2a8');
    this.attitudeGauge(xs[1], cy, r, p.pitch, p.roll);
    this.gauge(xs[2], cy, r, 'ALTITUDE', `${Math.round(feetNow)} ft`, (feetNow % 1000) / 1000, '#ffd166');
    this.gauge(xs[3], cy, r, 'HEADING', `${String(Math.round(heading)).padStart(3, '0')}°`, heading / 360, '#8fd8ff');
    this.gauge(xs[4], cy, r, 'VERT SPEED', `${p.vy >= 0 ? '+' : ''}${Math.round(p.vy * 197)} fpm`, clamp(0.5 + p.vy / 24, 0, 1), '#c3b2ff');
    this.gauge(xs[5], cy, r, 'THROTTLE', `${Math.round(p.throttle * 100)}%`, p.throttle, '#ffb26a');
    // Annunciator lamps.
    const lamps = [
      ['GEAR', p.gear ? '#37e08b' : '#3a454f'],
      ['FLAPS', p.flaps > 0 ? '#ffd166' : '#3a454f'],
      ['STALL', p.stalled && Math.sin(state.time * 9) > 0 ? '#ff4b3e' : '#3a454f'],
      ['THERMAL', p.thermal > 1.2 ? '#7ee2a8' : '#3a454f'],
    ];
    lamps.forEach(([label, col], i) => {
      const lx = w * 0.045 + i * w * 0.062;
      const ly = h * 0.735;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(lx, ly, w * 0.052, h * 0.034, 5);
      ctx.fill();
      ctx.fillStyle = '#10151a';
      ctx.font = `800 ${Math.max(10, h * 0.017)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(label, lx + w * 0.026, ly + h * 0.023);
    });
    // Yoke.
    const yokeX = w * 0.5 + p.roll * w * 0.03;
    const yokeY = h * 0.992 - p.pitch * h * 0.03;
    ctx.strokeStyle = '#10151a';
    ctx.lineWidth = Math.max(7, h * 0.014);
    ctx.beginPath();
    ctx.moveTo(yokeX, h);
    ctx.lineTo(yokeX, yokeY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(yokeX, yokeY, w * 0.04, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.arc(yokeX, yokeY, Math.max(7, h * 0.016), 0, Math.PI * 2);
    ctx.fill();
  }

  gauge(cx, cy, r, label, value, frac, color) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#10161c';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#8b98a3';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.86, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * clamp(frac, 0, 1));
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(4, r * 0.11);
    ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.74);
      ctx.lineTo(cx + Math.cos(a) * r * 0.84, cy + Math.sin(a) * r * 0.84);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const needleA = Math.PI * 0.75 + Math.PI * 1.5 * clamp(frac, 0, 1);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleA) * r * 0.7, cy + Math.sin(needleA) * r * 0.7);
    ctx.strokeStyle = '#fff6e0';
    ctx.lineWidth = Math.max(3, r * 0.06);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = '#e4572e';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd9a0';
    ctx.font = `800 ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
    ctx.fillText(label, cx, cy + r * 0.44);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.max(12, r * 0.30)}px system-ui, sans-serif`;
    ctx.fillText(value, cx, cy + r * 0.74);
  }

  attitudeGauge(cx, cy, r, pitch, roll) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-roll);
    const horizonY = clamp(pitch * r * 1.5, -r, r);
    ctx.fillStyle = '#6fc3ee';
    ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 1.5 + horizonY);
    ctx.fillStyle = '#b07a45';
    ctx.fillRect(-r * 1.5, horizonY, r * 3, r * 1.5);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r, horizonY);
    ctx.lineTo(r, horizonY);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#8b98a3';
    ctx.stroke();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = Math.max(4, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.18, cy);
    ctx.lineTo(cx, cy + r * 0.14);
    ctx.lineTo(cx + r * 0.18, cy);
    ctx.lineTo(cx + r * 0.62, cy);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd9a0';
    ctx.font = `800 ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
    ctx.fillText('ATTITUDE', cx, cy + r * 0.72);
  }

  drawVignette(state) {
    const ctx = this.ctx, w = this.width, h = this.height;
    const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
    grad.addColorStop(0, 'rgba(20,30,50,0)');
    grad.addColorStop(1, 'rgba(20,30,50,0.20)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    if (state.plane.stalled && state.mode === 'flying') {
      ctx.fillStyle = `rgba(255,60,40,${0.05 + 0.04 * Math.sin(state.time * 10)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

const SOLMARA_LIVERY = { body: '#f7f1e2', accent: '#e4572e', dark: '#17384a' };
const RIVAL_LIVERY = { body: '#e8f2f0', accent: '#147d82', dark: '#17384a' };
