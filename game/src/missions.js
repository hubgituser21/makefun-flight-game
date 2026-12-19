// The campaign: seven sorties over Nusa Seruni as Gunung Seruni wakes. Each sortie is a list of
// stages (ring gates, take-offs, drops, landings on strips and lagoons, docking, boarding), its ash
// clouds, its sky, the decisions it forces and the radio calls that carry the story.
import { runwayById, runwayPoint, headingVector, headingOf } from './world-map.js';
import { heightAt } from './terrain.js';
import { RING_RADIUS } from './rings-and-runways.js';

const GLIDE = Math.tan((3.5 * Math.PI) / 180);

/** Gates down the extended centreline onto a strip's threshold, on a 3.5-degree glide path. */
function approachGates(runwayId, distances) {
  const rw = runwayById(runwayId);
  return distances.map((d) => {
    const p = runwayPoint(rw, -rw.length / 2 - d);
    // On the glide path, but never with the ring's rim in the ground or the sea.
    const clear = Math.max(heightAt(p.x, p.z), 0) + RING_RADIUS + 3;
    return { x: p.x, z: p.z, y: Math.max(rw.elev + 2.5 + d * GLIDE, clear), heading: rw.heading };
  });
}

/**
 * Gates that carry a course round onto a strip's extended centreline. A steady turn of `radius`
 * metres (about 25° of bank at cruise) from the first gate ends lined up `join` metres before the
 * threshold; a second gate halfway round marks the turn when it is a big one. `from` is the last
 * gate of the course before, so the turn always has room.
 */
function joinGates(from, runwayId, join, alt, radius = 600) {
  const rw = runwayById(runwayId);
  const end = runwayPoint(rw, -rw.length / 2 - join);
  const endAlt = rw.elev + 2.5 + join * GLIDE;
  const normal = (h, side) => headingVector(h + 90 * side);
  let best = null;
  for (const side of [1, -1]) {
    let h = headingOf(end.x - from[0], end.z - from[1]);
    let g = end;
    for (let i = 0; i < 30; i++) {
      const a = normal(rw.heading, side), b = normal(h, side);
      g = { x: end.x + radius * (a.x - b.x), z: end.z + radius * (a.z - b.z) };
      h = headingOf(g.x - from[0], g.z - from[1]);
    }
    const turn = (((rw.heading - h) * side) % 360 + 360) % 360;
    // A gate right on top of the last one cannot be flown: rank it last.
    const cramped = Math.hypot(g.x - from[0], g.z - from[1]) < radius * 0.9 ? 360 : 0;
    if (!best || turn + cramped < best.turn + best.cramped) best = { side, h, g, turn, cramped };
  }
  const { side, h, g, turn } = best;
  const gates = [{ x: g.x, z: g.z, y: alt, heading: h }];
  if (turn > 70) {
    const c = normal(h, side);
    const centre = { x: g.x + radius * c.x, z: g.z + radius * c.z };
    const hm = h + (side * turn) / 2;
    const m = normal(hm, side);
    gates.push({ x: centre.x - radius * m.x, z: centre.z - radius * m.z, y: (alt + endAlt) / 2, heading: hm });
  }
  return gates.map((r) => ({ ...r, y: Math.max(r.y, Math.max(heightAt(r.x, r.z), 0) + RING_RADIUS + 30) }));
}

/** Ring gates at waypoints, each facing the leg that arrives at it. */
function gateChain(start, points) {
  let prev = start;
  return points.map(([x, z, y]) => {
    const heading = headingOf(x - prev[0], z - prev[1]);
    prev = [x, z];
    return { x, z, y, heading };
  });
}

/** A start position on a strip's centreline, ready to roll. */
function onRunway(id, along = -0.42) {
  const rw = runwayById(id);
  const p = runwayPoint(rw, rw.length * along);
  return { x: p.x, y: rw.elev + 3, z: p.z, heading: rw.heading, speed: 0, throttle: 0.2 };
}

