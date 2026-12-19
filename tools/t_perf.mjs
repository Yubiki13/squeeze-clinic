const fps = (p) => p.eval(`new Promise(r=>{let n=0;const t0=performance.now();const f=()=>{n++; if(performance.now()-t0<3000) requestAnimationFrame(f); else r((n/((performance.now()-t0)/1000)).toFixed(1));}; requestAnimationFrame(f);})`);
export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  console.log('menu fps', await fps(p));
  await p.eval('game.startGame(3)'); await p.wait(500);
  console.log('face fps', await fps(p));
  await p.eval('game.game.ml=120; game.startPour()'); await p.wait(2000); await p.eval('game.pour.setPouring(true)'); await p.wait(1500);
  console.log('pour fps (pouring)', await fps(p)); await p.shot('perf_pour');
  await p.eval('game.startDrink()'); await p.wait(500);
  console.log('drink fps', await fps(p));
};
