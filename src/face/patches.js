import * as THREE from 'three';

// A "patch" is a small, finely tessellated piece of skin conformed to the head
// surface around a pimple (same UVs, same material) that we can displace to
// give every pimple real relief, squeeze dimples and a crater after popping.

const _tri = new THREE.Triangle();
const _bary = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

function surfaceSample(bvh, geometry, point, target) {
  const hit = bvh.closestPointToPoint(point, {});
  if (!hit) return null;
  const pos = geometry.attributes.position, nor = geometry.attributes.normal, uv = geometry.attributes.uv, idx = geometry.index;
  const f = hit.faceIndex;
  const i0 = idx.getX(f * 3), i1 = idx.getX(f * 3 + 1), i2 = idx.getX(f * 3 + 2);
  _a.fromBufferAttribute(pos, i0); _b.fromBufferAttribute(pos, i1); _c.fromBufferAttribute(pos, i2);
  _tri.set(_a, _b, _c); _tri.getBarycoord(hit.point, _bary);
  target.p.copy(hit.point);
  target.n.set(0, 0, 0)
    .addScaledVector(_a.fromBufferAttribute(nor, i0), _bary.x)
    .addScaledVector(_b.fromBufferAttribute(nor, i1), _bary.y)
    .addScaledVector(_c.fromBufferAttribute(nor, i2), _bary.z).normalize();
  const ua = new THREE.Vector2().fromBufferAttribute(uv, i0), ub = new THREE.Vector2().fromBufferAttribute(uv, i1), uc = new THREE.Vector2().fromBufferAttribute(uv, i2);
  target.uv.set(0, 0).addScaledVector(ua, _bary.x).addScaledVector(ub, _bary.y).addScaledVector(uc, _bary.z);
  return target;
}

// patches must be wide enough for the extractor loop's ring dent
export function patchRadius(p) {
  const small = p.typeKey === 'blackhead' || p.typeKey === 'papule';
  const loopRoom = (small ? 0.0023 * 1.55 : 0.0048 * 1.4) / 0.05;
  if (p.typeKey === 'blackhead') return Math.max(p.r * 3.2, loopRoom);
  return Math.max(p.haloR * 1.1, p.r * 3.0, loopRoom);
}

