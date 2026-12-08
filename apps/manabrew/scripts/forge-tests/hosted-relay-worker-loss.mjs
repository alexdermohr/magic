// Run only with an empty disposable relay bound to 127.0.0.1:29443.
// Set MANABREW_TEST_NATIVE_RELAY to own a local relay and test a full relay
// restart; with MANABREW_TEST_WORKER_FAULT=kill or stop, test worker loss instead.
// host-restart kills the complete host process and uses opt-in cold recovery.
// relay-then-host checks successive losses; both-loss must refuse fresh authority
// without persistence, or preserve the original game with MANABREW_TEST_DURABLE_RELAY=1.
// before-journal / after-authority stop the host at the two cross-store gaps.
// staggered-rejoin verifies per-owner deadlines over two real relay restarts.
// departed-seat verifies same-relay cold startup after a second human leaves.
// Set MANABREW_TEST_HOST_OWNED_BOTS=1 in host-restart mode to use real native
// bot clients created by the host rather than the external fixture sockets.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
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
const authority=join(scratch,"relay-authority");
mkdirSync(authority,{mode:0o700});
const durableRelay=process.env.MANABREW_TEST_DURABLE_RELAY==="1";
const authorityFiles=()=>readdirSync(authority).filter(name=>name.endsWith(".json"));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const timeout = async (label, fn, ms = 90000) => {
  const end = Date.now()+ms;
  while (Date.now()<end) {
    assert.equal(misdelivery,undefined,"private state or prompt reached the wrong seat");
    const result = await fn();
    if (result) return result;
    await sleep(20);
  }
  throw Error("deadline: "+label);
};
const decisions = Number(process.env.MANABREW_TEST_RECOVERY_DECISIONS??10);
assert(Number.isSafeInteger(decisions)&&decisions>=10&&decisions<=5000);
const relayBinary = process.env.MANABREW_TEST_NATIVE_RELAY;
const fault = process.env.MANABREW_TEST_WORKER_FAULT??(relayBinary?"relay-restart":"kill");
assert(["kill","stop","relay-restart","host-restart","relay-then-host","both-loss","before-journal","after-authority","staggered-rejoin","departed-seat"].includes(fault));
const staggered=fault==="staggered-rejoin";
const departed=fault==="departed-seat";
// The hosted Forge operator policy clamps the minimum to 90 seconds.
const reconnectTimeout=staggered?"90":"120";
const orphanBoundary=["before-journal","after-authority"].includes(fault);
const relayRestart=fault==="relay-restart"||fault==="relay-then-host";
const hostRestart=["host-restart","relay-then-host","both-loss"].includes(fault)||orphanBoundary||departed;
const bothLoss=fault==="both-loss";
const ownedBots=process.env.MANABREW_TEST_HOST_OWNED_BOTS==="1";
assert(!ownedBots||fault==="host-restart"||(durableRelay&&(bothLoss||relayRestart||orphanBoundary)),"owned-bot fixture requires host-restart or durable relay restart");
assert(!orphanBoundary||(durableRelay&&ownedBots&&relayBinary),"orphan boundary tests require durable relay and native bots");
assert(!(staggered||departed)||(durableRelay&&relayBinary&&!ownedBots),"deadline/roster fixtures require a durable owned relay and external fixture clients");
assert(!(relayRestart||hostRestart)||relayBinary,"process restart requires an owned relay binary");
const commander = decisions>80?"Yargle and Multani":"Ghalta, Primal Hunger";
const clients = [];
let misdelivery;
const tag = "RecoveryFixture"+process.pid;
let host;
let hostExit;
let hostDownExpected=false;
let relay;
let gameId;
async function stopRelay() {
  if (!relay) return;
  if (relay.pid && relay.exitCode===null && relay.signalCode===null) {
    const exited=once(relay,"exit");
    relay.kill("SIGKILL");
    await exited;
  }
  relay=undefined;
}
async function startRelay() {
  assert(relayBinary && !relay);
  // Fail before spawning if either of the fixture's ports is occupied.
  for (const port of [29443,29444]) {
    const probe=createServer();
    try {
      probe.listen(port,"127.0.0.1");
      await once(probe,"listening");
    } finally {
      if (probe.listening) await new Promise((ok,fail)=>probe.close(e=>e?fail(e):ok()));
    }
  }
  let spawnError;
  relay=spawn(resolve(relayBinary),[],{cwd:scratch,env:{
    PATH:process.env.PATH,HOME:scratch,FORGE_HOST:"127.0.0.1",
    FORGE_PORT:"29443",FORGE_HEALTH_PORT:"29444",FORGE_MAX_ROOMS:"4",
    MANABREW_SERVER_KEY:"forge",MANABREW_HOSTED_FORGE_RECONNECT_TIMEOUT_S:reconnectTimeout,
    ...(durableRelay?{MANABREW_RELAY_RECOVERY_DIR:authority}:{})
  },stdio:"ignore"});
  relay.on("error",error=>{spawnError=error;});
  await timeout("owned relay health",async()=>{
    if (spawnError) throw spawnError;
    assert.equal(relay.exitCode,null,"fixture relay exited");
    assert.equal(relay.signalCode,null,"fixture relay killed");
    try {
      const response=await fetch("http://127.0.0.1:29444/health",{signal:AbortSignal.timeout(1000)});
      return response.ok;
    } catch { return false; }
  },15000);
}
function journalFiles() { return readdirSync(journal).filter(name=>name.endsWith(".journal")); }
function journalIdentity() {
  const files=journalFiles();
  assert.equal(files.length,1);
  return {file:files[0],digest:createHash("sha256").update(readFileSync(join(journal,files[0]))).digest("hex")};
}
const send = (c, data) => c.ws.send(JSON.stringify(data));
async function connect(name, device, seat) {
  const c = {name,device,seat,ws:new WebSocket(url),messages:[],view:null,publicView:null};
  clients.push(c);
  c.ws.addEventListener("message", e => {
    const m=JSON.parse(e.data);
    if (m.type==="StateUpdate" && (m.state.kind==="state" || m.state.kind==="prompt") &&
        m.state.forPlayer && m.state.forPlayer!=="player-"+c.seat) {
      misdelivery={expected:"player-"+c.seat,received:m.state.forPlayer};
      return;
    }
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
  c.playerId=auth.player_id;
  return c;
}
async function receive(c, predicate, label, ms=90000) {
  return timeout(label,()=>{
    if(hostExit!==undefined&&!hostDownExpected) throw Error("test node exited "+hostExit);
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
let recoveryLog=false;
let hostLogTail="";
function startHost() {
  hostExit=undefined;
  hostDownExpected=false;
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
    SELF_HOSTED_NODE_STATE_DELTA:"false", SELF_HOSTED_NODE_RECONNECT_TIMEOUT_S:reconnectTimeout,
    SELF_HOSTED_NODE_FORGE_ASSETS_DIR:assets,SELF_HOSTED_NODE_FORGE_RECOVERY_DIR:journal,
    ...((hostRestart||durableRelay)?{SELF_HOSTED_NODE_FORGE_COLD_RECOVERY:"1"}:{})
  },stdio:["ignore","pipe","pipe"]});
  recoveryLog=false;
  for (const stream of [host.stdout,host.stderr]) {
    let tail="";
    stream.on("data",b=>{
      const chunk=tail+b.toString();
      if(chunk.includes("hosted Forge worker recovered from durable journal") ||
         chunk.includes("hosted Forge session reconstructed from retained journal")) recoveryLog=true;
      if(hostRestart) {
        hostLogTail=(hostLogTail+b.toString()).slice(-4000);
      }
      tail=chunk.slice(-100);
    });
  }
  host.on("exit",(code,signal)=>{hostExit=code??signal;});
  return host;
}

async function freezeHost() {
  assert(host?.pid && hostExit===undefined);
  host.kill("SIGSTOP");
  await timeout("host suspended",()=>execFileSync("ps",["-p",String(host.pid),"-o","stat="],{encoding:"utf8"}).trim().startsWith("T"),5000);
}
async function restartOrphan(oldRoom,human,oldWorker,oldDigest) {
  const before=fault==="before-journal";
  const oldGame=gameId;
  assert.equal(existsSync(join(journal,"retained.journal")),!before);
  if(before) {
    // Model an interrupted unpublished first journal write separately from
    // the real stopped-host cut before the engine received GameStarted.
    writeFileSync(join(journal,".retained.journal.new"),"{torn",{mode:0o600,flag:"wx"});
  }
  hostDownExpected=true;
  const exited=once(host,"exit");
  host.kill("SIGKILL");
  await exited;
  if(oldWorker) {
    try {
      const row=execFileSync("ps",["-p",String(oldWorker),"-o","args="],{encoding:"utf8"});
      if(row.includes(node+" --forge-engine-worker "))process.kill(oldWorker,"SIGKILL");
    } catch(e) {if(e.status!==1&&e.code!=="ESRCH")throw e;}
  }
  if(departed){
    // Retain the same relay: this is the path where the room still exists,
    // but no longer has the frozen original roster. A fresh relay alone
    // would only exercise the already tested authoritative-absence path.
    await timeout("old host disconnected",()=>human.messages.some(m=>m.type==="PlayerDisconnected"&&m.username===oldRoom.host),15000);
    assert.equal(human.ws.readyState,WebSocket.OPEN);
    const health=await (await fetch("http://127.0.0.1:29444/health")).json();
    assert.equal(health.rooms,1);
    assert.equal(authorityFiles().length,0);
  } else {
    await stopRelay();
    await timeout("old sockets closed",()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),10000);
    await startRelay();
    const health=async()=>await (await fetch("http://127.0.0.1:29444/health")).json();
    assert.equal((await health()).rooms,before?1:0);
    const oldHuman=human;
    human=await connect(human.name,human.device,0);
    assert.equal(human.reconnected,before);
    if(before)assert.equal(human.playerId,oldHuman.playerId);
  }
  startHost();
  if(before||departed) {
    await timeout("orphan explicitly aborted",()=>human.messages.some(m=>m.type==="GameAborted"&&m.room_id===oldRoom.room_id),15000);
    human.messages=human.messages.filter(m=>m.type!=="GameAborted");
  }
  gameId=undefined;
  const fresh=await timeout("fresh host room",async()=>{
    send(human,{type:"ListRooms"});
    const m=await receive(human,m=>m.type==="RoomList","fresh rooms");
    assert(!m.rooms.some(r=>r.room_id===oldRoom.room_id&&r.status==="InGame"));
    const candidate=m.rooms.find(r=>r.room_name===tag&&r.hosted&&r.room_id!==oldRoom.room_id);
    if(candidate)assert.equal(m.rooms.length,1);
    return candidate;
  },30000);
  assert.equal(fresh.host,oldRoom.host);
  assert.equal(authorityFiles().length,0);
  assert.equal(existsSync(join(journal,"retained.journal")),false);
  assert.equal(existsSync(join(journal,".retained.journal.new")),false);
  if(before)assert.equal(journalFiles().length,0);
  else {
    assert.equal(journalFiles().length,1);
    assert.equal(journalIdentity().digest,oldDigest,"obsolete evidence must be preserved byte-for-byte");
    assert.notEqual(journalIdentity().file,"retained.journal");
  }
  assert.equal(recoveryLog,false,"must never reconstruct an orphaned game");
  // A fresh usable table is the acceptance criterion, not process liveness.
  send(human,{type:"JoinRoom",room_id:fresh.room_id,as_bot:false});
  await roomUpdate(human,r=>r.room_id===fresh.room_id&&r.players.some(p=>p.username===human.name));
  send(human,{type:"SetDeckSelection",deck_name:"Recovery synthetic 0",deck:makeDeck(0),commander_name:commander});
  send(human,{type:"SetReady",ready:true});
  const decks=[1,2,3].map(i=>({deckName:"Recovery synthetic "+i,deck:makeDeck(i),commanderName:commander}));
  send(human,{type:"BroadcastState",state:{kind:"roomRelay",protocol:"self-hosted-node",version:1,messageId:"fresh-bots-fixture",roomId:fresh.room_id,payload:{type:"spawnBot",deck:decks[0],decks,forgeAi:true}}});
  await roomUpdate(human,r=>r.room_id===fresh.room_id&&r.players.length===4&&r.players.every(p=>p.connected&&p.selected_deck_name&&p.ready));
  send(human,{type:"StartGame"});
  const started=await receive(human,m=>m.type==="GameStarted","fresh game");
  gameId=started.game_id;
  assert.notEqual(gameId,oldGame);
  const prompt=await getPrompt(human);
  answer(human,prompt);
  const next=await getPrompt(human,prompt.promptId);
  assert(next.promptId>prompt.promptId);
  send(human,{type:"LeaveRoom"});
  await timeout("fresh game cleanup",()=>!existsSync(join(journal,"retained.journal"))&&authorityFiles().length===0,30000);
  assert.equal(journalFiles().length,before?0:1);
  console.log(departed?"PARTIAL_ROSTER_COLD_START_PASS":before?"ORPHAN_START_BOUNDARY_PASS":"OBSOLETE_TERMINAL_JOURNAL_BOUNDARY_PASS",
    {oldGame,newGame:gameId,oldRoom:oldRoom.room_id,newRoom:fresh.room_id,archived:!before,nextPrompt:next.promptId});
}

// Exercise real relay persistence and session reclaim, not a simulated clock.
// External fixture bot sockets are independently stoppable.
async function staggeredRecovery(room,seats,p) {
  const human=seats[0];
  const a=seats[1], b=seats[2];
  const original=seats.map(c=>({name:c.name,device:c.device,seat:c.seat,id:c.playerId,view:c.view}));
  const pid=await timeout("initial worker pid",workerPid);
  const hostPid=host.pid;
  const prefix=journalIdentity();
  const record=()=>JSON.parse(readFileSync(join(authority,room.room_id+".json"),"utf8"));
  const deadline=name=>record().seats.find(s=>s.owner.username===name).owner.reconnect_until;
  assert.equal(record().version,2);
  assert.equal(record().reconnect_timeout_s,Number(reconnectTimeout));
  assert.equal(deadline(a.name),null);
  const disconnect=async c=>{
    const closed=once(c.ws,"close");
    c.ws.close();
    await closed;
    await roomUpdate(human,r=>r.room_id===room.room_id&&r.players.some(x=>x.username===c.name&&!x.connected));
    const until=deadline(c.name);
    assert(Number.isSafeInteger(until)&&until>Math.floor(Date.now()/1000));
    return until;
  };
  const aUntil=await disconnect(a);
  await sleep(25000);
  const bUntil=await disconnect(b);
  assert(bUntil-aUntil>=24,"independent disconnects need distinct deadlines");
  seats[1]=await connect(a.name,a.device,a.seat);
  assert.equal(seats[1].reconnected,true);
  assert.equal(seats[1].playerId,a.playerId);
  await roomUpdate(human,r=>r.players.some(x=>x.username===a.name&&x.connected));
  assert.equal(deadline(a.name),null);
  assert.equal(deadline(b.name),bUntil);
  // Cross the old shared deadline; the second seat is still entitled to
  // rejoin. Leave a margin so scheduler latency is not mistaken for a bug.
  await sleep(Math.max(0,(aUntil+1)*1000-Date.now()));
  assert(Math.floor(Date.now()/1000)<bUntil-8,"fixture missed its rejoin window");
  assert.deepEqual(journalIdentity(),prefix);
  let firstHumanDeadline;
  for(let restart=0;restart<2;restart++){
    await stopRelay();
    await timeout("fixture sockets closed",()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),10000);
    await startRelay();
    assert.equal(record().game_id,gameId);
    assert.equal(deadline(b.name),bUntil,"second owner's grace changed on relay restart");
    const humanUntil=deadline(human.name);
    assert(Number.isSafeInteger(humanUntil));
    // The human does not authenticate between these restarts.
    if(restart===0)firstHumanDeadline=humanUntil;
    else assert.equal(humanUntil,firstHumanDeadline);
  }
  for(const [i,old] of original.entries()){
    seats[i]=await connect(old.name,old.device,old.seat);
    assert.equal(seats[i].reconnected,true);
    assert.equal(seats[i].playerId,old.id);
  }
  const reclaimed=seats[0];
  await timeout("all original seats connected",async()=>{
    send(reclaimed,{type:"ListRooms"});
    const m=await receive(reclaimed,m=>m.type==="RoomList","restored roster");
    const current=m.rooms.find(r=>r.room_id===room.room_id);
    return current?.players.length===4&&current.players.every(s=>s.connected);
  },15000);
  for(const c of seats)send(c,{type:"RequestResync"});
  const restored=await getPrompt(reclaimed);
  assert.deepEqual(restored,p,"relay restart changed the live engine prompt");
  await timeout("original private state",()=>seats.every(c=>c.view?.gameId===gameId));
  assert.deepEqual(seats.map(c=>c.view),original.map(c=>c.view));
  assert.equal(host.pid,hostPid);
  assert.equal(workerPid(),pid);
  assert.deepEqual(journalIdentity(),prefix);
  answer(reclaimed,restored);
  const next=await getPrompt(reclaimed,restored.promptId);
  assert(next.promptId>restored.promptId);
  send(reclaimed,{type:"LeaveRoom"});
  await timeout("staggered game cleanup",()=>authorityFiles().length===0&&journalFiles().length===0,30000);
  console.log("STAGGERED_REJOIN_DOUBLE_RESTART_PASS",{gameId,aUntil,bUntil,restoredPrompt:restored.promptId,nextPrompt:next.promptId});
}

