export default async (p)=>{ for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.wait(1500); await p.shot('face_front');
  // zoom to the biggest pimples
  const list = await p.eval(`JSON.stringify(game.patient.pimples.map(q=>({t:q.typeKey, w:game.patient.toWorld(q.pos).toArray(), n:game.patient.normalToWorld(q.normal).toArray()})))`);
  const arr = JSON.parse(list);
  const pick = ['cyst','pustule','whitehead','blackhead','papule'];
  for (const t of pick) { const q = arr.find(a=>a.t===t); if(!q) continue;
    const d = t==='blackhead'?0.035:t==='cyst'?0.12:0.07;
    await p.eval(`(()=>{const f=game.face; const w=new game.THREE.Vector3(...${JSON.stringify(q.w)}); const n=new game.THREE.Vector3(...${JSON.stringify(q.n)}); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(n,${d}).add(new game.THREE.Vector3(0,0.01,0)); f.controls.update();})()`);
    await p.wait(400); await p.shot('face_'+t); }
};
