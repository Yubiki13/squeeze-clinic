// Minimal CDP driver: node tools/cdp.mjs <url> <script.js> ; script exports async (page) => {}
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [,, url, scriptPath, outDir='shots'] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const port = 9333 + Math.floor(Math.random()*500);
const chrome = spawn('chromium', ['--headless=new', `--remote-debugging-port=${port}`, '--window-size=1280,800',
  '--use-angle=vulkan','--enable-features=Vulkan','--ignore-gpu-blocklist','--enable-gpu','--autoplay-policy=no-user-gesture-required',
  '--user-data-dir=/tmp/claude-1000/cdp-profile-'+port, 'about:blank'], { stdio: ['ignore','ignore','pipe'] });
let wsUrl;
for (let i=0;i<50 && !wsUrl;i++){ await new Promise(r=>setTimeout(r,200)); try{ const j=await (await fetch(`http://127.0.0.1:${port}/json`)).json(); wsUrl=j.find(t=>t.type==='page')?.webSocketDebuggerUrl; }catch{} }
const ws = new WebSocket(wsUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pending=new Map(); const logs=[];
ws.onmessage = (m)=>{ const d=JSON.parse(m.data); if(d.id&&pending.has(d.id)){pending.get(d.id)(d);pending.delete(d.id);} else if(d.method==='Runtime.consoleAPICalled'){ const s=d.params.args.map(a=>a.value??a.description).join(' '); logs.push(s); console.log('[console]', s);} else if(d.method==='Runtime.exceptionThrown'){ console.log('[EXC]', JSON.stringify(d.params.exceptionDetails).slice(0,800)); } };
const send=(method,params={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method,params}));});
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
const page = {
  send, logs,
  goto: async (u)=>{ await send('Page.navigate',{url:u}); },
  eval: async (expr)=>{ const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true}); if(r.result?.exceptionDetails) console.log('[evalEXC]', JSON.stringify(r.result.exceptionDetails).slice(0,600)); return r.result?.result?.value; },
  wait: (ms)=>new Promise(r=>setTimeout(r,ms)),
  shot: async (name)=>{ const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.result.data,'base64')); console.log('shot', `${outDir}/${name}.png`); },
  mouse: async (type,x,y,button='left',extra={})=>send('Input.dispatchMouseEvent',{type,x,y,button,clickCount:1,...extra}),
  key: async (type,key,code)=>send('Input.dispatchKeyEvent',{type,key,code}),
};
try { const mod = await import(new URL(scriptPath, 'file://'+process.cwd()+'/').href); await page.goto(url); await mod.default(page); }
catch(e){ console.log('DRIVER ERROR', e); }
ws.close(); chrome.kill();
process.exit(0);
