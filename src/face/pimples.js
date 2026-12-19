import * as THREE from 'three';
import { MAXP } from './skinMaterial.js';
import { MM, regionOf, spawnAllowed, SPAWN_WEIGHT, REGION_NAMES } from './regions.js';

// Pimple archetypes. Sizes in millimetres; volumes in (comically generous) millilitres.
export const TYPES = {
  blackhead: { id: 0, name: 'Blackhead', r: [0.45, 0.8], halo: [1.6, 2.4], infl: [0.05, 0.18], vol: [0.8, 1.6], hold: [0.55, 0.95] },
  whitehead: { id: 1, name: 'Whitehead', r: [1.05, 1.6], halo: [3.2, 4.6], infl: [0.35, 0.6], vol: [2.6, 4.6], hold: [0.8, 1.3] },
  pustule:   { id: 2, name: 'Pustule', r: [2.3, 3.3], halo: [6.5, 9.0], infl: [0.6, 0.9], vol: [7, 12], hold: [1.2, 1.9] },
  cyst:      { id: 3, name: 'Cyst', r: [3.0, 4.2], halo: [9.5, 12.5], infl: [0.75, 1.0], vol: [20, 30], hold: [1.5, 2.2] },
  papule:    { id: 4, name: 'Cluster pimple', r: [0.65, 1.05], halo: [2.0, 3.0], infl: [0.45, 0.75], vol: [1.4, 2.4], hold: [0.55, 0.95] },
};

const STYLE_BY_TYPE = {
  blackhead: [['plug', 5], ['plugLong', 2], ['grain', 2]],
  whitehead: [['squirt', 3], ['worm', 3], ['ooze', 2], ['spray', 1]],
  pustule: [['squirt', 2], ['worm', 3], ['double', 2], ['spray', 2], ['ooze', 1]],
  cyst: [['cyst', 1]],
  papule: [['squirt', 3], ['ooze', 2], ['worm', 1], ['spray', 1]],
};
const REGION_PREF = {
  blackhead: { nose: 4, chin: 1.6, forehead: 1.2, cheekL: 0.6, cheekR: 0.6, earL: 0.7, earR: 0.7, lip: 0.6 },
  cyst: { jawL: 2, jawR: 2, chin: 1, neck: 1.2, earL: 1, earR: 1, cheekL: 0.6, cheekR: 0.6 },
  pustule: { forehead: 1.4, cheekL: 1.3, cheekR: 1.3, chin: 1.2, jawL: 1, jawR: 1, nose: 0.6, temple: 0.6, neck: 0.5 },
};

// Goo palette — everything collected trends toward the same jar colour.
export const GOO_BASE = new THREE.Color('#e9cf86');
const GOO_VARIANTS = ['#efe0a8', '#e8cc7c', '#e2c46c', '#f1e4b8', '#dcc070', '#e6d08e'];

/** Sample candidate surface points (area weighted) once per head. */
export function sampleSurface(geometry, rng, count = 9000, visible = null) {
  const pos = geometry.attributes.position, nor = geometry.attributes.normal, idx = geometry.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3();
  const cum = new Float32Array(triCount); let total = 0;
  const vi = (t, k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  for (let t = 0; t < triCount; t++) {
    a.fromBufferAttribute(pos, vi(t, 0)); b.fromBufferAttribute(pos, vi(t, 1)); c.fromBufferAttribute(pos, vi(t, 2));
    total += b.clone().sub(a).cross(c.clone().sub(a)).length() * 0.5; cum[t] = total;
  }
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = rng.next() * total; let lo = 0, hi = triCount - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    let u = rng.next(), v = rng.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    a.fromBufferAttribute(pos, vi(lo, 0)); b.fromBufferAttribute(pos, vi(lo, 1)); c.fromBufferAttribute(pos, vi(lo, 2));
    na.fromBufferAttribute(nor, vi(lo, 0)); nb.fromBufferAttribute(nor, vi(lo, 1)); nc.fromBufferAttribute(nor, vi(lo, 2));
    const p = a.clone().multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
    const n = na.clone().multiplyScalar(1 - u - v).addScaledVector(nb, u).addScaledVector(nc, v).normalize();
    const region = regionOf(p, n);
    if (!SPAWN_WEIGHT[region] || !spawnAllowed(p, n)) continue;
    if (visible && !visible(p, n)) continue; // skip interior surfaces (mouth/nasal cavity in the scan)
    out.push({ p, n, region });
  }
  return out;
}

