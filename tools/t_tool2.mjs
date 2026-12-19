const frame = (p, i, d) => p.eval(`(()=>{const q=game.patient.pimples[${i}]; const f=game.face; f.controls.enableDamping=false; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(0.75).add(new game.THREE.Vector3(0,0.1,1).multiplyScalar(0.25)).normalize(); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, ${d}); f.controls.update(); f.camera.updateMatrixWorld(true); const s=w.clone().project(f.camera); return JSON.stringify([(s.x+1)/2*innerWidth,(1-s.y)/2*innerHeight]);})()`).then(JSON.parse);
export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startGame(5)'); await p.wait(400);
  const list = JSON.parse(await p.eval('JSON.stringify(game.patient.pimples.map(q=>q.typeKey))'));
  const iw = list.indexOf('whitehead');
  await p.eval(`(()=>{ const pop=game.pop; const orig=pop.down.bind(pop); pop.down=(e)=>{ const before=JSON.stringify(pop.tool, (k,v)=> (k==='pimple'? (v&&v.id) : (v&&v.isVector3? v.toArray(): v))); orig(e); console.log('DOWN btn', e.button, 'en', pop.enabled, 'before', before, 'after', JSON.stringify({vis:pop.tool.visible, al:pop.tool.aligned, pim: pop.tool.pimple&&pop.tool.pimple.id, active: pop.active&&pop.active.id})); }; })()`);
  let [x,y] = await frame(p, iw, 0.08); await p.mouse('mouseMoved',x,y); await p.wait(300);
  await p.mouse('mousePressed',x,y);
  for (let k=0;k<40;k++){ await p.wait(100); if (await p.eval(`game.patient.pimples[${iw}].state`)!=='squeezing') break; }
  console.log('burst:', await p.eval(`JSON.stringify({active: game.pop.active && game.pop.active.id, lock: !!game.pop.lock, vis: game.extractor.visible, small: game.extractor.tools.small.visible, state: game.patient.pimples[${iw}].state, pos: game.extractor.tools.small.position.toArray()})`));
  await p.shot('b1');
  await p.mouse('mouseReleased',x,y); await p.wait(300);
  console.log('after release:', await p.eval(`JSON.stringify({active: game.pop.active && game.pop.active.id, vis: game.extractor.visible, state: game.patient.pimples[${iw}].state})`));
  // slip
  const i2 = list.indexOf('whitehead', iw+1);
  [x,y] = await frame(p, i2, 0.08); await p.mouse('mouseMoved',x,y); await p.wait(300);
  await p.mouse('mousePressed',x,y); await p.wait(500);
  console.log('squeezing?', await p.eval(`game.patient.pimples[${i2}].state`));
  await p.mouse('mouseMoved',x+50,y); await p.wait(200);
  console.log('slip:', await p.eval(`game.patient.pimples[${i2}].state`), '|', await p.eval('document.getElementById("toast").textContent'));
  await p.mouse('mouseReleased',x+50,y); await p.wait(300);
  // far hint
  [x,y] = await frame(p, i2, 0.4); await p.mouse('mouseMoved',x,y); await p.wait(300);
  console.log('far:', await p.eval('document.getElementById("hover-tag").className + " | " + document.getElementById("hover-tag").textContent'));
};
