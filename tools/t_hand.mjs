export default async (p)=>{ for(let i=0;i<40 && !(await p.eval('window.ready'));i++) await p.wait(250);
 const P = process.env.POSE || '{}';
 await p.eval(`pose(${P})`);
 if (process.env.CYL) await p.eval(`addCyl(${process.env.CYL})`);
 for (const [n,az,el] of [['front',0,0.2],['side',Math.PI/2,0.2],['top',0,1.4],['back',-Math.PI/2,0.2]]) { await p.eval(`view(${az},${el})`); await p.shot('hand_'+n); }
};
