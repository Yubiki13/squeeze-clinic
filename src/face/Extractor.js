import * as THREE from 'three';

// A stainless-steel comedone extractor: a wire loop on a bent neck and a long
// knurled handle. It sits on the skin under the cursor, loop flat against the
// surface, handle leaning off toward the top-right of the screen.

export const LOOPS = {
  small: { R: 0.0023, wire: 0.0003, label: 'Small loop', key: '1' },
  large: { R: 0.0048, wire: 0.00038, label: 'Large loop', key: '2' },
};
export const MAX_REACH = 0.17; // camera must be at least this close (m) to use the tool

function knurlTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff'; g.lineWidth = 3;
  for (let i = -128; i < 256; i += 12) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
    g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 30);
  return t;
}

function buildTool(loop, steel, knurled) {
  const g = new THREE.Group();
  // loop lies in the tool's XZ plane (tool +Y = skin normal)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(loop.R, loop.wire, 14, 64), steel);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  // neck: leaves the loop along +X, rises and bends into the handle direction
  const handleDir = new THREE.Vector3(1, 0.42, 0).normalize();
  const n0 = new THREE.Vector3(loop.R, 0, 0);
  const n3 = new THREE.Vector3(loop.R + 0.009, 0.0035, 0);
  const n4 = n3.clone().addScaledVector(handleDir, 0.012);
  const neckCurve = new THREE.CatmullRomCurve3([n0, new THREE.Vector3(loop.R + 0.002, 0.0002, 0), new THREE.Vector3(loop.R + 0.0055, 0.0012, 0), n3, n4]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 48, loop.wire * 1.25, 10, false), steel);
  g.add(neck);
  // handle: tapered collar → knurled grip → rounded end
  const prof = [[0.0, 0], [0.0007, 0], [0.0011, 0.004], [0.0017, 0.012], [0.0019, 0.016]];
  const collar = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), steel);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0021, 0.085, 24, 1, true), knurled);
  grip.position.y = 0.016 + 0.0425;
  const endCap = new THREE.Mesh(new THREE.SphereGeometry(0.0021, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel);
  endCap.position.y = 0.016 + 0.085;
  const handle = new THREE.Group(); handle.add(collar, grip, endCap);
  handle.position.copy(n4);
  handle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), handleDir);
  g.add(handle);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.ring = ring;
  return g;
}

export class Extractor {
  constructor(scene) {
    this.steel = new THREE.MeshPhysicalMaterial({ color: '#d4d7dc', metalness: 1, roughness: 0.2, envMapIntensity: 1.3, clearcoat: 0.3, clearcoatRoughness: 0.15 });
    const kt = knurlTexture();
    this.knurled = new THREE.MeshPhysicalMaterial({ color: '#c3c6cc', metalness: 1, roughness: 0.38, bumpMap: kt, bumpScale: 1.2, envMapIntensity: 1.2 });
    this.ringMat = this.steel.clone(); // the loop tints a little to show fit
    this.tools = {};
    for (const [k, loop] of Object.entries(LOOPS)) {
      const t = buildTool(loop, this.steel, this.knurled);
      t.userData.ring.material = this.ringMat;
      t.visible = false;
      scene.add(t);
      this.tools[k] = t;
    }
    this.size = 'small';
    this.visible = false;
    this.pos = new THREE.Vector3(); this.normal = new THREE.Vector3(0, 1, 0);
    this.press = 0;       // 0..1 how far the loop is pushed in
    this.lift = 0;        // brief lift after a pop
    this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
  }
  get loop() { return LOOPS[this.size]; }
  setSize(s) { this.size = s; }
  show(on) { this.visible = on; for (const [k, t] of Object.entries(this.tools)) t.visible = on && k === this.size; }

  /** fit feedback on the loop: 'good' | 'bad' | null */
  tint(state) {
    const e = this.ringMat.emissive;
    if (state === 'good') e.setRGB(0.05, 0.32, 0.12); else if (state === 'bad') e.setRGB(0.35, 0.12, 0.02); else e.setRGB(0, 0, 0);
  }

  /** place the tool: loop centre on the skin, oriented by the surface normal and the camera */
  place(point, normal, camera, t) {
    this.pos.copy(point); this.normal.copy(normal).normalize();
    const n = this.normal;
    // handle heads toward the upper-right of the screen
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const d = right.multiplyScalar(0.8).addScaledVector(up, 0.6);
    d.addScaledVector(n, -d.dot(n));
    if (d.lengthSq() < 1e-8) d.set(1, 0, 0).addScaledVector(n, -n.x);
    d.normalize();
    const z = new THREE.Vector3().crossVectors(d, n).normalize();
    this._m.makeBasis(d, n, z);
    this._q.setFromRotationMatrix(this._m);
    const tool = this.tools[this.size];
    // hover just above the skin, push in while squeezing, tiny hand tremor
    const hover = 0.0007 * (1 - this.press) + this.lift * 0.003;
    const depth = -this.press * 0.0011;
    tool.position.copy(point).addScaledVector(n, hover + depth);
    tool.position.x += Math.sin(t * 7.3) * 0.00005; tool.position.y += Math.sin(t * 9.1) * 0.00005;
    tool.quaternion.copy(this._q);
    this.lift = Math.max(0, this.lift - 0.03);
  }
}
