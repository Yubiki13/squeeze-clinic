export default async (p)=>{
  for(let i=0;i<80 && !(await p.eval('!!window.game'));i++) await p.wait(250);
  await p.wait(500); await p.shot('diff_menu');
  for (const [k,n] of [[0,10],[1,18],[2,27]]) {
    await p.eval('game.setState("menu")'); await p.wait(200);
    const [x,y] = JSON.parse(await p.eval(`(()=>{const r=document.querySelectorAll('.diff')[${k}].getBoundingClientRect(); return JSON.stringify([r.left+r.width/2, r.top+r.height/2]);})()`));
    await p.mouse('mouseMoved',x,y); await p.mouse('mousePressed',x,y); await p.wait(40); await p.mouse('mouseReleased',x,y); await p.wait(500);
    const info = await p.eval(`JSON.stringify({state: game.game.state, total: game.game.total, hud: document.getElementById('hud-total').textContent, types: game.patient.pimples.reduce((a,q)=>(a[q.typeKey]=(a[q.typeKey]||0)+1,a),{}), label: document.getElementById('pause-seed').textContent})`);
    console.log('want', n, info);
    // restart keeps difficulty
    if (n===10) { await p.eval('game.startGame()'); await p.wait(300); console.log('restart total', await p.eval('game.game.total')); }
  }
  // seeds sweep for hard/easy counts
  const counts=[]; for (const c of [10,18,27]) for (const s of [1,2,3,4,5]) { await p.eval(`game.startGame(${s}, ${c})`); counts.push(c+':'+await p.eval('game.game.total')); }
  console.log(counts.join(' '));
};