export const CHARACTERS = {
  ratna: { name: 'BU RATNA', role: 'Lontar Tower', skin: '#b07a52', hair: '#1d1712', scarf: '#2f7fa8', accent: '#ffd36a', headset: true },
  darman: { name: 'PAK DARMAN', role: 'Kenari Harbourmaster', skin: '#8f5d3b', hair: '#d9d4cc', scarf: '#c9643a', accent: '#f3efe6', cap: '#24425e', moustache: true },
  ayu: { name: 'DR. AYU', role: 'Seruni Observatory', skin: '#c08a62', hair: '#2a1d16', scarf: '#e8642a', accent: '#7dffb0', glasses: true, hijab: '#5a3a7a' },
  joko: { name: 'KAPTEN JOKO', role: 'Rescue Coordinator', skin: '#9a6440', hair: '#14100c', scarf: '#d33a2c', accent: '#ffb21e', cap: '#d33a2c', helmet: true },
};

export const SORTIES = [
  {
    id: 'first-light',
    title: 'FIRST LIGHT',
    subtitle: 'Check ride along the Lontar coast',
    mood: 'morning',
    eruption: 0.55,
    ashfall: 0,
    fuel: 150,
    par: 260,
    start: { x: -6900, y: 240, z: 1700, heading: 80, speed: 52, throttle: 0.65 },
    clouds: [{ x: -1500, y: 900, z: 800, r: 420, thick: 0.6 }],
    stages: [
      { type: 'rings', label: 'Thread the Lontar coast gates', rings: gateChain([-6900, 1700], [[-5650, 1520, 230], [-4500, 1250, 220], [-3400, 1480, 205], [-2650, 2380, 190], [-2900, 3650, 175], [-3900, 4650, 160], [-5150, 5100, 150]]) },
      { type: 'rings', label: 'Fly the approach gates', rings: [...joinGates([-5150, 5100], 'lontar', 2000, 145), ...approachGates('lontar', [1550, 1000, 520, 180])] },
      { type: 'land', label: 'Land on Lontar Field 06', target: { runway: 'lontar' } },
      { type: 'stop', label: 'Stop on the strip' },
    ],
    radio: {
      start: ['ratna', 'Morning, Runner. Seruni has been grumbling all night. Fly the coast gates, then bring her home on runway 06.'],
      'stage:1': ['ratna', 'Gates done. Line up on 06: you want two white, two red on the PAPI.'],
      'stage:2': ['ayu', 'Ayu at the observatory. Tremors are rising. Get comfortable in that seat, you will be busy.'],
    },
  },
  {
    id: 'kenari-drop',
    title: 'SUPPLY DROP: KENARI',
    subtitle: 'Three crates for a cut-off island',
    mood: 'noon',
    eruption: 0.45,
    ashfall: 0,
    fuel: 100,
    par: 330,
    start: onRunway('lontar'),
    cargo: 3,
    clouds: [{ x: 1600, y: 700, z: 1300, r: 520, thick: 0.8 }],
    stages: [
      { type: 'takeoff', label: 'Take off from Lontar Field' },
      { type: 'reach', label: 'Cross the Seruni strait', x: 600, z: 3900, r: 600 },
      { type: 'drop', label: 'Drop crates on the smoke markers', zones: [{ x: 3560, z: 2780, r: 70 }, { x: 4400, z: 2700, r: 70 }, { x: 4950, z: 3150, r: 70 }] },
      { type: 'land', label: 'Land in Kenari Lagoon', target: { lagoon: 'kenari-lagoon' } },
      { type: 'dock', label: 'Taxi to the Kenari jetty', x: 4150, z: 2190, r: 55 },
    ],
    decisions: [
      {
        when: 'fuel<0.21',
        title: 'BINGO FUEL',
        prompt: 'Fuel for one more pass. The lagoon is right below you.',
        options: [
          { label: 'Land in the lagoon now', detail: 'Skip the last crate. Safe.', effect: { skipStage: 'drop', score: 0 } },
          { label: 'Finish the drops', detail: '+400 if you land on fumes', effect: { score: 400, flag: 'pressedOn' } },
        ],
      },
    ],
    radio: {
      start: ['darman', 'Darman on Kenari. The quake took our road bridge. Three drops, orange smoke marks each field.'],
      'stage:1': ['ratna', 'You are clear of Lontar. Watch the ash drifting off the south flank.'],
      'stage:2': ['darman', 'I see you! Open the hatch over the smoke: SPACE to release.'],
      'stage:3': ['darman', 'Thank you, Runner. Put her down in the lagoon, mind the buoys.'],
    },
  },
  {
    id: 'through-the-veil',
    title: 'THROUGH THE VEIL',
    subtitle: 'An ash corridor to Batu Hitam',
    mood: 'ashen',
    eruption: 0.7,
    ashfall: 0.15,
    fuel: 110,
    par: 240,
    start: { x: 2350, y: 380, z: 3000, heading: 10, speed: 54, throttle: 0.7 },
    clouds: [
      { x: 3050, y: 370, z: 1350, r: 520, thick: 0.75 },
      { x: 3300, y: 340, z: -150, r: 560, thick: 0.85 },
      { x: 3650, y: 320, z: -1550, r: 520, thick: 0.75 },
    ],
    stages: [
      { type: 'rings', group: 'veil', label: 'Thread the ash gates', rings: gateChain([2350, 3000], [[2850, 2200, 370], [3050, 1300, 360], [3200, 450, 350], [3300, -400, 340], [3500, -1100, 325]]) },
      { type: 'reach', group: 'over', enabled: false, label: 'Climb over the veil: 2,400 ft', x: 3250, z: 300, r: 700, minAltFt: 2400 },
      { type: 'rings', label: 'Short approach, Batu Hitam 34', rings: [...joinGates([3500, -1100], 'batu', 1100, 240, 500), ...approachGates('batu', [750, 400])] },
      { type: 'land', label: 'Land on the Batu Hitam short strip', target: { runway: 'batu' } },
      { type: 'stop', label: 'Stop before the cliff' },
    ],
    decisions: [
      {
        when: 'time>4',
        title: 'ASH VEIL AHEAD',
        prompt: 'A wall of ash lies across the route to Batu Hitam.',
        options: [
          { label: 'Climb over it', detail: 'Safe, slow, no gate bonus', effect: { disableGroup: 'veil', enableGroup: 'over' } },
          { label: 'Thread the ash gates', detail: '+600, watch engine temp', effect: { score: 600 } },
        ],
      },
      {
        when: 'egt>800',
        during: 'veil',
        title: 'ENGINE OVERHEATING',
        prompt: 'EGT climbing past 800°C inside the ash. It will seize at 950.',
        options: [
          { label: 'Climb out now', detail: 'Engine survives, gates lost', effect: { disableGroup: 'veil', enableGroup: 'over' } },
          { label: 'Hold course', detail: '+400, engine takes damage', effect: { score: 400, flag: 'heldCourse' } },
        ],
      },
    ],
    radio: {
      start: ['ayu', 'The veil is thick today. Every second in it cooks your engine. Get out before the needle hits red.'],
      'stage:2': ['joko', 'Joko at Batu Post. The strip is five hundred metres and then a cliff. Full flaps, slow and low.'],
    },
  },
  {
    id: 'evacuate-seruni',
    title: 'EVACUATION: DESA SERUNI',
    subtitle: 'Bring the village out under falling ash',
    mood: 'ashen',
    eruption: 0.85,
    ashfall: 0.35,
    fuel: 135,
    par: 420,
    start: { x: -5800, y: 2.47, z: 4520, heading: 75, speed: 0, throttle: 0.2 },
    clouds: [
      { x: -1500, y: 420, z: 3300, r: 480, thick: 0.6 },
      { x: 1700, y: 380, z: 2100, r: 520, thick: 0.9 },
      { x: 300, y: 650, z: 1400, r: 600, thick: 1 },
    ],
    stages: [
      { type: 'takeoff', label: 'Take off from Lontar Harbour' },
      { type: 'reach', label: 'Fly to Teluk Seruni', x: -200, z: 3500, r: 650 },
      { type: 'land', label: 'Land in Teluk Seruni', target: { lagoon: 'seruni-bay' } },
      { type: 'dock', label: 'Taxi to the village jetty', x: 700, z: 2400, r: 55 },
      { type: 'board', label: 'Board the villagers', seconds: 8 },
      { type: 'takeoff', label: 'Turn south, take off heavy', lane: { x: 700, z: 3350 } },
      { type: 'land', label: 'Land at Lontar (strip or harbour)', target: { any: ['runway:lontar', 'lagoon:lontar-harbour'] } },
    ],
    decisions: [
      {
        when: 'stage:4',
        title: '8 VILLAGERS WAITING',
        prompt: 'The cabin seats five. Eight people on the jetty.',
        options: [
          { label: 'Take all eight', detail: 'Heavy: long take-off run. +800', effect: { passengers: 8, score: 800 } },
          { label: 'Take five', detail: 'Light and safe. +300', effect: { passengers: 5, score: 300 } },
        ],
      },
    ],
    radio: {
      start: ['joko', 'Joko here. Desa Seruni is cut off by the lava. Get to the jetty in the bay and bring them out.'],
      'stage:2': ['ayu', 'Ash is falling on the bay. Your engine will run hot even on the water.'],
      'stage:4': ['joko', 'They are aboard. Turn her south to open water, then full power. Keep her straight: you are heavy.'],
      'stage:5': ['ratna', 'Lontar has you. Runway or harbour, your choice, Runner.'],
    },
  },
  {
    id: 'dead-stick',
    title: 'DEAD STICK',
    subtitle: 'The engine seizes. Glide or swim.',
    mood: 'ashen',
    eruption: 1,
    ashfall: 0.2,
    fuel: 90,
    par: 200,
    start: { x: 200, y: 1450, z: -2900, heading: 100, speed: 56, throttle: 0.75 },
    egt: 905,
    clouds: [{ x: 500, y: 1450, z: -2950, r: 520, thick: 1.4 }],
    stages: [
      { type: 'escape', label: 'Get out of the ash cloud' },
      { type: 'land', label: 'Glide to a landing, no engine', target: { runway: 'batu' } },
      { type: 'stop', label: 'Come to a stop' },
    ],
    events: [{ when: 'time>3', action: 'seizeEngine' }],
    decisions: [
      {
        when: 'engineOut',
        title: 'ENGINE SEIZED',
        prompt: 'No power. You have height and nothing else.',
        options: [
          { label: 'Glide to Batu Hitam', detail: 'Short strip. +800', effect: { score: 800, landTarget: { runway: 'batu' } } },
          { label: 'Ditch in Sari Lagoon', detail: 'Calm water. +300', effect: { score: 300, landTarget: { lagoon: 'sari-lagoon' } } },
        ],
      },
    ],
    radio: {
      start: ['ayu', 'Runner, you are in the plume! Turn out of it NOW.'],
      'stage:1': ['joko', 'Best glide is seventy knots. Do not stretch it.'],
    },
  },
  {
    id: 'ember-run',
    title: 'EMBER RUN',
    subtitle: 'Dusk gates under the lava glow',
    mood: 'dusk',
    eruption: 0.9,
    ashfall: 0.1,
    fuel: 115,
    par: 300,
    start: { x: -3200, y: 520, z: -1500, heading: 120, speed: 55, throttle: 0.7 },
    clouds: [{ x: 1500, y: 700, z: -1900, r: 450, thick: 0.6 }, { x: 3200, y: 500, z: 600, r: 380, thick: 0.6 }],
    stages: [
      { type: 'rings', label: 'Ember gates around the south-west flank', rings: gateChain([-3200, -1500], [[-2300, -2150, 520], [-1200, -2700, 560], [0, -2900, 600], [1200, -2700, 600], [2250, -2150, 560], [2950, -1150, 520], [3200, 0, 480], [3050, 1150, 420], [2500, 2150, 300]]) },
      { type: 'rings', label: 'Approach gates, Kenari grass strip', rings: [...joinGates([2500, 2150], 'kenari', 1600, 250, 450), ...approachGates('kenari', [1150, 700, 300])] },
      { type: 'land', label: 'Land on the Kenari grass strip', target: { runway: 'kenari' } },
      { type: 'stop', label: 'Stop on the grass' },
    ],
    radio: {
      start: ['ayu', 'Lava is in the north-east channel. Fly the gates and watch the glow, it lights the whole flank.'],
      'stage:1': ['darman', 'Kenari strip lights are on for you. Grass is wet, use the brakes gently.'],
    },
  },
  {
    id: 'last-flight-out',
    title: 'LAST FLIGHT OUT',
    subtitle: 'Gunung Seruni erupts. One more pickup.',
    mood: 'dusk',
    eruption: 1.4,
    ashfall: 0.45,
    fuel: 135,
    par: 420,
    bombs: true,
    start: { x: 4150, y: 2.47, z: 1700, heading: 250, speed: 0, throttle: 0.2 },
    clouds: [
      { x: 2600, y: 420, z: 2000, r: 420, thick: 0.7 },
      { x: -600, y: 500, z: 2000, r: 520, thick: 0.9 },
      { x: -2200, y: 300, z: 3600, r: 380, thick: 0.6 },
    ],
    stages: [
      { type: 'takeoff', label: 'Take off from Kenari Lagoon' },
      { type: 'land', label: 'Land in Teluk Seruni', target: { lagoon: 'seruni-bay' } },
      { type: 'dock', label: 'Taxi to the jetty', x: 700, z: 2400, r: 55 },
      { type: 'board', label: 'Board the last six', seconds: 7, passengers: 6 },
      { type: 'takeoff', label: 'Turn south, take off under the bombs', lane: { x: 700, z: 3350 } },
      { type: 'rings', label: 'Escape gates along the coast', rings: gateChain([700, 3300], [[150, 4150, 80], [-1150, 4250, 140], [-2500, 3950, 180], [-3700, 4400, 160]]) },
      { type: 'rings', label: 'Final approach, Lontar 06', rings: [...joinGates([-3700, 4400], 'lontar', 1500, 150), ...approachGates('lontar', [1100, 550])] },
      { type: 'land', label: 'Land on Lontar Field 06', target: { runway: 'lontar' } },
      { type: 'stop', label: 'Stop. It is over.' },
    ],
    radio: {
      start: ['joko', 'This is it. The dome is collapsing. Six people left at the Seruni jetty. Go!'],
      'stage:4': ['ayu', 'Lava bombs falling around the bay! Keep moving, do not climb into the plume.'],
      'stage:6': ['ratna', 'Lontar has the lights on for you, Runner. Come home.'],
    },
  },
];

