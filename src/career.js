// Career ladder — original events, boss rivals, and "Demands" objectives.
// Fans unlock later events; objectives award fans and persist in localStorage.

export const CAREER_EVENTS = [
  {
    id: 'e1', name: 'FIRST LIGHT', boss: 'VOLK', laps: 2, unlock: 0,
    objectives: [
      { id: 'o1', desc: 'Finish 3rd or better', type: 'finish', target: 3, reward: 300 },
      { id: 'o2', desc: 'Land 2 offensive power-ups', type: 'land', target: 2, reward: 200 },
      { id: 'o3', desc: 'Grab 3 power-ups', type: 'pickups', target: 3, reward: 150 },
    ],
  },
  {
    id: 'e2', name: 'CROSSTOWN', boss: 'RAZR', laps: 3, unlock: 600,
    objectives: [
      { id: 'o1', desc: 'Finish 2nd or better', type: 'finish', target: 2, reward: 400 },
      { id: 'o2', desc: 'Earn 600 fans this race', type: 'fans', target: 600, reward: 250 },
      { id: 'o3', desc: 'Beat your rival RAZR', type: 'rival', target: 1, reward: 300 },
    ],
  },
  {
    id: 'e3', name: 'NIGHT MARKET', boss: 'NYX', laps: 3, unlock: 1400,
    objectives: [
      { id: 'o1', desc: 'Win the race', type: 'finish', target: 1, reward: 500 },
      { id: 'o2', desc: 'Land 4 offensive power-ups', type: 'land', target: 4, reward: 300 },
      { id: 'o3', desc: 'Finish without being wrecked', type: 'clean', target: 1, reward: 400 },
    ],
  },
  {
    id: 'e4', name: 'DOCKSIDE', boss: 'TORQUE', laps: 3, unlock: 2400,
    objectives: [
      { id: 'o1', desc: 'Finish 2nd or better', type: 'finish', target: 2, reward: 400 },
      { id: 'o2', desc: 'Beat your rival TORQUE', type: 'rival', target: 1, reward: 400 },
      { id: 'o3', desc: 'Grab 5 power-ups', type: 'pickups', target: 5, reward: 250 },
    ],
  },
  {
    id: 'e5', name: 'HIGH RISES', boss: 'BLAZE', laps: 4, unlock: 3600,
    objectives: [
      { id: 'o1', desc: 'Win the race', type: 'finish', target: 1, reward: 600 },
      { id: 'o2', desc: 'Land 6 offensive power-ups', type: 'land', target: 6, reward: 400 },
      { id: 'o3', desc: 'Earn 900 fans this race', type: 'fans', target: 900, reward: 300 },
    ],
  },
  {
    id: 'e6', name: 'THE VERGE', boss: 'ONYX', laps: 4, unlock: 5000,
    objectives: [
      { id: 'o1', desc: 'Win the race', type: 'finish', target: 1, reward: 700 },
      { id: 'o2', desc: 'Beat your rival ONYX', type: 'rival', target: 1, reward: 500 },
      { id: 'o3', desc: 'Finish without being wrecked', type: 'clean', target: 1, reward: 500 },
    ],
  },
  {
    id: 'e7', name: 'APEX RUN', boss: 'APEX', laps: 4, unlock: 7000,
    objectives: [
      { id: 'o1', desc: 'Win the final', type: 'finish', target: 1, reward: 1000 },
      { id: 'o2', desc: 'Land 8 offensive power-ups', type: 'land', target: 8, reward: 500 },
      { id: 'o3', desc: 'Beat your rival APEX', type: 'rival', target: 1, reward: 600 },
    ],
  },
];

const KEY = 'overdrive_career_v1';

export class CareerState {
  constructor() { this.load(); }

  load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY)) || {};
      this.totalFans = d.totalFans || 0;
      this.done = new Set(d.done || []);
    } catch (e) { this.totalFans = 0; this.done = new Set(); }
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify({ totalFans: this.totalFans, done: [...this.done] })); } catch (e) {}
  }

  isUnlocked(ev) { return this.totalFans >= ev.unlock; }
  objDone(evId, objId) { return this.done.has(evId + ':' + objId); }
  eventComplete(ev) { return ev.objectives.every((o) => this.objDone(ev.id, o.id)); }

  // returns reward if newly completed, else 0
  award(evId, objId, reward) {
    const k = evId + ':' + objId;
    if (this.done.has(k)) return 0;
    this.done.add(k); this.totalFans += reward; this.save();
    return reward;
  }

  addFans(n) { this.totalFans += n; this.save(); }
}

// evaluate an event's objectives against the race stats
export function evalObjective(obj, stats) {
  switch (obj.type) {
    case 'finish': return stats.position <= obj.target;
    case 'land': return stats.landed >= obj.target;
    case 'fans': return stats.fans >= obj.target;
    case 'pickups': return stats.pickups >= obj.target;
    case 'clean': return !stats.gotWrecked;
    case 'rival': return stats.beatRival;
    default: return false;
  }
}

// current progress value for the progress bar
export function objProgress(obj, stats) {
  switch (obj.type) {
    case 'finish': return stats.position && stats.position <= obj.target ? 1 : 0;
    case 'land': return Math.min(1, stats.landed / obj.target);
    case 'fans': return Math.min(1, stats.fans / obj.target);
    case 'pickups': return Math.min(1, stats.pickups / obj.target);
    case 'clean': return stats.gotWrecked ? 0 : 1;
    case 'rival': return stats.beatRival ? 1 : 0;
    default: return 0;
  }
}
