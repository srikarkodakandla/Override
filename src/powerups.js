import * as THREE from 'three';

// Renamed power-ups (copyright-safe originals).
export const POWER = {
  SURGE: { icon: '»',  color: 0x17e0ff, label: 'SURGE',  dir: 'self' },
  SEEKER:{ icon: '◉',  color: 0xff4141, label: 'SEEKER', dir: 'front' },
  BOLT:  { icon: '⚡', color: 0x3b9bff, label: 'BOLT',   dir: 'front' },
  PULSE: { icon: '◎',  color: 0x9b5bff, label: 'PULSE',  dir: 'self' },
  TRAP:  { icon: '◆',  color: 0xff8a1e, label: 'TRAP',   dir: 'back' },
  GUARD: { icon: '⬡',  color: 0x2bff9e, label: 'GUARD',  dir: 'self' },
  MEND:  { icon: '✚',  color: 0x59ffd0, label: 'MEND',   dir: 'self' },
};

const WEIGHTED = [
  'SEEKER','SEEKER','BOLT','BOLT','TRAP','TRAP','PULSE',
  'SURGE','SURGE','SURGE','GUARD','MEND',
];
export function randomPower(rng = Math.random) {
  return WEIGHTED[(rng() * WEIGHTED.length) | 0];
}

