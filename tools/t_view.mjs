export default async (p)=>{ for(let i=0;i<40 && !(await p.eval('window.ready'));i++) await p.wait(250);
 await p.eval('setView(0,-5,20,1)'); await p.shot('grid_front'); await p.eval('gridF.visible=false;gridS.visible=true;setView(Math.PI/2,-5,20,1)'); await p.shot('grid_side');};
