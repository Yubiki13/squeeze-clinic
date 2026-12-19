export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval(`game.startGame(4)`); await p.wait(200); const IDX=Number(process.env.IDX||4);
  console.log(await p.eval(`(()=>{ const g=game; const T=g.THREE; const q=g.patient.pimples[${IDX}];
        const f=g.face; const w=g.patient.toWorld(q.pos); const n=g.patient.normalToWorld(q.normal);
        const dir=n.clone().multiplyScalar(0.7).add(new T.Vector3(0,0.1,1).multiplyScalar(0.3)).normalize();
        f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, 0.1); f.controls.update(); f.camera.updateMatrixWorld(true);
        const s=w.clone().project(f.camera); const x=(s.x+1)/2*innerWidth, y=(1-s.y)/2*innerHeight;
        const ph=g.pop.pickAt(x,y); const phInfo={pim: ph&&ph.pimple&&ph.pimple.id, pt: ph&&ph.point.toArray(), wp: ph&&ph.worldPoint.toArray(), q: q.pos.toArray()};
        const rc=g.pop.raycaster; g.pop.mouse.set(s.x,s.y); rc.setFromCamera(g.pop.mouse, f.camera); rc.firstHitOnly=false; rc.near=0;
        const all=rc.intersectObject(g.patient.mesh,false).map(h=>h.distance.toFixed(4));
        rc.firstHitOnly=true; const one=rc.intersectObject(g.patient.mesh,false).map(h=>h.distance.toFixed(4));
        return JSON.stringify({cam:f.camera.position.toArray(), w:w.toArray(), n:n.toArray(), x,y, all, one, camToW: f.camera.position.distanceTo(w), phInfo});})()`));
};
