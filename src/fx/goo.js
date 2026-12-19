import * as THREE from 'three';

// Everything that comes out of a pimple: droplets (instanced), extruded
// "worms"/plugs (verlet ropes rendered as custom tubes) and growing blobs.
// Pieces stick to the skin, then fly into the collection jar.

const G = new THREE.Vector3(0, -9.81, 0);
const MAX_DROPS = 700;
const ROPE_PTS = 56, ROPE_RAD = 10;

export function makeGooMaterial(opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.24, metalness: 0,
    clearcoat: 1.0, clearcoatRoughness: 0.12,
    sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#fff2c8'),
    specularIntensity: 0.7, envMapIntensity: 0.9,
    emissive: new THREE.Color('#3a2a08'), emissiveIntensity: 0.25,
    ...opts,
  });
}

class Rope {
  constructor(sys) {
    this.sys = sys;
    const geo = new THREE.BufferGeometry();
    const vcount = ROPE_PTS * ROPE_RAD + 1;
    this.pos = new Float32Array(vcount * 3); this.nor = new Float32Array(vcount * 3); this.col = new Float32Array(vcount * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < ROPE_PTS - 1; i++) for (let j = 0; j < ROPE_RAD; j++) {
      const a = i * ROPE_RAD + j, b = i * ROPE_RAD + ((j + 1) % ROPE_RAD), c = a + ROPE_RAD, d = b + ROPE_RAD;
      idx.push(a, b, c, b, d, c);
    }
    this.capBase = idx.length;
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, sys.ropeMat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.p = Array.from({ length: ROPE_PTS }, () => new THREE.Vector3());
    this.prev = Array.from({ length: ROPE_PTS }, () => new THREE.Vector3());
    this.active = false;
  }
  start(o) {
    Object.assign(this, {
      n: 1, active: true, emitting: true, attached: true, collecting: false, t: 0,
      origin: o.origin.clone(), dir: o.dir.clone(), radius: o.radius, speed: o.speed, maxLen: o.length,
      seg: o.radius * 1.15, stiff: o.stiff ?? 0.6, color: o.color.clone(), tip: o.tipColor || null,
      lumpSeed: Math.random() * 100, emitted: 0, onDone: o.onDone, share: o.share || 0, holdTime: o.hold ?? 0.35,
      pimple: o.pimple, curl: o.curl ?? (Math.random() - 0.5) * 2,
    });
    this.p[0].copy(this.origin); this.prev[0].copy(this.origin);
    this.mesh.visible = true;
    this.sys.scene.add(this.mesh);
  }
  update(dt) {
    const sys = this.sys;
    this.t += dt;
    const p = this.p, prev = this.prev;
    if (this.collecting) {
      this.ct += dt / this.cdur;
      const k = Math.min(1, this.ct), e = k * k * (3 - 2 * k);
      const target = sys.jarTarget();
      for (let i = 0; i < this.n; i++) {
        const s = this.cstart[i];
        p[i].copy(s).lerp(target, e);
        p[i].y += Math.sin(k * Math.PI) * 0.02;
      }
      this.radiusScale = 1 - 0.75 * e;
      if (k >= 1) { this.finish(); return; }
      this.build();
      return;
    }
    // emit new length from the pore
    if (this.emitting) {
      this.emitted += this.speed * dt;
      const want = Math.min(ROPE_PTS, 1 + Math.floor(this.emitted / this.seg));
      while (this.n < want) {
        // shift: the newest material comes out at the base, push everything outward
        for (let i = this.n; i > 0; i--) { p[i].copy(p[i - 1]); prev[i].copy(prev[i - 1]); }
        this.n++;
        p[0].copy(this.origin); prev[0].copy(this.origin);
      }
      if (this.emitted >= this.maxLen || this.n >= ROPE_PTS) { this.emitting = false; this.detachAt = this.t + this.holdTime; }
    } else if (this.attached && this.t > this.detachAt) {
      this.attached = false;
      sys.audio && sys.audio.plip(0.4);
    }
    // verlet integrate
    const damp = Math.exp(-2.2 * dt);
    const gdt = G.clone().multiplyScalar(dt * dt);
    for (let i = this.attached ? 1 : 0; i < this.n; i++) {
      const v = p[i].clone().sub(prev[i]).multiplyScalar(damp);
      prev[i].copy(p[i]);
      p[i].add(v).add(gdt);
    }
    // keep the extruding column stiff near the pore (sebum is waxy), with a lazy curl
    if (this.attached) {
      p[0].copy(this.origin);
      const side = new THREE.Vector3().crossVectors(this.dir, Math.abs(this.dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
      for (let i = 1; i < this.n; i++) {
        const w = this.stiff * Math.exp(-i / (6 + 10 * this.stiff));
        const curlAng = i * 0.06 * this.curl;
        const d = this.dir.clone().applyAxisAngle(side, curlAng);
        const ideal = p[i - 1].clone().addScaledVector(d, this.seg);
        p[i].lerp(ideal, w);
      }
    }
    // distance constraints
    for (let it = 0; it < 6; it++) {
      for (let i = 1; i < this.n; i++) {
        const a = p[i - 1], b = p[i];
        const d = b.clone().sub(a); const len = d.length() || 1e-6;
        const diff = (len - this.seg) / len;
        if (i === 1 && this.attached) b.addScaledVector(d, -diff);
        else { a.addScaledVector(d, diff * 0.5); b.addScaledVector(d, -diff * 0.5); }
      }
      if (this.attached) p[0].copy(this.origin);
    }
    // skin collision
    for (let i = 1; i < this.n; i += 1) {
      const hit = sys.probe(p[i], this.radius * 3);
      if (hit && hit.signed < this.radius) {
        p[i].copy(hit.point).addScaledVector(hit.normal, this.radius);
        prev[i].lerp(p[i], 0.6); // friction
      }
    }
    if (!this.attached && !this.collecting && this.t > this.detachAt + 0.9) this.beginCollect();
    this.radiusScale = Math.min(1, this.t * 6);
    this.build();
  }
  beginCollect() {
    this.collecting = true; this.ct = 0; this.cdur = 0.7 + Math.random() * 0.2;
    this.cstart = this.p.slice(0, this.n).map((v) => v.clone());
  }
  finish() {
    this.active = false; this.mesh.visible = false; this.sys.scene.remove(this.mesh);
    this.sys.collected(this.share, this.color, this.pimple);
    if (this.onDone) this.onDone();
  }
  build() {
    const n = this.n, p = this.p;
    if (n < 2) { this.mesh.geometry.setDrawRange(0, 0); return; }
    const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), prevT = new THREE.Vector3();
    // parallel transport frames
    let first = true;
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
      T.copy(b).sub(a).normalize();
      if (first) {
        N.crossVectors(T, Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
        first = false;
      } else {
        const axis = new THREE.Vector3().crossVectors(prevT, T);
        const l = axis.length();
        if (l > 1e-6) N.applyAxisAngle(axis.multiplyScalar(1 / l), Math.asin(Math.min(1, l)));
      }
      B.crossVectors(T, N).normalize(); N.crossVectors(B, T).normalize();
      prevT.copy(T);
      // radius profile: swells a bit, lumpy, tapers to a rounded tip
      const u = i / (n - 1);
      // rounded tip: hemispherical over the last ~1.3 radii of length
      const fromTip = (n - 1 - i) * this.seg / (this.radius * 1.3);
      const tip = Math.sqrt(Math.max(0.04, 1 - Math.pow(Math.max(0, 1 - fromTip), 2)));
      const base = this.attached ? 0.75 + 0.25 * Math.min(1, i / 3) : 1;
      const lump = 1 + 0.12 * Math.sin(i * 1.7 + this.lumpSeed) + 0.07 * Math.sin(i * 3.1 + this.lumpSeed * 2);
      const r = this.radius * (this.radiusScale ?? 1) * tip * base * lump;
      const c = this.tip && u > 0.86 ? this.tip : this.color;
      for (let j = 0; j < ROPE_RAD; j++) {
        const ang = (j / ROPE_RAD) * Math.PI * 2;
        const cx = Math.cos(ang), sy = Math.sin(ang);
        const nx = N.x * cx + B.x * sy, ny = N.y * cx + B.y * sy, nz = N.z * cx + B.z * sy;
        const k = (i * ROPE_RAD + j) * 3;
        this.pos[k] = p[i].x + nx * r; this.pos[k + 1] = p[i].y + ny * r; this.pos[k + 2] = p[i].z + nz * r;
        this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz;
        this.col[k] = c.r; this.col[k + 1] = c.g; this.col[k + 2] = c.b;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, (n - 1) * ROPE_RAD * 6);
  }
}

export class GooSystem {
  constructor(scene, patient, audio) {
    this.scene = scene; this.patient = patient; this.audio = audio;
    this.dropMat = makeGooMaterial();
    this.ropeMat = makeGooMaterial({ vertexColors: true });
    // slightly lumpy droplet so no two blobs read as perfect spheres
    const geo = new THREE.IcosahedronGeometry(1, 3);
    { const pa = geo.attributes.position; const v = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const k = 1 + 0.07 * Math.sin(v.x * 5.1 + v.y * 3.3) + 0.05 * Math.sin(v.z * 7.3 - v.x * 2.1); v.multiplyScalar(k); pa.setXYZ(i, v.x, v.y, v.z); }
      geo.computeVertexNormals(); }
    this.drops = new THREE.InstancedMesh(geo, this.dropMat, MAX_DROPS);
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drops.count = 0; this.drops.frustumCulled = false; this.drops.castShadow = true;
    this.drops.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.drops);
    this.dropList = [];
    this.ropes = [];
    this.pending = 0; // pieces still to be collected
    this.onCollect = null; // (ml, pimple) => void
    this.jarScreen = { x: window.innerWidth - 80, y: window.innerHeight - 100 };
    this.camera = null;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this._ray = new THREE.Ray();
  }

