// SOLMARA RESCUE WING — flight model for the PT-9 "Solmara", a high-wing bush
// plane on floats with retractable wheels. Arcade-honest: throttle, pitch,
// banked turns, stall, gear and flap drag, valley wind, slope thermals,
// ground roll, water landings and hull damage. Units are metres and seconds;
// the HUD converts speed to knots and altitude to feet.

import { clamp, terrainHeight, WORLD } from './world.js';

export function createPlane() {
  return {
    x: WORLD.runway.x, y: WORLD.runway.elev + 2.2, z: -820,
    heading: 0,            // radians, 0 = north (+z), clockwise seen from above
    pitch: 0, roll: 0,
    speed: 0,              // m/s along the flight path
    vy: 0,                 // vertical speed m/s
    throttle: 0, rpm: 0,
    gear: true, flaps: 0,  // flaps 0, 1, 2
    onGround: true, stalled: false,
    hull: 100, fuel: 100,
    thermal: 0, gust: 0,
    propAngle: 0,
  };
}

export const WIND = { x: 3.2, z: -2.1, label: 'WNW 7 kt' };

// Slope thermals: morning sun warms the east wall and the village meadows,
// so the air there climbs. Returns lift in m/s at a point.
export function thermalLift(x, y, z) {
  let lift = 0;
  const eastSlope = Math.exp(-Math.pow(x - 1750, 2) / (700 * 700)) * Math.exp(-Math.pow(z - 1600, 2) / (1900 * 1900));
  const meadow = Math.exp(-Math.pow(x - 1050, 2) / (650 * 650)) * Math.exp(-Math.pow(z + 100, 2) / (1100 * 1100));
  const heightFade = clamp(1 - Math.max(0, y - 700) / 700, 0, 1);
  lift = (eastSlope * 4.6 + meadow * 2.8) * heightFade;
  return lift;
}

export function stallSpeed(plane) {
  return 27 - plane.flaps * 3.2;
}

// input: {pitch:-1..1, roll:-1..1, rudder:-1..1, throttleDelta:-1..1}
export function stepFlight(plane, input, dt, time) {
  const p = plane;
  p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  p.rpm += (p.throttle - p.rpm) * Math.min(1, dt * 2.2);
  p.propAngle += dt * (4 + p.rpm * 46);
  p.fuel = Math.max(0, p.fuel - dt * (0.12 + p.throttle * 0.55));

  const airborne = !p.onGround;
  // Attitude: direct but damped, with a gentle return to level when hands off.
  const pitchRate = airborne ? 0.85 : 0.5;
  p.pitch = clamp(p.pitch + input.pitch * pitchRate * dt, -0.62, 0.58);
  if (input.pitch === 0) p.pitch += (0 - p.pitch) * dt * 0.35;
  p.roll = clamp(p.roll + input.roll * 2.4 * dt, -1.15, 1.15);
  if (input.roll === 0) p.roll += (0 - p.roll) * dt * 1.6;

  // Stall: below the wing's speed the nose drops and the plane mushes down.
  p.stalled = airborne && p.speed < stallSpeed(p);
  if (p.stalled) {
    p.pitch = clamp(p.pitch - dt * 0.9, -0.62, 0.58);
    p.roll += Math.sin(time * 7.3) * dt * 0.35;
  }

  // Longitudinal: thrust, drag (gear/flaps/attitude), gravity along the path.
  const thrust = p.throttle * 13.5 * (p.fuel > 0 ? 1 : 0);
  const dragK = 0.0016 + (p.gear ? 0.00045 : 0) + p.flaps * 0.0006;
  const drag = dragK * p.speed * p.speed + Math.abs(Math.sin(p.roll)) * p.speed * 0.012;
  let accel = thrust - drag - Math.sin(p.pitch) * 9.81 * 0.82;
  if (p.onGround) accel -= p.speed > 0.4 ? 1.1 : 0;       // rolling resistance
  p.speed = clamp(p.speed + accel * dt, 0, 96);

  // Turning: bank does the work, rudder helps on the ground and in the air.
  if (airborne) {
    const turn = Math.tan(clamp(p.roll, -1.0, 1.0)) * 9.81 / Math.max(24, p.speed);
    p.heading += (turn + input.rudder * 0.12) * dt;
  } else if (p.speed > 1) {
    p.heading += input.rudder * dt * clamp(p.speed / 18, 0, 1) * 0.55;
    p.roll += (0 - p.roll) * dt * 6;
    if (p.speed < 24) p.pitch = clamp(p.pitch, -0.02, 0.1);
  }

  // Vertical: flight-path climb plus thermal lift and valley gusts.
  p.thermal = airborne ? thermalLift(p.x, p.y, p.z) : 0;
  p.gust = airborne ? Math.sin(time * 0.9 + p.z * 0.002) * 0.7 + Math.sin(time * 2.7) * 0.3 : 0;
  const climb = Math.sin(p.pitch) * p.speed * (p.stalled ? 0.35 : 1);
  p.vy = airborne ? climb + p.thermal + p.gust - (p.stalled ? 4.5 : 0) : 0;

  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const groundSpeed = Math.cos(p.pitch) * p.speed;
  p.x += (fx * groundSpeed + (airborne ? WIND.x : 0)) * dt;
  p.z += (fz * groundSpeed + (airborne ? WIND.z : 0)) * dt;
  p.y += p.vy * dt;

  // Ground contact: runway, meadow, slope or lake. Floats forgive the water;
  // steep rock and fast arrivals do not.
  const groundY = Math.max(terrainHeight(p.x, p.z), WORLD.waterLevel);
  const clearance = 2.2;
  let event = null;
  if (p.y <= groundY + clearance) {
    const sink = -p.vy;
    const wasAirborne = airborne;
    p.y = groundY + clearance;
    if (wasAirborne) {
      const gentle = sink < 3.2 && p.speed < 46 && Math.abs(p.roll) < 0.35;
      const firm = sink < 6.5 && p.speed < 62;
      if (gentle) event = { type: 'touchdown', quality: 'gentle' };
      else if (firm) { event = { type: 'touchdown', quality: 'firm' }; p.hull -= 12; }
      else { event = { type: 'crash', quality: 'hard' }; p.hull -= 55; }
      if (!p.gear && groundY > WORLD.waterLevel + 1) { p.hull -= 18; event = { type: 'belly', quality: 'gear-up' }; }
    }
    p.onGround = true;
    p.vy = 0;
    if (p.pitch < 0) p.pitch = 0;
    // Lift off again when the wing is flying and the nose is up.
    if (p.speed > stallSpeed(p) + 3 && p.pitch > 0.05) {
      p.onGround = false;
      event = event && event.type === 'touchdown' ? event : { type: 'liftoff' };
    }
  } else if (p.y > groundY + clearance + 1.5) {
    if (p.onGround && p.speed > stallSpeed(p)) event = { type: 'liftoff' };
    p.onGround = false;
  }
  if (p.hull <= 0) event = { type: 'destroyed' };
  return event;
}

export function knots(plane) { return plane.speed * 1.94384; }
export function feet(metres) { return metres * 3.28084; }
export function headingDeg(plane) {
  let d = (plane.heading * 180 / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}
