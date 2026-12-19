const frame = (p, i, d) => p.eval(`(()=>{const q=game.patient.pimples[${i}]; const f=game.face; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(0.75).add(new game.THREE.Vector3(0,0.1,1).multiplyScalar(0.25)).normalize(); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, ${d}); f.controls.update(); f.camera.updateMatrixWorld(true); const s=w.clone().project(f.camera); return JSON.stringify([(s.x+1)/2*innerWidth,(1-s.y)/2*innerHeight]);})()`).then(JSON.parse);
export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startGame(5)'); await p.wait(400);
  const list = JSON.parse(await p.eval('JSON.stringify(game.patient.pimples.map(q=>q.typeKey))'));
  const iw = list.indexOf('whitehead'), ip = list.indexOf('pustule'), ib = list.indexOf('blackhead');
  // 1) zoomed out: pressing on a pimple should not squeeze
  let [x,y] = await frame(p, iw, 0.4); await p.mouse('mouseMoved',x,y); await p.wait(200);
  console.log('far hover:', await p.eval('document.getElementById("hover-tag").textContent'), 'tool visible', await p.eval('game.pop.tool.visible'));
  await p.shot('tool_far');
  // 2) zoom in, aligned whitehead with small loop
  [x,y] = await frame(p, iw, 0.08); await p.mouse('mouseMoved',x+1,y+1); await p.wait(250);
  console.log('near hover:', await p.eval('document.getElementById("hover-tag").textContent'), 'aligned', await p.eval('game.pop.tool.aligned'));
  await p.shot('tool_aligned');
  // offset → not aligned
  await p.mouse('mouseMoved',x+70,y); await p.wait(200);
  console.log('offset hover:', await p.eval('document.getElementById("hover-tag").textContent'));
  await p.shot('tool_offset');
  await p.mouse('mouseMoved',x,y); await p.wait(150);
  await p.mouse('mousePressed',x,y); await p.wait(700); await p.shot('tool_pressing');
  // slip test
  await p.mouse('mouseMoved',x+60,y+10); await p.wait(200);
  console.log('after slip state', await p.eval(`game.patient.pimples[${iw}].state`), await p.eval('document.getElementById("toast").textContent'));
  await p.mouse('mouseReleased',x+60,y+10); await p.wait(800);
  // proper pop
  await p.mouse('mouseMoved',x,y); await p.wait(200); await p.mouse('mousePressed',x,y);
  for (let k=0;k<40;k++){ await p.wait(100); if (await p.eval(`game.patient.pimples[${iw}].state`)!=='squeezing') break; }
  await p.wait(250); await p.shot('tool_burst');
  await p.mouse('mouseReleased',x,y); await p.wait(1500);
  console.log('whitehead state', await p.eval(`game.patient.pimples[${iw}].state`));
  // 3) pustule with small loop → wrong size
  [x,y] = await frame(p, ip, 0.11); await p.mouse('mouseMoved',x,y); await p.wait(250);
  console.log('pustule small:', await p.eval('document.getElementById("hover-tag").textContent'));
  await p.shot('tool_pustule_small');
  await p.key('keyDown','2','Digit2'); await p.key('keyUp','2','Digit2'); await p.mouse('mouseMoved',x+1,y); await p.wait(250);
  console.log('pustule large:', await p.eval('document.getElementById("hover-tag").textContent'));
  await p.shot('tool_pustule_large');
  await p.mouse('mousePressed',x+1,y); await p.wait(900); await p.shot('tool_pustule_press');
  await p.mouse('mouseReleased',x+1,y);
  // 4) blackhead closeup with small loop
  await p.key('keyDown','1','Digit1'); await p.key('keyUp','1','Digit1');
  [x,y] = await frame(p, ib, 0.045); await p.mouse('mouseMoved',x,y); await p.wait(250); await p.shot('tool_blackhead');
  console.log('blackhead:', await p.eval('document.getElementById("hover-tag").textContent'));
};