  clear() {
    this.dropList.length = 0; this.drops.count = 0;
    for (const r of this.ropes) { r.active = false; r.mesh.visible = false; this.scene.remove(r.mesh); }
    this.pending = 0;
  }

  /** world point near the camera where the HUD jar is */
  jarTarget() {
    const v = new THREE.Vector3((this.jarScreen.x / window.innerWidth) * 2 - 1, -(this.jarScreen.y / window.innerHeight) * 2 + 1, 0.5);
    v.unproject(this.camera);
    const dir = v.sub(this.camera.position).normalize();
    return this.camera.position.clone().addScaledVector(dir, 0.12);
  }

  /** closest skin point within maxDist of a world point (signed distance along normal) */
  probe(world, maxDist) {
    const pt = this.patient;
    const local = pt.mesh.worldToLocal(world.clone());
    const scale = 1 / 0.05;
    const hit = pt.bvh.closestPointToPoint(local, {}, 0, maxDist * scale);
    if (!hit) return null;
    const g = pt.geometry, idx = g.index, pos = g.attributes.position;
    const f = hit.faceIndex;
    const a = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(f * 3));
    const b = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(f * 3 + 1));
    const c = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(f * 3 + 2));
    const n = b.sub(a).cross(c.sub(a)).normalize();
    const signed = local.clone().sub(hit.point).dot(n) / scale;
    return { point: pt.mesh.localToWorld(hit.point.clone()), normal: n.transformDirection(pt.mesh.matrixWorld), signed };
  }

  raycastSkin(from, to) {
    const pt = this.patient;
    const a = pt.mesh.worldToLocal(from.clone()), b = pt.mesh.worldToLocal(to.clone());
    const d = b.clone().sub(a); const len = d.length(); if (len < 1e-9) return null;
    this._ray.set(a, d.multiplyScalar(1 / len));
    const hit = pt.bvh.raycastFirst(this._ray, THREE.DoubleSide, 0, len);
    if (!hit) return null;
    const n = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
    return { point: pt.mesh.localToWorld(hit.point.clone()), normal: n.transformDirection(pt.mesh.matrixWorld) };
  }

  // ---- spawning -----------------------------------------------------------
  drop({ pos, vel, radius, color, share = 0, pimple, grow = 0, pinned = false }) {
    if (this.dropList.length >= MAX_DROPS) return null;
    const d = { pos: pos.clone(), vel: vel.clone(), radius, color: color.clone(), share, pimple, state: pinned ? 'grow' : 'fly', t: 0, grow, growT: 0, stretch: 1, normal: new THREE.Vector3(0, 1, 0), wobble: Math.random() * 10 };
    this.dropList.push(d); this.pending++;
    return d;
  }
  rope(opts) {
    let r = this.ropes.find((x) => !x.active);
    if (!r) { r = new Rope(this); this.ropes.push(r); }
    r.start(opts); this.pending++;
    return r;
  }
  collected(share, color, pimple) {
    this.pending = Math.max(0, this.pending - 1);
    if (this.onCollect) this.onCollect(share, pimple, color);
  }

  // ---- simulation ---------------------------------------------------------
  update(dt, t) {
    const list = this.dropList;
    const target = list.length ? this.jarTarget() : null;
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      d.t += dt;
      if (d.state === 'grow') {
        // a blob swelling out of the pore, wobbling, until it lets go
        d.growT += dt;
        const k = Math.min(1, d.growT / d.grow);
        d.curRadius = d.radius * (0.25 + 0.75 * Math.sqrt(k));
        d.pos.copy(d.anchor).addScaledVector(d.normal, d.curRadius * 0.45);
        if (k >= 1 && d.growT > d.grow + (d.hang ?? 0.5)) { d.state = 'fly'; d.vel.copy(d.normal).multiplyScalar(0.05); this.audio && this.audio.plip(0.3); }
      } else if (d.state === 'fly') {
        d.curRadius = d.radius;
        const from = d.pos.clone();
        d.vel.addScaledVector(G, dt).multiplyScalar(Math.exp(-0.6 * dt));
        d.pos.addScaledVector(d.vel, dt);
        const hit = d.t > 0.02 ? this.raycastSkin(from, d.pos.clone().addScaledVector(d.vel.clone().normalize(), d.radius)) : null;
        if (hit) {
          d.state = 'stuck'; d.normal.copy(hit.normal); d.pos.copy(hit.point).addScaledVector(hit.normal, d.radius * 0.35);
          d.stuckT = 0; d.vel.set(0, 0, 0);
          if (this.audio && Math.random() < 0.5) this.audio.splat(Math.min(1, d.radius * 900));
        } else if (d.t > 1.6 || d.pos.y < -0.35) {
          this.beginCollect(d);
        }
      } else if (d.state === 'stuck') {
        d.stuckT += dt;
        // slow gravity slide along the skin
        const tang = G.clone().addScaledVector(d.normal, -G.dot(d.normal)).multiplyScalar(0.0009);
        d.pos.addScaledVector(tang, dt);
        if (d.stuckT > 0.25 && Math.random() < dt * 4) {
          const h = this.probe(d.pos, d.radius * 4);
          if (h) { d.pos.copy(h.point).addScaledVector(h.normal, d.radius * 0.35); d.normal.copy(h.normal); }
        }
        if (d.stuckT > 0.9 + d.wobble * 0.05) this.beginCollect(d);
      } else if (d.state === 'collect') {
        d.ct += dt / d.cdur;
        const k = Math.min(1, d.ct), e = k * k * (3 - 2 * k);
        d.pos.copy(d.cstart).lerp(target, e);
        d.pos.y += Math.sin(k * Math.PI) * 0.015;
        d.curRadius = d.radius * (1 - 0.7 * e);
        if (k >= 1) { list.splice(i, 1); this.collected(d.share, d.color, d.pimple); continue; }
      }
    }
    // instance matrices
    const m = this._m, q = this._q, s = this._s;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      const r = d.curRadius ?? d.radius;
      if (d.state === 'fly') {
        const sp = d.vel.length();
        // stretch along velocity so a fast jet reads as a continuous stream
        const half = Math.max(r, Math.min(sp * 0.008, r * 7));
        const thin = Math.sqrt(r / half);
        q.setFromUnitVectors(up, sp > 1e-4 ? d.vel.clone().multiplyScalar(1 / sp) : up);
        s.set(r * thin, half, r * thin);
      } else if (d.state === 'stuck') {
        q.setFromUnitVectors(up, d.normal);
        s.set(r * 1.25, r * 0.5, r * 1.25);
      } else if (d.state === 'grow') {
        q.setFromUnitVectors(up, d.normal);
        const w = Math.sin(t * 17 + d.wobble) * 0.1 + Math.sin(t * 29 + d.wobble * 2) * 0.04;
        s.set(r * (1.05 - w * 0.5), r * (0.8 + w), r * (1.05 - w * 0.5));
      } else { q.identity(); s.setScalar(r); }
      m.compose(d.pos, q, s);
      this.drops.setMatrixAt(i, m);
      this.drops.setColorAt(i, d.color);
    }
    this.drops.count = list.length;
    this.drops.instanceMatrix.needsUpdate = true;
    if (this.drops.instanceColor) this.drops.instanceColor.needsUpdate = true;

    for (const r of this.ropes) if (r.active) r.update(dt);
  }
  beginCollect(d) {
    d.state = 'collect'; d.ct = 0; d.cdur = 0.55 + Math.random() * 0.25; d.cstart = d.pos.clone();
  }
}
