export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.audio.init(); game.game.ml = 118; game.game.poured=118; game.pour.glass.fill=0.42; game.startDrink()');
  const at = (process.env.AT||'0.5,2.0,3.2,4.6,6,7.5,9,10.5,12,13.5,15,16.5').split(',').map(Number);
  const t0 = Date.now();
  for (const s of at) { while ((Date.now()-t0)/1000 < s) await p.wait(50); await p.shot('drink_'+s); console.log(s, await p.eval('game.drink.phase+" fill="+game.drink.glass.fill.toFixed(2)+" tilt="+(game.drink.drinkTilt||0).toFixed(2)')); }
  await p.wait(1500);
  console.log('state', await p.eval('game.game.state'));
  await p.shot('drink_end');
};
