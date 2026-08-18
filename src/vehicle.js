import * as THREE from 'three';
import { ROAD_HALF } from './track.js';

// ---- base handling (scaled per-car by stats multipliers) ----
const MAX_SPEED = 78;       // ~280 km/h base top
const ACCEL = 66;
const BRAKE = 90;
const REVERSE_MAX = 20;
const TURN = 2.85;          // rad/s at full lock
const GRIP = 9.0;
const DRIFT_GRIP = 1.3;

const DEFAULT_SHAPE = {
  length: 4.3, width: 2.0, low: 0.5, cabinLen: 2.0, cabinW: 1.62, cabinH: 0.56,
  cabinZ: -0.15, roofLen: 1.6, wedge: 0.14, wing: 1.0, wheelR: 0.56, muscle: false, tall: false,
};

export class Vehicle {
  constructor(scene, opts) {
    this.scene = scene;
    this.name = opts.name;
    this.isPlayer = !!opts.isPlayer;
    this.bodyColor = opts.color;
    this.glowColor = opts.glow;
    this.emblem = opts.emblem || 'chevron';
    this.shape = Object.assign({}, DEFAULT_SHAPE, opts.shape || {});

    const st = Object.assign({ speed: 1, accel: 1, grip: 1, turn: 1 }, opts.stats || {});
    this.maxSpeed = MAX_SPEED * st.speed;
    this.accelRate = ACCEL * st.accel;
    this.gripRate = GRIP * st.grip;
    this.turnRate = TURN * st.turn;

    this.heading = 0;
    this.velocity = new THREE.Vector3();
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: false };

    this.maxHealth = 100;
    this.health = 100;
    this.boostTime = 0; this.shieldTime = 0; this.stunTime = 0;
    this.spinRate = 0; this.flash = 0; this.roll = 0; this.pitch = 0; this.hitPulse = 0;

    this.items = [];
    this.lap = 0; this.u = 0; this.lastIndex = 0; this.lapProgress = 0;
    this.finished = false; this.finishTime = 0; this.rank = 1;

