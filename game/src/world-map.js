// The map of Nusa Seruni, an invented volcanic archipelago: islands, airstrips, landing lagoons,
// villages and docks. Positions are metres; x runs east, z runs south, y is up. Heading 0 is north.

export const WORLD_HALF = 8000;
export const SEA_LEVEL = 0;

export const ISLANDS = [
  { id: 'seruni', name: 'GUNUNG SERUNI', x: 0, z: 0, r: 2700, peak: 1180, kind: 'volcano' },
  { id: 'lontar', name: 'PULAU LONTAR', x: -4300, z: 3000, r: 1550, peak: 95, kind: 'green' },
  { id: 'kenari', name: 'PULAU KENARI', x: 4250, z: 3350, r: 1250, peak: 240, kind: 'green' },
  { id: 'batu', name: 'BATU HITAM', x: 3900, z: -3550, r: 1050, peak: 360, kind: 'rock' },
  { id: 'sari', name: 'ATOL SARI', x: -4050, z: -3650, r: 950, peak: 22, kind: 'atoll' },
];

/** Hard-surface strips. Heading is the take-off/landing direction the sortie uses. */
export const RUNWAYS = [
  { id: 'lontar', name: 'LONTAR FIELD 06', island: 'lontar', x: -4300, z: 3050, heading: 55, length: 1050, width: 36, elev: 18 },
  { id: 'batu', name: 'BATU HITAM SHORT STRIP 34', island: 'batu', x: 3870, z: -3480, heading: 340, length: 540, width: 22, elev: 48 },
  { id: 'kenari', name: 'KENARI GRASS STRIP 10', island: 'kenari', x: 4420, z: 3560, heading: 100, length: 640, width: 26, elev: 24 },
];

/** Sheltered water where the floats can touch down. */
export const LAGOONS = [
  { id: 'kenari-lagoon', name: 'KENARI LAGOON', x: 4150, z: 1850, r: 420 },
  { id: 'seruni-bay', name: 'TELUK SERUNI', x: 700, z: 2880, r: 430 },
  { id: 'sari-lagoon', name: 'SARI LAGOON', x: -4050, z: -3650, r: 480 },
  { id: 'lontar-harbour', name: 'LONTAR HARBOUR', x: -5700, z: 4450, r: 380 },
];

/** Bays carved into the coast so the lagoons above are real open water. */
export const BAYS = [
  { x: 700, z: 2700, r: 520, depth: -9 },
  { x: 4150, z: 2050, r: 360, depth: -7 },
];

export const VILLAGES = [
  { id: 'desa-seruni', name: 'DESA SERUNI', x: 760, z: 2230, r: 260, houses: 26 },
  { id: 'kenari-town', name: 'KENARI', x: 4050, z: 2420, r: 300, houses: 30 },
  { id: 'lontar-camp', name: 'LONTAR CAMP', x: -4500, z: 3420, r: 200, houses: 14 },
  { id: 'batu-post', name: 'BATU POST', x: 3700, z: -3300, r: 120, houses: 6 },
];

/** Jetties: where evacuees wait and crates are craned on. */
export const DOCKS = [
  { id: 'seruni-jetty', x: 700, z: 2240, heading: 180, length: 150 },
  { id: 'kenari-jetty', x: 4150, z: 2330, heading: 0, length: 130 },
  { id: 'lontar-jetty', x: -5380, z: 4120, heading: 225, length: 130 },
];

export const LANDMARKS = [
  { id: 'observatory', name: 'SERUNI OBSERVATORY', x: -820, z: 1150, kind: 'observatory' },
  { id: 'lighthouse', name: 'TANJUNG LONTAR LIGHT', x: -5520, z: 2400, kind: 'lighthouse' },
  { id: 'radio-mast', name: 'BATU RADIO', x: 4180, z: -3880, kind: 'mast' },
];

export function runwayById(id) {
  return RUNWAYS.find((r) => r.id === id);
}

export function lagoonById(id) {
  return LAGOONS.find((l) => l.id === id);
}

/** Unit direction (x, z) of a compass heading in degrees. */
export function headingVector(deg) {
  const a = (deg * Math.PI) / 180;
  return { x: Math.sin(a), z: -Math.cos(a) };
}

/** Compass heading in degrees (0..360) of a direction (x, z). */
export function headingOf(x, z) {
  const h = (Math.atan2(x, -z) * 180) / Math.PI;
  return (h + 360) % 360;
}

/** A point on a runway's centreline, `along` metres from its centre toward its heading. */
export function runwayPoint(rw, along, side = 0) {
  const d = headingVector(rw.heading);
  return { x: rw.x + d.x * along - d.z * side, z: rw.z + d.z * along + d.x * side };
}
