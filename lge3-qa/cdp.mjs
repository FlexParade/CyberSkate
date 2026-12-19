
import { spawn } from "node:child_process";
const chrome = spawn("google-chrome", ["--headless=new","--no-sandbox","--use-gl=swiftshader","--enable-unsafe-swiftshader","--remote-debugging-port=9333","--window-size=1280,800","--user-data-dir=/tmp/lge3-chrome","about:blank"], {stdio:"ignore"});
const sleep = (ms)=>new Promise(r=>setTimeout(r,ms));
let targets;
for (let i=0;i<40;i++){ try { targets = await (await fetch("http://127.0.0.1:9333/json")).json(); break; } catch { await sleep(250);} }
const page = targets.find(t=>t.type==="page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r);
let id=0; const pending=new Map(); const logs=[];
ws.onmessage=(m)=>{const d=JSON.parse(m.data); if(d.id&&pending.has(d.id)){pending.get(d.id)(d);pending.delete(d.id);}
 if(d.method==="Runtime.consoleAPICalled" && ["error","warning"].includes(d.params.type)) logs.push(d.params.type+": "+d.params.args.map(a=>a.value??a.description).join(" "));
 if(d.method==="Runtime.exceptionThrown") logs.push("exception: "+(d.params.exceptionDetails.exception?.description??d.params.exceptionDetails.text));
 if(d.method==="Log.entryAdded" && d.params.entry.level==="error") logs.push("log: "+d.params.entry.text+" "+(d.params.entry.url??""));
};
const send=(method,params={})=>new Promise(r=>{const i=++id;pending.set(i,r);ws.send(JSON.stringify({id:i,method,params}));});
const ev=async(expr)=>{const r=await send("Runtime.evaluate",{expression:expr,returnByValue:true,awaitPromise:true}); if(r.result?.exceptionDetails) return "EVALERR "+JSON.stringify(r.result.exceptionDetails.exception?.description); return r.result?.result?.value;};
await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument",{source:
"window.__pads=[];" +
"window.__mkPad=(index,id)=>({index,id,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0,touched:false}))});" +
"navigator.getGamepads=()=>window.__pads;"
});
await send("Page.navigate",{url:"http://localhost:4399/?qa"});
await sleep(7000);
const fs=await import("node:fs");
const shot=async(name)=>{const r=await send("Page.captureScreenshot",{format:"png"}); fs.writeFileSync(name, Buffer.from(r.result.data,"base64"));};
const state=async(label)=>console.log(label, JSON.stringify(await ev("(()=>{const h1=document.querySelector('h1')?.textContent; const prof=[...document.querySelectorAll('[data-input-profile]')].map(e=>e.dataset.inputProfile); const focus=[...document.querySelectorAll('[data-menu-focus=true]')].map(e=>e.textContent.trim().slice(0,30)); const notice=[...document.querySelectorAll('[role=status]')].map(e=>e.textContent); const txt=document.querySelector('[data-input-profile]')?.textContent; const st=[...document.querySelectorAll('p')].map(p=>p.textContent).filter(t=>/ · /.test(t)).slice(0,2); return {h1,prof,focus,notice,txt,st, rider: window.__cyberskateLoadout?.state?.().riderId ?? null, gear: window.__cyberskateLoadout?.state?.().gearClass ?? null}})()")));
const pad=(fn)=>ev("(()=>{const p=window.__pads[0]; "+fn+"; return true})()");
const frame=()=>sleep(150);
const tap=async(i)=>{await pad("p.buttons["+i+"]={pressed:true,value:1}"); await frame(); await pad("p.buttons["+i+"]={pressed:false,value:0}"); await frame();};
const connect=async(pid)=>ev("(()=>{const p=window.__mkPad(0,"+JSON.stringify(pid)+"); window.__pads=[p]; const e=new Event('gamepadconnected'); e.gamepad=p; window.dispatchEvent(e); return true})()");
await state("initial");
await shot("01-title-keyboard.png");
await connect("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)");
await frame(); await state("xbox connected"); await shot("02-title-xbox.png");
await tap(15); await state("dpad right");
await pad("p.axes[0]=0.9"); await frame(); await pad("p.axes[0]=0"); await frame(); await state("stick right"); await shot("03-select-moved.png");
await tap(13); await state("down -> gear focus");
await tap(0); await state("confirm on gear");
await tap(0); await state("confirm on gear again");
await tap(12); await state("up");
await tap(9); await sleep(800); await state("start -> play?"); await shot("04-play-xbox.png");
await pad("p.axes[0]=-1"); await sleep(1000); await state("steer left"); console.log("yaw/speed", JSON.stringify(await ev("({yaw: window.__controlsTest?.getYaw(), speed: window.__controlsTest?.getSpeed()})")));
await pad("p.axes[0]=0; p.axes[2]=1"); await sleep(600); await shot("05-camera-orbit.png");
await pad("p.axes[2]=0");
await tap(5); await state("RB swap");
await tap(9); await state("start -> pause?"); await shot("06-pause.png");
await tap(1); await state("B back -> resume?");
await send("Input.dispatchKeyEvent",{type:"keyDown",code:"KeyW",key:"w"}); await send("Input.dispatchKeyEvent",{type:"keyUp",code:"KeyW",key:"w"}); await sleep(300); await state("keyboard pressed");
await ev("(()=>{const p=window.__pads[0]; window.__pads=[null]; const e=new Event('gamepaddisconnected'); e.gamepad=p; window.dispatchEvent(e); return true})()");
await sleep(300); await state("disconnected"); await shot("07-disconnected.png");
await connect("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)");
await sleep(300); await state("dualsense connected"); await shot("08-dualsense.png");
console.log("LOGS", JSON.stringify(logs,null,1));
ws.close(); chrome.kill();

