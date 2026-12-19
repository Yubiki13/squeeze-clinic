import * as THREE from 'three';
import { Engine } from './core/engine.js';
import { loadAssets } from './core/assets.js';
import { makeRng, randomSeed } from './core/rng.js';
import { Audio } from './core/audio.js';
import { Patient } from './face/Patient.js';
import { PopController } from './face/popping.js';
import { Extractor } from './face/Extractor.js';
import { GooSystem } from './fx/goo.js';
import { FaceScene } from './scenes/FaceScene.js';
import { PourScene } from './scenes/PourScene.js';
import { DrinkScene } from './scenes/DrinkScene.js';
import { UI } from './ui/ui.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

const ui = new UI();
const audio = new Audio();
const engine = new Engine($('gl'));

const assets = await loadAssets(engine.renderer, (f) => { $('load-bar').style.width = `${Math.round(f * 100)}%`; });
$('load-text').textContent = 'Scrubbing in…';
await new Promise((r) => setTimeout(r, 30));

const patient = new Patient(assets.head, assets.headTex);
const face = new FaceScene(engine, patient);
const goo = new GooSystem(face.scene, patient, audio);
goo.camera = face.camera;
const extractor = new Extractor(face.scene);
const pop = new PopController({ patient, face, goo, audio, ui, stage: $('stage'), extractor });
const pour = new PourScene(engine, assets, audio);
const drink = new DrinkScene(engine, assets, audio);

// ---------------------------------------------------------------- game state
const game = {
  state: 'loading', seed: 0, popped: 0, total: 0, ml: 0, totalMl: 0, startTime: 0, elapsed: 0,
  hintCd: 0, completeTimer: -1, poured: 0,
};

let difficulty = 18;
function newFace(seed = randomSeed()) {
  game.seed = seed;
  goo.clear(); pop.reset();
  patient.newFace(makeRng(seed), difficulty);
  game.popped = 0; game.total = patient.pimples.length; game.ml = 0;
  game.totalMl = patient.pimples.reduce((s, p) => s + p.volume, 0);
  game.elapsed = 0; game.hintCd = 0; game.completeTimer = -1;
  ui.counter(0, game.total); ui.ml(0); ui.jarFill(0); ui.hintCooldown(0);
  $('pause-seed').textContent = `${{ 10: 'Easy', 18: 'Medium', 27: 'Hard' }[difficulty] || ''} · Face #${seed}`;
}

function setState(s) {
  game.state = s;
  for (const id of ['menu', 'pause', 'complete', 'end']) ui.hide(id);
  ui.showHud(s === 'playing' || s === 'paused');
  ui.toggle('pour-hud', s === 'pour');
  ui.toggle('drink-hud', s === 'drink');
  const playing = s === 'playing';
  pop.enabled = playing;
  face.controls.enabled = playing;
  face.autoSpin = s === 'menu';
  if (s === 'menu') ui.show('menu');
  if (s === 'paused') ui.show('pause');
  if (s === 'complete') ui.show('complete');
  if (s === 'end') ui.show('end');
  if (s === 'menu' || s === 'playing' || s === 'paused' || s === 'complete') engine.setView(face.scene, face.camera);
  if (!playing) { pop.up(); ui.hover(null); }
  $('stage').style.cursor = playing ? 'grab' : 'default';
}

function startGame(seed, count) {
  if (count) difficulty = count;
  audio.init();
  newFace(seed);
  face.resetCamera();
  game.startTime = performance.now();
  setState('playing');
  pop.setLoop('small');
  ui.toast(`${game.total} blemishes on Gerald. Zoom in and get the extractor on them.`, 3000);
  setTimeout(() => { ui.el.controlsHint.style.opacity = '0'; }, 9000);
  ui.el.controlsHint.style.opacity = '1';
}

// collection: each piece of goo that reaches the jar
goo.onCollect = (share) => {
  if (share <= 0) return;
  game.ml += share;
  ui.ml(game.ml); ui.jarFill(game.ml / Math.max(1, game.totalMl) * 0.92); ui.jarBump();
  audio.collect();
};
pop.onPopped = () => {
  game.popped++;
  pop._hoverPending = true;
  ui.counter(game.popped, game.total);
  if (game.popped === game.total) game.completeTimer = 0;
};

function hint() {
  if (game.state !== 'playing' || game.hintCd > 0) return;
  patient.hint = 3.2; game.hintCd = 18; audio.ui();
  const left = game.total - game.popped;
  ui.toast(`Scanning… ${left} left`);
}