try {
  if (relayBinary) await startRelay();
  const initial = await connect(tag+"-0",tag+"-device-0",0);
  send(initial,{type:"ListRooms"});
  const empty=await receive(initial,m=>m.type==="RoomList","empty isolated relay");
  assert.equal(empty.rooms.length,0,"refuse relay with existing rooms");
  startHost();
  const room=await timeout("hosted room",async()=>{
    send(initial,{type:"ListRooms"});
    const m=await receive(initial,m=>m.type==="RoomList","room list");
    return m.rooms.find(r=>r.room_name===tag&&r.hosted);
  });
  let human=initial;
  const seats=[human];
  if (ownedBots) {
    send(human,{type:"JoinRoom",room_id:room.room_id,as_bot:false});
    await roomUpdate(human,r=>r.players.some(p=>p.username===human.name));
    send(human,{type:"SetDeckSelection",deck_name:"Recovery synthetic 0",deck:makeDeck(0),commander_name:commander});
    send(human,{type:"SetReady",ready:true});
    const decks=[1,2,3].map(i=>({deckName:"Recovery synthetic "+i,deck:makeDeck(i),commanderName:commander}));
    send(human,{type:"BroadcastState",state:{kind:"roomRelay",protocol:"self-hosted-node",version:1,messageId:"owned-bots-fixture",roomId:room.room_id,payload:{type:"spawnBot",deck:decks[0],decks,forgeAi:true}}});
  } else {
    for(let i=0;i<4;i++){
      const c=i===0?human:await connect(tag+"-"+i,tag+"-device-"+i,i);
      if(i>0)seats.push(c);
      send(c,{type:"JoinRoom",room_id:room.room_id,as_bot:i!==0&&!(departed&&i===1)});
      await roomUpdate(c,r=>r.players.some(p=>p.username===c.name));
      send(c,{type:"SetDeckSelection",deck_name:"Recovery synthetic "+i,deck:makeDeck(i),commander_name:commander});
      send(c,{type:"SetReady",ready:true});
    }
  }
  const initialRoster=(await roomUpdate(human,r=>r.players.length===4&&r.players.every(p=>p.connected&&p.selected_deck_name&&p.ready))).room.players;
  const seatIdentity=roster=>roster.map(x=>({username:x.username,seat_index:x.seat_index,is_bot:x.is_bot})).sort((a,b)=>a.seat_index-b.seat_index);
  const oldSeatIdentity=seatIdentity(initialRoster);
  const names=oldSeatIdentity.map(p=>p.username);
  const originalBots=initialRoster.filter(p=>p.is_bot).map(p=>p.username).sort();
  if (ownedBots) {
    assert.equal(originalBots.length,3);
    console.log("OWNED_BOTS_STARTED",originalBots);
  }
  if(fault==="before-journal")await freezeHost();
  send(human,{type:"StartGame"});
  const started=await receive(human,m=>m.type==="GameStarted","start game");
  gameId=started.game_id;
  assert.deepEqual(started.player_order,names);
  if(durableRelay){
    assert.deepEqual(authorityFiles(),[room.room_id+".json"],"authority must be durable before GameStarted");
    const record=JSON.parse(readFileSync(join(authority,authorityFiles()[0]),"utf8"));
    assert.equal(record.game_id,gameId);
    assert.equal(record.host.username,room.host);
    assert.equal(record.seats[0].owner.player_id,human.playerId);
    assert(!Object.hasOwn(record,"pending_prompts")&&!Object.hasOwn(record,"last_state"));
  }
  if(fault==="before-journal"){
    await restartOrphan(room,human,null,null);
  } else if(departed){
    assert.equal(initialRoster.filter(s=>!s.is_bot).length,2);
    await timeout("original game published a prompt",()=>seats.some(c=>c.messages.some(m=>m.type==="StateUpdate"&&m.state.kind==="prompt")));
    const oldWorker=await timeout("worker pid",workerPid);
    await freezeHost();
    const before=journalIdentity();
    // The human who stays must see a real, still-running reduced roster.
    // The suspended host cannot yet journal the departing human's concession.
    send(seats[1],{type:"LeaveRoom"});
    await roomUpdate(human,r=>r.room_id===room.room_id&&r.status==="InGame"&&r.players.length===3&&
      r.players.some(s=>s.username===human.name)&&!r.players.some(s=>s.username===seats[1].name));
    assert.equal(authorityFiles().length,0);
    assert.deepEqual(journalIdentity(),before);
    await restartOrphan(room,human,oldWorker,before.digest);
  } else {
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
  if(staggered){
    await staggeredRecovery(room,seats,p);
  } else if(fault==="after-authority"){
    const oldWorker=await timeout("worker pid",workerPid);
    await freezeHost();
    const before=journalIdentity();
    send(human,{type:"LeaveRoom"});
    await timeout("relay terminal authority removed while host suspended",()=>authorityFiles().length===0,15000);
    assert.deepEqual(journalIdentity(),before);
    await restartOrphan(room,human,oldWorker,before.digest);
  } else {
  let observer=await connect(tag+"-observer",tag+"-observer-device",-1);
  send(observer,{type:"JoinRoom",room_id:room.room_id,observe:true});
  send(observer,{type:"RequestResync"});
  await timeout("observer view",()=>observer.publicView?.gameId===gameId);
  const oldViews=seats.map(c=>c.view);
  const oldPublic=observer.publicView;
  const oldPid=await timeout("worker pid",workerPid);
  const oldPrompt=p;
  let recoveryMs;
  if (relayRestart) {
    const previousJournal=journalIdentity();
    const previousHost=host.pid;
    const faultAt=performance.now();
    assert(clients.every(c=>c.ws.readyState===WebSocket.OPEN));
    await stopRelay();
    await timeout("old sockets closed",()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),10000);
    await startRelay();
    const oldHuman=human;
    human=await connect(human.name,human.device,0);
    assert.equal(human.reconnected,durableRelay);
    if(durableRelay) assert.equal(human.playerId,oldHuman.playerId);
    const resurrected=await timeout("resurrected room",async()=>{
      send(human,{type:"ListRooms"});
      const m=await receive(human,m=>m.type==="RoomList","room list");
      return m.rooms.find(r=>r.room_id===room.room_id && r.room_name===tag);
    });
    assert.equal(resurrected.host,room.host);
    assert.deepEqual(seatIdentity(resurrected.players),oldSeatIdentity);
    seats[0]=human;
    for (let i=0;i<seats.length;i++) {
      if (i!==0) {
        const previous=seats[i];
        seats[i]=await connect(previous.name,previous.device,i);
        if(durableRelay) assert.equal(seats[i].playerId,previous.playerId);
      }
      const c=seats[i];
      assert.equal(c.reconnected,durableRelay);
      if(!durableRelay){
        send(c,{type:"JoinRoom",room_id:room.room_id,as_bot:i!==0});
        const joined=await roomUpdate(c,r=>r.players.some(x=>x.username===c.name&&x.connected));
        assert.deepEqual(seatIdentity(joined.room.players),oldSeatIdentity);
      }
      send(c,{type:"RequestResync"});
      const started=await receive(c,m=>m.type==="GameStarted","resumed game");
      assert.equal(started.game_id,gameId);
      assert.deepEqual(started.player_order,names);
    }
    if(durableRelay) await timeout("retained roster and spectator state",async()=>{
      send(human,{type:"ListRooms"});
      const current=(await receive(human,m=>m.type==="RoomList","current roster")).rooms.find(r=>r.room_id===room.room_id);
      if(!current)return false;
      assert.deepEqual(seatIdentity(current.players),oldSeatIdentity);
      return current.can_spectate&&current.players.every(p=>p.connected);
    });
    observer=await connect(observer.name,observer.device,-1);
    send(observer,{type:"JoinRoom",room_id:room.room_id,observe:true});
    send(observer,{type:"RequestResync"});
    // Roster queries consume queued messages; request the current prompt again.
    send(human,{type:"RequestResync"});
    p=await getPrompt(human);
    await timeout("resumed private and public views",()=>seats.every(c=>c.view?.gameId===gameId)&&observer.publicView?.gameId===gameId);
    recoveryMs=Math.round(performance.now()-faultAt);
    assert.deepEqual(p,oldPrompt,"relay restart must not recreate or advance the engine prompt");
    assert.deepEqual(seats.map(c=>c.view),oldViews);
    assert.deepEqual(observer.publicView,oldPublic);
    assert.equal(host.pid,previousHost);
    assert.equal(workerPid(),oldPid);
    assert.deepEqual(journalIdentity(),previousJournal,"relay restart must not change the durable decision prefix");
    assert.equal(recoveryLog,false,"relay restart should not replace the Forge worker");
  }
  if (hostRestart) {
    const file=join(journal,"retained.journal");
    const records=readFileSync(file,"utf8").trimEnd().split("\n").map(line=>JSON.parse(line));
    const binding=records[0].retainedBinding;
    assert.equal(binding.request.game_id,gameId);
    assert.equal(binding.request.room_id,room.room_id);
    assert.deepEqual(binding.request.player_order,names);
    if (ownedBots) assert.deepEqual(binding.owned_bots.slice().sort(),originalBots);
    const oldFence=records.filter(r=>r.kind==="promptFence").at(-1).through;
    assert(oldFence>=oldPrompt.promptId);
    const previousHost=host.pid;
    const faultAt=performance.now();
    const exited=once(host,"exit");
    hostDownExpected=true;
    host.kill("SIGKILL");
    await exited;
    // The bridge's stdin closes with the host. Do not leave a fixture worker
    // running if its shutdown is delayed; only kill the exact old worker.
    try {
      const row=execFileSync("ps",["-p",String(oldPid),"-o","args="],{encoding:"utf8"});
      if(row.includes(node+" --forge-engine-worker ")) process.kill(oldPid,"SIGKILL");
    } catch(e) { if(e.status!==1&&e.code!=="ESRCH") throw e; }
    const disconnectObserver=ownedBots?human:seats[1];
    await timeout("retained host disconnected",()=>disconnectObserver.messages.some(m=>m.type==="PlayerDisconnected"&&m.username===room.host),15000);
    if (ownedBots) await timeout("owned bots disconnected",()=>originalBots.every(name=>human.messages.some(m=>m.type==="PlayerDisconnected"&&m.username===name)),15000);
    if (bothLoss && durableRelay) {
      await stopRelay();
      await timeout("old sockets closed",()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),10000);
      await startRelay();
      const health=await (await fetch("http://127.0.0.1:29444/health")).json();
      assert.equal(health.rooms,1,"original authority restored before host or clients reconnect");
      for(let i=0;i<seats.length;i++){
        const previous=seats[i];
        seats[i]=await connect(previous.name,previous.device,i);
        assert.equal(seats[i].reconnected,true);
        assert.equal(seats[i].playerId,previous.playerId);
      }
      human=seats[0];
    }
    if (bothLoss && !durableRelay) {
      const before=journalIdentity();
      await stopRelay();
      await timeout("old sockets closed",()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),10000);
      await startRelay();
      const health=async()=>await (await fetch("http://127.0.0.1:29444/health",{signal:AbortSignal.timeout(1000)})).json();
      assert.equal((await health()).rooms,0);
      startHost();
      await timeout("cold startup refused missing retained authority",()=>hostExit!==undefined,30000);
      assert(hostLogTail.includes("relay no longer retains the original host identity"),"wrong rejection: "+hostLogTail);
      assert.equal((await health()).rooms,0,"fresh relay must not receive resurrected room");
      assert.equal(recoveryLog,false,"must not restore engine without room authority");
      assert.deepEqual(journalIdentity(),before,"failed authority check must preserve journal evidence");
      console.log("SIMULTANEOUS_RELAY_HOST_LOSS_FAIL_CLOSED_PASS",{gameId,rooms:0,journalPreserved:true});
    } else {
      // The persisted host device must reclaim its service session; a
      // different device with the fixture server key cannot take its place.
      for (const username of [room.host, ...(ownedBots ? originalBots : []), ...(bothLoss&&durableRelay?[human.name]:[])]) {
        const foreign = new WebSocket(url);
        try {
          let auth;
          foreign.addEventListener("message",e=>{
            const m=JSON.parse(e.data);
            if(m.type==="AuthResult")auth=m;
          });
          await timeout("foreign socket open",()=>foreign.readyState===WebSocket.OPEN,10000);
          foreign.send(JSON.stringify({type:"Authenticate",username,password:"forge",service:username!==human.name,identity:{device:"foreign-fixture-device-"+process.pid}}));
          await timeout("foreign service auth result",()=>auth,10000);
          assert.equal(auth.success,false,"foreign device must not reclaim retained service "+username);
          console.log(username===room.host?"FOREIGN_HOST_DEVICE_REJECTED":username===human.name?"FOREIGN_HUMAN_DEVICE_REJECTED":"FOREIGN_BOT_DEVICE_REJECTED",username);
        } finally {foreign.close();}
      }
      // This response was never committed and must not be blindly executed.
      answer(human,oldPrompt);
      for(const c of seats)c.view=null;
      observer.publicView=null;
      startHost();
      assert.notEqual(host.pid,previousHost);
      p=await getPrompt(human,oldFence,Math.min(600000,Math.max(120000,60000+decisions*100))+10000);
      recoveryMs=Math.round(performance.now()-faultAt);
      if(bothLoss&&durableRelay){
        await timeout("restored public view available",async()=>{
          send(human,{type:"ListRooms"});
          const listing=await receive(human,m=>m.type==="RoomList","spectator readiness");
          return listing.rooms.some(r=>r.room_id===room.room_id&&r.can_spectate);
        });
        observer=await connect(observer.name,observer.device,-1);
        send(observer,{type:"JoinRoom",room_id:room.room_id,observe:true});
        send(observer,{type:"RequestResync"});
      }
      await timeout("all freshly restored views",()=>seats.every(c=>c.view?.gameId===gameId)&&observer.publicView?.gameId===gameId);
      assert.deepEqual({...p,promptId:oldPrompt.promptId},oldPrompt);
      assert.deepEqual(seats.map(c=>c.view),oldViews);
      assert.deepEqual(observer.publicView,oldPublic);
      assert.notEqual(workerPid(),oldPid);
      send(human,{type:"ListRooms"});
      const listing=await receive(human,m=>m.type==="RoomList","retained room list");
      assert.equal(listing.rooms.length,1);
      const retained=listing.rooms[0];
      assert.equal(retained.room_id,room.room_id);
      assert.equal(retained.host,room.host);
      assert.deepEqual(seatIdentity(retained.players),oldSeatIdentity);
      if (ownedBots) {
        await timeout("original owned bots connected",async()=>{
          send(human,{type:"ListRooms"});
          const current=(await receive(human,m=>m.type==="RoomList","current roster")).rooms.find(r=>r.room_id===room.room_id);
          if (!current) return false;
          assert.deepEqual(seatIdentity(current.players),oldSeatIdentity);
          return current.players.length===4&&current.players.every(p=>p.connected);
        },15000);
        console.log("ALL_ORIGINAL_OWNED_BOTS_RECONNECTED",originalBots);
      }
      answer(human,oldPrompt);
      const rejected=await receive(human,m=>m.type==="StateUpdate"&&m.state.kind==="error","stale response rejection");
      assert.equal(rejected.state.error.code,"stalePrompt");
    }
  } else if (!relayRestart) {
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
    recoveryMs=Math.round(performance.now()-faultAt);
    assert.deepEqual({...p,promptId:oldPrompt.promptId},oldPrompt);
    assert.deepEqual(human.view,oldViews[0]);
    for(let i=1;i<4;i++)assert.deepEqual(seats[i].view,oldViews[i]);
    assert.deepEqual(observer.publicView,oldPublic);
    assert.notEqual(oldPid,replacement);
    // Relay routes a stale response but the host must reject it.
    answer(human,oldPrompt);
    const rejected=await receive(human,m=>m.type==="StateUpdate"&&m.state.kind==="error","stale response rejection");
    assert.equal(rejected.state.error.code,"stalePrompt");
  }
  if (!bothLoss || durableRelay) {
    answer(human,p);
    const next=await getPrompt(human,p.promptId);
    assert(next.promptId>p.promptId);
    if (!relayRestart || hostRestart) await timeout("actual host recovery log",()=>recoveryLog,5000);
    const files=journalFiles();
    assert.equal(files.length,1);
    console.log(bothLoss&&durableRelay?"SIMULTANEOUS_RELAY_HOST_RECOVERY_PASS":fault==="relay-then-host"?"SEQUENTIAL_RELAY_THEN_HOST_RECOVERY_PASS":hostRestart?"NATIVE_HOST_RESTART_RECOVERY_PASS":relayRestart?"RELAY_RESTART_RECOVERY_PASS":"RELAY_NATIVE_WORKER_RECOVERY_PASS",{gameId,oldPrompt:oldPrompt.promptId,restoredPrompt:p.promptId,nextPrompt:next.promptId,journalBytes:statSync(join(journal,files[0])).size,fault,recoveryMs});
    send(human,{type:"LeaveRoom"});
    await timeout("explicit leave journal cleanup",()=>journalFiles().length===0,30000);
    assert.equal(misdelivery,undefined,"private state or prompt reached the wrong seat");
    console.log("RELAY_EXPLICIT_LEAVE_CLEANUP_PASS");
    if(durableRelay){
      await timeout("terminal authority cleanup",()=>authorityFiles().length===0,30000);
      await stopRelay();
      await startRelay();
      assert.equal(authorityFiles().length,0,"completed game must not be re-created");
      const afterLeave=await connect(human.name,human.device,0);
      assert.equal(afterLeave.reconnected,false,"completed game identity must not be resurrected");
      send(afterLeave,{type:"ListRooms"});
      const listing=await receive(afterLeave,m=>m.type==="RoomList","post-terminal relay rooms");
      assert(!listing.rooms.some(r=>r.room_id===room.room_id&&r.status==="InGame"));
      console.log("TERMINAL_RELAY_RESTART_NO_RESURRECTION_PASS");
    }
  }
  } // ordinary recovery fixture
  } // after start boundary
}catch(error){
  if(hostRestart) console.error("fixture host log tail",hostLogTail.replace(/\x1b\[[0-9;]*m/g,""));
  throw error;
}finally{
  for(const c of clients){try{c.ws.close();}catch{}}
  if(host&&hostExit===undefined){
    const exited=once(host,"exit");
    host.kill("SIGTERM");
    await Promise.race([exited,sleep(10000)]);
    if(hostExit===undefined){host.kill("SIGKILL");await exited;}
  }
  await stopRelay();
  rmSync(scratch,{recursive:true,force:true});
}
