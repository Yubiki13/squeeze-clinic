import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// A posable right hand (WebXR generic-hand rig) with a forearm and sleeve.
// Joints in the source file are flat; we re-parent each finger into a chain so
// curling a knuckle carries the rest of the finger with it.

const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const SEGS = (f) => (f === 'thumb' ? ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'] : ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']);

export const POSE_GRIP = {
  'index-finger-phalanx-proximal': [-0.85, 0, 0], 'index-finger-phalanx-intermediate': [-1.0, 0, 0], 'index-finger-phalanx-distal': [-0.55, 0, 0],
  'middle-finger-phalanx-proximal': [-0.9, 0, 0], 'middle-finger-phalanx-intermediate': [-1.0, 0, 0], 'middle-finger-phalanx-distal': [-0.55, 0, 0],
  'ring-finger-phalanx-proximal': [-0.95, 0, 0], 'ring-finger-phalanx-intermediate': [-1.0, 0, 0], 'ring-finger-phalanx-distal': [-0.55, 0, 0],
  'pinky-finger-phalanx-proximal': [-1.0, 0, 0], 'pinky-finger-phalanx-intermediate': [-1.0, 0, 0], 'pinky-finger-phalanx-distal': [-0.55, 0, 0],
  'thumb-metacarpal': [-0.5, 0.6, 0.0], 'thumb-phalanx-proximal': [-0.5, 0, 0], 'thumb-phalanx-distal': [-0.4, 0, 0],
};
export const POSE_OPEN = {
  'index-finger-phalanx-proximal': [-0.25, 0, 0], 'index-finger-phalanx-intermediate': [-0.3, 0, 0], 'index-finger-phalanx-distal': [-0.15, 0, 0],
  'middle-finger-phalanx-proximal': [-0.3, 0, 0], 'middle-finger-phalanx-intermediate': [-0.3, 0, 0], 'middle-finger-phalanx-distal': [-0.15, 0, 0],
  'ring-finger-phalanx-proximal': [-0.35, 0, 0], 'ring-finger-phalanx-intermediate': [-0.3, 0, 0], 'ring-finger-phalanx-distal': [-0.15, 0, 0],
  'pinky-finger-phalanx-proximal': [-0.4, 0, 0], 'pinky-finger-phalanx-intermediate': [-0.3, 0, 0], 'pinky-finger-phalanx-distal': [-0.15, 0, 0],
  'thumb-metacarpal': [-0.15, 0.25, 0.0], 'thumb-phalanx-proximal': [-0.2, 0, 0], 'thumb-phalanx-distal': [-0.1, 0, 0],
};

// grip frame: object-local → hand-local. Object +Y (its up axis) runs along the
// hand's -Z (index at top, pinky at bottom); +X points from the object axis to the palm.
export function gripMatrix(radius) {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0));
  const off = new THREE.Vector3(0.013 - radius, -0.03, 0.012);
  m.setPosition(off);
  return m;
}