export const UPGRADES = [
  { id: 'ashFilter', name: 'Ash Intake Filter', cost: 600, text: 'Engine heats 40% slower in ash' },
  { id: 'longTank', name: 'Long-Range Tank', cost: 500, text: '+35% fuel on every sortie' },
  { id: 'floats', name: 'Reinforced Floats', cost: 450, text: 'Shrugs off hard landings' },
  { id: 'bigEngine', name: '300 hp Engine', cost: 900, text: '+15% thrust, faster climb' },
  { id: 'stol', name: 'STOL Wing Cuffs', cost: 700, text: 'Lower stall speed for short strips' },
  { id: 'cargoHook', name: 'Precision Drop Sight', cost: 350, text: 'Shows where a crate will land' },
];

/** Everything the campaign holds, counted for the content bar. */
export function contentCounts() {
  let stages = 0;
  let rings = 0;
  let decisions = 0;
  let radio = 0;
  let landings = 0;
  for (const s of SORTIES) {
    stages += s.stages.length;
    decisions += s.decisions?.length ?? 0;
    radio += Object.keys(s.radio ?? {}).length;
    for (const st of s.stages) {
      if (st.rings) rings += st.rings.length;
      if (st.type === 'land') landings++;
    }
  }
  return { sorties: SORTIES.length, stages, rings, decisions, radio, landings, upgrades: UPGRADES.length, islands: 5, characters: Object.keys(CHARACTERS).length };
}

export { headingVector };
