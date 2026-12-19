import * as THREE from 'three';

// Glass containers with physically based transmission, and a liquid that keeps
// a level (sloshing) surface whatever the container's orientation: the liquid
// volume is the container's cavity, clipped by a world-space plane whose
// height is solved from the remaining volume. Back faces are shaded as the cap.

export function glassMaterial(opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.02,
    transmission: 1, thickness: 0.004, ior: 1.5,
    specularIntensity: 1, envMapIntensity: 1.3,
    attenuationColor: new THREE.Color('#e8f4f0'), attenuationDistance: 0.6,
    ...opts,
  });
}

/** Closed (solid) lathe profile for a glass with real wall thickness. */
function solidProfile(outer, wall, base, rimRound = 0.0016) {
  // outer: [[r, y]...] from bottom to rim
  const pts = [];
  const top = outer[outer.length - 1];
  pts.push(new THREE.Vector2(0.0001, 0));
  for (const [r, y] of outer) pts.push(new THREE.Vector2(r, y));
  // rounded rim
  for (let k = 1; k <= 6; k++) {
    const a = (k / 6) * Math.PI;
    pts.push(new THREE.Vector2(top[0] - wall / 2 + Math.cos(a) * wall / 2, top[1] + Math.sin(a) * rimRound));
  }
  for (let i = outer.length - 1; i >= 1; i--) {
    const [r, y] = outer[i];
    if (y < base) break;
    pts.push(new THREE.Vector2(Math.max(0.001, r - wall), y));
  }
  pts.push(new THREE.Vector2(outer[1][0] - wall, base + 0.002));
  pts.push(new THREE.Vector2(0.0001, base));
  return pts;
}

export function cavityProfile(outer, wall, base, inset = 0.0004) {
  const pts = [new THREE.Vector2(0.0001, base + inset)];
  pts.push(new THREE.Vector2(outer[1][0] - wall - inset, base + 0.002 + inset));
  for (const [r, y] of outer) if (y > base + 0.002) pts.push(new THREE.Vector2(Math.max(0.001, r - wall - inset), y));
  const top = outer[outer.length - 1];
  pts.push(new THREE.Vector2(0.0001, top[1]));
  return pts;
}