function showComplete() {
  const secs = Math.round(game.elapsed);
  ui.stats('complete-stats', [
    [`${game.total}`, 'Pimples popped'], [`${game.ml.toFixed(1)} ml`, 'Collected'],
    [`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 'Time'], [`#${game.seed}`, 'Face'],
  ]);
  audio.fanfare();
  setState('complete');
}

function startPour() {
  audio.ui();
  setState('pour');
  pour.start(game.ml, (ml) => { game.poured = ml; });
  engine.setView(pour.scene, pour.camera);
  $('btn-serve').classList.add('hidden');
  pour.onFinished = () => { $('btn-serve').classList.remove('hidden'); };
}
function startDrink() {
  audio.ui();
  pour.stop();
  setState('drink');
  drink.start(game.poured || game.ml, pour.glassFill());
  engine.setView(drink.scene, drink.camera);
  drink.onEnd = () => endScreen();
}
function endScreen() {
  ui.stats('end-stats', [
    [`${game.total}`, 'Pimples popped'], [`${(game.poured || game.ml).toFixed(1)} ml`, 'Served'],
    ['1', 'Glass emptied'], ['0', 'Regrets (Dale)'],
  ]);
  setState('end');
}

// ---------------------------------------------------------------- input / buttons
const click = (id, fn) => (typeof id === 'string' ? $(id) : id).addEventListener('click', () => { audio.init(); audio.ui(); fn(); });
for (const b of document.querySelectorAll('.diff')) click(b, () => startGame(undefined, +b.dataset.count));
click('btn-howto', () => { $('howto').classList.toggle('hidden'); $('settings').classList.add('hidden'); });
click('btn-settings', () => { $('settings').classList.toggle('hidden'); $('howto').classList.add('hidden'); });
click('btn-pause', () => setState('paused'));
click('btn-resume', () => setState('playing'));
click('btn-restart', () => startGame());
click('btn-restart2', () => startGame());
click('btn-mainmenu', () => { newFace(); setState('menu'); });
click('btn-hint', hint);
$('loop-small').addEventListener('click', () => pop.setLoop('small'));
$('loop-large').addEventListener('click', () => pop.setLoop('large'));
click('btn-pour', startPour);
click('btn-serve', startDrink);
click('btn-skip', () => drink.skip());
click('btn-again', () => startGame());
click('btn-end-menu', () => { newFace(); setState('menu'); });
for (const id of ['set-volume', 'pause-volume']) {
  $(id).addEventListener('input', (e) => { audio.setVolume(+e.target.value); $('set-volume').value = $('pause-volume').value = e.target.value; });
}
$('set-quality').addEventListener('change', (e) => engine.setQuality(e.target.value));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (game.state === 'playing') setState('paused');
    else if (game.state === 'paused') setState('playing');
  }
  if ((e.key === 'h' || e.key === 'H') && game.state === 'playing') hint();
  if (game.state === 'playing') {
    if (e.key === '1') pop.setLoop('small');
    if (e.key === '2') pop.setLoop('large');
    if (e.key === 'q' || e.key === 'Q') pop.setLoop(extractor.size === 'small' ? 'large' : 'small');
  }
  if (e.code === 'Space') { e.preventDefault(); if (game.state === 'pour') pour.setPouring(true); }
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' && game.state === 'pour') pour.setPouring(false); });
$('stage').addEventListener('pointerdown', (e) => { if (game.state === 'pour' && e.button === 0) pour.setPouring(true); });
window.addEventListener('pointerup', () => { if (game.state === 'pour') pour.setPouring(false); });
$('stage').addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'playing') setState('paused'); });

// ---------------------------------------------------------------- frame loop
engine.start((dt, t) => {
  const s = game.state;
  if (s === 'menu' || s === 'playing' || s === 'paused' || s === 'complete') {
    face.update(dt, t);
    const live = s === 'playing' || s === 'complete';
    const dirty = live ? pop.update(dt, t) : [];
    if (live) {
      const jp = ui.jarScreenPos(); goo.jarScreen.x = jp.x; goo.jarScreen.y = jp.y;
      goo.update(dt, t);
    }
    patient.update(dt, t, dirty);
    if (s === 'playing') {
      game.elapsed += dt;
      if (game.hintCd > 0) { game.hintCd = Math.max(0, game.hintCd - dt); ui.hintCooldown(game.hintCd); }
      if (game.completeTimer >= 0 && goo.pending === 0) {
        game.completeTimer += dt;
        if (game.completeTimer > 1.2) { game.completeTimer = -1; showComplete(); }
      }
    }
    ui.update(dt);
  } else if (s === 'pour') pour.update(dt, t);
  else if (s === 'drink') drink.update(dt, t);
  else if (s === 'end') drink.update(dt, t);
});

// ---------------------------------------------------------------- boot
newFace(Number(params.get('seed')) || randomSeed());
ui.hide('loading');
setState('menu');
if (DEBUG) {
  window.game = { game, engine, patient, face, goo, pop, extractor, pour, drink, ui, audio, THREE, startGame, startPour, startDrink, showComplete, setState };
}
