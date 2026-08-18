import * as THREE from 'three';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class AIController {
  constructor(vehicle, track, seed = 0) {
    this.v = vehicle;
    this.track = track;
    this.skill = 0.86 + (seed % 5) * 0.03;         // 0.86 .. 0.98
    this.lane = ((seed * 2654435761) % 1000 / 1000 - 0.5) * 9; // preferred lateral offset
    this.fireTimer = 2 + (seed % 4);
  }

  update(dt, vehicles, power) {
    const v = this.v;
    if (v.finished) { v.setInput({ throttle: 0, brake: 0.4, steer: 0, handbrake: false }); return; }

    const N = this.track.sampleCount;
    const speed = Math.abs(v.speedForward);

    // lookahead grows with speed
    const look = Math.round(6 + speed * 0.9);
    const targIdx = (v.lastIndex + look) % N;
    const s = this.track.sampleAt(targIdx);
    const t = this.track.tangentAt(targIdx);
    const nx = -t.z, nz = t.x;
    const tx = s.x + nx * this.lane;
    const tz = s.z + nz * this.lane;

    const desired = Math.atan2(tx - v.group.position.x, tz - v.group.position.z);
    const err = angleDiff(desired, v.heading);

    // curvature ahead — compare tangents to slow for corners
    const t2 = this.track.tangentAt((v.lastIndex + Math.round(look * 1.8)) % N);
    const curve = Math.abs(angleDiff(Math.atan2(t.x, t.z), Math.atan2(t2.x, t2.z)));

    const steer = Math.max(-1, Math.min(1, err * 2.2));

    // throttle: back off in sharp corners; hard brake if very sharp & fast
    let throttle = this.skill;
    let brake = 0;
    let handbrake = false;
    const sharp = curve + Math.abs(err) * 0.5;
    if (sharp > 0.9 && speed > 30) { throttle = 0.2; brake = 0.5; handbrake = Math.abs(err) > 0.5; }
    else if (sharp > 0.5) { throttle = 0.55 * this.skill; }

    v.setInput({ throttle, brake, steer, handbrake });

    // ---- use items ----
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && v.items.length) {
      this.fireTimer = 2.5 + Math.random() * 3;
      const key = v.items[0];
      const someoneAhead = vehicles.some((o) => o !== v && o.lapProgress > v.lapProgress);
      const useIt =
        (key === 'MEND' && v.health < 55) ||
        (key === 'GUARD' && Math.random() < 0.5) ||
        (key === 'SURGE' && sharp < 0.4) ||
        ((key === 'SEEKER' || key === 'BOLT') && someoneAhead) ||
        (key === 'TRAP') ||
        (key === 'PULSE' && vehicles.some((o) => o !== v && o.group.position.distanceTo(v.group.position) < 20));
      if (useIt) power.fire(v, v.useItem(), vehicles);
      else this.fireTimer = 1; // re-check soon
    }
  }
}