export class Container {
  constructor({ outer, wall, base, material, liquidColor, segments = 72, capacityScale = 1 }) {
    this.outer = outer; this.wall = wall; this.base = base;
    this.group = new THREE.Group();
    const g = new THREE.LatheGeometry(solidProfile(outer, wall, base), segments);
    g.computeVertexNormals();
    this.glass = new THREE.Mesh(g, material);
    this.glass.castShadow = true; this.glass.receiveShadow = true;
    this.glass.renderOrder = 2;
    this.group.add(this.glass);

    // liquid: cavity volume clipped by a plane
    this.plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    this.capNormal = new THREE.Vector3(0, 1, 0);
    this.liquidMat = liquidMaterial(liquidColor, this.plane, this.capNormal);
    const cg = new THREE.LatheGeometry(cavityProfile(outer, wall, base), 56);
    this.liquid = new THREE.Mesh(cg, this.liquidMat);
    this.liquid.castShadow = false; this.liquid.receiveShadow = true;
    this.group.add(this.liquid);

    // monte-carlo samples of the cavity for the level solver
    const prof = cavityProfile(outer, wall, base);
    const yMin = base, yMax = outer[outer.length - 1][1];
    const radiusAt = (y) => {
      for (let i = 1; i < prof.length - 1; i++) {
        const a = prof[i], b = prof[i + 1];
        if (y >= a.y && y <= b.y) return a.x + (b.x - a.x) * ((y - a.y) / Math.max(1e-6, b.y - a.y));
      }
      return prof[prof.length - 2].x;
    };
    this.radiusAt = radiusAt;
    this.samples = [];
    let vol = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const y = yMin + 0.0025 + Math.random() * (yMax - yMin - 0.0025);
      const R = radiusAt(y);
      const rr = R * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
      // weight by cross-section area so the quantile is volume-correct
      this.samples.push({ p: new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr), w: R * R });
      vol += R * R;
    }
    this.sampleW = vol;
    // analytic capacity (ml)
    let cap = 0; const steps = 200;
    for (let i = 0; i < steps; i++) { const y = yMin + 0.002 + (i + 0.5) / steps * (yMax - yMin - 0.002); const R = radiusAt(y); cap += Math.PI * R * R * ((yMax - yMin - 0.002) / steps); }
    this.capacityMl = cap * 1e6 * capacityScale;
    this.rimY = yMax;
    this.fill = 0; // 0..1 of capacity
    this.slosh = new THREE.Vector2(); this.sloshV = new THREE.Vector2();
    this.prevPos = null; this.prevVel = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  get ml() { return this.fill * this.capacityMl; }
  set ml(v) { this.fill = Math.max(0, Math.min(1, v / this.capacityMl)); }

  /** world-space rim point lowest along gravity (where liquid would pour out) */
  lipPoint(target = new THREE.Vector3()) {
    const up = new THREE.Vector3(0, 1, 0);
    const m = this.group.matrixWorld;
    let best = null, bestY = Infinity;
    const r = this.outer[this.outer.length - 1][0] - this.wall * 0.5;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const p = this._tmp.set(Math.cos(a) * r, this.rimY + 0.001, Math.sin(a) * r).applyMatrix4(m);
      if (p.dot(up) < bestY) { bestY = p.dot(up); best = p.clone(); }
    }
    return target.copy(best);
  }

  update(dt) {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3().setFromMatrixPosition(this.group.matrixWorld);
    // sloshing spring driven by container acceleration
    if (this.prevPos && dt > 0) {
      const vel = pos.clone().sub(this.prevPos).multiplyScalar(1 / dt);
      const acc = vel.clone().sub(this.prevVel).multiplyScalar(1 / dt);
      this.prevVel.copy(vel);
      this.sloshV.x += (-acc.x * 0.006 - this.slosh.x * 90) * dt;
      this.sloshV.y += (-acc.z * 0.006 - this.slosh.y * 90) * dt;
    }
    this.prevPos = pos;
    this.sloshV.multiplyScalar(Math.exp(-2.6 * dt));
    this.slosh.addScaledVector(this.sloshV, dt);
    this.slosh.clampLength(0, 0.35);
    const n = this.capNormal.set(this.slosh.x, 1, this.slosh.y).normalize();

    // solve plane height for current volume
    if (this.fill <= 0.0005) { this.liquid.visible = false; return; }
    this.liquid.visible = true;
    const m = this.group.matrixWorld;
    const hs = this.samples.map((s) => ({ h: this._tmp.copy(s.p).applyMatrix4(m).dot(n), w: s.w }));
    hs.sort((a, b) => a.h - b.h);
    const target = this.fill * this.sampleW;
    let acc = 0, level = hs[hs.length - 1].h;
    for (const s of hs) { acc += s.w; if (acc >= target) { level = s.h; break; } }
    if (this.fill >= 0.999) level += 0.01;
    this.plane.normal.copy(n).negate();
    this.plane.constant = level;
    this.level = level;
  }
}

function liquidMaterial(color, plane, capNormal) {
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.22, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.1,
    sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#fff2c8'),
    emissive: new THREE.Color('#3a2a08'), emissiveIntensity: 0.25,
    side: THREE.DoubleSide, clippingPlanes: [plane], clipShadows: true, envMapIntensity: 0.9,
  });
  const u = { uCapN: { value: new THREE.Vector3() } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCapN = u.uCapN;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCapN;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (!gl_FrontFacing) { normal = normalize(uCapN); }')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb *= 1.08;');
  };
  mat.onBeforeRender = () => {};
  mat.userData.update = (camera) => { u.uCapN.value.copy(capNormal).transformDirection(camera.matrixWorldInverse); };
  return mat;
}

// Factory shapes (metres)
export function makeTumbler(liquidColor) {
  const outer = [[0.0001, 0], [0.029, 0], [0.0305, 0.002], [0.0312, 0.01], [0.0335, 0.06], [0.0355, 0.1], [0.0362, 0.112]];
  return new Container({ outer, wall: 0.0022, base: 0.011, material: glassMaterial({ thickness: 0.003 }), liquidColor });
}
export function makeJar(liquidColor) {
  const outer = [[0.0001, 0], [0.028, 0], [0.0298, 0.003], [0.0302, 0.012], [0.0302, 0.066], [0.0295, 0.071], [0.0272, 0.074], [0.0272, 0.082]];
  return new Container({ outer, wall: 0.0018, base: 0.004, material: glassMaterial({ thickness: 0.0025, attenuationColor: new THREE.Color('#e6f1ee') }), liquidColor });
}
