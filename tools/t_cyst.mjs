export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  for (const seed of [1,2,3,7]) {
    await p.eval(`game.startGame(${seed})`); await p.wait(300);
    const idx = await p.eval('game.patient.pimples.findIndex(q=>q.typeKey==="cyst")'); if (idx<0) continue;
    await p.key('keyDown','2','Digit2'); await p.key('keyUp','2','Digit2');
    for (let stage=0; stage<4; stage++) {
      if (await p.eval(`game.patient.pimples[${idx}].state`)==='popped') break;
      const [x,y] = JSON.parse(await p.eval(`(()=>{const q=game.patient.pimples[${idx}]; const f=game.face; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(0.75).add(new game.THREE.Vector3(0,0.1,1).multiplyScalar(0.25)).normalize(); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir,0.12); f.controls.update(); f.camera.updateMatrixWorld(true); const s=w.clone().project(f.camera); return JSON.stringify([(s.x+1)/2*innerWidth,(1-s.y)/2*innerHeight]);})()`));
      await p.mouse('mouseMoved',x,y); await p.wait(350);
      const label = await p.eval('document.getElementById("hover-tag").textContent');
      await p.mouse('mousePressed',x,y);
      for (let w=0; w<45; w++) { await p.wait(100); if (await p.eval(`game.patient.pimples[${idx}].state`)!=='squeezing') break; }
      if (stage===0) await p.shot('cyst_burst_'+seed);
      await p.mouse('mouseReleased',x,y); await p.wait(1600);
      console.log('seed', seed, 'stage', stage, label, '->', await p.eval(`game.patient.pimples[${idx}].state+" stage "+game.patient.pimples[${idx}].stage`));
    }
  }
};
