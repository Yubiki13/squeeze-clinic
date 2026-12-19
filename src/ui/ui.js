// Thin DOM layer: screens, HUD widgets, toasts, speech bubbles, the sample jar.
const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'), popped: $('hud-popped'), total: $('hud-total'), progress: $('hud-progress'), region: $('hud-region'),
      hover: $('hover-tag'), toast: $('toast'), bubble: $('bubble'), ml: $('hud-ml'), jar: $('jar'), jarLiquid: $('jar-liquid'), jarWave: $('jar-wave'),
      pressure: $('pressure'), pressureArc: $('pressure-arc'), hintCd: $('hint-cd'), hintBtn: $('btn-hint'), controlsHint: $('controls-hint'),
    };
    this.jarLevel = 0; this.jarShown = 0; this.wavePhase = 0;
    this._toastT = null; this._bubbleT = null;
  }
  show(id) { $(id).classList.add('show'); }
  hide(id) { $(id).classList.remove('show'); }
  showHud(on) { this.el.hud.classList.toggle('hidden', !on); }
  toggle(id, on) { $(id).classList.toggle('hidden', !on); }

  counter(popped, total) {
    this.el.popped.textContent = popped; this.el.total.textContent = total;
    this.el.progress.style.width = `${total ? (popped / total) * 100 : 0}%`;
  }
  region(name) { this.el.region.textContent = name || '—'; }
  hover(text, x, y, kind = 'info') {
    const h = this.el.hover;
    if (!text) { h.classList.add('hidden'); return; }
    if (h.textContent !== text) h.textContent = text;
    h.style.left = `${x}px`; h.style.top = `${y}px`;
    h.className = `hover-tag ${kind}`;
  }
  toolChip(size) {
    $('loop-small').classList.toggle('active', size === 'small');
    $('loop-large').classList.toggle('active', size === 'large');
  }
  pressure(v, x, y) {
    const p = this.el.pressure;
    if (v == null) { p.classList.add('hidden'); return; }
    p.classList.remove('hidden'); p.style.left = `${x}px`; p.style.top = `${y}px`;
    this.el.pressureArc.style.strokeDashoffset = `${201 * (1 - Math.min(1, v))}`;
    this.el.pressureArc.style.stroke = v > 0.8 ? '#ff8f73' : '#f0c96b';
  }
  toast(text, ms = 1600) {
    const t = this.el.toast; t.textContent = text; t.classList.add('show');
    clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove('show'), ms);
  }
  say(text, ms = 2200, pos) {
    const b = this.el.bubble; b.textContent = text; b.classList.remove('hidden');
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    if (pos) { b.style.left = `${pos.x}px`; b.style.top = `${pos.y}px`; } else { b.style.left = ''; b.style.top = ''; }
    clearTimeout(this._bubbleT); this._bubbleT = setTimeout(() => b.classList.add('hidden'), ms);
  }
  ml(v) { this.el.ml.textContent = v.toFixed(1); }
  jarFill(frac) { this.jarLevel = Math.max(0, Math.min(1, frac)); }
  jarBump() { const j = this.el.jar; j.classList.remove('bump'); void j.getBoundingClientRect(); j.classList.add('bump'); }
  jarScreenPos() {
    const r = this.el.jar.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.55 };
  }
  hintCooldown(sec) {
    this.el.hintCd.textContent = sec > 0 ? `${Math.ceil(sec)}s` : '';
    this.el.hintBtn.disabled = sec > 0;
  }
  update(dt) {
    // animated liquid level + wobble in the HUD jar
    this.jarShown += (this.jarLevel - this.jarShown) * Math.min(1, dt * 4);
    this.wavePhase += dt * 3;
    const top = 142 - this.jarShown * 108;
    const amp = 1.2 + Math.abs(this.jarLevel - this.jarShown) * 30;
    let d = `M0 ${top}`;
    for (let x = 0; x <= 120; x += 10) d += ` L${x} ${top + Math.sin(x * 0.09 + this.wavePhase) * amp}`;
    d += ' L120 150 L0 150 Z';
    this.el.jarWave.setAttribute('d', d);
    this.el.jarLiquid.setAttribute('transform', 'translate(0,0)');
  }
  stats(id, items) {
    $(id).innerHTML = items.map(([v, label]) => `<div class="stat"><b>${v}</b><span>${label}</span></div>`).join('');
  }
}