export class PowerManager {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.projectiles = [];
    this.mines = [];
    this.fx = [];            // generic timed visual effects {update(dt)->alive, dispose()}
    this.pads = [];
    this._buildPads();
  }

  _buildPads() {
    // Blur-style rows of upright glowing power gates spanning the track.
    const N = this.track.sampleCount;
    const stations = 8;
    const lanes = [-9, -4.5, 0, 4.5, 9];
    const cols = [0x2bff9e, 0x17e0ff, 0xff3bd0, 0xffd633, 0x9b5bff];
    for (let k = 0; k < stations; k++) {
      const idx = Math.round((k + 0.5) / stations * N) % N;
      const s = this.track.sampleAt(idx), t = this.track.tangentAt(idx);
      const nx = -t.z, nz = t.x, ang = Math.atan2(t.x, t.z);
      lanes.forEach((lane, li) => {
        const color = cols[li % cols.length];
        const px = s.x + nx * lane, pz = s.z + nz * lane;
        const group = new THREE.Group();
        // upright glowing marker — a distinct shape per lane + floor pad + chevron
        const shapeGeo = [
          () => new THREE.TorusGeometry(1.0, 0.16, 10, 24),
          () => new THREE.OctahedronGeometry(1.05),
          () => new THREE.TetrahedronGeometry(1.2),
          () => new THREE.IcosahedronGeometry(0.98),
          () => new THREE.ConeGeometry(0.95, 1.6, 6),
        ][li % 5];
        const marker = new THREE.Mesh(
          shapeGeo(),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
        );
        marker.position.y = 1.2;
        const core = new THREE.Mesh(
          new THREE.CylinderGeometry(1.5, 1.5, 0.1, 20),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45 })
        );
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.6, 0.1, 8, 24),
          new THREE.MeshBasicMaterial({ color })
        );
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.08;
        const chevMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.9), chevMat);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.9), chevMat);
        c1.position.set(-0.32, 1.2, -0.25); c1.rotation.z = -0.6;
        c2.position.set(0.32, 1.2, -0.25); c2.rotation.z = 0.6;
        group.add(marker, core, ring, c1, c2);
        group.position.set(px, 0.2, pz);
        group.rotation.y = ang;
        this.scene.add(group);
        this.pads.push({ group, core, marker, ring, pos: new THREE.Vector3(px, 1, pz), cooldown: 0, color });
      });
    }
  }

  // ---- generic fx helpers --------------------------------------------
  _add(fx) { this.fx.push(fx); }

  _flash(pos, color, intensity, dur) {
    const light = new THREE.PointLight(color, intensity, 40);
    light.position.copy(pos); light.position.y += 1.5;
    this.scene.add(light);
    const scene = this.scene;
    this._add({ t: 0, update(dt) { this.t += dt; light.intensity = intensity * (1 - this.t / dur); return this.t < dur; }, dispose() { scene.remove(light); } });
  }

  _ring(center, color, max, dur = 0.5) {
    const geo = new THREE.RingGeometry(1, 1.5, 44);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(center); mesh.position.y = 0.4;
    this.scene.add(mesh);
    const scene = this.scene;
    this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / dur; const s = 1 + k * max; mesh.scale.set(s, s, s); mat.opacity = 0.9 * (1 - k); return this.t < dur; }, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); } });
  }

  _sparks(pos, color, n = 16) {
    const arr = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y + 0.8; arr[i * 3 + 2] = pos.z;
      vel.push(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7 + 0.2, Math.random() - 0.5)
        .normalize().multiplyScalar(9 + Math.random() * 11));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.7, transparent: true, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    this.scene.add(pts);
    const scene = this.scene, dur = 0.6;
    this._add({ t: 0, update(dt) {
      this.t += dt;
      for (let i = 0; i < n; i++) { arr[i * 3] += vel[i].x * dt; arr[i * 3 + 1] += (vel[i].y - 16 * this.t) * dt; arr[i * 3 + 2] += vel[i].z * dt; }
      geo.attributes.position.needsUpdate = true; mat.opacity = 1 - this.t / dur; return this.t < dur;
    }, dispose() { scene.remove(pts); geo.dispose(); mat.dispose(); } });
  }

  _puff(pos, color, size = 0.9) {
    const geo = new THREE.SphereGeometry(size, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false });
    const m = new THREE.Mesh(geo, mat); m.position.copy(pos);
    this.scene.add(m);
    const scene = this.scene, dur = 0.34;
    this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / dur; m.scale.setScalar(1 - k * 0.7); mat.opacity = 0.8 * (1 - k); return this.t < dur; }, dispose() { scene.remove(m); geo.dispose(); mat.dispose(); } });
  }

  _explode(pos, color) {
    if (this.audio) this.audio.explode();
    this._flash(pos, color, 8, 0.4);
    this._ring(pos, color, 16, 0.5);
    this._sparks(pos, color, 26);
    // expanding wire shell
    const geo = new THREE.IcosahedronGeometry(1.3, 1);
    const mat = new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
    const shell = new THREE.Mesh(geo, mat); shell.position.copy(pos); shell.position.y += 0.8;
    this.scene.add(shell);
    const scene = this.scene, dur = 0.45;
    this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / dur; shell.scale.setScalar(1 + k * 6); mat.opacity = 0.9 * (1 - k); return this.t < dur; }, dispose() { scene.remove(shell); geo.dispose(); mat.dispose(); } });
  }

  // white motion streak that flashes past for sense of speed
  _speedStreak(pos, heading) {
    const geo = new THREE.BoxGeometry(0.1, 0.1, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(geo, mat); m.position.copy(pos); m.rotation.y = heading;
    this.scene.add(m);
    const scene = this.scene, dur = 0.22;
    this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / dur; m.scale.z = 1 + k * 4; mat.opacity = 0.4 * (1 - k); return this.t < dur; }, dispose() { scene.remove(m); geo.dispose(); mat.dispose(); } });
  }

  // long blue nitro streak trailing behind a boosting car
  _boostTrail(pos, heading) {
    const geo = new THREE.BoxGeometry(0.45, 0.25, 4.5);
    const mat = new THREE.MeshBasicMaterial({ color: 0x59c8ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(geo, mat); m.position.copy(pos); m.rotation.y = heading;
    this.scene.add(m);
    const scene = this.scene, dur = 0.35;
    this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / dur; m.scale.z = 1 + k * 2.2; mat.opacity = 0.7 * (1 - k); return this.t < dur; }, dispose() { scene.remove(m); geo.dispose(); mat.dispose(); } });
  }

  // big fiery wreck when a car is destroyed
  _wreck(pos) {
    if (this.audio) this.audio.explode();
    this._flash(pos, 0xff7a2a, 10, 0.5);
    this._ring(pos, 0xff5a1e, 22, 0.6);
    this._sparks(pos, 0xffb347, 34);
    this._sparks(pos, 0xff3b1e, 20);
    // fireball + rising dark smoke
    const scene = this.scene;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    ball.position.copy(pos); ball.position.y += 1;
    scene.add(ball);
    this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / 0.5; ball.scale.setScalar(1 + k * 3.5); ball.material.opacity = 0.95 * (1 - k); return this.t < 0.5; }, dispose() { scene.remove(ball); ball.geometry.dispose(); ball.material.dispose(); } });
    for (let s = 0; s < 4; s++) {
      const smoke = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x2a2a2e, transparent: true, opacity: 0.55, depthWrite: false }));
      smoke.position.set(pos.x + (Math.random() - 0.5) * 2, 1 + s * 0.4, pos.z + (Math.random() - 0.5) * 2);
      scene.add(smoke);
      const rise = 3 + Math.random() * 2, dur = 1.2 + Math.random() * 0.6;
      this._add({ t: 0, update(dt) { this.t += dt; const k = this.t / dur; smoke.position.y += rise * dt; smoke.scale.setScalar(1 + k * 2.5); smoke.material.opacity = 0.55 * (1 - k); return this.t < dur; }, dispose() { scene.remove(smoke); smoke.geometry.dispose(); smoke.material.dispose(); } });
    }
  }

  // SHOCK — a bright vertical column of energy striking down onto a car (Blur-style)
  _strike(pos, color) {
    this._flash(pos, color, 6, 0.35);
    this._ring(pos, color, 9, 0.45);
    const H = 26;
    const scene = this.scene;
    // layered additive beam (bright white core + coloured outer glow)
    const beams = [];
    const specs = [[0.35, 0xffffff, 0.95], [0.9, color, 0.6], [1.6, color, 0.3]];
    for (const [rad, col, op] of specs) {
      const geo = new THREE.CylinderGeometry(rad, rad * 1.4, H, 10, 1, true);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(geo, mat); m.position.set(pos.x, H / 2, pos.z);
      scene.add(m); beams.push({ m, mat, geo, baseOp: op });
    }
    const dur = 0.35;
    this._add({
      t: 0, flick: 0,
      update(dt) {
        this.t += dt; this.flick += dt;
        const k = this.t / dur;
        const flick = 0.6 + Math.random() * 0.4;
        for (const b of beams) {
          b.mat.opacity = b.baseOp * (1 - k) * flick;
          b.m.scale.x = b.m.scale.z = 0.85 + Math.random() * 0.3;
        }
        return this.t < dur;
      },
      dispose() { for (const b of beams) { scene.remove(b.m); b.geo.dispose(); b.mat.dispose(); } },
    });
    // crackling electric arcs radiating out along the ground
    for (let a = 0; a < 6; a++) {
      const segs = 6, arr = new Float32Array((segs + 1) * 3);
      const dir = Math.random() * Math.PI * 2, len = 3 + Math.random() * 4;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xaad4ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
      const line = new THREE.Line(geo, mat); scene.add(line);
      const jit = () => {
        for (let i = 0; i <= segs; i++) {
          const h = i / segs;
          arr[i * 3] = pos.x + Math.cos(dir) * len * h + (Math.random() - 0.5) * 1.4;
          arr[i * 3 + 1] = 0.4 + Math.random() * 1.6;
          arr[i * 3 + 2] = pos.z + Math.sin(dir) * len * h + (Math.random() - 0.5) * 1.4;
        }
        geo.attributes.position.needsUpdate = true;
      };
      jit();
      this._add({ t: 0, tick: 0, update(dt) { this.t += dt; this.tick += dt; if (this.tick > 0.03) { this.tick = 0; jit(); } mat.opacity = 0.95 * (1 - this.t / 0.32); return this.t < 0.32; }, dispose() { scene.remove(line); geo.dispose(); mat.dispose(); } });
    }
    this._sparks(pos, color, 16);
  }

  _makeReticle(color) {
    const g = new THREE.Group();
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 8, 24), new THREE.MeshBasicMaterial({ color }));
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.1, 8, 20), new THREE.MeshBasicMaterial({ color }));
    r1.rotation.x = Math.PI / 2; r2.rotation.x = Math.PI / 2;
    g.add(r1, r2);
    // corner ticks
    for (const a of [0, 1, 2, 3]) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.9), new THREE.MeshBasicMaterial({ color }));
      const ang = a * Math.PI / 2 + Math.PI / 4;
      tick.position.set(Math.cos(ang) * 2.7, 0, Math.sin(ang) * 2.7);
      g.add(tick);
    }
    g.userData = { r1, r2 };
    return g;
  }

  // ---- firing ---------------------------------------------------------
  _pscore(label, pts, target) { if (this.onScore) this.onScore(label, pts, target); }

  fire(owner, key, vehicles) {
    if (!POWER[key]) return;
    if (owner !== this.player && this.onRival && ['SEEKER', 'BOLT', 'PULSE', 'TRAP'].includes(key)) {
      this.onRival(owner.name, POWER[key].label, owner.glowColor);
    }
    switch (key) {
      case 'SURGE': owner.addBoost(2.2); this._ring(owner.group.position, POWER.SURGE.color, 6, 0.4); this._flash(owner.group.position, POWER.SURGE.color, 3, 0.3); break;
      case 'GUARD': owner.shieldTime = 6; owner.setShieldVisual(true); this._ring(owner.group.position, POWER.GUARD.color, 5, 0.5); break;
      case 'MEND':  owner.heal(45); this._mend(owner); break;
      case 'TRAP':  this._dropMine(owner); break;
      case 'PULSE': this._pulse(owner, vehicles); break;
      case 'SEEKER': this._seeker(owner, vehicles); break;
      case 'BOLT':  this._bolt(owner, vehicles); break;
    }
  }

  _mend(owner) {
    const n = 18;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 1.6;
      arr[i * 3] = owner.group.position.x + Math.cos(a) * r;
      arr[i * 3 + 1] = 0.3;
      arr[i * 3 + 2] = owner.group.position.z + Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({ color: POWER.MEND.color, size: 0.5, transparent: true, depthWrite: false });
    const pts = new THREE.Points(geo, mat); this.scene.add(pts);
    const scene = this.scene, dur = 0.9;
    this._add({ t: 0, update(dt) { this.t += dt; for (let i = 0; i < n; i++) arr[i * 3 + 1] += 4 * dt; geo.attributes.position.needsUpdate = true; mat.opacity = 1 - this.t / dur; return this.t < dur; }, dispose() { scene.remove(pts); geo.dispose(); mat.dispose(); } });
  }

  _dropMine(owner) {
    const back = new THREE.Vector3(-Math.sin(owner.heading), 0, -Math.cos(owner.heading));
    const pos = owner.group.position.clone().addScaledVector(back, 4); pos.y = 0.8;
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), new THREE.MeshBasicMaterial({ color: POWER.TRAP.color }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 8, 20), new THREE.MeshBasicMaterial({ color: POWER.TRAP.color }));
    ring.rotation.x = Math.PI / 2;
    group.add(body, ring); group.position.copy(pos);
    this.scene.add(group);
    this.mines.push({ group, body, ring, pos, owner, arm: 0.6, blink: 0 });
  }

  _pulse(owner, vehicles) {
    this._ring(owner.group.position, POWER.PULSE.color, 26, 0.55);
    this._ring(owner.group.position, 0xffffff, 20, 0.4);
    this._flash(owner.group.position, POWER.PULSE.color, 4, 0.35);
    const R = 22;
    let hits = 0;
    for (const v of vehicles) {
      if (v === owner) continue;
      const d = v.group.position.distanceTo(owner.group.position);
      if (d < R) {
        const away = v.group.position.clone().sub(owner.group.position).setY(0).normalize();
        v.push(away, 28 * (1 - d / R));
        v.applyHit(14, 0.5);
        this._sparks(v.group.position, POWER.PULSE.color, 8);
        hits++;
      }
    }
    if (owner === this.player && hits) this._pscore('PULSE', 8 * hits, '');
    this.projectiles = this.projectiles.filter((p) => {
      if (p.mesh.position.distanceTo(owner.group.position) < R) { this._killProjectile(p); return false; }
      return true;
    });
  }

  _seeker(owner, vehicles) {
    let target = null, bestGap = Infinity;
    for (const v of vehicles) {
      if (v === owner) continue;
      const gap = v.lapProgress - owner.lapProgress;
      if (gap > 0 && gap < bestGap) { bestGap = gap; target = v; }
    }
    const fwd = new THREE.Vector3(Math.sin(owner.heading), 0, Math.cos(owner.heading));
    const pos = owner.group.position.clone().addScaledVector(fwd, 4); pos.y = 1;

    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0),
      new THREE.MeshBasicMaterial({ color: POWER.SEEKER.color }));
    mesh.position.copy(pos);
    const light = new THREE.PointLight(POWER.SEEKER.color, 4, 24);
    mesh.add(light);
    // small glowing halo
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 8, 18),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
    mesh.add(halo);
    this.scene.add(mesh);
    this._flash(pos, POWER.SEEKER.color, 3, 0.25);

    // lock-on reticle that snaps onto the target
    let reticle = null;
    if (target) {
      reticle = this._makeReticle(POWER.SEEKER.color);
      reticle.scale.setScalar(3);
      reticle.position.copy(target.group.position); reticle.position.y = 1.2;
      this.scene.add(reticle);
    }
    this.projectiles.push({ mesh, halo, light, vel: fwd.multiplyScalar(64), owner, target, life: 5, reticle, lock: 0, trail: 0 });
  }

  _bolt(owner, vehicles) {
    const ahead = vehicles
      .filter((v) => v !== owner && v.lapProgress > owner.lapProgress)
      .sort((a, b) => a.lapProgress - b.lapProgress)
      .slice(0, 3);
    for (const v of ahead) { v.applyHit(22, 1.0); this._strike(v.group.position, POWER.BOLT.color); }
    if (!ahead.length) this._strike(owner.group.position, POWER.BOLT.color);
    if (owner === this.player && ahead.length) this._pscore('BOLT', 10 * ahead.length, ahead[0].name);
  }

  _killProjectile(p) {
    this.scene.remove(p.mesh);
    if (p.reticle) this.scene.remove(p.reticle);
  }

  // ---- per-frame ------------------------------------------------------
  update(dt, vehicles, rng) {
    const now = performance.now();

    for (const pad of this.pads) {
      pad.marker.rotation.z += dt * 2.5;
      if (pad.cooldown > 0) { pad.cooldown -= dt; pad.group.visible = pad.cooldown <= 0; continue; }
      pad.marker.position.y = 1.2 + Math.sin(now / 280) * 0.18;
      pad.marker.material.opacity = 0.7 + Math.sin(now / 160) * 0.25;
      for (const v of vehicles) {
        if (v.items.length >= 3) continue;
        if (v.group.position.distanceTo(pad.pos) < 3.4) { v.addItem(randomPower(rng)); pad.cooldown = 6; this._flash(pad.pos, pad.color, 2, 0.25); break; }
      }
    }

    // projectiles (SEEKER) — lock, chase, trail, impact
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt; p.lock += dt;
      p.mesh.rotation.x += dt * 8; p.mesh.rotation.y += dt * 6;
      if (p.halo) { p.halo.rotation.z += dt * 5; p.halo.scale.setScalar(1 + Math.sin(now / 90) * 0.15); }

      if (p.target && p.target.health > 0) {
        const to = p.target.group.position.clone().sub(p.mesh.position).setY(0);
        const desired = to.normalize().multiplyScalar(72);
        p.vel.lerp(desired, Math.min(1, dt * 4.5));   // aggressive homing
      }
      p.mesh.position.addScaledVector(p.vel, dt);

      // trail puffs
      p.trail += dt;
      if (p.trail > 0.03) { p.trail = 0; this._puff(p.mesh.position.clone(), POWER.SEEKER.color, 0.7); }

      // reticle follows target + pulses/acquires
      if (p.reticle) {
        p.reticle.position.copy(p.target.group.position); p.reticle.position.y = 1.2;
        const s = THREE.MathUtils.lerp(3, 1, Math.min(1, p.lock * 3));   // snap-in
        p.reticle.scale.setScalar(s + Math.sin(now / 80) * 0.06);
        p.reticle.userData.r1.rotation.z += dt * 3;
        p.reticle.userData.r2.rotation.z -= dt * 4;
      }

      let hit = false;
      for (const v of vehicles) {
        if (v === p.owner) continue;
        if (v.group.position.distanceTo(p.mesh.position) < 3) { v.applyHit(30, 1.4); this._explode(v.group.position.clone(), POWER.SEEKER.color); if (p.owner === this.player) this._pscore('SEEKER', 15, v.name); hit = true; break; }
      }
      if (hit || p.life <= 0) { if (!hit) this._explode(p.mesh.position.clone(), POWER.SEEKER.color); this._killProjectile(p); this.projectiles.splice(i, 1); }
    }

    // mines — blink then detonate
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (m.arm > 0) m.arm -= dt;
      m.group.rotation.y += dt * 2; m.ring.rotation.z += dt * 3;
      m.blink += dt;
      const on = Math.sin(m.blink * 10) > 0;
      m.body.material.color.setHex(on ? 0xffffff : POWER.TRAP.color);
      let boom = false;
      for (const v of vehicles) {
        if (m.arm > 0 && v === m.owner) continue;
        if (v.group.position.distanceTo(m.pos) < 3) { v.applyHit(26, 1.2); if (m.owner === this.player) this._pscore('TRAP', 10, v.name); boom = true; break; }
      }
      if (boom) { this._explode(m.pos.clone(), POWER.TRAP.color); this.scene.remove(m.group); this.mines.splice(i, 1); }
    }

    // generic fx
    for (let i = this.fx.length - 1; i >= 0; i--) {
      if (!this.fx[i].update(dt)) { this.fx[i].dispose(); this.fx.splice(i, 1); }
    }
  }

  clearTransient() {
    this.projectiles.forEach((p) => this._killProjectile(p));
    this.mines.forEach((m) => this.scene.remove(m.group));
    this.fx.forEach((e) => e.dispose());
    this.projectiles = []; this.mines = []; this.fx = [];
  }
}
