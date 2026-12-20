// SOLMARA RESCUE WING — the world: Lake Vessara, a glacial fjord at golden hour.
// Everything is procedural and seeded, so the valley is the same on every load:
// a turquoise lake winding between snow peaks, pine forest, the village of
// Tarnwick with its grass strip and seaplane dock, a waterfall, a mountain
// refuge hut and Mount Aurivel. No assets, no network.

export const WORLD = {
  name: 'Lake Vessara',
  village: 'Tarnwick',
  peak: 'Mount Aurivel',
  waterLevel: 0,
  runway: { x: 820, z0: -950, z1: 380, width: 48, elev: 20, name: 'Tarnwick Strip' },
  dock: { x: 585, z: -120 },
  hut: { x: 1560, z: 3350 },
  waterfall: { x: -1080, z: 1750 },
  summit: { x: -1850, z: 3550 },
};

// Deterministic seeded random so trees, houses and clouds never move between loads.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// The fjord centreline: the lake bends gently as it runs north.
export function fjordCenterX(z) {
  return 620 * Math.sin(z * 0.00032) + 180 * Math.sin(z * 0.00011 + 1.7);
}

const PEAKS = [
  { x: -1850, z: 3550, h: 980, r: 1500 },  // Mount Aurivel
  { x: 2300, z: 2900, h: 860, r: 1400 },
  { x: -2400, z: 900, h: 820, r: 1500 },
  { x: 2500, z: 300, h: 760, r: 1350 },
  { x: -2200, z: -1600, h: 900, r: 1500 },
  { x: 2350, z: -2100, h: 840, r: 1450 },
  { x: -300, z: 5600, h: 1050, r: 1900 },
  { x: 400, z: -5200, h: 950, r: 1800 },
];

function ridgeNoise(x, z) {
  return (
    Math.sin(x * 0.0016 + z * 0.0011) * 0.45 +
    Math.sin(x * 0.0007 - z * 0.0019 + 2.1) * 0.35 +
    Math.sin((x + z) * 0.0031) * 0.2
  );
}

// Terrain height in metres. The lake bed sits below y=0, the valley floor
// meadows around y=20, and the walls climb past the snow line near y=800.
export function terrainHeight(x, z) {
  const d = Math.abs(x - fjordCenterX(z));
  const wall = Math.pow(smoothstep(430, 2900, d), 1.5);
  let h = -26 + smoothstep(300, 540, d) * 54;              // lake bed to shore meadow
  h += wall * 940;                                         // fjord walls
  h += wall * ridgeNoise(x, z) * 260;                      // ridges and gullies
  h += smoothstep(4800, 7200, Math.abs(z)) * 560 * smoothstep(500, 1400, d);
  // Summits only rise out of the walls — never out of the lake or the meadows.
  const peakMask = smoothstep(520, 1450, d);
  for (const p of PEAKS) {
    const dx = x - p.x, dz = z - p.z;
    const q = (dx * dx + dz * dz) / (p.r * p.r);
    if (q < 4) h += p.h * Math.exp(-q * 1.35) * peakMask;
  }
  // Tarnwick plateau: flatten the east shore for the strip, village and dock road.
  const px = smoothstep(1780, 1260, x) * smoothstep(430, 640, x);
  const pz = smoothstep(1050, 620, z) * smoothstep(-1650, -1180, z);
  const flat = px * pz;
  if (flat > 0) h = lerp(h, 21 + Math.sin(z * 0.004) * 1.5, flat * 0.96);
  // Refuge hut bench on the east slope.
  const hx = x - WORLD.hut.x, hz = z - WORLD.hut.z;
  const hutFlat = Math.exp(-(hx * hx + hz * hz) / (260 * 260));
  if (hutFlat > 0.01) h = lerp(h, 460, Math.pow(hutFlat, 0.7) * 0.98);
  return h;
}

export function isWater(x, z) {
  return Math.abs(x - fjordCenterX(z)) < 425 && terrainHeight(x, z) < 3;
}

// Surface colour by height, slope and a little seeded variation, lit by a low
// golden sun in the west. Returns an [r,g,b] triple in 0..255.
export function terrainColor(x, z, h, slope, shade) {
  let r, g, b;
  if (h < 2.5) { r = 24; g = 178; b = 176; }                        // glacial turquoise
  else if (h < 9) { r = 232; g = 212; b = 164; }                    // shore sand
  else if (h < 80) { r = 134; g = 196; b = 96; }                    // meadow
  else if (h < 430) { r = 64; g = 134; b = 76; }                    // pine forest floor
  else if (h < 620) { r = 132; g = 152; b = 104; }                  // alpine pasture
  else if (h < 800) { r = 158; g = 142; b = 124; }                  // rock
  else { r = 248; g = 250; b = 253; }                               // snow
  if (slope > 1.05 && h >= 9 && h < 800) { r = 150; g = 132; b = 114; } // steep = bare rock
  const vary = 0.96 + 0.07 * Math.sin(x * 0.0021 + z * 0.0017) + 0.03 * Math.sin(x * 0.009 - z * 0.007);
  const warm = 1.06;                                                // golden-hour tint
  return [
    clamp(r * shade * vary * warm, 0, 255),
    clamp(g * shade * vary, 0, 255),
    clamp(b * shade * vary * 0.94, 0, 255),
  ];
}

