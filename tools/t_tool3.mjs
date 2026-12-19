export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startGame(5)'); await p.wait(400);
  console.log(await p.eval(`(()=>{ const g=game; const iw=g.patient.pimples.findIndex(q=>q.typeKey==='whitehead'); const q=g.patient.pimples[iw]; const f=g.face; f.controls.enableDamping=false;
    const w=g.patient.toWorld(q.pos); const n=g.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(0.75).add(new g.THREE.Vector3(0,0.1,1).multiplyScalar(0.25)).normalize();
    f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir, 0.08); f.controls.update(); f.camera.updateMatrixWorld(true);
    const s=w.clone().project(f.camera); const x=(s.x+1)/2*innerWidth, y=(1-s.y)/2*innerHeight;
    const hit=g.pop.pickAt(x,y);
    return JSON.stringify({iw, w:w.toArray(), hitW: hit&&hit.worldPoint.toArray(), dModel: hit && hit.point.distanceTo(q.pos), state:q.state, x, y, camAfter: f.camera.position.toArray()}); })()`));
  await p.wait(500);
  console.log(await p.eval(`JSON.stringify({cam: game.face.camera.position.toArray(), target: game.face.controls.target.toArray()})`));
};
