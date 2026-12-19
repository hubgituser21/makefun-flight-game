// Screenshot presets (?shot=name): each one sets up a real moment of a sortie (the sortie, its stage,
// the aircraft's pose, its systems, the radio call and any open decision), then the game renders it
// with its own code. Used to take the entry's screenshots; also a quick way to practise a moment.
import { runwayById, runwayPoint } from './world-map.js';

const GLIDE = Math.tan((3.5 * Math.PI) / 180);

function onApproach(id, distance, extraHeight = 0) {
  const rw = runwayById(id);
  const p = runwayPoint(rw, -rw.length / 2 - distance);
  return { x: p.x, z: p.z, y: rw.elev + 2.5 + distance * GLIDE + extraHeight, heading: rw.heading };
}

export const SHOTS = {
  cover: {
    sortie: 0,
    stage: 1,
    time: 186,
    score: 1340,
    passRings: 5,
    pose: { ...onApproach('lontar', 300, 7), pitch: -2, roll: -2, speed: 33, throttle: 0.35, flaps: 2 },
    systems: { fuel: 66, egt: 598, health: { engine: 91, wingL: 100, wingR: 84, floats: 93, tail: 100 } },
    radio: ['ratna', 'Gates done, Runner. Line up on 06 and fly the approach gates: two white, two red on the PAPI.'],
    camera: { back: 0, t: 40 },
  },
  ash: {
    sortie: 2,
    stage: 0,
    time: 9,
    score: 0,
    pose: { x: 2707, y: 372, z: 2429, heading: 32, pitch: 2, roll: 3, speed: 52, throttle: 0.8, flaps: 0 },
    systems: { fuel: 96, egt: 662, health: { engine: 100, wingL: 100, wingR: 100, floats: 100, tail: 100 } },
    radio: ['ayu', 'The veil is thick today. Every second in it cooks your engine. Get out before the needle hits red.'],
    decision: 0,
    decisionTime: 10,
  },
  evacuation: {
    sortie: 3,
    stage: 4,
    time: 214,
    score: 1520,
    pose: { x: 717, y: 2.47, z: 2376, heading: 352, pitch: 3, roll: 0, speed: 0, throttle: 0.15, flaps: 2 },
    systems: { fuel: 74, egt: 702, health: { engine: 86, wingL: 100, wingR: 100, floats: 78, tail: 100 } },
    radio: ['joko', 'Eight on the jetty and the ash is still falling. Your call, Runner, but make it fast.'],
    decision: 0,
    decisionTime: 14,
    boardTimer: 5,
    camera: { view: 1 },
  },
  ember: {
    sortie: 5,
    stage: 0,
    passRings: 4,
    time: 131,
    score: 1260,
    pose: { x: 2900, y: 700, z: -2900, heading: 222, pitch: -2, roll: -5, speed: 55, throttle: 0.7, flaps: 0 },
    systems: { fuel: 78, egt: 704, health: { engine: 94, wingL: 100, wingR: 88, floats: 100, tail: 100 } },
    radio: ['ayu', 'Lava is in the north-east channel. Fly the gates and watch the glow, it lights the whole flank.'],
  },
  campaign: {
    screen: 'campaign',
    sortie: 4,
    progress: {
      unlocked: 5,
      medals: { 'first-light': 'gold', 'kenari-drop': 'silver', 'through-the-veil': 'gold', 'evacuate-seruni': 'bronze' },
      best: {},
      credits: 1850,
      upgrades: { ashFilter: true, floats: true },
    },
    orbit: { x: 0, y: 900, z: 0, radius: 5200, height: 1100, t: 21 },
  },
};
