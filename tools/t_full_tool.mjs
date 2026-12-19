// Full playthrough with real input: menu → play → pop everything → pour → drink → end → play again
const rect = async (p, id) => JSON.parse(await p.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect(); return JSON.stringify([r.left+r.width/2, r.top+r.height/2, r.width>0 && getComputedStyle(document.getElementById('${id}')).display!=='none'])})()`));
const click = async (p, id) => { const [x,y,vis] = await rect(p,id); if(!vis) { console.log('NOT VISIBLE', id); } await p.mouse('mouseMoved',x,y); await p.mouse('mousePressed',x,y); await p.wait(40); await p.mouse('mouseReleased',x,y); await p.wait(250); };
export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.wait(800); await p.shot('full_menu');
  await click(p,'btn-howto'); await p.shot('full_howto'); await click(p,'btn-howto');
  await click(p,'btn-play'); await p.wait(600);
  console.log('state after play', await p.eval('game.game.state'), 'total', await p.eval('game.game.total'));
  // pause & resume via Escape
  await p.key('keyDown','Escape','Escape'); await p.key('keyUp','Escape','Escape'); await p.wait(300); await p.shot('full_pause');
  console.log('paused?', await p.eval('game.game.state'));
  await click(p,'btn-resume'); console.log('resumed', await p.eval('game.game.state'));
  // hint
  await p.key('keyDown','h','KeyH'); await p.key('keyUp','h','KeyH'); await p.wait(500); await p.shot('full_hint');
  // pop everything with the extractor
  const n = await p.eval('game.patient.pimples.length');
  for (let i=0;i<n;i++) {
    const t = await p.eval(`game.patient.pimples[${i}].typeKey`);
    const key = (t==='pustule'||t==='cyst') ? ['2','Digit2'] : ['1','Digit1'];
    await p.key('keyDown',key[0],key[1]); await p.key('keyUp',key[0],key[1]);
    for (let attempt=0; attempt<5; attempt++) {
      const st = await p.eval(`game.patient.pimples[${i}].state`); if (st==='popped') break;
      const [x,y] = JSON.parse(await p.eval(`(()=>{const q=game.patient.pimples[${i}]; const f=game.face; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(${attempt%2? 1.0 : 0.75}).add(new game.THREE.Vector3(0,0.1,1).multiplyScalar(${attempt%2? 0.0 : 0.25})).normalize(); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, q.typeKey==='blackhead'?0.05:q.typeKey==='cyst'?0.12:0.08); f.controls.update(); f.camera.updateMatrixWorld(true); const s=w.clone().project(f.camera); return JSON.stringify([(s.x+1)/2*innerWidth,(1-s.y)/2*innerHeight]);})()`));
      await p.mouse('mouseMoved',x,y); await p.wait(350);
      await p.mouse('mousePressed',x,y);
      for (let w=0; w<45; w++) { await p.wait(100); const s2 = await p.eval(`game.patient.pimples[${i}].state`); if (s2!=='squeezing') break; }
      await p.mouse('mouseReleased',x,y);
      await p.wait(1000);
    }
    const st = await p.eval(`game.patient.pimples[${i}].state`);
    if (st!=='popped') console.log('FAILED to pop', i, t, await p.eval(`game.patient.pimples[${i}].region`), '|', await p.eval('document.getElementById("hover-tag").textContent'));
  }
  for (let k=0;k<40 && (await p.eval('game.game.state'))==='playing';k++) await p.wait(300);
  console.log('after popping', await p.eval('JSON.stringify({state:game.game.state, popped:game.game.popped, total:game.game.total, ml:game.game.ml.toFixed(1), totalMl:game.game.totalMl.toFixed(1), pending:game.goo.pending})'));
  await p.shot('full_complete');
  await click(p,'btn-pour'); await p.wait(2200);
  // hold to pour with the mouse on the canvas
  await p.mouse('mouseMoved',700,500); await p.mouse('mousePressed',700,500);
  for (let k=0;k<40;k++){ await p.wait(250); if (await p.eval('game.pour.phase')==='outro') break; }
  await p.mouse('mouseReleased',700,500);
  await p.wait(2500); await p.shot('full_poured');
  console.log('poured', await p.eval('game.pour.poured.toFixed(1)'), 'serve visible', !(await p.eval('document.getElementById("btn-serve").classList.contains("hidden")')));
  await click(p,'btn-serve');
  for (let k=0;k<120 && (await p.eval('game.game.state'))==='drink';k++) await p.wait(250);
  await p.wait(500); await p.shot('full_end');
  console.log('end state', await p.eval('game.game.state'));
  await click(p,'btn-again'); await p.wait(500);
  console.log('again', await p.eval('JSON.stringify({state:game.game.state, popped:game.game.popped, total:game.game.total, ml:game.game.ml})'));
  await p.shot('full_again');
};
