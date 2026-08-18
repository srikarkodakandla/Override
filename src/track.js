import * as THREE from 'three';

// Circuit control points (X,Z) — a long closed neon city GP loop.
// (Blur-length: a lap runs ~60-80s.)
const CONTROL = [
  [0, -330], [210, -300], [360, -174], [324, 6], [426, 186],
  [264, 306], [60, 288], [-126, 336], [-312, 246], [-366, 60],
  [-270, -120], [-336, -288], [-150, -366],
];

export const ROAD_HALF = 15;      // half road width (wide Blur-style avenue)
const SAMPLES = 820;              // curve samples for progress/geometry

export class Track {
  constructor(scene) {
    this.scene = scene;

    const pts = CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);

    // Precompute samples (position + tangent) for progress + AI.
    this.samples = [];
    this.tangents = [];
    for (let i = 0; i < SAMPLES; i++) {
      const u = i / SAMPLES;
      this.samples.push(this.curve.getPointAt(u));
      this.tangents.push(this.curve.getTangentAt(u).normalize());
    }

    this._buildGround();
    this._buildRoad();
    this._buildStartLine();
    this._buildCity();
    this._buildProps();
    this._buildChevrons();
    this._buildCrowds();
    this._buildTrees();
  }

  // Glowing direction chevrons painted along the racing line (Blur-style).
  _buildChevrons() {
    const N = this.samples.length;
    const step = Math.max(8, Math.round(14 / this._avgStep()));
    const barGeo = new THREE.BoxGeometry(0.34, 0.05, 2.0);
    this.chevrons = [];
    for (let i = 0; i < N; i += step) {
      const s = this.samples[i], t = this.tangents[i];
      const ang = Math.atan2(t.x, t.z);
      const mat = new THREE.MeshBasicMaterial({ color: 0xbfeeff, transparent: true, opacity: 0.85 });
      const g = new THREE.Group();
      const b1 = new THREE.Mesh(barGeo, mat); b1.rotation.y = 0.62; b1.position.set(-0.7, 0, -0.55);
      const b2 = new THREE.Mesh(barGeo, mat); b2.rotation.y = -0.62; b2.position.set(0.7, 0, -0.55);
      g.add(b1, b2);
      g.position.set(s.x, 0.12, s.z);
      g.rotation.y = ang;
      g.userData.mat = mat;
      this.scene.add(g);
      this.chevrons.push(g);
    }
  }

  // flowing pulse travelling forward along the chevrons
  animateChevrons(time) {
    const n = this.chevrons.length;
    for (let i = 0; i < n; i++) {
      const k = ((time * 1.6 + i * 0.5) % 5) / 5;   // travelling wave
      const op = 0.3 + 0.7 * Math.pow(Math.max(0, 1 - Math.abs(k - 0.5) * 2.2), 2);
      this.chevrons[i].userData.mat.opacity = op;
    }
  }

  // ---- world geometry -------------------------------------------------
  _buildGround() {
    const g = new THREE.PlaneGeometry(3200, 3200);
    const m = new THREE.MeshStandardMaterial({ color: 0x545a52, roughness: 0.95, metalness: 0.05 });
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.05;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // faint grid
    const grid = new THREE.GridHelper(3200, 160, 0x6a7280, 0x5a6068);
    grid.position.y = -0.03;
    grid.material.transparent = true;
    grid.material.opacity = 0.2;
    this.scene.add(grid);
  }

  // A few reusable "lit window" facade materials (emissive window grid).
  _windowMaterials() {
    if (this._winMats) return this._winMats;
    const mats = [];
    for (let k = 0; k < 6; k++) {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 256;
      const x = c.getContext('2d');
      x.fillStyle = '#0c0f18'; x.fillRect(0, 0, 128, 256);
      const warm = k % 2 === 0;
      const lit = warm
        ? ['#ffd79a', '#ffcf6b', '#ffe4b0', '#ffffff', '#ff9f5b']
        : ['#bfe0ff', '#8ab4ff', '#e0f0ff', '#ffffff', '#59ffd0'];
      const cell = 16, win = 10, gap = (cell - win) / 2;
      for (let yy = 0; yy < 256; yy += cell) {
        for (let xx = 0; xx < 128; xx += cell) {
          if (Math.random() > 0.42) {
            x.globalAlpha = 0.5 + Math.random() * 0.5;
            x.fillStyle = lit[(Math.random() * lit.length) | 0];
          } else { x.globalAlpha = 1; x.fillStyle = '#141a28'; }
          x.fillRect(xx + gap, yy + gap, win, win);
        }
      }
      x.globalAlpha = 1;
      const tex = new THREE.CanvasTexture(c);
      mats.push(new THREE.MeshStandardMaterial({
        color: 0x6b7686, roughness: 0.7, metalness: 0.25,   // daylight concrete/glass
        map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25,
      }));
    }
    this._winMats = mats;
    return mats;
  }

  _buildRoad() {
    const N = SAMPLES;
    const pos = [];
    const idx = [];
    const uvs = [];

    for (let i = 0; i <= N; i++) {
      const s = this.samples[i % N];
      const t = this.tangents[i % N];
      const nx = -t.z, nz = t.x;            // left normal in XZ
      const lx = s.x + nx * ROAD_HALF, lz = s.z + nz * ROAD_HALF;
      const rx = s.x - nx * ROAD_HALF, rz = s.z - nz * ROAD_HALF;
      pos.push(lx, 0.02, lz, rx, 0.02, rz);
      const v = i / N * 40;
      uvs.push(0, v, 1, v);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      idx.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x1c2030, roughness: 0.5, metalness: 0.25 });
    this.roadMaterial = mat;
    const road = new THREE.Mesh(geo, mat);
    road.receiveShadow = true;
    this.scene.add(road);

    // red/white racetrack kerbs at both edges
    this._kerb(this.samples, this.tangents, ROAD_HALF);
    this._kerb(this.samples, this.tangents, -ROAD_HALF);

    // dashed centre line
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff });
    for (let i = 0; i < N; i += 10) {
      const s = this.samples[i], t = this.tangents[i];
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 2.4), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.rotation.z = Math.atan2(t.x, t.z);
      dash.position.set(s.x, 0.05, s.z);
      this.scene.add(dash);
    }
  }

  // red/white striped kerb ribbon along a track edge
  _kerb(samples, tangents, off) {
    const N = samples.length;
    const pos = [], idx = [], colors = [];
    const inner = Math.abs(off), sign = Math.sign(off), w = 1.2;
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N], t = tangents[i % N];
      const nx = -t.z, nz = t.x;
      const cx = s.x + nx * inner * sign, cz = s.z + nz * inner * sign;
      // strip sits just outside the road edge
      const ox = nx * sign, oz = nz * sign;
      pos.push(cx, 0.07, cz, cx + ox * w, 0.07, cz + oz * w);
      const red = Math.floor(i / 3) % 2 === 0;
      const c = red ? [0.82, 0.14, 0.14] : [0.92, 0.92, 0.92];
      colors.push(...c, ...c);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      idx.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  // grandstands packed with a crowd of coloured spectators
  _buildCrowds() {
    const N = this.samples.length;
    const dummy = new THREE.Object3D();
    const spots = [8, Math.round(N * 0.3), Math.round(N * 0.62)];
    const crowdGeo = new THREE.BoxGeometry(0.7, 1.1, 0.7);
    const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const palette = [0xe0483b, 0x3b7be0, 0x40c060, 0xe0c040, 0xd040c0, 0xe8e8e8, 0x30b0c0];
    let totalSeats = 0;
    const rows = 6, perRow = 26;
    const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, spots.length * rows * perRow);
    crowd.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * rows * perRow * 3), 3);
    const col = new THREE.Color();
    for (const idx of spots) {
      const s = this.sampleAt(idx), t = this.tangentAt(idx);
      const ang = Math.atan2(t.x, t.z), nx = -t.z, nz = t.x, side = 1;
      // tiered stand structure
      for (let r = 0; r < rows; r++) {
        const stand = new THREE.Mesh(
          new THREE.BoxGeometry(perRow * 1.0, 1.0, 1.4),
          new THREE.MeshStandardMaterial({ color: 0x9099a4, roughness: 0.9 })
        );
        const off = ROAD_HALF + 6 + r * 1.4;
        stand.position.set(s.x + nx * off * side, 0.7 + r * 1.0, s.z + nz * off * side);
        stand.rotation.y = ang;
        this.scene.add(stand);
        // seat the crowd on this row
        for (let p = 0; p < perRow; p++) {
          const lateral = (p - perRow / 2) * 1.0;
          const fx = Math.cos(ang) * lateral, fz = -Math.sin(ang) * lateral;
          dummy.position.set(
            s.x + nx * (off - 0.2) * side + fx,
            1.6 + r * 1.0,
            s.z + nz * (off - 0.2) * side + fz
          );
          dummy.rotation.set(0, ang, 0);
          dummy.updateMatrix();
          crowd.setMatrixAt(totalSeats, dummy.matrix);
          col.setHex(palette[(Math.random() * palette.length) | 0]);
          crowd.setColorAt(totalSeats, col);
          totalSeats++;
        }
      }
    }
    crowd.count = totalSeats;
    this.scene.add(crowd);
  }

  // daytime roadside trees
  _buildTrees() {
    const rng = mulberry32(4242);
    const dummyT = new THREE.Object3D();
    const N = 140;
    const trunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.35, 0.5, 3, 6),
      new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }), N);
    const canopy = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.4, 5, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f6b3a, roughness: 1 }), N);
    let n = 0;
    for (let i = 0; i < 400 && n < N; i++) {
      const x = (rng() - 0.5) * 1600, z = (rng() - 0.5) * 1600;
      if (!this._nearTrack(x, z, 30) || this._nearTrack(x, z, 22)) continue; // a band beside the track
      const h = 0.8 + rng() * 0.8;
      dummyT.position.set(x, 1.5 * h, z); dummyT.scale.setScalar(h); dummyT.updateMatrix();
      trunk.setMatrixAt(n, dummyT.matrix);
      dummyT.position.set(x, 4 * h, z); dummyT.updateMatrix();
      canopy.setMatrixAt(n, dummyT.matrix);
      n++;
    }
    trunk.count = n; canopy.count = n;
    trunk.castShadow = canopy.castShadow = true;
    this.scene.add(trunk, canopy);
  }

  _edge(samples, tangents, off, color) {
    const N = samples.length;
    const pos = [], idx = [];
    const w = 0.55;
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N], t = tangents[i % N];
      const nx = -t.z, nz = t.x;
      const cx = s.x + nx * off, cz = s.z + nz * off;
      pos.push(cx + nx * w, 0.06, cz + nz * w, cx - nx * w, 0.06, cz - nz * w);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      idx.push(a, b, d, a, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color });
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  _buildStartLine() {
    const s = this.samples[0], t = this.tangents[0];
    const nx = -t.z, nz = t.x;
    const geo = new THREE.PlaneGeometry(ROAD_HALF * 2, 4);
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 32;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#fff' : '#111';
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(t.x, t.z);
    m.position.set(s.x, 0.04, s.z);
    this.scene.add(m);
    this.startNormal = new THREE.Vector3(nx, 0, nz);
  }

  _buildCity() {
    const rng = mulberry32(1337);
    const mats = this._windowMaterials();
    const neon = [0x17e0ff, 0xff3bd0, 0x9b5bff, 0x2bff9e, 0xffd633];
    for (let i = 0; i < 340; i++) {
      const x = (rng() - 0.5) * 2000;
      const z = (rng() - 0.5) * 2000;
      if (this._nearTrack(x, z, 40)) continue;
      const h = 26 + rng() * 150;
      const w = 16 + rng() * 30, d = 16 + rng() * 30;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[(rng() * mats.length) | 0]);
      b.position.set(x, h / 2 - 1, z);
      b.castShadow = true; b.receiveShadow = true;
      this.scene.add(b);

      // rooftop neon crown
      if (rng() > 0.5) {
        const c = neon[(rng() * neon.length) | 0];
        const top = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.94, 1.4, d * 0.94),
          new THREE.MeshBasicMaterial({ color: c })
        );
        top.position.set(x, h - 1, z);
        this.scene.add(top);
        // vertical neon spine
        if (rng() > 0.55) {
          const spine = new THREE.Mesh(
            new THREE.BoxGeometry(0.8, h * 0.7, 0.8),
            new THREE.MeshBasicMaterial({ color: c })
          );
          spine.position.set(x + w / 2 * (rng() > 0.5 ? 1 : -1), h * 0.25, z + d / 2);
          this.scene.add(spine);
        }
      }
    }
  }

  // Roadside detail: guardrails, streetlights, standby cars, billboards, stand.
  _buildProps() {
    const N = this.samples.length;
    const dummy = new THREE.Object3D();

    // ---- guardrails both sides ----
    const railStep = 5;
    const railN = Math.floor(N / railStep) * 2;
    const rail = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.35, 1.1, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x2b3242, metalness: 0.7, roughness: 0.45, emissive: 0x081626, emissiveIntensity: 0.5 }),
      railN
    );
    let ri = 0;
    for (let i = 0; i < N; i += railStep) {
      const s = this.samples[i], t = this.tangents[i];
      const ang = Math.atan2(t.x, t.z), nx = -t.z, nz = t.x;
      for (const side of [1, -1]) {
        dummy.position.set(s.x + nx * (ROAD_HALF + 1.0) * side, 0.55, s.z + nz * (ROAD_HALF + 1.0) * side);
        dummy.rotation.set(0, ang, 0);
        dummy.updateMatrix();
        rail.setMatrixAt(ri++, dummy.matrix);
      }
    }
    rail.castShadow = true;
    this.scene.add(rail);

    // ---- streetlights (pole + glowing lamp), alternating sides ----
    const lightStep = 22;
    const lampN = Math.floor(N / lightStep);
    const pole = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.3, 8, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.8, roughness: 0.5 }),
      lampN
    );
    const lamp = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.55, 10, 10),
      new THREE.MeshBasicMaterial({ vertexColors: false }),
      lampN
    );
    lamp.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(lampN * 3), 3);
    const lampCol = new THREE.Color();
    let li = 0;
    for (let i = 0; i < N; i += lightStep) {
      const s = this.samples[i], t = this.tangents[i];
      const nx = -t.z, nz = t.x, side = li % 2 === 0 ? 1 : -1;
      const px = s.x + nx * (ROAD_HALF + 2.2) * side, pz = s.z + nz * (ROAD_HALF + 2.2) * side;
      dummy.position.set(px, 4, pz); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      pole.setMatrixAt(li, dummy.matrix);
      dummy.position.set(px, 8, pz); dummy.updateMatrix();
      lamp.setMatrixAt(li, dummy.matrix);
      lampCol.setHex(side > 0 ? 0x17e0ff : 0xff3bd0);
      lamp.setColorAt(li, lampCol);
      li++;
    }
    this.scene.add(pole, lamp);

    // ---- standby parked cars (body + cabin) outside the barrier ----
    const carStep = 33;
    const carN = Math.floor(N / carStep);
    const palette = [0xd23b3b, 0xe0b020, 0x2f8fe0, 0x38c070, 0xcccccc, 0x9b5bff, 0xe07a2a];
    const bodyMat = new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.5 });
    const cars = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.8, 4.2), bodyMat, carN);
    const cabs = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.6, 2.0),
      new THREE.MeshStandardMaterial({ color: 0x0b0f16, metalness: 0.3, roughness: 0.3 }), carN);
    cars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(carN * 3), 3);
    const cc = new THREE.Color();
    let ci = 0;
    for (let i = Math.floor(carStep / 2); i < N; i += carStep) {
      const s = this.samples[i], t = this.tangents[i];
      const ang = Math.atan2(t.x, t.z), nx = -t.z, nz = t.x, side = ci % 2 === 0 ? 1 : -1;
      const off = ROAD_HALF + 4.5 + (ci % 3) * 2.8;
      const px = s.x + nx * off * side, pz = s.z + nz * off * side;
      dummy.rotation.set(0, ang + (side > 0 ? 0.25 : -0.25), 0);
      dummy.position.set(px, 0.55, pz); dummy.updateMatrix(); cars.setMatrixAt(ci, dummy.matrix);
      dummy.position.set(px, 1.15, pz); dummy.updateMatrix(); cabs.setMatrixAt(ci, dummy.matrix);
      cc.setHex(palette[ci % palette.length]); cars.setColorAt(ci, cc);
      ci++;
    }
    cars.castShadow = true;
    this.scene.add(cars, cabs);

    // ---- billboards ----
    const bbColors = [0x17e0ff, 0xff3bd0, 0x2bff9e, 0xffd633];
    for (let k = 0; k < 4; k++) {
      const i = Math.floor((k + 0.5) / 4 * N);
      const s = this.samples[i], t = this.tangents[i];
      const ang = Math.atan2(t.x, t.z), nx = -t.z, nz = t.x, side = k % 2 === 0 ? 1 : -1;
      const g = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(11, 5.4, 0.4),
        new THREE.MeshBasicMaterial({ color: bbColors[k] }));
      const panel = new THREE.Mesh(new THREE.BoxGeometry(10.2, 4.6, 0.6),
        new THREE.MeshStandardMaterial({ color: 0x0a0f18, emissive: bbColors[k], emissiveIntensity: 0.25 }));
      panel.position.z = 0.15;
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 8, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x14181f }));
      p1.position.set(-3.5, -6.6, 0);
      const p2 = p1.clone(); p2.position.x = 3.5;
      g.add(frame, panel, p1, p2);
      g.position.set(s.x + nx * (ROAD_HALF + 9) * side, 9, s.z + nz * (ROAD_HALF + 9) * side);
      g.rotation.y = ang + Math.PI / 2 + (side > 0 ? 0 : Math.PI);
      this.scene.add(g);
    }

    // ---- grandstand near start line ----
    const s0 = this.samples[8], t0 = this.tangents[8];
    const nx0 = -t0.z, nz0 = t0.x;
    for (let row = 0; row < 4; row++) {
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(34, 2, 3),
        new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.9 })
      );
      stand.position.set(
        s0.x + nx0 * (ROAD_HALF + 6 + row * 3),
        1 + row * 1.6,
        s0.z + nz0 * (ROAD_HALF + 6 + row * 3)
      );
      stand.rotation.y = Math.atan2(t0.x, t0.z);
      this.scene.add(stand);
    }
  }

  _nearTrack(x, z, dist) {
    const d2 = dist * dist;
    for (let i = 0; i < this.samples.length; i += 4) {
      const s = this.samples[i];
      const dx = s.x - x, dz = s.z - z;
      if (dx * dx + dz * dz < d2) return true;
    }
    return false;
  }

  // ---- gameplay helpers ----------------------------------------------

  // Progress of a world position along the track.
  // Windowed nearest-sample search around lastIndex.
  getProgress(x, z, lastIndex) {
    const N = this.samples.length;
    let best = lastIndex, bestD = Infinity;
    for (let k = -20; k <= 40; k++) {
      const i = ((lastIndex + k) % N + N) % N;
      const s = this.samples[i];
      const dx = s.x - x, dz = s.z - z;
      const dd = dx * dx + dz * dz;
      if (dd < bestD) { bestD = dd; best = i; }
    }
    return { index: best, u: best / N, offset: Math.sqrt(bestD) };
  }

  sampleAt(i) { const N = this.samples.length; return this.samples[((i % N) + N) % N]; }
  tangentAt(i) { const N = this.tangents.length; return this.tangents[((i % N) + N) % N]; }
  get sampleCount() { return this.samples.length; }

  // Starting grid: staggered two columns just PAST the start line so the
  // first line crossing is a genuine completed lap. n=0 is pole (furthest).
  gridSlot(n) {
    const ahead = 40 - Math.floor(n / 2) * 9;  // distance ahead of the line
    const side = (n % 2 === 0 ? 1 : -1) * 4.2;
    const idx = Math.round(ahead / this._avgStep()) % this.samples.length;
    const s = this.sampleAt(idx), t = this.tangentAt(idx);
    const nx = -t.z, nz = t.x;
    const pos = new THREE.Vector3(s.x + nx * side, 0, s.z + nz * side);
    const heading = Math.atan2(t.x, t.z);
    return { pos, heading, index: idx };
  }

  _avgStep() {
    if (this._step) return this._step;
    const a = this.samples[0], b = this.samples[1];
    this._step = a.distanceTo(b);
    return this._step;
  }

  // Distribute power-up pads along the track.
  padPositions(count) {
    const out = [];
    const N = this.samples.length;
    for (let i = 0; i < count; i++) {
      const idx = Math.round((i + 0.5) / count * N) % N;
      const s = this.sampleAt(idx), t = this.tangentAt(idx);
      const nx = -t.z, nz = t.x;
      const lane = ((i % 3) - 1) * 4.5;   // spread across lanes
      out.push(new THREE.Vector3(s.x + nx * lane, 1.1, s.z + nz * lane));
    }
    return out;
  }
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