// --- Scenery placement (seeded once) ----------------------------------------

function scatterTrees() {
  const rnd = seededRandom(20261221);
  const trees = [];
  let guard = 0;
  while (trees.length < 1500 && guard++ < 30000) {
    const x = -3200 + rnd() * 6400;
    const z = -5600 + rnd() * 11200;
    const h = terrainHeight(x, z);
    if (h < 26 || h > 540) continue;
    const slope = Math.abs(terrainHeight(x + 24, z) - h) + Math.abs(terrainHeight(x, z + 24) - h);
    if (slope > 26) continue;
    if (Math.abs(x - WORLD.runway.x) < 90 && z > WORLD.runway.z0 - 120 && z < WORLD.runway.z1 + 120) continue;
    trees.push({ x, z, h, s: 0.75 + rnd() * 0.9, tone: rnd() });
  }
  return trees;
}

function buildVillage() {
  const rnd = seededRandom(112358);
  const houses = [];
  const wallTones = ['#f3e5c8', '#e8d3ae', '#f7efe0', '#dfc39a', '#efe0c4'];
  const roofTones = ['#b5502f', '#8f4433', '#6e5a4e', '#a03d2a', '#7c4a38'];
  for (let i = 0; i < 52; i++) {
    const x = 945 + rnd() * 300;
    const z = -820 + rnd() * 1420;
    if (Math.abs(x - WORLD.runway.x) < 110) continue;
    houses.push({
      x, z, y: terrainHeight(x, z),
      w: 16 + rnd() * 14, d: 14 + rnd() * 12, h: 9 + rnd() * 8,
      rot: (rnd() - 0.5) * 0.5,
      wall: wallTones[(rnd() * wallTones.length) | 0],
      roof: roofTones[(rnd() * roofTones.length) | 0],
    });
  }
  // Church with a tall spire at the village heart — the landmark you steer by.
  houses.push({ x: 1130, z: -60, y: terrainHeight(1130, -60), w: 22, d: 38, h: 20, rot: 0.1, wall: '#f8f2e2', roof: '#5d6b73', church: true });
  return houses;
}

function buildClouds() {
  const rnd = seededRandom(777001);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: -4200 + rnd() * 8400,
      y: 980 + rnd() * 620,
      z: -6200 + rnd() * 12400,
      s: 260 + rnd() * 520,
      puffs: 4 + ((rnd() * 4) | 0),
      seed: rnd() * 100,
    });
  }
  return clouds;
}

export const TREES = scatterTrees();
export const HOUSES = buildVillage();
export const CLOUDS = buildClouds();

// Mission route: take off, thread three golden rings up the fjord, drop a
// supply crate to the refuge hut, photograph the summit, land back at Tarnwick.
export const MISSIONS = [
  { id: 'takeoff', title: 'TAKE OFF — Tarnwick Strip', hint: 'Throttle up (Shift), rotate at 55 kt, climb away north', points: 400 },
  { id: 'ring1', title: 'RING 1 — Vessara Gate', hint: 'Thread the golden ring over the lake', points: 800, ring: { x: fjordCenterX(750), y: 265, z: 750, r: 58 } },
  { id: 'ring2', title: 'RING 2 — Waterfall Gate', hint: 'Through the ring beside the falls', points: 1000, ring: { x: fjordCenterX(1850) - 120, y: 355, z: 1850, r: 56 } },
  { id: 'ring3', title: 'RING 3 — Aurivel Gate', hint: 'High ring under the summit snow', points: 1200, ring: { x: -420, y: 560, z: 2850, r: 58 } },
  { id: 'drop', title: 'SUPPLY DROP — Refuge Hut', hint: 'Press SPACE over the orange target to drop the crate', points: 1500, target: { x: WORLD.hut.x, y: 462, z: WORLD.hut.z, r: 95 } },
  { id: 'photo', title: 'PHOTOGRAPH — Mount Aurivel', hint: 'Face the summit within 1.2 km and press SPACE', points: 1200, target: { x: WORLD.summit.x, y: 1180, z: WORLD.summit.z, r: 1250 } },
  { id: 'land', title: 'LAND — Runway 18, Tarnwick', hint: 'Gear down (G), flaps (F), touch down slow on the strip', points: 1600, target: { x: WORLD.runway.x, y: WORLD.runway.elev, z: -280, r: 700 } },
];

export function missionTarget(mission) {
  if (!mission) return null;
  if (mission.ring) return mission.ring;
  if (mission.target) return mission.target;
  return { x: WORLD.runway.x, y: 260, z: 500, r: 400 };
}
