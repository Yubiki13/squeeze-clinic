import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function makeBackdrop(top = '#2a3a3f', mid = '#162227', bottom = '#0a0f11') {
  const c = document.createElement('canvas'); c.width = 16; c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, top); grad.addColorStop(0.55, mid); grad.addColorStop(1, bottom);
  g.fillStyle = grad; g.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// The examination room: Gerald's head under a camera-mounted "headlamp".
export class FaceScene {
  constructor(engine, patient) {
    this.engine = engine;
    this.patient = patient;
    const scene = this.scene = new THREE.Scene();
    scene.background = makeBackdrop();
    scene.environment = engine.envMap;
    scene.environmentIntensity = 0.42;
    scene.add(patient.root);

    const cam = this.camera = new THREE.PerspectiveCamera(30, 1, 0.004, 20);
    cam.position.set(0.0, 0.035, 0.66);

    // headlamp key light follows the camera (like a dermatologist's loupe light)
    const key = this.key = new THREE.DirectionalLight(0xfff1e2, 2.35);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera; sc.left = -0.17; sc.right = 0.17; sc.top = 0.17; sc.bottom = -0.17; sc.near = 0.05; sc.far = 2.5;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.0012;
    scene.add(key, key.target);

    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.6); rim.position.set(-0.6, 0.5, -0.9); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffd8c4, 0.8); rim2.position.set(0.9, 0.2, -0.6); scene.add(rim2);
    const hemi = new THREE.HemisphereLight(0xdfe8f0, 0x3a2a24, 0.55); scene.add(hemi);
    this.keyOffset = new THREE.Vector3(-0.22, 0.28, 0.12);

    const controls = this.controls = new OrbitControls(cam, engine.canvas);
    controls.enableDamping = true; controls.dampingFactor = 0.09;
    controls.minDistance = 0.075; controls.maxDistance = 1.0;
    controls.zoomToCursor = true; controls.zoomSpeed = 1.15; controls.rotateSpeed = 0.75;
    controls.screenSpacePanning = true; controls.panSpeed = 0.8;
    controls.target.set(0, 0.005, 0);
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.enabled = false;
    this.autoSpin = false;

    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this.shakeAmt = 0; this.shakeOffset = new THREE.Vector3();
  }

  shake(amount) { this.shakeAmt = Math.min(0.004, this.shakeAmt + amount); }

  resetCamera() {
    this.camera.position.set(0.0, 0.035, 0.66);
    this.controls.target.set(0, 0.005, 0);
    this.controls.update();
  }

  /** world-size of one screen pixel at the given world point */
  pixelWorld(point) {
    const d = this.camera.position.distanceTo(point);
    return (2 * d * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / window.innerHeight;
  }

  update(dt, t) {
    const c = this.controls;
    if (this.autoSpin) {
      const ang = t * 0.18;
      // orbit the head, framed right of centre so the menu card doesn't cover it
      this.camera.position.set(Math.sin(ang) * 0.66, 0.03 + Math.sin(t * 0.3) * 0.02, Math.cos(ang) * 0.66);
      this.camera.lookAt(0, 0.0, 0);
      if (window.innerWidth > 640) this.camera.rotateY(0.13);
    } else {
      this.camera.position.sub(this.shakeOffset); this.shakeOffset.set(0, 0, 0);
      // keep the orbit centre near the head, and drift it home when zoomed out
      const tgt = c.target;
      if (tgt.length() > 0.14) tgt.setLength(0.14);
      const dist = this.camera.position.distanceTo(tgt);
      if (dist > 0.45 && !this.dragging) tgt.lerp(new THREE.Vector3(0, 0.005, 0), Math.min(1, dt * 1.5 * (dist - 0.45) * 4));
      c.update(dt);
      if (this.shakeAmt > 1e-6) {
        const d = this.camera.position.distanceTo(c.target);
        const k = this.shakeAmt * Math.min(1, d / 0.3);
        this.shakeOffset.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
        this.camera.position.add(this.shakeOffset);
        this.shakeAmt *= Math.exp(-14 * dt);
      }
    }
    // headlamp
    this._v.copy(this.keyOffset).applyQuaternion(this.camera.quaternion);
    this.key.position.copy(this.camera.position).add(this._v);
    this.key.target.position.set(0, 0, 0);
    // view-space light direction for the skin's subsurface term
    const u = this.patient.uniforms;
    const dir = this._v.copy(this.key.position).sub(this.key.target.position).normalize();
    dir.transformDirection(this.camera.matrixWorldInverse);
    u.uKeyDir.value.copy(dir);
    u.uKeyColor.value.copy(this.key.color).multiplyScalar(this.key.intensity * 0.45);
  }
}
