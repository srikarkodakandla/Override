// Car roster — Blur-style classes D→S, each a distinct body shape with its own
// handling stats. All names/logos are original (copyright-safe).
// stats are multipliers on the base handling; shape drives the geometry.

export const CARS = [
  {
    id: 'kitwing', name: 'KITWING', cls: 'D', color: 0x28d070, glow: 0x2bff9e, emblem: 'triangle',
    stats: { speed: 0.82, accel: 0.94, grip: 1.07, turn: 1.14 },
    shape: { length: 3.8, width: 1.9, low: 0.55, cabinLen: 1.7, cabinW: 1.5, cabinH: 0.66, cabinZ: -0.35, roofLen: 1.2, wedge: 0.08, wing: 0, wheelR: 0.5, tall: true },
  },
  {
    id: 'volt', name: 'VOLT EX', cls: 'C', color: 0x17b8e0, glow: 0x17e0ff, emblem: 'bolt',
    stats: { speed: 0.87, accel: 0.97, grip: 1.02, turn: 1.07 },
    shape: { length: 4.0, width: 1.95, low: 0.52, cabinLen: 1.8, cabinW: 1.55, cabinH: 0.6, cabinZ: -0.3, roofLen: 1.3, wedge: 0.1, wing: 0.5, wheelR: 0.52 },
  },
  {
    id: 'maverick', name: 'MAVERICK R', cls: 'B', color: 0xff6a1e, glow: 0xff8a1e, emblem: 'wing',
    stats: { speed: 0.95, accel: 1.02, grip: 0.9, turn: 0.92 },
    shape: { length: 5.0, width: 2.12, low: 0.46, cabinLen: 1.9, cabinW: 1.66, cabinH: 0.52, cabinZ: -0.2, roofLen: 1.4, wedge: 0.16, wing: 1.1, wheelR: 0.6, muscle: true },
  },
  {
    id: 'corsair', name: 'CORSAIR GT', cls: 'B', color: 0x2a7bff, glow: 0x2a7bff, emblem: 'ring',
    stats: { speed: 0.93, accel: 0.93, grip: 0.99, turn: 0.98 },
    shape: { length: 4.8, width: 2.05, low: 0.5, cabinLen: 2.1, cabinW: 1.62, cabinH: 0.58, cabinZ: -0.1, roofLen: 1.7, wedge: 0.12, wing: 0.7, wheelR: 0.56 },
  },
  {
    id: 'trailblaze', name: 'TRAILBLAZE', cls: 'B', color: 0xf0c020, glow: 0xffd633, emblem: 'triangle',
    stats: { speed: 0.9, accel: 1.0, grip: 0.97, turn: 1.02 },
    shape: { length: 4.5, width: 2.1, low: 0.62, cabinLen: 1.9, cabinW: 1.6, cabinH: 0.68, cabinZ: -0.15, roofLen: 1.6, wedge: 0.1, wing: 0.8, wheelR: 0.66, tall: true },
  },
  {
    id: 'falcon', name: 'FALCON S', cls: 'A', color: 0xf2f6ff, glow: 0x17e0ff, emblem: 'chevron',
    stats: { speed: 0.97, accel: 0.98, grip: 1.0, turn: 1.0 },
    shape: { length: 4.3, width: 2.0, low: 0.5, cabinLen: 2.0, cabinW: 1.62, cabinH: 0.56, cabinZ: -0.15, roofLen: 1.6, wedge: 0.14, wing: 1.0, wheelR: 0.56 },
  },
  {
    id: 'vipera', name: 'VIPERA GTS', cls: 'S', color: 0xff2a4a, glow: 0xff3b6b, emblem: 'wing',
    stats: { speed: 1.02, accel: 1.02, grip: 1.03, turn: 1.0 },
    shape: { length: 4.6, width: 2.15, low: 0.4, cabinLen: 1.6, cabinW: 1.56, cabinH: 0.5, cabinZ: -0.25, roofLen: 1.2, wedge: 0.2, wing: 1.3, wheelR: 0.6 },
  },
  {
    id: 'aether', name: 'AETHER X1', cls: 'S', color: 0x8b4bff, glow: 0xa56bff, emblem: 'ring',
    stats: { speed: 1.06, accel: 1.05, grip: 1.02, turn: 0.98 },
    shape: { length: 4.7, width: 2.2, low: 0.38, cabinLen: 1.5, cabinW: 1.52, cabinH: 0.48, cabinZ: -0.3, roofLen: 1.1, wedge: 0.22, wing: 1.4, wheelR: 0.62 },
  },
];

// 0..1 bar values for the garage stat display.
export function statBars(car) {
  return {
    SPEED: (car.stats.speed - 0.78) / 0.32,
    ACCEL: (car.stats.accel - 0.9) / 0.2,
    GRIP: (car.stats.grip - 0.88) / 0.22,
    HANDLING: (car.stats.turn - 0.9) / 0.26,
  };
}
