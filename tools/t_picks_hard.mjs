// For every pimple: frame it, then check what a click at its projected centre picks.
export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  const seeds = (process.env.SEEDS||'1,2,3,4,5,6').split(',').map(Number);
  for (const seed of seeds) {
    await p.eval(`game.startGame(${seed}, 27)`); await p.wait(200);
    const res = await p.eval(`(()=>{ const out=[]; const g=game; const T=g.THREE;
      for (const [i,q] of g.patient.pimples.entries()) {
        const f=g.face; const w=g.patient.toWorld(q.pos); const n=g.patient.normalToWorld(q.normal);
        const dir=n.clone().multiplyScalar(0.7).add(new T.Vector3(0,0.1,1).multiplyScalar(0.3)).normalize();
        f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, q.typeKey==='blackhead'?0.06:0.1); f.controls.update(); f.camera.updateMatrixWorld(true);
        g.patient.root.updateMatrixWorld(true);
        const s=w.clone().project(f.camera); const x=(s.x+1)/2*innerWidth, y=(1-s.y)/2*innerHeight;
        const hit=g.pop.pickAt(x,y);
        const ok = hit && hit.pimple===q;
        if(!ok) out.push({i, t:q.typeKey, r:q.region, hit: hit? (hit.pimple? 'other:'+hit.pimple.id : 'none-pimple d='+hit.point.distanceTo(q.pos).toFixed(3)+' camHit='+f.camera.position.distanceTo(hit.worldPoint).toFixed(3)+' camW='+f.camera.position.distanceTo(w).toFixed(3)+' rr='+q.r.toFixed(3)) : 'miss'});
      } return JSON.stringify(out); })()`);
    console.log('seed', seed, res);
  }
};
