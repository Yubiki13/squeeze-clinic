import * as THREE from 'three';
import { heightAt } from './patches.js';
import { HEAD_SCALE } from './Patient.js';
import { LOOPS, MAX_REACH } from './Extractor.js';

const DARK_TIP = new THREE.Color('#2a2016');
const BLOOD = new THREE.Color('#7a1610');
const GERALD_LINES = ['Ow!', 'Ahh — careful!', 'Was that a big one?', 'My date is in two hours…', 'Oof.', "Don't waste any!", 'Is it meant to be that colour?', 'Keep going, doc.', 'I felt that in my soul.', 'Mother never did it like this.'];

const rand = (a, b) => a + Math.random() * (b - a);
function tilt(dir, maxAngle) {
  const t = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const b = new THREE.Vector3().crossVectors(dir, t);
  const a = Math.random() * Math.PI * 2, r = Math.random() * maxAngle;
  return dir.clone().multiplyScalar(Math.cos(r)).addScaledVector(t, Math.sin(r) * Math.cos(a)).addScaledVector(b, Math.sin(r) * Math.sin(a)).normalize();
}

// Pointer interaction with the face using the extractor tool: zoom in, centre
// the loop over a pimple, press and hold to push it in until the pimple pops.
export class PopController {
  constructor({ patient, face, goo, audio, ui, stage, extractor }) {
    Object.assign(this, { patient, face, goo, audio, ui, stage, extractor });
    this.tool = { visible: false, aligned: false, pimple: null, reason: '' };
    this.smoothN = new THREE.Vector3(0, 0, 1);
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.active = null;     // pimple being squeezed
    this.bursts = [];       // running pop programs
    this.dirty = new Set(); // pimples whose patch geometry must update
    this.enabled = false;
    this.lastLine = -10;
    this.pointer = { x: 0, y: 0, down: false };
    this.onPopped = null;   // (pimple) => void, when its final stage finishes
    this.taughtHold = false;

    stage.addEventListener('pointerdown', (e) => this.down(e), { capture: true });
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
  }

  reset() { this.active = null; this.bursts.length = 0; this.dirty.clear(); this.audio.squeezeStop(); this.ui.pressure(null); this.extractor.show(false); this.extractor.press = 0; }

  setLoop(size) {
    if (this.active) return;
    this.extractor.setSize(size);
    this.extractor.show(this.tool.visible);
    this.ui.toolChip(size);
    this.audio.clink && this.audio.clink();
  }

