export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startDrink(); game.drink.update=function(){}; ');
  const info = await p.eval(`(()=>{ const d=game.drink.dale; const T=game.THREE; d.headGroup.updateMatrixWorld(true);
    const pos=d.head.geometry.attributes.position; const v=new T.Vector3(); const inv=new T.Matrix4().copy(d.headGroup.matrixWorld).invert();
    let pts=[]; for(let i=0;i<pos.count;i++){ v.fromBufferAttribute(pos,i); d.head.localToWorld(v); v.applyMatrix4(inv); pts.push(v.clone()); }
    const box=new T.Box3().setFromPoints(pts);
    const mid=pts.filter(q=>Math.abs(q.x)<0.006);
    let nose=mid.reduce((a,b)=>b.z>a.z?b:a);
    const prof=[]; for(let y=box.min.y;y<box.max.y;y+=0.005){ const band=mid.filter(q=>q.y>=y&&q.y<y+0.005); if(band.length) prof.push([+(y).toFixed(3), +Math.max(...band.map(q=>q.z)).toFixed(3)]); }
    const eL=d.eyeL.getWorldPosition(new T.Vector3()).applyMatrix4(inv), eR=d.eyeR.getWorldPosition(new T.Vector3()).applyMatrix4(inv);
    // local (geometry) box too
    d.head.geometry.computeBoundingBox();
    return JSON.stringify({box:[box.min.toArray().map(x=>+x.toFixed(3)),box.max.toArray().map(x=>+x.toFixed(3))], nose:nose.toArray().map(x=>+x.toFixed(3)), eL:eL.toArray().map(x=>+x.toFixed(3)), eR:eR.toArray().map(x=>+x.toFixed(3)), prof, gbox:[d.head.geometry.boundingBox.min.toArray(), d.head.geometry.boundingBox.max.toArray()], hgw: d.headGroup.getWorldPosition(new T.Vector3()).toArray()});})()`);
  console.log(info);
  // close-up render of face, flat lit, unlit map view
  await p.eval(`(()=>{const c=game.drink.camera; const d=game.drink.dale; const w=d.headGroup.localToWorld(new game.THREE.Vector3(0,0.1,0)); c.position.copy(w).add(new game.THREE.Vector3(0,0.02,0.45)); c.lookAt(w); })()`);
  await p.wait(300); await p.shot('dale_face');
  await p.eval(`(()=>{const d=game.drink.dale; d.head.material = new game.THREE.MeshBasicMaterial({map: d.skin.map}); })()`);
  await p.wait(300); await p.shot('dale_tex');
};