    this._build();
  }

  _emblemMesh() {
    const m = new THREE.MeshBasicMaterial({ color: this.glowColor });
    switch (this.emblem) {
      case 'bolt': { const g = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.02), m); g.rotation.z = 0.5; return g; }
      case 'ring': { const g = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 8, 16), m); return g; }
      case 'wing': { const g = new THREE.Group(); const a = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.02), m); const b = a.clone(); a.rotation.z = 0.4; b.rotation.z = -0.4; a.position.x = -0.09; b.position.x = 0.09; g.add(a, b); return g; }
      case 'triangle': { const g = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.02, 3), m); g.rotation.x = Math.PI / 2; return g; }
      default: { const g = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.02, 3), m); g.rotation.x = Math.PI / 2; return g; }
    }
  }

  _build() {
    const S = this.shape;
    const hz = S.length / 2, hw = S.width / 2;
    const grp = new THREE.Group();
    const chassis = new THREE.Group();
    grp.add(chassis);
    this.chassis = chassis;

    // glossy automotive clearcoat paint (reflects the environment)
    const paint = new THREE.MeshPhysicalMaterial({
      color: this.bodyColor, metalness: 0.55, roughness: 0.32,
      clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3,
    });
    const trim = new THREE.MeshStandardMaterial({ color: 0x0c0f15, metalness: 0.7, roughness: 0.35, envMapIntensity: 1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a141e, metalness: 0.2, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ec, metalness: 1, roughness: 0.12, envMapIntensity: 1.4 });

    const bodyY = S.low + 0.32;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(S.width * 1.02, 0.42, S.length * 1.04), paint);
    lower.position.y = S.low; lower.castShadow = true;
    const main = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.98, 0.46, S.length * 0.92), paint);
    main.position.y = bodyY; main.castShadow = true;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.9, S.muscle ? 0.28 : 0.16, S.length * 0.36), paint);
    hood.position.set(0, bodyY + 0.16, hz * 0.62); hood.rotation.x = -S.wedge;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.92, 0.16, S.length * 0.34), paint);
    deck.position.set(0, bodyY + 0.18, -hz * 0.66); deck.rotation.x = S.wedge + 0.02;

    const cabinY = bodyY + 0.28 + S.cabinH / 2;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(S.cabinW, S.cabinH, S.cabinLen), paint);
    cabin.position.set(0, cabinY, S.cabinZ);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(S.cabinW * 0.88, 0.06, S.roofLen), paint);
    roof.position.set(0, cabinY + S.cabinH / 2, S.cabinZ - 0.05);
    const winF = new THREE.Mesh(new THREE.BoxGeometry(S.cabinW * 0.92, S.cabinH * 0.85, 0.1), glass);
    winF.position.set(0, cabinY, S.cabinZ + S.cabinLen / 2); winF.rotation.x = 0.5;
    const winR = new THREE.Mesh(new THREE.BoxGeometry(S.cabinW * 0.92, S.cabinH * 0.8, 0.1), glass);
    winR.position.set(0, cabinY + 0.02, S.cabinZ - S.cabinLen / 2); winR.rotation.x = -0.55;
    const winL = new THREE.Mesh(new THREE.BoxGeometry(0.08, S.cabinH * 0.7, S.cabinLen * 0.85), glass);
    winL.position.set(S.cabinW / 2, cabinY, S.cabinZ);
    const winRt = winL.clone(); winRt.position.x = -S.cabinW / 2;

    chassis.add(lower, main, hood, deck, cabin, roof, winF, winR, winL, winRt);

    // grille + emblem
    const grille = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.55, 0.5, 0.1), trim);
    grille.position.set(0, bodyY + 0.02, hz + 0.02);
    const emblemPlate = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), chrome);
    emblemPlate.position.set(0, bodyY + 0.08, hz + 0.06);
    const emblem = this._emblemMesh();
    emblem.position.set(0, bodyY + 0.08, hz + 0.08);
    chassis.add(grille, emblemPlate, emblem);

    // LED headlight bars
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xdff0ff });
    for (const x of [hw * 0.66, -hw * 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.06), hlMat);
      hl.position.set(x, bodyY + 0.04, hz + 0.02); chassis.add(hl);
    }
    this.tail = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.9, 0.1, 0.06),
      new THREE.MeshBasicMaterial({ color: this.glowColor }));
    this.tail.position.set(0, bodyY + 0.16, -hz - 0.02); chassis.add(this.tail);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(S.width * 1.05, 0.08, 0.5), trim);
    splitter.position.set(0, S.low - 0.18, hz - 0.05);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(S.width, 0.24, 0.5), trim);
    diffuser.position.set(0, S.low - 0.16, -hz + 0.05);
    chassis.add(splitter, diffuser);

    // rear wing (sized by shape.wing; 0 hides)
    if (S.wing > 0.01) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.95, 0.08, 0.5 * S.wing), paint);
      wing.position.set(0, bodyY + 0.4 * S.wing + 0.2, -hz + 0.1);
      const wp1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28 * S.wing + 0.1, 0.12), trim);
      wp1.position.set(hw * 0.7, bodyY + 0.2, -hz + 0.1);
      const wp2 = wp1.clone(); wp2.position.x = -hw * 0.7;
      chassis.add(wing, wp1, wp2);
    }

    // wheels: tyre + reflective multi-spoke rim
    const tireGeo = new THREE.CylinderGeometry(S.wheelR, S.wheelR, 0.44, 24);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.85, envMapIntensity: 0.4 });
    const rimGeo = new THREE.CylinderGeometry(S.wheelR * 0.62, S.wheelR * 0.62, 0.46, 20);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8ced8, metalness: 1, roughness: 0.18, envMapIntensity: 1.5 });
    const spokeGeo = new THREE.BoxGeometry(S.wheelR * 1.1, 0.1, 0.12);
    const hubGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.5, 10);
    const fenderMat = new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.6, envMapIntensity: 0.8 });
    this.wheels = [];
    const wx = hw, wf = hz * 0.66, wr = -hz * 0.7;
    for (const [x, z] of [[wx, wf], [-wx, wf], [wx, wr], [-wx, wr]]) {
      const w = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat); tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(rimGeo, rimMat); rim.rotation.z = Math.PI / 2;
      const hub = new THREE.Mesh(hubGeo, rimMat); hub.rotation.z = Math.PI / 2;
      w.add(tire, rim, hub);
      for (let sp = 0; sp < 5; sp++) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.x = Math.PI / 2; spoke.rotation.z = (sp / 5) * Math.PI;
        w.add(spoke);
      }
      w.position.set(x, S.wheelR, z);
      chassis.add(w); this.wheels.push(w);
      // fender flare arch over the wheel
      const fender = new THREE.Mesh(new THREE.TorusGeometry(S.wheelR + 0.14, 0.16, 8, 16, Math.PI), fenderMat);
      fender.position.set(x, S.wheelR + 0.05, z);
      fender.rotation.y = Math.PI / 2;
      chassis.add(fender);
    }

    // underglow
    this.glowLight = new THREE.PointLight(this.glowColor, 2.6, 13);
    this.glowLight.position.set(0, 0.2, 0); chassis.add(this.glowLight);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(S.width * 0.95, 0.04, S.length * 0.92),
      new THREE.MeshBasicMaterial({ color: this.glowColor }));
    strip.position.y = 0.22; chassis.add(strip);

    // twin nitro flames
    this.flames = new THREE.Group();
    const fMat = () => new THREE.MeshBasicMaterial({ color: 0x8fe4ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const cMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    this._flameParts = [];
    for (const ex of [hw * 0.5, -hw * 0.5]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.4, 3.2, 12), fMat());
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.0, 10), cMat());
      outer.rotation.x = Math.PI / 2; inner.rotation.x = Math.PI / 2;
      outer.position.set(ex, bodyY, -hz - 0.3); inner.position.set(ex, bodyY, -hz);
      this.flames.add(outer, inner); this._flameParts.push(outer, inner);
    }
    this.flameLight = new THREE.PointLight(0x59d0ff, 0, 16);
    this.flameLight.position.set(0, bodyY, -hz - 0.4); this.flames.add(this.flameLight);
    this.flames.visible = false; chassis.add(this.flames);

    // glassy shield bubble (inner glow + wire rim)
    const R = Math.max(S.length, S.width) * 0.82;
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(R, 22, 16),
      new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    const rim = new THREE.Mesh(new THREE.SphereGeometry(R * 1.03, 22, 16),
      new THREE.MeshBasicMaterial({ color: 0x2bd0ff, wireframe: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.shield.add(rim);
    this.shield.visible = false; grp.add(this.shield);

    this.group = grp;
    this.scene.add(grp);
  }

  reset(pos, heading, index) {
    this.group.position.copy(pos);
    this.heading = heading;
    this.velocity.set(0, 0, 0);
    this.health = this.maxHealth;
    this.boostTime = this.shieldTime = this.stunTime = this.spinRate = this.flash = 0;
    this.roll = this.pitch = 0;
    this.items = [];
    this.lap = 0; this.u = 0; this.lastIndex = index;
    this.lapProgress = 0;
    this.finished = false; this.finishTime = 0;
    this.shield.visible = false; this.flames.visible = false;
    this.group.rotation.set(0, heading, 0);
    this.chassis.rotation.set(0, 0, 0);
    this.group.visible = true;
  }

  setInput(i) { this.input = i; }

  // ---- remote (network-driven) car ----
  setNetTarget(s) { this.netTarget = s; }
  netUpdate(dt, track, totalLaps) {
    const s = this.netTarget; if (!s) return;
    const k = Math.min(1, dt * 10);
    this.group.position.x += (s.x - this.group.position.x) * k;
    this.group.position.z += (s.z - this.group.position.z) * k;
    this.group.position.y = 0;
    let dh = s.h - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    this.heading += dh * k;
    this.group.rotation.y = this.heading;
    const spin = (s.vF || 0) * dt / this.shape.wheelR;
    for (let i = 0; i < this.wheels.length; i++) this.wheels[i].rotation.x += spin;
    if (s.boost) { this.flames.visible = true; this.flameLight.intensity = 5; } else { this.flames.visible = false; this.flameLight.intensity = 0; }
    const prog = track.getProgress(this.group.position.x, this.group.position.z, this.lastIndex);
    const prevU = this.u; this.u = prog.u; this.lastIndex = prog.index;
    if (!this.finished) {
      if (prevU > 0.8 && this.u < 0.2) { this.lap += 1; if (this.lap >= totalLaps) this.finished = true; }
      else if (prevU < 0.2 && this.u > 0.8) this.lap = Math.max(0, this.lap - 1);
    }
    this.lapProgress = this.lap + this.u;
  }
  addBoost(t) { this.boostTime = Math.max(this.boostTime, t); }
  heal(n) { this.health = Math.min(this.maxHealth, this.health + n); }
  setShieldVisual(on) { this.shield.visible = on; }
  push(dir, force) { this.velocity.addScaledVector(dir, force); }

  applyHit(dmg, spin) {
    if (this.shieldTime > 0) { this.shieldTime = 0; this.shield.visible = false; return; }
    this.hitPulse++;
    this.health -= dmg;
    this.stunTime = Math.max(this.stunTime, 0.6);
    this.spinRate = (Math.random() > 0.5 ? 1 : -1) * spin * 3.2;
    this.velocity.multiplyScalar(0.55);
    this.flash = 0.35;
    if (this.health <= 0) { this.health = 0; this.stunTime = 1.6; this.spinRate *= 1.4; this.justWrecked = true; }
  }

  addItem(key) { if (this.items.length < 3) this.items.push(key); }
  useItem() { return this.items.length ? this.items.shift() : null; }

  get speedForward() {
    return this.velocity.dot(new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)));
  }
  get speedKmh() { return Math.max(0, Math.round(Math.abs(this.speedForward) * 3.6)); }

  update(dt, track, totalLaps) {
    if (this.health <= 0 && this.stunTime <= 0) this.health = 40;
    const controllable = this.stunTime <= 0 && !this.finished;

    const fwd = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    let vF = this.velocity.dot(fwd);
    let vR = this.velocity.dot(right);

    let steerNow = 0;
    if (controllable) {
      const boosting = this.boostTime > 0;
      const accel = this.accelRate * (boosting ? 1.75 : 1);
      if (this.input.throttle > 0) vF += accel * this.input.throttle * dt;
      if (this.input.brake > 0) {
        if (vF > 0.5) vF -= BRAKE * this.input.brake * dt;
        else vF -= this.accelRate * 0.6 * this.input.brake * dt;
      }
      const spd = Math.abs(vF);
      const speedFactor = Math.min(1, spd / 8) * (1 - Math.min(0.45, spd / this.maxSpeed * 0.55));
      const dir = vF >= 0 ? 1 : -1;
      const drift = this.input.handbrake ? 1.6 : 1;
      steerNow = this.input.steer;
      this.heading += steerNow * this.turnRate * speedFactor * dir * drift * dt;
      const grip = this.input.handbrake ? DRIFT_GRIP : this.gripRate;
      vR *= Math.exp(-grip * dt);
    } else if (this.finished) {
      vF *= Math.exp(-1.5 * dt); vR *= Math.exp(-3 * dt);
    }

    if (this.stunTime > 0) {
      this.stunTime -= dt;
      this.heading += this.spinRate * dt;
      this.spinRate *= Math.exp(-2 * dt);
      vF *= Math.exp(-1.2 * dt); vR *= Math.exp(-4 * dt);
    }

    const cap = this.maxSpeed * (this.boostTime > 0 ? 1.4 : 1);
    vF -= vF * 0.32 * dt;
    if (this.input.throttle === 0 && this.input.brake === 0 && controllable) vF *= Math.exp(-0.6 * dt);
    if (vF > cap) vF = cap;
    if (vF < -REVERSE_MAX) vF = -REVERSE_MAX;

    this.velocity.copy(fwd).multiplyScalar(vF).addScaledVector(right, vR);
    this.group.position.addScaledVector(this.velocity, dt);
    this.group.position.y = 0;

    const prog = track.getProgress(this.group.position.x, this.group.position.z, this.lastIndex);
    if (prog.offset > ROAD_HALF + 2) this.velocity.multiplyScalar(Math.exp(-1.8 * dt));

    this.group.rotation.y = this.heading;
    const targetRoll = THREE.MathUtils.clamp(-vR * 0.02 - steerNow * 0.05, -0.22, 0.22);
    const accelInput = (this.input.throttle - this.input.brake);
    const targetPitch = THREE.MathUtils.clamp(-accelInput * 0.03, -0.05, 0.05);
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 8);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 6);
    this.chassis.rotation.z = this.roll;
    this.chassis.rotation.x = this.pitch;

    const spinAmt = vF * dt / this.shape.wheelR;
    for (let i = 0; i < this.wheels.length; i++) this.wheels[i].rotation.x += spinAmt;
    this.wheels[0].rotation.y = steerNow * 0.4;
    this.wheels[1].rotation.y = steerNow * 0.4;

    const prevU = this.u;
    this.u = prog.u; this.lastIndex = prog.index;
    if (!this.finished) {
      if (prevU > 0.8 && this.u < 0.2) { this.lap += 1; if (this.lap >= totalLaps) this.finished = true; }
      else if (prevU < 0.2 && this.u > 0.8) this.lap = Math.max(0, this.lap - 1);
    }
    this.lapProgress = this.lap + this.u;

    if (this.boostTime > 0) {
      this.boostTime -= dt;
      this.flames.visible = true;
      for (let i = 0; i < this._flameParts.length; i++) {
        const p = this._flameParts[i];
        p.scale.set(0.8 + Math.random() * 0.5, 0.7 + Math.random() * 0.8, 0.8 + Math.random() * 0.5);
        p.material.opacity = 0.7 + Math.random() * 0.3;
      }
      this.flameLight.intensity = 4 + Math.random() * 3;
    } else { this.flames.visible = false; this.flameLight.intensity = 0; }

    if (this.shieldTime > 0) {
      this.shieldTime -= dt;
      this.shield.rotation.y += dt * 2;
      this.shield.material.opacity = 0.11 + Math.sin(performance.now() / 120) * 0.06;
      if (this.shieldTime <= 0) this.shield.visible = false;
    }

    if (this.flash > 0) {
      this.flash -= dt;
      this.tail.material.color.setHex(Math.floor(this.flash * 20) % 2 === 0 ? 0xffffff : this.glowColor);
    } else this.tail.material.color.setHex(this.glowColor);

    this.glowLight.intensity = this.boostTime > 0 ? 4.8 : 2.6;
  }
}
