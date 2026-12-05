// Run only with an empty disposable relay bound to 127.0.0.1:29443.
// The test owns its host process and kills only that process's Forge worker.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { scriptedAnswer } from "./journal-fixture.mjs";

const url = "ws://127.0.0.1:29443";
assert.equal(process.env.MANABREW_ISOLATED_HOSTED_TEST, "1");
const node = resolve(process.env.MANABREW_TEST_NATIVE_NODE);
const assets = resolve(process.env.MANABREW_TEST_NATIVE_ASSETS);
const scratch = mkdtempSync(join(tmpdir(), "manabrew-relay-worker-loss-"));
const journal = join(scratch, "journal");
mkdirSync(journal, {mode:0o700});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const timeout = async (label, fn, ms = 90000) => {
  const end = Date.now()+ms;
  while (Date.now()<end) {
    const result = await fn();
    if (result) return result;
    await sleep(20);
  }
  throw Error("deadline: "+label);
};
const decisions = Number(process.env.MANABREW_TEST_RECOVERY_DECISIONS??10);
assert(Number.isSafeInteger(decisions)&&decisions>=10&&decisions<=5000);
const fault = process.env.MANABREW_TEST_WORKER_FAULT??"kill";
assert(["kill","stop"].includes(fault));
const commander = decisions>80?"Yargle and Multani":"Ghalta, Primal Hunger";
const clients = [];
const tag = "RecoveryFixture"+process.pid;
let host;
let hostExit;
let gameId;
const send = (c, data) => c.ws.send(JSON.stringify(data));
async function connect(name, device, seat) {
  const c = {name,device,seat,ws:new WebSocket(url),messages:[],view:null,publicView:null};
  clients.push(c);
  c.ws.addEventListener("message", e => {
    const m=JSON.parse(e.data);
    if (m.type==="StateUpdate" && m.state.kind==="state") {
      const view=m.state.state.gameView;
      if (m.state.forPlayer==="player-"+c.seat) c.view=view;
      if (!m.state.forPlayer) c.publicView=view;
    } else {
      c.messages.push(m);
    }
  });
  await timeout("socket open",()=>c.ws.readyState===WebSocket.OPEN,10000);
  send(c,{type:"Authenticate",username:name,password:"forge",identity:{device}});
  const auth=await receive(c,m=>m.type==="AuthResult","auth");
  assert.equal(auth.success,true,auth.error);
  c.reconnected=auth.reconnected;
  return c;
}
async function receive(c, predicate, label, ms=90000) {
  return timeout(label,()=>{
    if(hostExit!==undefined) throw Error("test node exited "+hostExit);
    while(c.messages.length) {
      const m=c.messages.shift();
      if(m.type==="Error" || m.type==="GameAborted" || m.state?.kind==="fatal")
        throw Error("unexpected relay outcome "+m.type+" "+(m.code??m.state?.kind??""));
      if(gameId && m.type==="GameStarted") assert.equal(m.game_id,gameId,"game identity changed");
      if(predicate(m)) return m;
    }
    return false;
  },ms);
}
const roomUpdate = (c, pred) => receive(c,m=>m.type==="RoomUpdate"&&pred(m.room),"room update");
const getPrompt = (c, after=0, ms=90000) => receive(c,m=>m.type==="StateUpdate"&&m.state.kind==="prompt"&&m.state.prompt.promptId>after,"prompt",ms).then(m=>m.state.prompt);
const answer = (c,p) => send(c,{type:"BroadcastState",state:{kind:"response",fromPlayer:"player-"+c.seat,promptId:p.promptId,action:scriptedAnswer({prompt:p})}});
function workerPid() {
  if(!host?.pid || hostExit!==undefined) throw Error("test node is not live");
  let raw;
  try {raw=execFileSync("ps",["--ppid",String(host.pid),"-o","pid=,args="],{encoding:"utf8"});}
  catch(e) {if(e.status===1)return null;throw e;}
  const rows=raw.trim().split("\n").filter(row=>row.includes(node+" --forge-engine-worker "));
  assert(rows.length<=1,"multiple active workers in one-game fixture");
  return rows.length?Number(rows[0].trim().split(/\s+/)[0]):null;
}
function makeDeck(seat) {
  const card=name=>({identity:{name,setCode:"",cardNumber:""}});
  return {name:"Recovery synthetic "+seat,cards:Array.from({length:99},(_,i)=>card(decisions<=80&&seat!==0&&i>=40?"Llanowar Elves":"Forest")),commanders:[card(commander)]};
}
try {
  const initial = await connect(tag+"-0",tag+"-device-0",0);
  send(initial,{type:"ListRooms"});
  const empty=await receive(initial,m=>m.type==="RoomList","empty isolated relay");
  assert.equal(empty.rooms.length,0,"refuse relay with existing rooms");
  host=spawn(node,[],{cwd:scratch,env:{
    // Use only the isolated fixture's config; do not inherit service credentials.
    PATH:process.env.PATH, LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH??"",
    HOME:scratch, RUST_LOG:"info",
    SELF_HOSTED_NODE_ENGINE_BACKEND:"forge",
    SELF_HOSTED_NODE_RELAY_URL:url, SELF_HOSTED_NODE_SERVER_KEY:"forge",
    SELF_HOSTED_NODE_ROOM_NAME:tag, SELF_HOSTED_NODE_MAX_PLAYERS:"4",
    SELF_HOSTED_NODE_FORMAT:"commander", SELF_HOSTED_NODE_MAX_GAMES:"1",
    SELF_HOSTED_NODE_AUTO_START:"false", SELF_HOSTED_NODE_HOST_PLAYS:"false",
    SELF_HOSTED_NODE_BOT_ENABLED:"false", SELF_HOSTED_NODE_FORGE_AI:"true",
    SELF_HOSTED_NODE_STATE_DELTA:"false", SELF_HOSTED_NODE_RECONNECT_TIMEOUT_S:"120",
    SELF_HOSTED_NODE_FORGE_ASSETS_DIR:assets,SELF_HOSTED_NODE_FORGE_RECOVERY_DIR:journal
  },stdio:["ignore","pipe","pipe"]});
  let recoveryLog=false;
  for (const stream of [host.stdout,host.stderr]) {
    let tail="";
    stream.on("data",b=>{
      const chunk=tail+b.toString();
      if(chunk.includes("hosted Forge worker recovered from durable journal")) recoveryLog=true;
      tail=chunk.slice(-100);
    });
  }
  host.on("exit",(code,signal)=>{hostExit=code??signal;});
  const room=await timeout("hosted room",async()=>{
    send(initial,{type:"ListRooms"});
    const m=await receive(initial,m=>m.type==="RoomList","room list");
    return m.rooms.find(r=>r.room_name===tag&&r.hosted);
  });
  let human=initial;
  const seats=[human];
  for(let i=0;i<4;i++){
    const c=i===0?human:await connect(tag+"-"+i,tag+"-device-"+i,i);
    if(i>0)seats.push(c);
    send(c,{type:"JoinRoom",room_id:room.room_id,as_bot:i!==0});
    await roomUpdate(c,r=>r.players.some(p=>p.username===c.name));
    send(c,{type:"SetDeckSelection",deck_name:"Recovery synthetic "+i,deck:makeDeck(i),commander_name:commander});
    send(c,{type:"SetReady",ready:true});
  }
  await roomUpdate(human,r=>r.players.length===4&&r.players.every(p=>p.selected_deck_name&&p.ready));
  send(human,{type:"StartGame"});
  const started=await receive(human,m=>m.type==="GameStarted","start game");
  gameId=started.game_id;
  assert.deepEqual(started.player_order,seats.map(c=>c.name));
  let p=await getPrompt(human);
  const latencies=[];
  for(let i=0;i<decisions||p.input.type!=="chooseAction";i++){
    assert(i<decisions+80,"no priority prompt in synthetic fixture");
    const start=performance.now();
    if(p.input.type==="diceRolled"){
      for(const c of seats)answer(c,p);
    }else{
      assert.equal(p.decidingPlayerId,"player-0");
      answer(human,p);
    }
    p=await getPrompt(human,p.promptId);
    latencies.push(performance.now()-start);
  }
  const elapsed=latencies.reduce((a,b)=>a+b,0);
  latencies.sort((a,b)=>a-b);
  console.log("RELAY_DECISIONS",{count:latencies.length,elapsedMs:Math.round(elapsed),p50Ms:Math.round(latencies[Math.floor(latencies.length*.5)]),p95Ms:Math.round(latencies[Math.floor(latencies.length*.95)])});
  await timeout("all private views",()=>seats.every(c=>c.view?.gameId===gameId));
  const observer=await connect(tag+"-observer",tag+"-observer-device",-1);
  send(observer,{type:"JoinRoom",room_id:room.room_id,observe:true});
  send(observer,{type:"RequestResync"});
  await timeout("observer view",()=>observer.publicView?.gameId===gameId);
  const oldViews=seats.map(c=>c.view);
  const oldPublic=observer.publicView;
  const oldPid=await timeout("worker pid",workerPid);
  const oldPrompt=p;
  // Retain bot/observer sockets; reconnect the human while the host rebuilds.
  const closed=once(human.ws,"close");
  human.ws.close();
  await closed;
  await roomUpdate(seats[1],r=>r.players.some(x=>x.username===human.name&&!x.connected));
  assert.equal(workerPid(),oldPid);
  const faultAt=performance.now();
  process.kill(oldPid,fault==="stop"?"SIGSTOP":"SIGKILL");
  const replacement=await timeout("replacement worker",()=>{
    const pid=workerPid();return pid&&pid!==oldPid?pid:false;
  },150000);
  human=await connect(human.name,human.device,0);
  assert.equal(human.reconnected,true);
  seats[0]=human;
  send(human,{type:"RequestResync"});
  p=await getPrompt(human,oldPrompt.promptId,Math.min(600000,Math.max(120000,60000+decisions*100))+10000);
  const recoveryMs=Math.round(performance.now()-faultAt);
  assert.deepEqual({...p,promptId:oldPrompt.promptId},oldPrompt);
  assert.deepEqual(human.view,oldViews[0]);
  for(let i=1;i<4;i++)assert.deepEqual(seats[i].view,oldViews[i]);
  assert.deepEqual(observer.publicView,oldPublic);
  assert.notEqual(oldPid,replacement);
  // Relay routes a stale response but the host must reject it.
  answer(human,oldPrompt);
  const rejected=await receive(human,m=>m.type==="StateUpdate"&&m.state.kind==="error","stale response rejection");
  assert.equal(rejected.state.error.code,"stalePrompt");
  answer(human,p);
  const next=await getPrompt(human,p.promptId);
  assert(next.promptId>p.promptId);
  await timeout("actual host recovery log",()=>recoveryLog,5000);
  const files=readdirSync(journal);
  assert.equal(files.length,1);
  console.log("RELAY_NATIVE_WORKER_RECOVERY_PASS",{gameId,oldPrompt:oldPrompt.promptId,restoredPrompt:p.promptId,nextPrompt:next.promptId,journalBytes:statSync(join(journal,files[0])).size,fault,recoveryMs});
  send(human,{type:"LeaveRoom"});
  await timeout("explicit leave journal cleanup",()=>readdirSync(journal).length===0,30000);
  console.log("RELAY_EXPLICIT_LEAVE_CLEANUP_PASS");
}finally{
  for(const c of clients){try{c.ws.close();}catch{}}
  if(host&&hostExit===undefined){
    const exited=once(host,"exit");
    host.kill("SIGTERM");
    await Promise.race([exited,sleep(10000)]);
    if(hostExit===undefined){host.kill("SIGKILL");await exited;}
  }
  rmSync(scratch,{recursive:true,force:true});
}
