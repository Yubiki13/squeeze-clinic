export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startDrink(); game.drink.update=function(){}; ');
  await p.eval(`(()=>{const c=game.drink.camera; const d=game.drink.dale; const w=d.headGroup.localToWorld(new game.THREE.Vector3(0,0.125,0.05)); c.position.copy(w).add(new game.THREE.Vector3(0,0.0,0.22)); c.lookAt(w); c.fov=30; c.updateProjectionMatrix(); })()`);
  for (const [n,e] of [['x',[0.35,0,0]],['y',[0,0.35,0]],['z',[0,0,0.35]]]) {
    await p.eval(`(()=>{const d=game.drink.dale; const q=new game.THREE.Quaternion().setFromEuler(new game.THREE.Euler(${e})); d.eyeL.quaternion.copy(d.eyeRest[0]).multiply(q); d.eyeR.quaternion.copy(d.eyeRest[1]).multiply(q); })()`);
    await p.wait(200); await p.shot('eye_'+n);
  }
};
