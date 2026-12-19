export default async (p)=>{
  for(let i=0;i<60 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.eval('game.audio.init(); game.game.ml = 118; game.startPour()');
  await p.wait(1900); await p.shot('pour_intro');
  await p.eval('game.pour.setPouring(true)');
  for (let k=0;k<6;k++){ await p.wait(900); await p.shot('pour_'+k); console.log('poured', await p.eval('game.pour.poured.toFixed(1)+" jar "+game.pour.jarRemaining.toFixed(1)+" tilt "+game.pour.tilt.toFixed(2)+" parts "+game.pour.particles.length+" phase "+game.pour.phase')); }
  await p.eval('game.pour.setPouring(false)');
  await p.wait(2500); await p.shot('pour_done');
  console.log('serve hidden?', await p.eval('document.getElementById("btn-serve").classList.contains("hidden")'), await p.eval('game.pour.phase'));
};