  pickAt(x, y) {
    this.mouse.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.mouse, this.face.camera);
    const res = this.patient.pick(this.raycaster, 0);
    if (res) {
      const px = this.face.pixelWorld(res.worldPoint);
      return this.patient.pick(this.raycaster, px);
    }
    return null;
  }

  down(e) {
    if (!this.enabled || e.button !== 0 || e.shiftKey) return;
    this.pointer = { x: e.clientX, y: e.clientY, down: false };
    this.updateTool(performance.now() / 1000);
    this.pointer.down = true;
    const st = this.tool;
    if (!st.visible || !st.pimple) return; // drag rotates as usual
    e.stopPropagation(); e.preventDefault();
    this.consumed = true; // this press belongs to the tool (not a camera drag)
    if (!st.aligned) { this.ui.toast(st.reason); this.audio.thud(); return; }
    const p = st.pimple;
    this.active = p; p.state = 'squeezing';
    p.loopR = this.extractor.loop.R / HEAD_SCALE; // loop radius in model units, for the skin ring dent
    this.lock = { pos: st.point.clone(), n: st.normal.clone(), x: e.clientX, y: e.clientY };
    this.face.controls.enabled = false;
    this.audio.squeezeStart(p.typeKey === 'cyst' ? 1.8 : p.typeKey === 'pustule' ? 1.3 : 1);
    this.audio.clink();
    this.pressStart = performance.now();
    this.stage.setPointerCapture?.(e.pointerId);
  }
  move(e) {
    this.pointer.x = e.clientX; this.pointer.y = e.clientY;
    if (!this.enabled) return;
    if (this.active && this.active.state === 'squeezing' && this.lock) {
      this.ui.pressure(this.active.pressure, this.lock.x, this.lock.y);
      // keep the loop still: drifting off makes it slip
      if (Math.hypot(e.clientX - this.lock.x, e.clientY - this.lock.y) > 30) this.slip();
      return;
    }
    if (this.pointer.down) { this.ui.hover(null); return; }
  }
  slip() {
    const p = this.active; if (!p) return;
    this.active = null; p.state = 'intact';
    this.audio.squeezeStop(); this.audio.squelch(0.4);
    this.ui.pressure(null); this.ui.toast('The loop slipped! Keep it still.');
    this.patient.kick(0.15);
    if (this.enabled) this.face.controls.enabled = true;
  }
  up() {
    this.pointer.down = false;
    this.consumed = false;
    // always hand the camera back on release (a pop can finish while the button is still held)
    if (this.enabled) this.face.controls.enabled = true;
    if (!this.active) return;
    const p = this.active; this.active = null;
    if (p.state === 'squeezing') {
      p.state = 'intact';
      if (!this.taughtHold && performance.now() - this.pressStart < 300) { this.taughtHold = true; this.ui.toast('Press and hold to squeeze!'); }
    }
    this.audio.squeezeStop();
    this.ui.pressure(null);
    if (this.enabled) this.face.controls.enabled = true;
  }

  update(dt, t) {
    if (this.enabled) this.updateTool(t);
    else this.extractor.show(false);
    // squeezing
    const p = this.active;
    if (p && p.state === 'squeezing') {
      const rate = 1 / (p.hold * (p.stages > 1 ? 0.8 : 1));
      p.pressure = Math.min(1.05, p.pressure + dt * rate * (0.85 + 0.3 * Math.random()));
      this.audio.squeezeUpdate(p.pressure);
      if (this.lock) this.ui.pressure(p.pressure, this.lock.x, this.lock.y);
      if (p.pressure > 0.55 && Math.random() < dt * 6 * p.pressure) this.patient.kick(0.05 * p.pressure);
      this.face.shake(0.00025 * p.pressure * (p.typeKey === 'cyst' ? 2 : 1));
      if (p.pressure >= 1) this.burst(p);
    }
    for (const q of this.patient.pimples) {
      if (q !== this.active && q.state === 'intact' && q.pressure > 0) q.pressure = Math.max(q.stage > 0 ? 0.0 : 0, q.pressure - dt * 1.6);
      if (q.pressure > 0 || q.state === 'bursting' || (q.popAnim != null && q.popAnim < 1)) this.dirty.add(q);
    }
    // popped crater animation
    for (const q of this.patient.pimples) {
      if (q.popAnim != null && q.popAnim < 1) { q.popAnim = Math.min(1, q.popAnim + dt * 2.5); q.popped = q.popBase + (q.popTarget - q.popBase) * q.popAnim; }
    }
    // running burst programs
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]; b.t += dt;
      while (b.events.length && b.events[0].at <= b.t) b.events.shift().fn();
      if (!b.events.length) this.bursts.splice(i, 1);
    }
    const out = [...this.dirty]; this.dirty.clear();
    return out;
  }

  // ---- the extractor -------------------------------------------------------
  updateTool(t) {
    const ex = this.extractor, st = this.tool, cam = this.face.camera;
    // locked in place while pushing / popping
    if (this.active && (this.active.state === 'squeezing' || this.active.state === 'bursting') && this.lock) {
      ex.press += ((this.active.state === 'squeezing' ? this.active.pressure : 0) - ex.press) * 0.35;
      ex.show(true); ex.place(this.lock.pos, this.lock.n, cam, t);
      this.ui.hover(null);
      return;
    }
    ex.press *= 0.7;
    const hit = this.pickAt(this.pointer.x, this.pointer.y);
    st.visible = false; st.aligned = false; st.pimple = null;
    this.ui.region(hit ? hit.regionName : '');
    if (!hit || (this.pointer.down && !this.consumed)) {
      ex.show(false); this.stage.style.cursor = this.pointer.down ? 'grabbing' : 'grab';
      if (!hit) this.ui.hover(null);
      return;
    }
    const loop = ex.loop;
    // nearest intact pimple around the cursor
    let best = null, bestD = Infinity;
    for (const p of this.patient.pimples) {
      if (p.state !== 'intact') continue;
      const d = p.pos.distanceTo(hit.point) * HEAD_SCALE;
      const reach = Math.max(loop.R * 1.6, p.r * HEAD_SCALE * 2.2);
      if (d < reach && d < bestD) { best = p; bestD = d; }
    }
    const dist = cam.position.distanceTo(hit.worldPoint);
    if (dist > MAX_REACH) {
      ex.show(false);
      this.stage.style.cursor = 'grab';
      this.ui.hover(best || hit.pimple ? 'Zoom in closer to use the extractor' : null, this.pointer.x, this.pointer.y, 'info');
      return;
    }
    // surface frame under the cursor (smoothed so the tool doesn't jitter on facets)
    const nW = this.patient.normalToWorld(hit.normal);
    this.smoothN.lerp(nW, 0.35).normalize();
    const point = hit.worldPoint.clone();
    st.visible = true; st.point = point; st.normal = this.smoothN.clone();
    this.stage.style.cursor = 'none';
    let label = null, kind = 'info';
    if (best) {
      const pw = this.patient.toWorld(best.pos);
      let off = point.distanceTo(pw);
      if (off < loop.R * 1.3) { point.lerp(pw, 0.45); off = point.distanceTo(pw); } // gentle snap
      // what the loop has to fit around: the dome (or, for a cyst, its small head)
      const pimpleW = best.r * HEAD_SCALE * (best.typeKey === 'cyst' ? 0.6 : 1.25);
      const small = best.typeKey === 'blackhead' || best.typeKey === 'papule';
      const tooTight = pimpleW > loop.R * 0.92;
      const tooLoose = small && ex.size === 'large';
      const tol = Math.max(loop.R - pimpleW, loop.R * 0.28) * 0.85;
      st.pimple = best;
      const left = best.stages > 1 ? ` · ${best.stages - best.stage} squeeze${best.stages - best.stage > 1 ? 's' : ''} left` : '';
      if (tooTight) { st.reason = `Too big for the small loop — press ${LOOPS.large.key}`; label = `${best.typeName}${left} · needs the large loop (${LOOPS.large.key})`; kind = 'bad'; }
      else if (tooLoose) { st.reason = `Loop too big to grip it — press ${LOOPS.small.key}`; label = `${best.typeName} · needs the small loop (${LOOPS.small.key})`; kind = 'bad'; }
      else if (off > tol) { st.reason = 'Centre the loop over the pimple first'; label = `${best.typeName}${left} · centre the loop`; kind = 'info'; }
      else { st.aligned = true; label = `${best.typeName}${left} · press and hold`; kind = 'good'; }
    }
    ex.tint(st.pimple ? (st.aligned ? 'good' : (kind === 'bad' ? 'bad' : null)) : null);
    ex.show(true);
    ex.place(point, this.smoothN, cam, t);
    this.ui.hover(label, this.pointer.x, this.pointer.y, kind);
  }

  // ---- bursting ------------------------------------------------------------
  opening(p) {
    const h = heightAt(p, 0, 0, 0);
    const local = p.pos.clone().addScaledVector(p.normal, h * 0.9);
    return { pos: this.patient.toWorld(local), n: this.patient.normalToWorld(p.normal) };
  }

  burst(p) {
    p.state = 'bursting';
    this.extractor.lift = 1;
    this.audio.squeezeStop();
    this.ui.pressure(null);
    const big = { blackhead: 0.5, papule: 0.7, whitehead: 0.9, pustule: 1.4, cyst: 2 }[p.typeKey];
    this.audio.pop(big);
    this.patient.kick(0.35 * big);
    this.face.shake(0.0015 * big);
    const finalStage = p.stage >= p.stages - 1;
    const program = this.buildProgram(p, p.stage);
    // crater opens partly each stage, fully on the last
    p.popBase = p.popped; p.popTarget = finalStage ? 1 : Math.min(0.85, p.popped + 0.35); p.popAnim = 0;
    const events = program.events.sort((a, b) => a.at - b.at);
    const end = (events.length ? events[events.length - 1].at : 0) + 0.15;
    events.push({ at: end, fn: () => {
      p.pressure = 0;
      if (finalStage) {
        p.state = 'popped';
        this.onPopped && this.onPopped(p);
      } else {
        p.stage++; p.state = 'intact';
        this.ui.toast(`${p.typeName}: ${p.stages - p.stage} more squeeze${p.stages - p.stage > 1 ? 's' : ''}!`);
      }
      if (this.active === p) this.active = null;
      p.loopR = 0;
      if (this.enabled && !this.pointer.down) this.face.controls.enabled = true;
    } });
    this.bursts.push({ t: 0, events });
    if (program.toast) this.ui.toast(program.toast);
    const now = performance.now() / 1000;
    if (now - this.lastLine > 7 && Math.random() < 0.5 + big * 0.15) { this.lastLine = now; this.ui.say(GERALD_LINES[Math.floor(Math.random() * GERALD_LINES.length)]); }
  }

  buildProgram(p, stage) {
    const ev = [];
    const at = (t, fn) => ev.push({ at: t, fn });
    const rW = p.r * HEAD_SCALE; // world radius of the head
    const sz = Math.sqrt(rW / 0.0012);
    const goo = p.goo;
    const vol = p.volume;
    const bloodC = goo.clone().lerp(BLOOD, 0.55);
    let style = p.style, share = 1, toast = null;
    if (style === 'double') { style = stage === 0 ? 'squirt' : 'worm'; share = stage === 0 ? 0.35 : 0.65; }
    if (style === 'cyst') { style = ['ooze', 'worm', 'squirt'][stage]; share = [0.25, 0.45, 0.3][stage]; }
    const amount = vol * share;

    const squirt = (count, speed, spread, t0 = 0, len = 0.28, color = goo, part = amount) => {
      const { pos, n } = this.opening(p);
      const dir = tilt(n, 0.5);
      for (let i = 0; i < count; i++) {
        at(t0 + (i / count) * len, () => {
          const k = i / count;
          const v = tilt(dir, spread * (0.5 + k)).multiplyScalar(speed * (1 - 0.6 * k) * rand(0.88, 1.08));
          // sub-frame offset so consecutive drops overlap into a stream
          const off = pos.clone().addScaledVector(v, Math.random() * 0.012);
          this.goo.drop({ pos: off, vel: v, radius: rand(0.28, 0.55) * 0.001 * sz * (1 - 0.45 * k), color: Math.random() < p.blood * 0.25 ? bloodC : color, share: part / count, pimple: p });
        });
      }
      at(t0, () => this.audio.squirt(len));
    };
    const worm = (length, speed, radius, stiff, tipColor = null, t0 = 0, part = amount, hold = 0.35) => {
      at(t0, () => {
        const { pos, n } = this.opening(p);
        this.goo.rope({ origin: pos, dir: tilt(n, 0.12), radius, speed, length, stiff, color: goo, tipColor, share: part, pimple: p, hold });
        this.audio.ooze(length / speed);
      });
    };
    const ooze = (radius, grow, t0 = 0, part = amount) => {
      at(t0, () => {
        const { pos, n } = this.opening(p);
        const d = this.goo.drop({ pos, vel: new THREE.Vector3(), radius, color: goo, share: part, pimple: p, grow, pinned: true });
        if (d) { d.anchor = pos.clone(); d.normal.copy(n); d.hang = rand(0.4, 0.9); }
        this.audio.ooze(grow);
      });
    };

    switch (style) {
      case 'plug': worm(rand(2.5, 4.5) * 0.001, 0.0055, Math.max(rW * 0.8, 0.00032), 0.96, DARK_TIP, 0.02, amount, 0.9); toast = 'Blackhead evicted.'; break;
      case 'plugLong': worm(rand(7, 13) * 0.001, 0.009, Math.max(rW * 0.75, 0.0003), 0.88, DARK_TIP, 0.02, amount, 0.6); toast = 'Look at the length of that!'; break;
      case 'grain': {
        at(0.02, () => {
          const { pos, n } = this.opening(p);
          this.goo.drop({ pos, vel: tilt(n, 0.4).multiplyScalar(0.45), radius: Math.max(rW * 0.9, 0.00045), color: goo.clone().lerp(DARK_TIP, 0.45), share: amount, pimple: p });
          this.audio.squirt(0.08);
        });
        toast = 'Ping! Right out.'; break;
      }
      case 'squirt': squirt(Math.round(28 + 22 * sz), rand(0.5, 1.1) * Math.min(1.3, sz), 0.12, 0.02, rand(0.2, 0.35), goo, amount * 0.8); ooze(Math.max(rW * 0.55, 0.0006), 0.5, 0.45, amount * 0.2); toast = p.typeKey === 'cyst' ? 'Cyst drained!' : 'What a gusher!'; break;
      case 'spray': squirt(Math.round(40 + 20 * sz), rand(0.35, 0.9), 0.42, 0.02, 0.18, goo, amount); toast = 'Fine mist. Delightful.'; break;
      case 'worm': worm(rand(10, 22) * 0.001 * Math.min(1.6, sz), rand(0.012, 0.022), Math.max(rW * 0.4, 0.00038), p.typeKey === 'cyst' ? 0.45 : rand(0.22, 0.5), null, 0.03, amount, rand(0.25, 0.6)); toast = p.typeKey === 'cyst' ? 'The cyst keeps giving…' : 'Look at that worm!'; break;
      case 'ooze': ooze(Math.max(rW * 0.85, 0.0008), rand(0.8, 1.3), 0.03, amount); toast = p.typeKey === 'cyst' ? 'Something is coming…' : 'Slow and creamy.'; break;
    }
    if (p.typeKey === 'cyst' && stage === 2) squirt(10, 0.35, 0.3, 0.3, 0.2, bloodC, 0);
    return { events: ev, toast };
  }
}
