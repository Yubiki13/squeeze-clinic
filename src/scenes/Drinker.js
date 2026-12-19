import * as THREE from 'three';
import { createSkinMaterial } from '../face/skinMaterial.js';

// Dale: an ARKit-blendshape face rig with a skin shader, eyes that look
// around, a knit turtleneck and an expression controller.

function knitNormalTexture() {
  const w = 256, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // vertical ribs + little V-shaped stitches
    const rib = Math.sin((x / w) * Math.PI * 2 * 16);
    const st = Math.sin((y / h) * Math.PI * 2 * 24 + Math.abs(((x % 16) - 8) / 8) * 2.4);
    const nx = rib * 0.55 + st * 0.12, ny = st * 0.35;
    const i = (y * w + x) * 4;
    img.data[i] = 128 + nx * 110; img.data[i + 1] = 128 + ny * 110; img.data[i + 2] = 230; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 4);
  return t;
}

export class Drinker {
  constructor(gltf) {
    const src = gltf.scene;
    this.rig = src;
    this.head = null; this.eyes = []; this.teeth = null;
    src.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.morphTargetDictionary && Object.keys(o.morphTargetDictionary).length > 40) this.head = o;
    });
    this.eyeL = src.getObjectByName('grp_eyeLeft'); this.eyeR = src.getObjectByName('grp_eyeRight');
    this.eyeRest = [this.eyeL.quaternion.clone(), this.eyeR.quaternion.clone()];

    // measure the rig and normalise it to a real head size (metres)
    src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.head);
    const size = box.getSize(new THREE.Vector3());
    this.rawBox = box.clone();
    const s = (0.235 / size.y) * 1.22; // measured: the raw rig is small for an adult head
    this.scale = s;
    this.headGroup = new THREE.Group(); // pivot at the neck
    const inner = new THREE.Group();
    inner.add(src);
    const centre = box.getCenter(new THREE.Vector3());
    src.position.sub(new THREE.Vector3(centre.x, box.min.y + size.y * 0.08, centre.z - size.z * 0.12));
    inner.scale.setScalar(s);
    this.headGroup.add(inner);
    this.inner = inner;
    this.headGroup.updateMatrixWorld(true);

    // skin
    const old = this.head.material;
    this.skin = createSkinMaterial({ map: old.map, normalMap: null, groom: true, extra: { color: new THREE.Color('#f2bea4'), roughness: 0.5, sheen: 0.4 } });
    const u = this.skin.userData.uniforms;
    const unit = this.head.getWorldScale(new THREE.Vector3()).x; // metres per local unit
    u.uFaceMat.value.copy(this.headGroup.matrixWorld).invert().multiply(this.head.matrixWorld);
    u.uObjScale.value = unit;
    u.uPoreFreq.value = 1100 * unit; // ~0.9 mm pore spacing
    u.uPoreStrength.value = 0.7;
    this.skin.userData.unit = unit;
    this.head.material = this.skin;
    // eyes/teeth keep their textures with nicer shading
    src.traverse((o) => {
      if (o.isMesh && o !== this.head) {
        const m = o.material;
        const em = new THREE.MeshPhysicalMaterial({ map: m.map, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.05, color: new THREE.Color('#ffffff'), envMapIntensity: 0.5 });
        if (o.name !== 'mesh_3') {
          // colour the grey iris (hazel-green) and warm the sclera
          em.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
              { float l = dot(diffuseColor.rgb, vec3(0.333));
                float iris = 1.0 - smoothstep(0.55, 0.78, l);
                vec3 irisCol = mix(vec3(0.16, 0.2, 0.09), vec3(0.42, 0.36, 0.16), smoothstep(0.15, 0.45, l));
                diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.84, 0.79, 0.75), irisCol, iris);
                diffuseColor.rgb *= mix(1.0, 0.25, 1.0 - smoothstep(0.12, 0.25, l)); }`);
          };
        }
        o.material = em;
      }
    });

    // knit turtleneck + shoulders
    this.body = new THREE.Group();
    const knit = knitNormalTexture();
    const sweater = new THREE.MeshPhysicalMaterial({ color: '#7d2f34', roughness: 0.92, normalMap: knit, normalScale: new THREE.Vector2(0.9, 0.9), sheen: 0.35, sheenColor: new THREE.Color('#ff9aa0'), sheenRoughness: 0.8 });
    const prof = [
      [0.0, 0.1], [0.05, 0.1], [0.056, 0.094], [0.056, 0.05], [0.055, 0.02], [0.058, 0.0], [0.07, -0.02], [0.1, -0.04], [0.15, -0.065], [0.19, -0.1], [0.205, -0.15], [0.21, -0.4],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const tg = new THREE.LatheGeometry(prof, 72);
    { // round turtleneck on an oval chest
      const pa = tg.attributes.position;
      for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); const k = 0.62 + 0.38 * THREE.MathUtils.smoothstep(y, -0.035, 0.005); pa.setZ(i, pa.getZ(i) * k); }
      tg.computeVertexNormals();
    }
    const torso = new THREE.Mesh(tg, sweater);
    torso.castShadow = true; torso.receiveShadow = true;
    this.body.add(torso);
    // neck (visible when the head tips back)
    this.neckMat = null;
    // folded collar roll
    const roll = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.009, 18, 64), sweater);
    roll.rotation.x = Math.PI / 2; roll.position.y = 0.095;
    roll.castShadow = true;
    roll.visible = false;
    this.body.add(roll);
    this.sweaterMat = sweater;
    const neckGeo = new THREE.CylinderGeometry(0.047, 0.05, 0.11, 32, 1, true);
    this.neckSkin = createSkinMaterial({ map: null, normalMap: null, extra: { color: new THREE.Color('#b98a74'), roughness: 0.55 } });
    this.neckSkin.userData.uniforms.uPoreFreq.value = 1100;
    this.neck = new THREE.Mesh(neckGeo, this.neckSkin);
    this.neck.position.set(0, 0.125, 0.004);
    this.neck.castShadow = true;
    this.body.add(this.neck);

    this.group = new THREE.Group();
    this.group.add(this.body);
    this.group.add(this.headGroup);
    this.headGroup.position.set(0, 0.035, 0.006);

    this.target = {}; this.current = {};
    this.gaze = new THREE.Vector2(); this.gazeTarget = new THREE.Vector2();
    this.blinkT = 2; this.headRot = new THREE.Euler(); this.headRotTarget = new THREE.Euler();
    this.tint = 0; this.tintTarget = 0;
  }

  /** mouth centre in head-group local space (tuned to the rig) */
  mouthLocal() { return new THREE.Vector3(0, 0.069, 0.121); }
  upperLipLocal() { return new THREE.Vector3(0, 0.0765, 0.1215); }
  mouthWorld() { return this.headGroup.localToWorld(this.mouthLocal()); }

  express(map, keepOthers = false) {
    if (!keepOthers) for (const k of Object.keys(this.target)) this.target[k] = 0;
    for (const [k, v] of Object.entries(map)) {
      if (k.endsWith('_')) { this.target[k + 'L'] = v; this.target[k + 'R'] = v; } else this.target[k] = v;
    }
  }

  update(dt, t, speed = 8) {
    const dict = this.head.morphTargetDictionary, inf = this.head.morphTargetInfluences;
    // natural blinking unless an expression drives the lids
    this.blinkT -= dt;
    let blink = 0;
    if (this.blinkT < 0) { if (this.blinkT < -0.14) this.blinkT = 2 + Math.random() * 3; else blink = Math.sin((-this.blinkT / 0.14) * Math.PI); }
    for (const name in dict) {
      let tv = this.target[name] || 0;
      if (name.startsWith('eyeBlink')) tv = Math.max(tv, blink);
      const cur = this.current[name] || 0;
      const nv = cur + (tv - cur) * Math.min(1, dt * (name.startsWith('eyeBlink') && blink > 0 ? 40 : speed));
      this.current[name] = nv; inf[dict[name]] = nv;
    }
    // eyes
    this.gaze.lerp(this.gazeTarget, Math.min(1, dt * 10));
    const gq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.gaze.y, 0, this.gaze.x)); // rig: +X pitches down, +Z yaws to his right
    this.eyeL.quaternion.copy(this.eyeRest[0]).multiply(gq);
    this.eyeR.quaternion.copy(this.eyeRest[1]).multiply(gq);
    // head
    const hr = this.headRot, ht = this.headRotTarget, k = Math.min(1, dt * 5);
    hr.set(hr.x + (ht.x - hr.x) * k, hr.y + (ht.y - hr.y) * k, hr.z + (ht.z - hr.z) * k);
    this.headGroup.rotation.set(hr.x + Math.sin(t * 0.9) * 0.01, hr.y + Math.sin(t * 0.6) * 0.015, hr.z);
    this.tint += (this.tintTarget - this.tint) * Math.min(1, dt * 2);
    const u = this.skin.userData.uniforms;
    u.uTint.value.setRGB(0.72, 1.1, 0.62); u.uTintAmt.value = this.tint;
    u.uTime.value = t;
  }
}
