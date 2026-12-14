// Isolated real Hosted Forge account takeover with independent device proofs.
// Reuses the qualified native image and the exact local relay binary. No production data.
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {randomUUID, createHash, generateKeyPairSync, sign} from "node:crypto";
import {createServer as httpServer} from "node:http";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {mkdtempSync, mkdirSync, readdirSync, openSync, closeSync, rmSync} from "node:fs";
import {readFileSync} from "node:fs";
import {scriptedAnswer} from "../../scripts/forge-tests/journal-fixture.mjs";

const [nativeImage, relayBinary, deckFile] = process.argv.slice(2);
const imagePattern = /^sha256:[a-f0-9]{64}$/;
assert(imagePattern.test(nativeImage) && relayBinary && deckFile);
const relaySha256=createHash("sha256").update(readFileSync(relayBinary)).digest("hex");
const data = readFileSync(deckFile);
const deckHash = createHash("sha256").update(data).digest("hex");
const selected = [...new Map(JSON.parse(data).decks.map(x=>x.deck)
    .filter(d=>d?.name && d.commanders?.length && d.cards?.length+d.commanders.length===100)
    .map(d=>[d.name,d])).values()].slice(0,4);
assert.equal(selected.length,4,"Need four distinct Commander decks");
const sleep = ms => new Promise(r=>setTimeout(r,ms));
async function port() {
    const s=createServer();
    s.listen(0,"127.0.0.1");
    await once(s,"listening");
    const p=s.address().port;
    await new Promise(r=>s.close(r));
    return p;
}
const rp=await port(), hp=await port();
assert.notEqual(rp,hp);
const pod="manabrew-release-check-"+randomUUID().slice(0,12);
const node=pod+"-node";
const work=mkdtempSync(join(tmpdir(),"manabrew-account-takeover-"));
const authority=join(work,"authority"); mkdirSync(authority,{mode:0o700});
const kp=generateKeyPairSync("ed25519");
const jwk={...kp.publicKey.export({format:"jwk"}),kid:"fixture-key"};
const jwks=httpServer((_req,res)=>{res.setHeader("Content-Type","application/json");res.end(JSON.stringify({keys:[jwk]}));});
let relayProcess, relayLog;
const password="fixture-"+randomUUID();
function run(...args) {
    try {
        return execFileSync("podman",args,{encoding:"utf8",timeout:60000,
            stdio:["ignore","pipe","pipe"]}).trim();
    } catch (e) {
        throw Error("Isolated podman "+args[0]+" failed: "+
            String(e.stderr??"").replaceAll(password,"[fixture]").slice(-1500));
    }
}
for(const iid of [nativeImage]){
    assert.equal(run("image","inspect",iid,"--format","{{.Id}}").replace(/^sha256:/,""),iid.slice(7));
}
async function wait(label,fn,ms=20000) {
    const deadline=Date.now()+ms;
    while(Date.now()<deadline) {
        const value=await fn();
        if(value)return value;
        await sleep(50);
    }
    throw Error("Deadline: "+label);
}
async function health() {
    try {
        return await (await fetch("http://127.0.0.1:"+hp+"/health",
            {signal:AbortSignal.timeout(1000)})).json();
    } catch {return null;}
}
const records=()=>readdirSync(authority).filter(x=>x.endsWith(".json"));
const getAuthority=()=>JSON.parse(readFileSync(join(authority,roomId+".json"),"utf8"));
const getJournal=()=>run("exec",node,"cat","/home/forge/recovery/retained.journal").split("\n").filter(Boolean).map(JSON.parse);
const decisions=()=>getJournal().filter(x=>x.kind==="decision").length;
let ws, queue=[], latest, lastViewId, misdelivery=false, created=false, roomId;
const send=m=>ws.send(JSON.stringify(m));
async function receive(pred,label,ms=20000) {
    return wait(label,()=>{
        assert(!misdelivery,"Private state delivered to another seat");
        while(queue.length) {
            const m=queue.shift();
            if(m.type==="Error"||m.type==="GameAborted"||m.state?.kind==="fatal")
                throw Error("Relay failure "+m.type+" "+(m.code??m.state?.kind??""));
            if(pred(m))return m;
        }
        return false;
    },ms);
}
async function list() {
    send({type:"ListRooms"});
    return (await receive(m=>m.type==="RoomList","room list")).rooms;
}
const username="ReleaseCheck-"+randomUUID().slice(0,8), device=randomUUID(), secondDevice=randomUUID();
const account=randomUUID();
function token(sub=account) {
 const enc=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
 const now=Math.floor(Date.now()/1000);
 const input=enc({alg:"EdDSA",kid:"fixture-key"})+"."+enc({iss:"manabrew-hub",aud:"manabrew-relay",sub,handle:username,iat:now,exp:now+600});
 return input+"."+sign(null,Buffer.from(input),kp.privateKey).toString("base64url");
}
async function connect(proofDevice=device, proofToken=token(), expectedSuccess=true) {
    queue=[]; lastViewId=null;
    ws=new WebSocket("ws://127.0.0.1:"+rp);
    ws.addEventListener("message",e=>{
        const m=JSON.parse(e.data);
        if(m.type==="StateUpdate"&&(m.state.kind==="state"||m.state.kind==="prompt")
            &&m.state.forPlayer&&m.state.forPlayer!=="player-0") {
            misdelivery=true; return;
        }
        if(m.type==="StateUpdate"&&m.state.kind==="state"){
            if(m.state.forPlayer==="player-0")lastViewId=m.state.state.gameView?.gameId;
            return;
        }
        if(m.type==="RoomUpdate")latest=m.room;
        queue.push(m);
    });
    await wait("socket",()=>ws.readyState===WebSocket.OPEN,10000);
    send({type:"Authenticate",username,password,identity:{device:proofDevice,token:proofToken}});
    const a=await receive(m=>m.type==="AuthResult","fixture authentication");
    assert.equal(a.success,expectedSuccess);
    if(expectedSuccess) assert(a.features?.includes("durable_hosted_relay"));
    return a;
}
try {
    jwks.listen(0,"127.0.0.1"); await once(jwks,"listening");
    const env={PATH:process.env.PATH,HOME:work,RUST_LOG:"manabrew_server=info",
        MANABREW_RELAY_RECOVERY_DIR:authority,MANABREW_HOSTED_FORGE_RECONNECT_TIMEOUT_S:"120",
        FORGE_HOST:"127.0.0.1",FORGE_PORT:String(rp),FORGE_HEALTH_PORT:String(hp),
        MANABREW_SERVER_KEY:password,MANABREW_LAN_ADVERTISE:"false",
        MANABREW_HUB_JWKS_URL:"http://127.0.0.1:"+jwks.address().port+"/jwks"};
    relayLog=openSync(join(work,"relay.log"),"w",0o600);
    relayProcess=spawn(resolve(relayBinary),[],{env,stdio:["ignore",relayLog,relayLog]});
    relayProcess.on("error",e=>console.error("fixture relay launch:",e.message));
    await wait("relay healthy",async()=>{const h=await health();return h?.status==="ok"&&h},30000);
    run("run","-d","--pull=never","--network=host","--name",node,"--user","1000:1000","--memory","2g","--cpus","3",
        "-e","HOME=/home/forge","-e","FORGE_RELAY_URL=ws://127.0.0.1:"+rp,
        "-e","MANABREW_SERVER_KEY="+password,"-e","SELF_HOSTED_NODE_ROOM_NAME=ReleaseCheck",
        "-e","SELF_HOSTED_NODE_MAX_PLAYERS=4","-e","SELF_HOSTED_NODE_FORGE_COLD_RECOVERY=1",
        "-e","SELF_HOSTED_NODE_FORGE_RECOVERY_DIR=/home/forge/recovery",
        "-e","SELF_HOSTED_NODE_SHARED_ISOLATE=1","-e","SELF_HOSTED_NODE_BOT_ENABLED=0",
        "-e","SELF_HOSTED_NODE_STATE_DELTA=0","--entrypoint","/bin/sh",nativeImage,"-ec",
        "umask 077; mkdir -p /home/forge/recovery; exec self-hosted-node");
    created=true;
    await wait("one free hosted room",async()=>{const h=await health();return h?.rooms===1&&h.connected_players===1},45000);
    const auth=await connect();
    const room=(await list()).find(r=>r.hosted&&r.room_name==="ReleaseCheck");
    assert(room); assert.equal(room.players.length,0); roomId=room.room_id;
    send({type:"JoinRoom",room_id:roomId,as_bot:false});
    await receive(m=>m.type==="RoomUpdate"&&m.room.players.some(p=>p.username===username),"own seat");
    assert.equal(latest.players.length,1);
    send({type:"SetFormat",format:"Commander"});
    await receive(m=>m.type==="RoomUpdate"&&m.room.format==="Commander","Commander");
    const own=selected[0];
    send({type:"SetDeckSelection",deck_name:own.name,deck:own,commander_name:own.commanders[0].identity.name});
    send({type:"SetReady",ready:true});
    const bots=selected.slice(1).map(d=>({deckName:d.name,deck:d,commanderName:d.commanders[0].identity.name}));
    send({type:"BroadcastState",state:{kind:"roomRelay",protocol:"self-hosted-node",version:1,
        messageId:randomUUID(),roomId,payload:{type:"spawnBot",deck:bots[0],decks:bots,forgeAi:true}}});
    const roster=(await receive(m=>m.type==="RoomUpdate"&&m.room.players.length===4
        &&m.room.players.every(p=>p.connected&&p.selected_deck_name&&p.ready),"four ready seats",35000)).room.players;
    assert.equal(roster.filter(p=>p.is_bot).length,3);
    assert.equal(new Set(roster.map(p=>p.selected_deck_name)).size,4);
    send({type:"StartGame"});
    const gameId=(await receive(m=>m.type==="GameStarted","real hosted game",60000)).game_id;
    let p=(await receive(m=>m.type==="StateUpdate"&&m.state.kind==="prompt","first prompt",60000)).state.prompt;
    let mulligan=false,action=false,steps=0;
    while(steps++<24) {
        if(p.input.type==="mulligan")mulligan=true;
        if(p.input.type==="chooseAction"&&mulligan)action=true;
        const id=p.promptId;
        send({type:"BroadcastState",state:{kind:"response",fromPlayer:"player-0",promptId:id,
            action:scriptedAnswer({prompt:p})}});
        p=(await receive(m=>m.type==="StateUpdate"&&m.state.kind==="prompt"&&m.state.prompt.promptId>id,
            "next prompt",30000)).state.prompt;
        if(action)break;
    }
    assert(mulligan&&action);assert.equal(lastViewId,gameId);
    assert.deepEqual(records(),[roomId+".json"]);
    const saved=getAuthority();
    const human=saved.seats.find(x=>!x.is_bot);
    assert.equal(human.owner.player_id,auth.player_id);
    assert(human.owner.identity.some(x=>x.Account===account));
    assert.equal(saved.seats.filter(x=>x.is_bot&&x.owner.service&&x.owner.identity.some(i=>i.Device)).length,3);
    const journal=getJournal();
    const before=journal.filter(x=>x.kind==="decision").length;
    const binding=journal[0].retainedBinding;
    assert.equal(binding.owned_bots.length,3);
    assert(before>0);
    console.log("NATIVE_AUTHORITY_BOUND",JSON.stringify({gameId,seatIds:saved.seats.map(s=>s.owner.player_id),ownedBots:binding.owned_bots,decisions:before}));
    const old=ws;old.close();
    await wait("old connection closed",()=>old.readyState===WebSocket.CLOSED,10000);
    await wait("retained seat",async()=>{const h=await health();return h?.rooms===1&&h.connected_players===4},20000);
    const denied=await connect(randomUUID(),token(randomUUID()),false);
    assert.equal(denied.success,false);
    ws.close();
    await wait("foreign socket closed",()=>ws.readyState===WebSocket.CLOSED,10000);
    const reclaimed=await connect(secondDevice,token());
    assert.equal(reclaimed.reconnected,true);assert.equal(reclaimed.player_id,auth.player_id);
    send({type:"RequestResync"});
    const restored=(await receive(m=>m.type==="StateUpdate"&&m.state.kind==="prompt",
        "retained prompt",60000)).state.prompt;
    assert.deepEqual(restored,p);
    send({type:"BroadcastState",state:{kind:"response",fromPlayer:"player-0",promptId:restored.promptId,
        action:scriptedAnswer({prompt:restored})}});
    const next=(await receive(m=>m.type==="StateUpdate"&&m.state.kind==="prompt"&&m.state.prompt.promptId>restored.promptId,
        "continued game",30000)).state.prompt;
    assert.equal(lastViewId,gameId);
    const after=getAuthority();
    assert.deepEqual(after.seats.map(s=>[s.seat_index,s.owner.player_id]),saved.seats.map(s=>[s.seat_index,s.owner.player_id]));
    assert.equal(after.game_id,saved.game_id);
    const tail=await wait("new durable decision",()=>{const n=decisions();return n>before?n:false});
    console.log("ACCOUNT_TAKEOVER_CONTINUED",JSON.stringify({gameId,playerId:reclaimed.player_id,originalPrompt:restored.promptId,nextPrompt:next.promptId,before,after:tail,originalBots:binding.owned_bots}));
    send({type:"LeaveRoom"});queue=[];
    await wait("own room empty",async()=>(await list()).find(r=>r.room_id===roomId)?.players.length===0,35000);
    ws.close();
    await wait("socket closed",()=>ws.readyState===WebSocket.CLOSED,10000);
    await wait("transient bots released",async()=>{const h=await health();return h?.rooms===1&&h.connected_players===1},35000);
    assert.deepEqual(records(),[]);
    console.log("FORGE_ACCOUNT_TAKEOVER_PASS "+JSON.stringify({nativeImage,relaySha256,deckHash,gameId,
        steps,mulligan,regularDecision:action,reclaimed:true,nextPrompt:next.promptId,botsReleased:true}));
} finally {
    ws?.close();
    try { if(created) run("rm","-f",node); } finally {
      if(relayProcess && relayProcess.exitCode===null){relayProcess.kill();await once(relayProcess,"exit").catch(()=>{});}
      if(relayLog!==undefined)closeSync(relayLog);
      jwks.closeAllConnections();jwks.close();
      // Preserve fixture evidence for diagnosis; no production paths are involved.
      console.log("FIXTURE_EVIDENCE",work);
    }
}