/** Generate a randomized set of pimples (positions in model space). */
export function generatePimples(rng, candidates, { canPlace, target = 0 } = {}) {
  const list = [];
  const counts = {
    blackhead: rng.int(7, 9), whitehead: rng.int(5, 7), pustule: rng.int(3, 4), cyst: rng.int(1, 2),
  };
  const clusters = rng.int(2, 3);

  const fits = (p, halo) => list.every((q) => q.pos.distanceTo(p) > (q.haloR + halo) * 0.62 + (q.r + 0) * 1.2);
  // bucket candidates by region so regions are chosen by weight, not by area
  const byRegion = {};
  for (const c of candidates) (byRegion[c.region] ||= []).push(c);
  const regions = Object.keys(byRegion);
  const pickCandidate = (prefs, halo, filter) => {
    const entries = regions.map((r) => [r, (prefs ? (prefs[r] ?? 0.1) : 1) * SPAWN_WEIGHT[r]]);
    for (let tries = 0; tries < 400; tries++) {
      const pool = byRegion[rng.weighted(entries)];
      const cnd = pool[Math.floor(rng.next() * pool.length)];
      if (filter && !filter(cnd)) continue;
      if (!fits(cnd.p, halo)) continue;
      if (canPlace && !canPlace(cnd.p, cnd.n, halo)) continue;
      return cnd;
    }
    return null;
  };
  const make = (typeKey, cnd, overrides = {}) => {
    const T = TYPES[typeKey];
    const r = rng.range(...T.r) * MM;
    const p = {
      id: list.length, typeKey, type: T.id, typeName: T.name,
      pos: cnd.p.clone(), normal: cnd.n.clone(), region: cnd.region, regionName: REGION_NAMES[cnd.region],
      r, haloR: rng.range(...T.halo) * MM, inflam: rng.range(...T.infl),
      seed: rng.next(), volume: rng.range(...T.vol), hold: rng.range(...T.hold),
      style: rng.weighted(STYLE_BY_TYPE[typeKey]),
      goo: new THREE.Color(rng.pick(GOO_VARIANTS)),
      blood: rng.chance(typeKey === 'blackhead' ? 0.05 : 0.45) ? rng.range(0.4, 1) : rng.range(0, 0.25),
      dimpleAngle: rng.range(0, Math.PI),
      pressure: 0, popped: 0, state: 'intact', stage: 0,
      ...overrides,
    };
    p.stages = p.style === 'cyst' ? 3 : p.style === 'double' ? 2 : 1;
    p.hidden = typeKey === 'blackhead' || cnd.region.startsWith('ear') || (cnd.region === 'neck') || cnd.n.y < -0.45;
    list.push(p);
    return p;
  };

  for (let i = 0; i < counts.cyst; i++) { const c = pickCandidate(REGION_PREF.cyst, 11 * MM); if (c) make('cyst', c); }
  for (let i = 0; i < counts.pustule; i++) { const c = pickCandidate(REGION_PREF.pustule, 7 * MM); if (c) make('pustule', c); }
  for (let k = 0; k < clusters; k++) {
    const c = pickCandidate({ forehead: 1.5, chin: 1.5, cheekL: 1.2, cheekR: 1.2, jawL: 0.8, jawR: 0.8, temple: 0.5 }, 9 * MM);
    if (!c) continue;
    const n = rng.int(3, 4);
    // sprinkle members around the cluster centre by snapping nearby candidates
    const near = candidates.filter((q) => q.p.distanceTo(c.p) < 7 * MM && q.region === c.region);
    let placed = 0;
    for (let tries = 0; tries < 80 && placed < n; tries++) {
      const q = near.length ? near[Math.floor(rng.next() * near.length)] : c;
      if (!list.every((o) => o.pos.distanceTo(q.p) > (o.r + 1.1 * MM) * 2.2 && (o.cluster != null || o.pos.distanceTo(q.p) > o.haloR * 0.9 + 2 * MM))) continue;
      if (canPlace && !canPlace(q.p, q.n, 3 * MM)) continue;
      make('papule', q, { cluster: k }); placed++;
    }
  }
  for (let i = 0; i < counts.whitehead; i++) { const c = pickCandidate(null, 3.6 * MM); if (c) make('whitehead', c); }
  for (let i = 0; i < counts.blackhead; i++) { const c = pickCandidate(REGION_PREF.blackhead, 2 * MM); if (c) make('blackhead', c); }
  if (target > 0) {
    // difficulty: top up with small pimples, or thin out while keeping one of each type
    const fill = ['whitehead', 'blackhead', 'whitehead', 'pustule', 'blackhead'];
    for (let k = 0, tries = 0; list.length < target && tries < 200; tries++) {
      const type = fill[k % fill.length];
      const c = pickCandidate(type === 'blackhead' ? REGION_PREF.blackhead : type === 'pustule' ? REGION_PREF.pustule : null, (type === 'pustule' ? 7 : type === 'blackhead' ? 2 : 3.6) * MM);
      if (c) { make(type, c); k++; }
    }
    if (list.length > target) {
      const keep = new Set();
      for (const type of ['cyst', 'pustule', 'whitehead', 'blackhead', 'papule']) { const q = list.find((x) => x.typeKey === type); if (q && keep.size < target) keep.add(q); }
      const rest = list.filter((x) => !keep.has(x));
      for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      list.splice(0, list.length, ...keep, ...rest.slice(0, target - keep.size));
    }
    list.forEach((q, i) => { q.id = i; });
  }
  return list.slice(0, MAXP);
}

/** Copy pimple state into the skin shader's uniform arrays. */
export function writeUniforms(uniforms, list, hintMask) {
  uniforms.uPCount.value = list.length;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    uniforms.uP0.value[i].set(p.pos.x, p.pos.y, p.pos.z, p.r * (1 + 0.25 * p.pressure));
    uniforms.uP1.value[i].set(p.type, p.seed, p.pressure, p.popped);
    uniforms.uP2.value[i].set(p.haloR, p.inflam, p.blood, hintMask && p.popped < 0.5 ? 1 : 0);
  }
}
