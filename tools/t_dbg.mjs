export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.audio.init(); game.game.ml = 118; game.startPour()');
  await p.wait(1900);
  console.log(await p.eval('game.pour.setPouring(true); JSON.stringify({pouring: game.pour.pouring, phase: game.pour.phase, state: game.game.state})'));
  await p.wait(500);
  console.log(await p.eval('JSON.stringify({pouring: game.pour.pouring, tilt: game.pour.tilt, t: game.pour.t})'));
};
