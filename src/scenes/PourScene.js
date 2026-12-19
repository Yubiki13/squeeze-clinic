import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { makeTumbler, makeJar } from './glassware.js';
import { Hand, POSE_GRIP, POSE_OPEN } from './hand.js';
import { makeBackdrop } from './FaceScene.js';
import { makeGooMaterial } from '../fx/goo.js';
import { GOO_BASE } from '../face/pimples.js';

const G = -9.81;
const ease = (k) => k * k * (3 - 2 * k);

export function makeTable(wood) {
  const mat = new THREE.MeshPhysicalMaterial({ color: '#8a6446', map: wood.color, bumpMap: wood.bump, bumpScale: 0.6, roughnessMap: wood.rough, roughness: 0.85, clearcoat: 0.0, specularIntensity: 0.35, envMapIntensity: 0.18 });
  const top = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.04, 0.9, 4, 0.008), mat);
  top.position.y = -0.02; top.receiveShadow = true; top.castShadow = true;
  return top;
}

export function labelTexture(lines, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f0e4'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#3d5a63'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = '#3d5a63'; g.textAlign = 'center';
  g.font = '800 58px Inter, Arial, sans-serif'; g.fillText(lines[0], w / 2, 100);
  g.font = '600 34px Inter, Arial, sans-serif'; g.fillText(lines[1], w / 2, 160);
  g.font = '500 24px Inter, Arial, sans-serif'; g.fillStyle = '#7a8c90'; g.fillText(lines[2] || '', w / 2, 210);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// A continuous, variable-radius tube through the stream particles (in emission
// order). Radius thins as the goo accelerates, like a real viscous pour.
class StreamTube {
  constructor(material, maxPts = 220, radial = 12) {
    this.maxPts = maxPts; this.radial = radial;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(maxPts * radial * 3); this.nor = new Float32Array(maxPts * radial * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    this.index = new Uint32Array((maxPts - 1) * radial * 6);
    g.setIndex(new THREE.BufferAttribute(this.index, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
  }
  build(parts) {
    const R = this.radial, n = Math.min(parts.length, this.maxPts);
    const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), prevT = new THREE.Vector3();
    let ii = 0, first = true;
    for (let i = 0; i < n; i++) {
      const p = parts[i];
      const a = parts[Math.max(0, i - 1)], b = parts[Math.min(n - 1, i + 1)];
      const brokenPrev = i === 0 || p.seg !== a.seg || a.p.distanceTo(p.p) > 0.03;
      T.copy(b.p).sub(a.p); if (T.lengthSq() < 1e-12) T.set(0, -1, 0); T.normalize();
      if (first || brokenPrev) { N.crossVectors(T, Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(); first = false; }
      else { const ax = new THREE.Vector3().crossVectors(prevT, T); const l = ax.length(); if (l > 1e-6) N.applyAxisAngle(ax.multiplyScalar(1 / l), Math.asin(Math.min(1, l))); }
      B.crossVectors(T, N).normalize(); N.crossVectors(B, T).normalize(); prevT.copy(T);
      const sp = p.v.length();
      const r = Math.max(0.0009, p.r * 0.8 / Math.sqrt(1 + sp * 2.2)) * (p.age < 0.05 ? p.age / 0.05 * 0.6 + 0.4 : 1);
      for (let j = 0; j < R; j++) {
        const ang = (j / R) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
        const nx = N.x * c + B.x * s, ny = N.y * c + B.y * s, nz = N.z * c + B.z * s;
        const k = (i * R + j) * 3;
        this.pos[k] = p.p.x + nx * r; this.pos[k + 1] = p.p.y + ny * r; this.pos[k + 2] = p.p.z + nz * r;
        this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz;
      }
      if (i > 0 && !brokenPrev) {
        for (let j = 0; j < R; j++) {
          const a0 = (i - 1) * R + j, b0 = (i - 1) * R + ((j + 1) % R), c0 = i * R + j, d0 = i * R + ((j + 1) % R);
          this.index[ii++] = a0; this.index[ii++] = b0; this.index[ii++] = c0;
          this.index[ii++] = b0; this.index[ii++] = d0; this.index[ii++] = c0;
        }
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.index.needsUpdate = true;
    g.setDrawRange(0, ii);
  }
}

// Step 2: the gloved hand pours the sample jar into a drinking glass.
export class PourScene {
  constructor(engine, assets, audio) {
    this.engine = engine; this.audio = audio;
    const scene = this.scene = new THREE.Scene();
    scene.background = makeBackdrop('#2b2622', '#1a1715', '#0c0a09');
    scene.environment = engine.envMap; scene.environmentIntensity = 0.75;
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.01, 20);

    const key = new THREE.SpotLight(0xffeedd, 4.2, 3, 0.6, 0.7, 1.2);
    key.position.set(0.15, 0.95, -0.2); key.target.position.set(0, 0.06, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.002;
    scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xc8dcff, 1.4); rim.position.set(-0.6, 0.5, -0.8); scene.add(rim);
    scene.add(new THREE.HemisphereLight(0xf0e6dc, 0x2a2018, 0.45));

    scene.add(makeTable(assets.wood));
    this.gooColor = GOO_BASE.clone();
    this.glass = makeTumbler(this.gooColor);
    scene.add(this.glass.group);
    this.jar = makeJar(this.gooColor);
    scene.add(this.jar.group);
    // paper label wrapped on the jar
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0306, 0.0306, 0.034, 48, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ map: labelTexture(['SAMPLE', 'GERALD', 'do not drink']), roughness: 0.8, side: THREE.FrontSide }));
    label.position.y = 0.036; label.rotation.y = Math.PI * 0.5;
    this.jar.group.add(label);
    // lid resting on the table
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.011, 48), new THREE.MeshPhysicalMaterial({ color: '#3d5a63', roughness: 0.35, clearcoat: 0.6 }));
    lid.position.set(0.2, 0.0055, -0.12); lid.castShadow = true; lid.receiveShadow = true;
    scene.add(lid);

    const glove = new THREE.MeshPhysicalMaterial({ color: '#4f86d6', roughness: 0.42, sheen: 0.5, sheenColor: new THREE.Color('#9cc4ff'), sheenRoughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3 });
    const coat = new THREE.MeshPhysicalMaterial({ color: '#f2f2ee', roughness: 0.85, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.8 });
    this.hand = new Hand(assets.hand, { material: glove, sleeveMaterial: coat });
    scene.add(this.hand.group);

    // goo stream (metaballs)
    this.streamMat = makeGooMaterial({ color: this.gooColor });
    this.mc = new MarchingCubes(60, this.streamMat, false, false, 60000);
    this.mc.isolation = 80;
    this.mcScale = 0.15;
    this.mc.position.set(0, 0.15, 0); this.mc.scale.setScalar(this.mcScale);
    this.mc.castShadow = true;
    scene.add(this.mc);
    this.tube = new StreamTube(this.streamMat);
    scene.add(this.tube.mesh);
    this.seg = 0; this.wasFlowing = false;
    this.particles = [];
    this.onFinished = null;
  }

  glassFill() { return this.glass.fill; }

  start(ml, onPoured) {
    this.totalMl = Math.max(5, ml);
    this.onPoured = onPoured;
    // scale the jar so the sample fills ~80% of it
    this.jarScale = Math.max(0.75, Math.min(1.6, Math.cbrt(this.totalMl / (this.jar.capacityMl * 0.82))));
    this.jar.group.scale.setScalar(this.jarScale);
    this.jarUnit = this.jar.capacityMl * this.jarScale ** 3; // ml per unit of fill at this scale
    this.jar.fill = Math.min(0.95, this.totalMl / this.jarUnit);
    this.glass.fill = 0;
    this.particles.length = 0;
    this.phase = 'intro'; this.t = 0; this.tilt = 0; this.pouring = false; this.done = false;
    this.poured = 0; this.jarRemaining = this.totalMl;
    this.camera.position.set(0.34, 0.27, 0.5);
    this.camLook = new THREE.Vector3(0.02, 0.105, 0);
    this.camera.lookAt(this.camLook);
    if (this.pourLoop) this.pourLoop.stop();
    this.pourLoop = this.audio.pourLoop();
    this.hand.setPose(POSE_GRIP, 1);
    this.restJar = new THREE.Vector3(0.13, 0, 0.03);
    this.updateJar(0);
    this.ui();
  }

  setPouring(on) { this.pouring = on; }

  jarPoseAt(liftK, tilt) {
    // jar pivots around a point near its upper body
    const pos = this.restJar.clone().lerp(new THREE.Vector3(0.058, 0.155, 0.0), ease(liftK));
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt);
    return { pos, q };
  }

  updateJar(dt) {
    const lift = this.phase === 'intro' ? Math.min(1, this.t / 1.6) : this.phase === 'outro' ? 1 - Math.min(1, this.t / 1.4) : 1;
    const { pos, q } = this.jarPoseAt(lift, this.tilt);
    // keep the pouring lip above the glass mouth as the jar tilts
    const g = this.jar.group;
    g.quaternion.copy(q);
    const centre = new THREE.Vector3(0, 0.045 * this.jarScale, 0);
    g.position.copy(pos).sub(centre.clone().applyQuaternion(q)).add(centre);
    if (this.phase === 'pour' || (this.phase === 'outro' && lift > 0.5)) {
      g.updateMatrixWorld(true);
      const lip = this.jar.lipPoint();
      const k = Math.min(1, this.tilt / 0.9);
      g.position.x += (0.004 - lip.x) * k;
    }
    // hand grips the jar body
    g.updateMatrixWorld(true);
    const grip = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.04 * this.jarScale, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), new THREE.Vector3(1, 1, 1));
    const gw = g.matrixWorld.clone().multiply(grip);
    // remove the jar scale from the grip frame
    const p = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
    gw.decompose(p, r, s); gw.compose(p, r, new THREE.Vector3(1, 1, 1));
    this.hand.placeOnGrip(gw, 0.0302 * this.jarScale);
  }

  ui() {
    const pct = Math.min(100, (this.poured / this.totalMl) * 100);
    document.getElementById('pour-progress').style.width = `${pct}%`;
    document.getElementById('pour-ml').textContent = this.poured.toFixed(1);
  }

  update(dt, t) {
    this.t += dt;
    if (this.phase === 'intro' && this.t > 1.7) { this.phase = 'pour'; this.t = 0; }
    if (this.phase === 'pour') {
      const target = this.pouring ? 2.05 : 0.0;
      const rate = this.pouring ? 0.75 : 1.6;
      this.tilt += Math.sign(target - this.tilt) * Math.min(Math.abs(target - this.tilt), rate * dt);
      if (this.jarRemaining <= 0.05 && !this.done) {
        this.done = true; this.phase = 'outro'; this.t = 0; this.pouring = false;
      }
    }
    if (this.phase === 'outro') {
      this.tilt = Math.max(0, this.tilt - dt * 1.8);
      if (this.t > 1.5 && this.onFinished) { const f = this.onFinished; this.onFinished = null; f(); }
    }
    this.updateJar(dt);
    this.jar.update(dt);

    // flow over the lip when the liquid plane is above it (weir law)
    let flow = 0;
    if (this.jar.liquid.visible && this.jar.level != null) {
      const lip = this.jar.lipPoint();
      const n = this.jar.capNormal;
      const head = this.jar.level - lip.dot(n);
      if (head > 0) {
        if (!this.wasFlowing) this.seg++;
        this.wasFlowing = true;
        flow = Math.min(60, 2400 * Math.pow(head, 1.5) * 40) * this.jarScale; // ml/s
        const dv = Math.min(this.jarRemaining, flow * dt);
        this.jarRemaining -= dv;
        this.jar.fill = Math.max(0, this.jarRemaining / this.jarUnit);
        this.emit(lip, dv, dt);
      }
      else this.wasFlowing = false;
    } else this.wasFlowing = false;
    if (this.jarRemaining < 0.05 && this.jar.fill > 0) this.jar.fill = 0;
    if (this.pourLoop) this.pourLoop.setFlow(Math.min(1, flow / 25));

    // stream particles
    const gl = this.glass;
    const gp = gl.group.position;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.v.y += G * dt; p.v.multiplyScalar(Math.exp(-0.8 * dt));
      p.p.addScaledVector(p.v, dt);
      // glass interior
      const lx = p.p.x - gp.x, lz = p.p.z - gp.z, ly = p.p.y - gp.y;
      const rr = Math.hypot(lx, lz);
      const innerR = gl.radiusAt(Math.max(gl.base, Math.min(gl.rimY, ly))) - p.r * 0.5;
      if (ly < gl.rimY && rr > innerR && rr < innerR + 0.01) { // hit the inner wall: slide down
        p.p.x = gp.x + (lx / rr) * innerR; p.p.z = gp.z + (lz / rr) * innerR; p.v.x *= -0.1; p.v.z *= -0.1;
      }
      const surface = (gl.level ?? (gp.y + gl.base)) + 0.001;
      if ((ly < gl.rimY && rr < innerR + 0.002 && p.p.y < surface) || p.p.y < gp.y + gl.base) {
        gl.ml += p.ml; this.poured += p.ml;
        if (this.onPoured) this.onPoured(this.poured);
        if (Math.random() < 0.15) this.audio.plip(0.25);
        this.particles.splice(i, 1); continue;
      }
      if (p.p.y < -0.05) { this.particles.splice(i, 1); }
    }
    this.glass.update(dt);
    this.renderStream();
    this.ui();

    // camera: slow drift + follow
    const drift = Math.sin(t * 0.25) * 0.02;
    this.camera.position.set(0.32 + drift, 0.26 + Math.sin(t * 0.2) * 0.01, 0.5);
    this.camera.lookAt(this.camLook);
    this.jar.liquidMat.userData.update(this.camera);
    this.glass.liquidMat.userData.update(this.camera);
  }

  emit(lip, dv, dt) {
    // spread the emitted volume over a few particles per frame
    const count = Math.max(1, Math.round(dt * 220));
    const dir = lip.clone().sub(new THREE.Vector3().setFromMatrixPosition(this.jar.group.matrixWorld));
    dir.y = 0; dir.normalize();
    for (let i = 0; i < count; i++) {
      const r = 0.0032 + Math.random() * 0.0008;
      const p = lip.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.0008, -0.0015, (Math.random() - 0.5) * 0.0008));
      p.addScaledVector(dir, Math.random() * 0.002);
      this.particles.push({ p, v: dir.clone().multiplyScalar(0.06 + Math.random() * 0.03), r, ml: dv / count, age: 0, seg: this.seg });
    }
  }

  renderStream() {
    const mc = this.mc;
    mc.reset();
    const S = this.mcScale, c = mc.position;
    const toBox = (v) => [(v.x - c.x) / (2 * S) + 0.5, (v.y - c.y) / (2 * S) + 0.5, (v.z - c.z) / (2 * S) + 0.5];
    const sub = 12;
    this.tube.build(this.particles);
    for (const p of this.particles) {
      if (p.age > 0.08) continue; // metaballs only where the goo leaves the lip
      const [x, y, z] = toBox(p.p);
      if (x < 0.02 || x > 0.98 || y < 0.02 || y > 0.98 || z < 0.02 || z > 0.98) continue;
      const ds = p.r / (2 * S);
      mc.addBall(x, y, z, ds * ds * (sub + mc.isolation), sub);
    }
    // a little mound where the stream meets the surface
    if (this.particles.length > 4 && this.glass.level != null) {
      const gp = this.glass.group.position;
      const [x, y, z] = toBox(new THREE.Vector3(gp.x + 0.004, this.glass.level - 0.002, gp.z));
      const ds = 0.006 / (2 * S);
      if (y > 0.02) mc.addBall(x, y, z, ds * ds * (sub + mc.isolation), sub);
    }
    mc.update();
  }

  stop() { if (this.pourLoop) { this.pourLoop.stop(); this.pourLoop = null; } }
}
