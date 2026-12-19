// Natural viewpoints: camera from the front-ish direction at a given distance for each pimple type
export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startGame(Number(new URLSearchParams(location.search).get("seed")))'); await p.wait(400);
  const types = (process.env.TYPES||'cyst,pustule,whitehead,blackhead,papule').split(',');
  const D = Number(process.env.DIST||0.12);
  for (const t of types) {
    const i = await p.eval(`game.patient.pimples.findIndex(q=>q.typeKey==='${t}' && q.region!=='neck')`); if (i<0) continue;
    await p.eval(`(()=>{const q=game.patient.pimples[${i}]; const f=game.face; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(0.6).add(new game.THREE.Vector3(0,0.15,1).multiplyScalar(0.6)).normalize(); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, ${D}*(q.typeKey==='blackhead'?0.5:q.typeKey==='cyst'?1.3:1)); f.controls.update(); })()`);
    await p.wait(300); await p.shot(`look_${t}`);
    if (process.env.SQUEEZE) {
      await p.eval(`game.patient.pimples[${i}].pressure=0.95; game.pop.dirty.add(game.patient.pimples[${i}])`); await p.wait(60); await p.shot(`look_${t}_press`);
      await p.eval(`(()=>{const q=game.patient.pimples[${i}]; q.pressure=0; q.popped=1; q.state='popped'})()`); await p.wait(60); await p.shot(`look_${t}_popped`);
    }
  }
};
