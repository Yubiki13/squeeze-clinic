export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  console.log(await p.eval(`(()=>{ const T=game.THREE; const g=game.patient.srcGeometry; const pos=g.attributes.position, nor=g.attributes.normal, idx=g.index;
    const v=new T.Vector3(), n=new T.Vector3(); let near=[]; 
    for(let i=0;i<pos.count;i++){ v.fromBufferAttribute(pos,i); if (v.distanceTo(new T.Vector3(-0.82,0.76,1.2))<0.15) near.push([v.toArray().map(x=>+x.toFixed(2)), n.fromBufferAttribute(nor,i).toArray().map(x=>+x.toFixed(2))]); }
    // winding check: face normal vs vertex normal agreement
    let agree=0, dis=0; const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
    for(let t=0;t<idx.count/3;t++){ const i0=idx.getX(3*t),i1=idx.getX(3*t+1),i2=idx.getX(3*t+2); a.fromBufferAttribute(pos,i0);b.fromBufferAttribute(pos,i1);c.fromBufferAttribute(pos,i2); const fn=b.sub(a).cross(c.sub(a)); n.fromBufferAttribute(nor,i0); if(fn.dot(n)>0) agree++; else dis++; }
    return JSON.stringify({near:near.slice(0,6), agree, dis}); })()`));
};