export class Hand {
  constructor(gltf, { material, sleeveMaterial, cuffColor }) {
    this.root = SkeletonUtils.clone(gltf.scene);
    const J = (n) => this.root.getObjectByName(n);
    this.J = J;
    this.root.updateMatrixWorld(true);
    for (const f of FINGERS) { let prev = J('wrist'); for (const s of SEGS(f)) { const j = J(`${f}-${s}`); prev.attach(j); prev = j; } }
    this.rest = {}; this.root.traverse((o) => { if (o.isBone) this.rest[o.name] = o.quaternion.clone(); });
    this.root.traverse((o) => { if (o.isSkinnedMesh) { o.material = material; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; this.mesh = o; } });

    // forearm continues from the wrist cut (+Y in hand space), then a sleeve
    const wrist = J('wrist').position.clone();
    const arm = new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.0205, 0.0), new THREE.Vector2(0.0215, 0.03), new THREE.Vector2(0.0245, 0.08), new THREE.Vector2(0.028, 0.14), new THREE.Vector2(0.03, 0.2),
    ], 28);
    const forearm = new THREE.Mesh(arm, material);
    forearm.position.set(wrist.x - 0.002, 0.066, wrist.z + 0.002);
    forearm.scale.set(0.78, 1, 1.02);
    forearm.castShadow = true;
    this.root.add(forearm);
    const sl = new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.03, 0.0), new THREE.Vector2(0.034, 0.004), new THREE.Vector2(0.035, 0.02), new THREE.Vector2(0.04, 0.12), new THREE.Vector2(0.046, 0.3),
    ], 32);
    const sleeve = new THREE.Mesh(sl, sleeveMaterial);
    sleeve.position.set(wrist.x - 0.002, 0.066 + 0.055, wrist.z + 0.002);
    sleeve.scale.set(0.85, 1, 1.05);
    sleeve.castShadow = true; sleeve.receiveShadow = true;
    this.root.add(sleeve);
    this.forearm = forearm; this.sleeve = sleeve;
    this.wristLocal = new THREE.Vector3(wrist.x - 0.002, 0.07, wrist.z + 0.002);

    this.group = new THREE.Group();
    this.group.add(this.root);
    this.current = {};
    this.setPose(POSE_OPEN, 1);
  }

  /** blend toward a pose (t = 0..1) */
  setPose(pose, t = 1) {
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const [name, rest] of Object.entries(this.rest)) {
      const v = pose[name] || [0, 0, 0];
      const j = this.J(name); if (!j) continue;
      q.copy(rest).multiply(new THREE.Quaternion().setFromEuler(e.set(v[0], v[1], v[2])));
      j.quaternion.slerp(q, t);
    }
  }
  blendPose(a, b, k) {
    const mix = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[key] || [0, 0, 0], y = b[key] || [0, 0, 0];
      mix[key] = [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
    }
    this.setPose(mix, 1);
  }

  showArm(on) { this.forearm.visible = on; this.sleeve.visible = on; }
  /** world position of the wrist cut and the direction up the forearm */
  wristWorld() {
    this.group.updateMatrixWorld(true);
    const p = this.root.localToWorld(this.wristLocal.clone());
    const dir = this.root.localToWorld(this.wristLocal.clone().add(new THREE.Vector3(0, 0.1, 0))).sub(p).normalize();
    return { p, dir };
  }

  /** place the hand so it grips an object whose grip-frame world matrix is given */
  placeOnGrip(gripWorld, radius) {
    const inv = gripMatrix(radius).invert();
    const m = gripWorld.clone().multiply(inv);
    m.decompose(this.group.position, this.group.quaternion, this.group.scale);
  }
}

// Two-bone arm (shoulder → elbow → wrist) built from tapered sleeve tubes,
// solved each frame with a pole vector so the elbow bends naturally.
export class IKArm {
  constructor(sleeveMat, skinMat, { upper = 0.29, fore = 0.27 } = {}) {
    this.L1 = upper; this.L2 = fore;
    this.group = new THREE.Group();
    const tube = (r0, r1, mat) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 28, 1, true); g.translate(0, 0.5, 0); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; this.group.add(m); return m; };
    this.upper = tube(0.047, 0.041, sleeveMat);
    this.fore = tube(0.04, 0.033, sleeveMat);
    this.wristSkin = tube(0.0215, 0.026, skinMat);
    const ball = (r, mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat); m.castShadow = true; this.group.add(m); return m; };
    this.elbowBall = ball(0.041, sleeveMat);
    this.shoulderBall = ball(0.046, sleeveMat);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.006, 12, 32), sleeveMat); cuff.castShadow = true; this.group.add(cuff); this.cuff = cuff;
    this.elbow = new THREE.Vector3();
  }
  static span(mesh, a, b) {
    const d = b.clone().sub(a); const len = d.length();
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / Math.max(len, 1e-6)));
    mesh.scale.set(1, len, 1);
  }
  solve(shoulder, wrist, pole, wristDir) {
    const d = wrist.clone().sub(shoulder); let dist = d.length();
    const maxR = this.L1 + this.L2 - 0.002; dist = Math.min(dist, maxR);
    const dir = d.normalize();
    const a = (this.L1 * this.L1 - this.L2 * this.L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, this.L1 * this.L1 - a * a));
    const toPole = pole.clone().sub(shoulder); toPole.addScaledVector(dir, -toPole.dot(dir)).normalize();
    this.elbow.copy(shoulder).addScaledVector(dir, a).addScaledVector(toPole, h);
    // the sleeve cuff stops a few cm short of the wrist; bare skin in between
    const cuffAt = wrist.clone().addScaledVector(wristDir, 0.055);
    IKArm.span(this.upper, shoulder, this.elbow);
    IKArm.span(this.fore, this.elbow, cuffAt);
    IKArm.span(this.wristSkin, wrist.clone().addScaledVector(wristDir, -0.012), cuffAt.clone().addScaledVector(wristDir, 0.02));
    this.elbowBall.position.copy(this.elbow);
    this.shoulderBall.position.copy(shoulder);
    this.cuff.position.copy(cuffAt);
    this.cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), cuffAt.clone().sub(this.elbow).normalize());
  }
}
