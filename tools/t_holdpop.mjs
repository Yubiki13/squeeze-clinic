// Hold the mouse through a whole pop, release, then check the camera still rotates and zooms.
export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.startGame(5)'); await p.wait(400);
  const i = await p.eval('game.patient.pimples.findIndex(q=>q.typeKey==="whitehead")');
  const [x,y] = JSON.parse(await p.eval(`(()=>{const q=game.patient.pimples[${i}]; const f=game.face; const w=game.patient.toWorld(q.pos); const n=game.patient.normalToWorld(q.normal); const dir=n.clone().multiplyScalar(0.75).add(new game.THREE.Vector3(0,0.1,1).multiplyScalar(0.25)).normalize(); f.controls.target.copy(w); f.camera.position.copy(w).addScaledVector(dir,0.08); f.controls.update(); f.camera.updateMatrixWorld(true); const s=w.clone().project(f.camera); return JSON.stringify([(s.x+1)/2*innerWidth,(1-s.y)/2*innerHeight]);})()`));
  await p.mouse('mouseMoved',x,y); await p.wait(350);
  await p.mouse('mousePressed',x,y);
  for (let k=0;k<80;k++){ await p.wait(100); if (await p.eval(`game.patient.pimples[${i}].state`)==='popped') break; }
  await p.wait(500);
  console.log('popped while held:', await p.eval(`game.patient.pimples[${i}].state`), 'controls while held:', await p.eval('game.face.controls.enabled'));
  await p.mouse('mouseReleased',x,y); await p.wait(200);
  console.log('controls after release:', await p.eval('game.face.controls.enabled'));
  // rotate: drag on empty skin away from pimples
  const cam0 = await p.eval('game.face.camera.position.toArray().join(",")');
  await p.mouse('mouseMoved',200,650); await p.mouse('mousePressed',200,650);
  for (let k=1;k<=10;k++){ await p.mouse('mouseMoved',200+k*30,650, 'left', {buttons:1}); await p.wait(30); }
  await p.mouse('mouseReleased',500,650); await p.wait(500);
  const cam1 = await p.eval('game.face.camera.position.toArray().join(",")');
  console.log('rotated:', cam0 !== cam1);
  // zoom out with the wheel
  const d0 = await p.eval('game.face.camera.position.distanceTo(game.face.controls.target)');
  for (let k=0;k<12;k++){ await p.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:400,deltaX:0,deltaY:400}); await p.wait(40); }
  await p.wait(800);
  const d1 = await p.eval('game.face.camera.position.distanceTo(game.face.controls.target)');
  console.log('zoom distance', d0.toFixed(3), '->', d1.toFixed(3));
};