/** Check that a patch at this spot would not straddle a UV seam / fold. */
export function patchOk(bvh, geometry, center, normal, radius) {
  const s = { p: new THREE.Vector3(), n: new THREE.Vector3(), uv: new THREE.Vector2() };
  const c = surfaceSample(bvh, geometry, center, { p: new THREE.Vector3(), n: new THREE.Vector3(), uv: new THREE.Vector2() });
  if (!c) return false;
  const t = new THREE.Vector3().crossVectors(normal, Math.abs(normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const bt = new THREE.Vector3().crossVectors(normal, t);
  for (let k = 0; k < 8; k++) {
    const th = (k / 8) * Math.PI * 2;
    const q = center.clone().addScaledVector(t, Math.cos(th) * radius).addScaledVector(bt, Math.sin(th) * radius);
    if (!surfaceSample(bvh, geometry, q, s)) return false;
    if (s.uv.distanceTo(c.uv) > radius * 0.25 + 0.02) return false; // UV jump → seam
    if (s.n.dot(normal) < 0.55) return false; // too curved (fold, nostril…)
    if (s.p.distanceTo(q) > radius * 0.6) return false;
  }
  return true;
}

export function buildPatch(bvh, geometry, p, material) {
  const R = patchRadius(p);
  const rings = p.typeKey === 'blackhead' ? 13 : p.typeKey === 'cyst' ? 20 : 18;
  const segs = p.typeKey === 'blackhead' ? 22 : 40;
  const n = p.normal;
  const t = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const bt = new THREE.Vector3().crossVectors(n, t);
  const count = 1 + rings * segs;
  const base = new Float32Array(count * 3), baseN = new Float32Array(count * 3), uvs = new Float32Array(count * 2);
  const rho = new Float32Array(count), theta = new Float32Array(count);
  const s = { p: new THREE.Vector3(), n: new THREE.Vector3(), uv: new THREE.Vector2() };
  const q = new THREE.Vector3();
  let vi = 0;
  const put = (pt, r, th) => {
    surfaceSample(bvh, geometry, pt, s);
    base.set([s.p.x, s.p.y, s.p.z], vi * 3); baseN.set([s.n.x, s.n.y, s.n.z], vi * 3); uvs.set([s.uv.x, s.uv.y], vi * 2);
    rho[vi] = r; theta[vi] = th; vi++;
  };
  put(p.pos, 0, 0);
  for (let k = 1; k <= rings; k++) {
    const r = R * Math.pow(k / rings, 1.35);
    for (let j = 0; j < segs; j++) {
      const th = (j / segs) * Math.PI * 2;
      q.copy(p.pos).addScaledVector(t, Math.cos(th) * r).addScaledVector(bt, Math.sin(th) * r);
      put(q, r, th);
    }
  }
  const index = [];
  for (let j = 0; j < segs; j++) index.push(0, 1 + j, 1 + ((j + 1) % segs));
  for (let k = 1; k < rings; k++) {
    for (let j = 0; j < segs; j++) {
      const a = 1 + (k - 1) * segs + j, b = 1 + (k - 1) * segs + ((j + 1) % segs);
      const c = 1 + k * segs + j, d = 1 + k * segs + ((j + 1) % segs);
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(baseN.slice(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('basePos', new THREE.BufferAttribute(base, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = false; mesh.receiveShadow = true; // head base casts; avoids acne on tiny domes
  mesh.userData = { base, baseN, rho, theta, rings, segs, R, t, bt };
  mesh.renderOrder = 1;
  p.patch = mesh;
  updatePatch(p, 0);
  return mesh;
}

const bell = (x) => (x < 1 ? (1 - x * x) * (1 - x * x) : 0);

/** Height (model units) of the skin at polar coords for the pimple's current state. */
export function heightAt(p, r, th, time) {
  const pr = p.pressure, pp = p.popped;
  // irregular outline: perturb the radius, not the height, so the apex stays smooth
  const wob = 1 + (0.09 * Math.sin(th * 3 + p.seed * 40) + 0.06 * Math.sin(th * 5 + p.seed * 13)) * Math.min(1, r / (p.r * 0.8));
  const x = r * wob;
  let dome = 0, swell = 0;
  switch (p.typeKey) {
    case 'blackhead': dome = p.r * 0.32 * bell(x / (p.r * 1.35)); swell = 0; break;
    case 'whitehead': dome = p.r * 0.85 * bell(x / (p.r * 1.25)); swell = p.r * 0.12 * bell(x / p.haloR); break;
    case 'papule': dome = p.r * 0.75 * bell(x / (p.r * 1.5)); swell = p.r * 0.15 * bell(x / p.haloR); break;
    case 'pustule': dome = p.r * 0.7 * bell(x / (p.r * 1.25)); swell = p.r * 0.32 * bell(x / (p.haloR * 0.8)); break;
    case 'cyst': dome = p.r * 0.45 * bell(x / (p.r * 1.0)); swell = p.r * 0.75 * bell(x / (p.haloR * 0.8)); break;
  }
  // squeezing: the dome tightens and rises, two finger dimples press in beside it
  dome *= 1 + 0.75 * pr;
  swell *= 1 + 0.4 * pr;
  let dimple = 0;
  if (pr > 0) {
    if (p.loopR) {
      // the extractor loop presses a ring into the skin and forces the contents up
      const Rm = p.loopR, sig = Rm * 0.16 + 0.006;
      dimple -= Math.exp(-((x - Rm) ** 2) / (2 * sig * sig)) * Rm * 0.3 * pr;
      dimple += bell(x / Rm) * Rm * 0.12 * pr;
      dome *= 1 + 0.35 * pr;
    } else {
      const dist = Math.max(p.r * 2.0, 1.2 * 0.02);
      const sig = dist * 0.42;
      for (const off of [0, Math.PI]) {
        const ang = p.dimpleAngle + off;
        const dx = x * Math.cos(th) - dist * Math.cos(ang);
        const dy = x * Math.sin(th) - dist * Math.sin(ang);
        dimple -= Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig)) * dist * 0.28 * pr;
      }
    }
    // tremble of the stressed skin
    dome *= 1 + Math.sin(time * 47 + p.seed * 9) * 0.04 * pr;
  }
  // popping: dome collapses into a crater, swelling slowly subsides
  const crater = -p.r * 0.28 * bell(x / (p.r * 0.95)) * pp;
  const residual = 1 - 0.7 * pp;
  return dome * (1 - pp) + swell * residual + dimple + crater;
}

export function updatePatch(p, time) {
  const m = p.patch; if (!m) return;
  const { base, baseN, rho, theta } = m.userData;
  const pos = m.geometry.attributes.position.array;
  const cnt = rho.length;
  for (let i = 0; i < cnt; i++) {
    const h = heightAt(p, rho[i], theta[i], time);
    pos[i * 3] = base[i * 3] + baseN[i * 3] * h;
    pos[i * 3 + 1] = base[i * 3 + 1] + baseN[i * 3 + 1] * h;
    pos[i * 3 + 2] = base[i * 3 + 2] + baseN[i * 3 + 2] * h;
  }
  m.geometry.attributes.position.needsUpdate = true;
  m.geometry.computeVertexNormals();
  // blend the outer rings back to the head's own normals so the seam is invisible
  const nor = m.geometry.attributes.normal.array;
  const { rings, segs } = m.userData;
  for (let k = rings - 2; k <= rings; k++) {
    const w = k === rings ? 1 : k === rings - 1 ? 0.6 : 0.25;
    for (let j = 0; j < segs; j++) {
      const i = 1 + (k - 1) * segs + j;
      for (let c = 0; c < 3; c++) nor[i * 3 + c] = nor[i * 3 + c] * (1 - w) + baseN[i * 3 + c] * w;
    }
  }
  m.geometry.attributes.normal.needsUpdate = true;
  m.geometry.computeBoundingSphere();
}
