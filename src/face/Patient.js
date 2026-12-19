import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { LoopSubdivision } from 'three-subdivide';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSkinMaterial } from './skinMaterial.js';
import { sampleSurface, generatePimples, writeUniforms } from './pimples.js';
import { buildPatch, updatePatch, patchOk, patchRadius } from './patches.js';
import { CX, regionOf, REGION_NAMES } from './regions.js';
import { makeRng } from '../core/rng.js';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

// Area-weighted smooth normals shared across UV seams (vertices at the same position).
function smoothNormalsByPosition(g) {
  const pos = g.attributes.position, idx = g.index, n = pos.count;
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const groups = new Map(); const gid = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = key(i); let id = groups.get(k); if (id === undefined) { id = groups.size; groups.set(k, id); } gid[i] = id; }
  const acc = new Float32Array(groups.size * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tri = idx ? idx.count / 3 : n / 3;
  for (let t = 0; t < tri; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    const fn = b.sub(a).cross(c.sub(a)); // length = 2*area → area weighting
    for (const i of [i0, i1, i2]) { const o = gid[i] * 3; acc[o] += fn.x; acc[o + 1] += fn.y; acc[o + 2] += fn.z; }
  }
  const nor = new Float32Array(n * 3); const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { const o = gid[i] * 3; v.set(acc[o], acc[o + 1], acc[o + 2]).normalize(); nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z; }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
}

export const HEAD_SCALE = 0.05; // model units → metres
export const HEAD_CENTER = new THREE.Vector3(CX, 1.45, 0.35); // model space

// Gerald: the scanned head, his skin and his pimples.
export class Patient {
  constructor(gltf, textures) {
    const src = gltf.scene.getObjectByName('LeePerrySmith');
    // one Loop subdivision pass: smoother silhouette for close-up inspection
    this.srcGeometry = src.geometry;
    let g = LoopSubdivision.modify(src.geometry, 1, { split: false, uvSmooth: false, preserveEdges: false });
    g = mergeVertices(g, 1e-5);
    smoothNormalsByPosition(g);
    if (!g.index) { const idx = []; for (let i = 0; i < g.attributes.position.count; i++) idx.push(i); g.setIndex(idx); }
    this.geometry = g;
    g.setAttribute('basePos', g.attributes.position.clone());
    this.bvh = new MeshBVH(g);
    g.boundsTree = this.bvh;

    this.material = createSkinMaterial({ map: textures.color, normalMap: textures.normal, specMap: textures.spec, pimples: true, normalScale: 0.9 });
    this.patchMaterial = createSkinMaterial({
      map: textures.color, normalMap: textures.normal, specMap: textures.spec, pimples: true, normalScale: 0.9,
      extra: { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, shareUniformsWith: this.material,
    });
    this.uniforms = this.material.userData.uniforms;
    this.uniforms.uObjScale.value = HEAD_SCALE;

    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.position.copy(HEAD_CENTER).multiplyScalar(-1);
    this.pivot = new THREE.Group(); // rotates for flinches, sits at head centre
    this.pivot.scale.setScalar(HEAD_SCALE);
    this.pivot.add(this.mesh);
    this.root = new THREE.Group();
    this.root.add(this.pivot);

    this.pimples = [];
    this.candidates = null;
    this.flinch = { v: new THREE.Vector3(), a: new THREE.Vector3() };
    this.time = 0;
  }

  newFace(rng, target = 0) {
    for (const p of this.pimples) { if (p.patch) { this.mesh.remove(p.patch); p.patch.geometry.dispose(); } }
    if (!this.candidates) {
      const ray = new THREE.Ray();
      const visible = (p, n) => {
        // must see open air along the normal and from a cone around it
        for (const off of [[0, 0, 0], [0.35, 0, 0], [-0.35, 0, 0], [0, 0.35, 0], [0, -0.35, 0]]) {
          const d = n.clone().add(new THREE.Vector3(...off)).normalize();
          if (d.dot(n) < 0.5) continue;
          ray.set(p.clone().addScaledVector(n, 0.004), d);
          if (this.bvh.raycastFirst(ray, THREE.DoubleSide, 0, 6)) return false;
        }
        return true;
      };
      this.candidates = sampleSurface(this.geometry, makeRng(424242), 12000, visible);
    } // fixed so a seed always gives the same face
    const canPlace = (pos, n, halo) => patchOk(this.bvh, this.geometry, pos, n, Math.max(halo * 1.1, halo > 0.065 ? 0.135 : 0.06));
    this.pimples = generatePimples(rng, this.candidates, { canPlace, target });
    for (const p of this.pimples) this.mesh.add(buildPatch(this.bvh, this.geometry, p, this.patchMaterial));
    this.hint = 0;
    this.syncUniforms();
  }

  syncUniforms() { writeUniforms(this.uniforms, this.pimples, this.hint > 0); }

  /** world point → model-space point */
  toModel(v) { return this.mesh.worldToLocal(v.clone()); }
  toWorld(v) { return this.mesh.localToWorld(v.clone()); }
  normalToWorld(n) { return n.clone().transformDirection(this.mesh.matrixWorld); }

  /** Raycast the head; returns {point (model), normal (model), region, pimple, dist} or null. */
  pick(raycaster, pixelWorld = 0) {
    raycaster.firstHitOnly = true;
    const hits = raycaster.intersectObject(this.mesh, false);
    if (!hits.length) return null;
    const h = hits[0];
    const point = this.toModel(h.point);
    const normal = h.face ? h.face.normal.clone() : new THREE.Vector3(0, 0, 1);
    const region = regionOf(point, normal);
    let best = null, bestScore = Infinity;
    const tolModel = pixelWorld / HEAD_SCALE;
    for (const p of this.pimples) {
      if (p.state === 'popped') continue;
      const d = p.pos.distanceTo(point);
      const reach = Math.max(p.r * 1.9, tolModel * 12, p.typeKey === 'cyst' ? p.r * 2.4 : 0);
      if (d < reach && d / reach < bestScore) { best = p; bestScore = d / reach; }
    }
    return { point, normal, region, regionName: REGION_NAMES[region] || '', pimple: best, worldPoint: h.point };
  }

  kick(strength = 1) {
    this.flinch.v.x += (Math.random() - 0.5) * 0.9 * strength;
    this.flinch.v.y += (Math.random() - 0.5) * 0.7 * strength;
    this.flinch.v.z += (Math.random() - 0.5) * 0.5 * strength;
  }

  update(dt, t, dirtyPimples) {
    this.time = t;
    // breathing + flinch spring
    const f = this.flinch;
    f.v.addScaledVector(f.a, -60 * dt).multiplyScalar(Math.exp(-9 * dt));
    f.a.addScaledVector(f.v, dt);
    this.pivot.rotation.set(f.a.x * 0.12 + Math.sin(t * 0.7) * 0.004, f.a.y * 0.12 + Math.sin(t * 0.43) * 0.006, f.a.z * 0.08);
    this.pivot.position.y = Math.sin(t * 1.5) * 0.0007;
    for (const p of dirtyPimples) updatePatch(p, t);
    this.uniforms.uTime.value = t;
    if (this.hint > 0) { this.hint = Math.max(0, this.hint - dt); this.uniforms.uHint.value = Math.min(1, this.hint * 1.5); }
    else this.uniforms.uHint.value = 0;
    this.syncUniforms();
  }
}
export { patchRadius };
