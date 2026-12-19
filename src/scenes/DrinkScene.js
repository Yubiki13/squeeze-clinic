import * as THREE from 'three';
import { makeTumbler } from './glassware.js';
import { Hand, IKArm, POSE_GRIP, POSE_OPEN, gripMatrix } from './hand.js';
import { Drinker } from './Drinker.js';
import { makeTable } from './PourScene.js';
import { makeBackdrop } from './FaceScene.js';
import { createSkinMaterial } from '../face/skinMaterial.js';
import { makeGooMaterial } from '../fx/goo.js';
import { GOO_BASE } from '../face/pimples.js';

const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const GLASS_HOME = new THREE.Vector3(-0.075, 0, -0.07);
const RIM_R = 0.0362;

function bokehTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Finale: Dale picks up the glass, drinks it all, and has a reaction.
export class DrinkScene {
  constructor(engine, assets, audio) {
    this.engine = engine; this.audio = audio;
    const scene = this.scene = new THREE.Scene();
    scene.background = makeBackdrop('#3a2c25', '#221a16', '#100c0a');
    scene.environment = engine.envMap; scene.environmentIntensity = 0.55;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 30);

    const key = new THREE.DirectionalLight(0xffe7d2, 2.6);
    key.position.set(0.55, 0.85, 0.75); key.target.position.set(-0.03, 0.3, -0.25);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera; sc.left = -0.45; sc.right = 0.45; sc.top = 0.5; sc.bottom = -0.4; sc.near = 0.1; sc.far = 3;
    key.shadow.bias = -0.0003; key.shadow.normalBias = 0.003;
    scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xbcd2ff, 2.0); rim.position.set(-0.7, 0.6, -1.0); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffc9a8, 1.0); rim2.position.set(0.8, 0.4, -0.8); scene.add(rim2);
    scene.add(new THREE.HemisphereLight(0xf2e4d8, 0x2a1d16, 0.5));
    this.key = key;

    // cosy out-of-focus background lights
    const bt = bokehTexture();
    const colors = ['#ffc27a', '#ffad66', '#ffd9a0', '#ff9c7a', '#fff0c8'];
    for (let i = 0; i < 26; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, color: colors[i % colors.length], transparent: true, opacity: 0.18 + Math.random() * 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.set(-1.6 + Math.random() * 3.2, 0.2 + Math.random() * 1.1, -2.2 - Math.random() * 1.2);
      sp.scale.setScalar(0.12 + Math.random() * 0.22);
      scene.add(sp);
    }

    const table = makeTable(assets.wood);
    table.position.z = 0.25;
    scene.add(table);

    this.dale = new Drinker(assets.faceRig);
    this.dale.group.position.set(0, 0.33, -0.37);
    scene.add(this.dale.group);

    this.handSkin = createSkinMaterial({ map: null, normalMap: null, extra: { color: new THREE.Color('#eab092'), roughness: 0.52 } });
    const hu = this.handSkin.userData.uniforms; hu.uPoreFreq.value = 1100; hu.uPoreStrength.value = 0.6;
    this.hand = new Hand(assets.hand, { material: this.handSkin, sleeveMaterial: this.dale.sweaterMat });
    this.hand.showArm(false);
    scene.add(this.hand.group);
    this.armR = new IKArm(this.dale.sweaterMat, this.handSkin);
    scene.add(this.armR.group);
    // left hand resting on the table (mirrored right hand)
    this.handL = new Hand(assets.hand, { material: this.handSkin, sleeveMaterial: this.dale.sweaterMat });
    this.handL.showArm(false);
    this.handL.setPose(POSE_OPEN, 1);
    const restL = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.3, 0, -0.95).normalize(), new THREE.Vector3(-0.95, 0, -0.3).normalize());
    restL.setPosition(-0.155, 0.013, -0.09);
    const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
    mirror.multiply(restL).decompose(this.handL.group.position, this.handL.group.quaternion, this.handL.group.scale);
    scene.add(this.handL.group);
    this.armL = new IKArm(this.dale.sweaterMat, this.handSkin);
    scene.add(this.armL.group);

    this.glass = makeTumbler(GOO_BASE.clone());
    scene.add(this.glass.group);

    // the goo moustache that appears after drinking
    this.stache = new THREE.Group();
    const gm = makeGooMaterial({ color: GOO_BASE.clone() });
    for (let i = 0; i < 9; i++) {
      const k = i / 8 - 0.5;
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), gm);
      b.position.set(k * 0.042, 0.0045 - Math.abs(k) * 0.006 + (Math.random() - 0.5) * 0.002, 0.0025 - Math.abs(k) * 0.012);
      b.scale.set(0.006 + Math.random() * 0.002, 0.0026 + Math.random() * 0.001, 0.0035);
      this.stache.add(b);
    }
    const drip = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), gm);
    drip.position.set(0.012, -0.004, 0.002); drip.scale.set(0.0022, 0.004, 0.0022);
    this.stache.add(drip);
    this.stache.visible = false;
    this.stache.position.copy(this.dale.upperLipLocal());
    this.dale.headGroup.add(this.stache);

    this.restHand = new THREE.Matrix4().compose(
      new THREE.Vector3(-0.165, 0.013, -0.1),
      new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.3, 0, -0.95).normalize(), new THREE.Vector3(-0.95, 0, 0.3).normalize())),
      new THREE.Vector3(1, 1, 1));
    this.gripYaw = Math.atan2(-0.4, -0.92);
    this.onEnd = null;
    this.t = 0; this.phase = 'idle';
  }

  start(ml, fill) {
    this.ml = ml;
    this.glass.fill = Math.max(0.25, Math.min(0.95, fill || 0.5));
    this.t = 0; this.phase = 'look'; this.ended = false; this.camPos = null;
    this.stache.visible = false; this.stache.scale.setScalar(1);
    this.dale.express({});
    this.dale.tintTarget = 0; this.dale.tint = 0;
    this.dale.headRotTarget.set(0, 0, 0);
    this.drinkTilt = -0.25; this.emptyAt = null; this.gulpT = 0;
    this.hand.setPose(POSE_OPEN, 1);
    this.setGlassOnTable();
    this.cues = new Set();
    this.caption('');
    document.getElementById('btn-skip').classList.remove('hidden');
  }

  caption(text, who = 'Dale') {
    const c = document.getElementById('caption');
    if (!text) { c.classList.remove('show'); return; }
    c.innerHTML = who ? `<span class="who">${who}:</span>${text}` : text;
    c.classList.add('show');
  }
  once(key, fn) { if (!this.cues.has(key)) { this.cues.add(key); fn(); } }

  setGlassOnTable() {
    this.glass.group.position.copy(GLASS_HOME);
    this.glass.group.quaternion.identity();
  }

  /** glass world matrix with its rim (nearest Dale) touching the lower lip, tilted by `tilt` */
  glassAtMouth(tilt) {
    const mouth = this.dale.mouthWorld();
    const headQ = this.dale.headGroup.getWorldQuaternion(new THREE.Quaternion());
    // lip contact point: slightly below the mouth centre, in front of the lips
    const contact = mouth.clone().add(new THREE.Vector3(0, -0.008, 0.006).applyQuaternion(headQ));
    const rimLocal = new THREE.Vector3(0, this.glass.rimY, -RIM_R + 0.001);
    const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    const pos = contact.clone().sub(rimLocal.clone().applyQuaternion(R));
    return { pos, q: R };
  }

  gripWorld() {
    this.glass.group.updateMatrixWorld(true);
    const g = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.048, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.gripYaw), new THREE.Vector3(1, 1, 1));
    return this.glass.group.matrixWorld.clone().multiply(g);
  }

  placeHand(blendToGrip, fingers) {
    const gw = this.gripWorld();
    const target = gw.clone().multiply(gripMatrix(RIM_R - 0.003).invert());
    const a = new THREE.Vector3(), qa = new THREE.Quaternion(), s = new THREE.Vector3();
    const b = new THREE.Vector3(), qb = new THREE.Quaternion();
    this.restHand.decompose(a, qa, s); target.decompose(b, qb, s);
    const k = ease(blendToGrip);
    const pos = a.clone().lerp(b, k); pos.y += Math.sin(k * Math.PI) * 0.05;
    this.hand.group.position.copy(pos);
    this.hand.group.quaternion.copy(qa).slerp(qb, k);
    this.hand.blendPose(POSE_OPEN, POSE_GRIP, ease(fingers));
  }

  solveArms() {
    const g = this.dale.group;
    g.updateMatrixWorld(true);
    const shR = g.localToWorld(new THREE.Vector3(-0.15, -0.1, -0.005));
    const shL = g.localToWorld(new THREE.Vector3(0.15, -0.1, -0.005));
    const wr = this.hand.wristWorld();
    this.armR.solve(shR, wr.p, shR.clone().add(new THREE.Vector3(-0.12, -0.4, 0.04)), wr.dir);
    const wl = this.handL.wristWorld();
    this.armL.solve(shL, wl.p, shL.clone().add(new THREE.Vector3(0.12, -0.4, 0.04)), wl.dir);
  }

  skip() {
    if (this.ended) return;
    this.ended = true;
    this.audio.burp();
    this.caption('');
    if (this.onEnd) this.onEnd();
  }

  update(dt, t) {
    this.t += dt;
    const T = this.t, d = this.dale, A = this.audio;
    const phase = this.phase;

    // ---- choreography ----------------------------------------------------
    if (phase === 'look') {
      this.once('look', () => { d.express({ browInnerUp: 0.45, mouthSmile_: 0.15 }); d.gazeTarget.set(0.14, -0.3); d.headRotTarget.set(0.14, -0.08, 0); this.caption('Oh! Is that… a banana smoothie? For me?'); A.voice('ooh', 0.5, 140); });
      if (T > 1.4) this.once('smile', () => d.express({ mouthSmile_: 0.6, cheekSquint_: 0.3, browInnerUp: 0.2 }));
      this.placeHand(0, 0);
      if (T > 2.6) { this.phase = 'reach'; this.t = 0; }
    } else if (phase === 'reach') {
      this.placeHand(Math.min(1, T / 1.0), Math.max(0, (T - 0.65) / 0.4));
      if (T > 1.15) { this.phase = 'lift'; this.t = 0; this.caption(''); A.clink(); }
    } else if (phase === 'lift') {
      const k = ease(T / 1.25);
      const { pos, q } = this.glassAtMouth(-0.28);
      const home = GLASS_HOME.clone();
      this.glass.group.position.copy(home.lerp(pos, k));
      this.glass.group.position.y += Math.sin(k * Math.PI) * 0.03;
      this.glass.group.quaternion.identity().slerp(q, k);
      d.gazeTarget.set(0, -0.25 + k * 0.1);
      d.headRotTarget.set(0.12 - k * 0.1, -0.04 * (1 - k), 0);
      if (T > 0.8) this.once('open', () => d.express({ jawOpen: 0.16, mouthFunnel: 0.45, mouthPucker: 0.2, browInnerUp: 0.3 }));
      this.placeHand(1, 1);
      if (T > 1.25) { this.phase = 'drink'; this.t = 0; this.drinkTilt = -0.28; }
    } else if (phase === 'drink') {
      this.once('drink', () => { d.express({ jawOpen: 0.14, mouthFunnel: 0.55, mouthPucker: 0.25, eyeBlink_: 1, browInnerUp: 0.2 }); this.caption('*gulp* … *gulp* … *gulp*', ''); });
      // tilt further whenever the liquid isn't reaching the lip
      const flowing = this.drainFlow > 0;
      this.drinkTilt = Math.max(-1.85, this.drinkTilt - dt * (flowing ? 0.22 : 0.9));
      const back = Math.min(0.42, Math.max(0, (-this.drinkTilt - 0.5) * 0.4));
      d.headRotTarget.set(-back, 0, 0);
      const { pos, q } = this.glassAtMouth(this.drinkTilt);
      this.glass.group.position.copy(pos); this.glass.group.quaternion.copy(q);
      this.placeHand(1, 1);
      if (flowing) { this.gulpT -= dt; if (this.gulpT <= 0) { this.gulpT = 0.5; A.gulp(); d.headGroup.position.y = 0.035 - 0.002; } }
      d.headGroup.position.y += (0.035 - d.headGroup.position.y) * Math.min(1, dt * 8);
      if (this.glass.fill <= 0.002 && this.emptyAt == null) this.emptyAt = T;
      if (this.emptyAt != null && T - this.emptyAt > 0.45) { this.phase = 'lower'; this.t = 0; this.lowerFrom = { pos: this.glass.group.position.clone(), q: this.glass.group.quaternion.clone() }; this.caption(''); }
    } else if (phase === 'lower') {
      const k = ease(T / 1.0);
      this.glass.group.position.copy(this.lowerFrom.pos).lerp(GLASS_HOME, k);
      this.glass.group.position.y += Math.sin(k * Math.PI) * 0.04;
      this.glass.group.quaternion.copy(this.lowerFrom.q).slerp(new THREE.Quaternion(), k);
      d.headRotTarget.set(0, 0, 0);
      this.once('stache', () => { this.stache.visible = true; d.express({ mouthClose: 0.3, mouthPress_: 0.4 }); });
      if (k >= 1) this.once('thud', () => A.thud());
      this.placeHand(T < 1.0 ? 1 : 1 - (T - 1.0) / 0.8, T < 1.0 ? 1 : 1 - (T - 1.0) / 0.5);
      if (T > 1.85) { this.phase = 'freeze'; this.t = 0; }
    } else if (phase === 'freeze') {
      this.placeHand(0, 0);
      this.once('freeze', () => { d.express({ eyeWide_: 1, browOuterUp_: 0.5, mouthPress_: 0.6 }); d.gazeTarget.set(0, 0); this.caption('…'); });
      if (T > 1.1) { this.phase = 'gag'; this.t = 0; }
    } else if (phase === 'gag') {
      this.placeHand(0, 0);
      this.once('gag', () => {
        d.express({ noseSneer_: 1, browDown_: 1, mouthUpperUp_: 0.75, mouthFrown_: 0.7, eyeSquint_: 1, cheekPuff: 0.65, mouthRollLower: 0.3 });
        d.tintTarget = 0.6; A.gag(); this.caption('Hrrk— that is NOT banana.');
      });
      d.headRotTarget.set(0.08, Math.sin(T * 26) * 0.07 * Math.max(0, 1 - T / 1.6), Math.sin(T * 19) * 0.03 * Math.max(0, 1 - T / 1.6));
      if (T > 1.3) this.once('gag2', () => d.express({ noseSneer_: 0.8, browDown_: 0.8, mouthFrown_: 0.9, eyeSquint_: 0.9, cheekPuff: 0.9, mouthClose: 0.5 }));
      if (T > 2.3) { this.phase = 'think'; this.t = 0; }
    } else if (phase === 'think') {
      this.placeHand(0, 0);
      this.once('think', () => { d.express({ mouthPucker: 0.5, browInnerUp: 0.7, eyeLookUp_: 0.5, tongueOut: 0.0 }); d.tintTarget = 0; d.gazeTarget.set(0.2, 0.25); d.headRotTarget.set(-0.08, 0.15, 0.06); this.caption('…hmm.'); A.voice('mmm', 0.9, 110); });
      if (T > 0.9) this.once('lick', () => d.express({ tongueOut: 0.55, jawOpen: 0.12, browInnerUp: 0.5, mouthRollUpper: 0.2 }, true));
      if (T > 1.1) { const s = Math.max(0, 1 - (T - 1.1) / 0.7); this.stache.scale.setScalar(Math.max(0.001, s)); }
      if (T > 2.0) this.once('unlick', () => d.express({ tongueOut: 0, jawOpen: 0, mouthPucker: 0.3, browInnerUp: 0.4 }));
      if (T > 2.4) { this.phase = 'verdict'; this.t = 0; this.stache.visible = false; }
    } else if (phase === 'verdict') {
      this.placeHand(0, 0);
      this.once('verdict', () => { d.express({ mouthSmile_: 1, cheekSquint_: 0.7, eyeSquint_: 0.45, browOuterUp_: 0.35, jawOpen: 0.08 }); d.gazeTarget.set(0, 0); d.headRotTarget.set(0.02, -0.05, -0.05); A.burp(); this.caption('Chunky. Same again tomorrow?'); });
      if (T > 3.2 && !this.ended) { this.ended = true; document.getElementById('btn-skip').classList.add('hidden'); if (this.onEnd) this.onEnd(); }
    }

    d.update(dt, t, phase === 'gag' ? 12 : 7);
    this.dale.headGroup.updateMatrixWorld(true);
    this.solveArms();

    // drink drain: liquid that reaches the lip goes into Dale
    this.glass.update(dt);
    this.drainFlow = 0;
    if (phase === 'drink' && this.glass.liquid.visible && this.glass.level != null) {
      const lip = this.glass.lipPoint();
      const head = this.glass.level - lip.dot(this.glass.capNormal);
      if (head > -0.002) {
        const rate = Math.min(0.5, 0.06 + Math.max(0, head) * 18); // fill fraction per second
        this.glass.fill = Math.max(0, this.glass.fill - rate * dt);
        this.drainFlow = rate;
      }
    }
    this.glass.liquidMat.userData.update(this.camera);

    // camera: wide while he reaches, medium while drinking, close-up for the reaction
    const shots = {
      wide: [new THREE.Vector3(0.2, 0.37, 1.02), new THREE.Vector3(-0.035, 0.25, -0.2), 34],
      mid: [new THREE.Vector3(0.15, 0.45, 0.68), new THREE.Vector3(-0.03, 0.39, -0.3), 32],
      close: [new THREE.Vector3(0.07, 0.47, 0.22), new THREE.Vector3(0.0, 0.445, -0.33), 30],
    };
    const want = { look: 'wide', reach: 'wide', lift: 'mid', drink: 'mid', lower: 'mid', freeze: 'close', gag: 'close', think: 'close', verdict: 'close' }[phase] || 'wide';
    const [cp, cl, cf] = shots[want];
    if (!this.camPos) { this.camPos = cp.clone(); this.camLook = cl.clone(); this.camFov = cf; }
    const ck = Math.min(1, dt * (want === 'close' ? 2.2 : 1.4));
    this.camPos.lerp(cp, ck); this.camLook.lerp(cl, ck); this.camFov += (cf - this.camFov) * ck;
    this.camera.position.copy(this.camPos).add(new THREE.Vector3(Math.sin(t * 0.5) * 0.003, Math.sin(t * 0.7) * 0.002, 0));
    if (phase === 'gag' && this.t < 1.2) this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * 0.003, (Math.random() - 0.5) * 0.003, 0));
    this.camera.fov = this.camFov; this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.camLook);
  }
}
