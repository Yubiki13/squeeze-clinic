// Play: start game, zoom onto pimples one by one, press-and-hold to pop them, screenshot mid-burst.
export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startGame(1234)'); await p.wait(500);
  await p.shot('pop_start');
  const n = await p.eval('game.patient.pimples.length');
  const order = JSON.parse(await p.eval(`JSON.stringify(game.patient.pimples.map((q,i)=>[i,q.typeKey,q.style]))`));
  const shotsFor = new Set(['cyst','pustule','whitehead','blackhead','papule']);
  const limit = Number(process.env.LIMIT||99);
  let k=0;
  for (const [i,t,style] of order) { if (k++>=limit) break;
    // aim camera at pimple
    await p.eval(`(()=>{const q=game.patient.pimples[${i}]; const f=game.face; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const d=q.typeKey==='blackhead'?0.05:q.typeKey==='cyst'?0.13:0.09; f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(n,d).add(new game.THREE.Vector3(0,0.012,0)); f.controls.update();})()`);
    await p.wait(150);
    const xy = JSON.parse(await p.eval(`(()=>{const q=game.patient.pimples[${i}]; const w=game.patient.toWorld(q.pos).project(game.face.camera); return JSON.stringify([ (w.x+1)/2*innerWidth, (1-w.y)/2*innerHeight ]);})()`));
    for (let stage=0; stage<3; stage++) {
      const st = await p.eval(`game.patient.pimples[${i}].state`); if (st==='popped') break;
      await p.mouse('mouseMoved', xy[0], xy[1]); await p.mouse('mousePressed', xy[0], xy[1]);
      let snapped=false;
      for (let w=0; w<40; w++) { await p.wait(100);
        const s = await p.eval(`game.patient.pimples[${i}].state`);
        const pr = await p.eval(`game.patient.pimples[${i}].pressure`);
        if (shotsFor.has(t) && pr>0.7 && !snapped && stage===0) { await p.shot(`pop_${t}_squeeze`); snapped=true; }
        if (s==='bursting') { await p.wait(t==='blackhead'?500:350); if (shotsFor.has(t)) await p.shot(`pop_${t}_${style}_${stage}`); break; } }
      await p.mouse('mouseReleased', xy[0], xy[1]);
      await p.wait(1700);
    }
    if (shotsFor.has(t)) { await p.shot(`pop_${t}_after`); shotsFor.delete(t); }
    console.log('pimple', i, t, style, await p.eval(`game.patient.pimples[${i}].state`), 'ml', await p.eval('game.game.ml.toFixed(2)'), 'pending', await p.eval('game.goo.pending'));
  }
  await p.wait(2500);
  console.log('final', await p.eval('JSON.stringify({state:game.game.state, popped:game.game.popped,total:game.game.total, ml:game.game.ml, totalMl:game.game.totalMl, pending: game.goo.pending})'));
  await p.shot('pop_end');
};
