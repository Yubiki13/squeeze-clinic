export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval(`game.startGame(4)`); await p.wait(200);
  console.log(await p.eval(`(()=>{ const g=game.patient; const q=g.pimples[2]; const geo=g.geometry; const pos=geo.attributes.position, nor=geo.attributes.normal;
    let best=-1,bd=1e9; const v=new game.THREE.Vector3(); for(let i=0;i<pos.count;i++){ v.fromBufferAttribute(pos,i); const d=v.distanceTo(q.pos); if(d<bd){bd=d;best=i;} }
    const vn=new game.THREE.Vector3().fromBufferAttribute(nor,best);
    let bad=0; const c=new game.THREE.Vector3(-0.07,1.0,0.3); for(let i=0;i<pos.count;i++){ v.fromBufferAttribute(pos,i); const n2=new game.THREE.Vector3().fromBufferAttribute(nor,i); if(v.clone().sub(c).dot(n2)<0 && v.y>-0.5) bad++; }
    return JSON.stringify({pos:q.pos.toArray(), n:q.normal.toArray(), vn:vn.toArray(), bd, bad, count:pos.count, cands: g.candidates.filter(c2=>c2.p.distanceTo(q.pos)<0.001).map(c2=>c2.n.toArray())}); })()`));
};
