// Isolated browser restart and real hosted game recovery with browser-owned bots.
// Reuses the qualified native image and the exact local relay binary. No production data.
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {randomUUID, createHash, generateKeyPairSync, sign} from "node:crypto";
import {createServer as httpServer} from "node:http";
import {tmpdir} from "node:os";
import {join, resolve, extname, sep} from "node:path";
import {mkdtempSync, mkdirSync, readdirSync, openSync, closeSync, statSync, createReadStream} from "node:fs";
import {chromium} from "playwright";
import {launchOpts,pickPreset,deckButton} from "../../tests/e2e-ironsmith/lib.mjs";
import {readFileSync} from "node:fs";
import {scriptedAnswer} from "../../scripts/forge-tests/journal-fixture.mjs";

const [nativeImage, relayBinary, deckFile, dist] = process.argv.slice(2);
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
let created=false, web, context, page, lastRoom;
const gameIds=[], promptTypes=[], responses=[], pageErrors=[], leaveFrames=[], humanAuth=[], authResults=[];
const profile=join(work,"browser");
const root=resolve(dist);
const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".json":"application/json",".css":"text/css",".wasm":"application/wasm",".png":"image/png",".svg":"image/svg+xml",".webmanifest":"application/manifest+json",".woff2":"font/woff2",".jpg":"image/jpeg",".webp":"image/webp"};
const regular=f=>{try{return statSync(f).isFile()}catch{return false}};
function serve(req,res){
  const u=new URL(req.url,"http://127.0.0.1");
  res.setHeader("Cross-Origin-Opener-Policy","same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy","require-corp");
  res.setHeader("Cache-Control","no-store");
  if(u.pathname==="/config.js"){
    res.setHeader("Content-Type","application/javascript");
    res.end("window.__MANABREW_RUNTIME__="+JSON.stringify({relay:{host:"127.0.0.1",port:rp,password},hostedAiEnabled:true,hubApiUrl:"/api",featureFlags:{forgeWasm:true}})+";");
    return;
  }
  let file=resolve(root,"."+decodeURIComponent(u.pathname));
  if(!file.startsWith(root+sep)&&file!==root){res.writeHead(403);res.end();return;}
  if(u.pathname==="/personal-decks.json")file=resolve(deckFile);
  if(!regular(file)&&!extname(u.pathname)&&!u.pathname.startsWith("/api"))file=join(root,"index.html");
  if(!regular(file)){res.writeHead(404);res.end();return;}
  res.setHeader("Content-Type",types[extname(file)]??"application/octet-stream");
  res.setHeader("Content-Length",statSync(file).size);
  createReadStream(file).pipe(res);
}
function observe(p){
  p.on("pageerror",e=>pageErrors.push(e.message));
  p.on("console",m=>{const t=m.text();if((m.type()==="error"||/bot.*(failed|error|authenticat)/i.test(t))&&!/Failed to load resource|\[scryfall-image\]|\[appInit\] sets failed/.test(t))console.log("CLIENT_DIAGNOSTIC",t.slice(0,400));const a=t.match(/^\[prompt:Remote\] (\w+)/);if(a){promptTypes.push(a[1]);console.log("PWA_PROMPT",a[1]);}else if(t.includes("guest respond →"))responses.push(t);});
  p.on("websocket",w=>{
    assert.equal(new URL(w.url()).origin,"ws://127.0.0.1:"+rp,"No external relay");
    let authName;
    w.on("framesent",({payload})=>{try{
      const m=JSON.parse(String(payload));
      if(m.type==="LeaveRoom")leaveFrames.push(Date.now());
      if(m.type==="Authenticate"){authName=m.username;if(!m.service)humanAuth.push({username:m.username,deviceHash:createHash("sha256").update(m.identity?.device??"").digest("hex")});}
    }catch{}});
    w.on("framereceived",({payload})=>{try{const m=JSON.parse(String(payload));if(m.type==="GameStarted"&&m.game_id)gameIds.push(m.game_id);if(m.type==="AuthResult"&&m.success)authResults.push({username:authName,id:m.player_id,reconnected:m.reconnected});if(m.room?.reconnect_timeout_s)lastRoom=m.room;}catch{}});
  });
}
async function browser(origin){
  const c=await chromium.launchPersistentContext(profile,{...launchOpts(),headless:false,viewport:{width:1300,height:850},serviceWorkers:"allow"});
  await c.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await c.routeWebSocket(/.*/,socket=>{if(new URL(socket.url()).origin==="ws://127.0.0.1:"+rp)socket.connectToServer();else socket.close();});
  await c.addInitScript(()=>{localStorage.setItem("manabrew.debugPrompts","1");localStorage.setItem("manabrew.promptPreferences",JSON.stringify({state:{show:{diceRolled:false,revealCards:false},fullControl:true},version:0}));});
  return c;
}
const board=p=>p.waitForFunction(()=>document.body.innerText.includes("Game board controls")&&document.querySelectorAll("canvas").length>0,null,{timeout:100000});
const botNames=()=>lastRoom?.players?.filter(x=>x.is_bot).map(x=>x.username).sort()??[];
const allConnected=()=>lastRoom?.players?.length===4&&lastRoom.players.every(x=>x.connected)&&botNames().length===3;
const authorityRecord=()=>{const files=readdirSync(authority).filter(x=>x.endsWith(".json"));return files.length===1?JSON.parse(readFileSync(join(authority,files[0]),"utf8")):null;};
const decisions=()=>run("exec",node,"cat","/home/forge/recovery/retained.journal").split("\n").filter(Boolean).map(JSON.parse).filter(x=>x.kind==="decision").length;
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
    web=httpServer(serve);web.listen(0,"127.0.0.1");await once(web,"listening");
    const origin="http://127.0.0.1:"+web.address().port;
    context=await browser(origin);page=context.pages()[0]??await context.newPage();observe(page);
    // The local fixture has no Hub account service. Use the actual generated
    // guest and its durable device proof; do not pretend a name reservation succeeded.
    await page.goto(origin+"/lobby",{waitUntil:"domcontentloaded"});
    const table=page.getByText("ReleaseCheck",{exact:true});await table.waitFor({timeout:30000});await table.locator("xpath=ancestor::article[1]").getByRole("button",{name:/^Join(?: table)?$/i}).click();
    const fmt=page.getByRole("dialog",{name:"Choose a format"});
    if(await Promise.race([fmt.waitFor({timeout:20000}).then(()=>true),deckButton(page).waitFor({timeout:20000}).then(()=>false)]))await fmt.getByRole("button",{name:/^Commander CMD/}).click();
    await deckButton(page).waitFor({timeout:20000});await pickPreset(page,()=>deckButton(page).click(),"Ashling, the Limitless");
    for(let i=0;i<3;i++){
      const trigger=page.getByRole("button",{name:/^Seat [1-4] actions$/}).first();
      await trigger.press("ArrowDown");
      await pickPreset(page,()=>page.getByRole("button",{name:/^Add bot$/i}).click(),"Ashling, the Limitless");
      await wait("explicit bot seat "+(i+1),()=>botNames().length===i+1,20000);
      console.log("BROWSER_BOT_JOINED",i+1,botNames());
    }
    await wait("four connected seats",allConnected,30000);
    const originalBots=botNames();
    await page.getByRole("button",{name:/^Start game$/i}).press("Enter",{timeout:30000});
    await board(page);await wait("mulligan",()=>promptTypes.includes("mulligan"),100000);
    const original=gameIds[0];assert(original&&gameIds.every(id=>id===original));
    const saved=await wait("durable browser-bot authority",authorityRecord,10000);
    assert.equal(saved.game_id,original);assert.equal(saved.seats.filter(s=>s.is_bot&&s.owner.identity.some(i=>i.Device)).length,3);
    const seatIds=saved.seats.map(s=>s.owner.player_id);
    const human=saved.seats.find(s=>!s.is_bot).owner;
    const marker=await page.evaluate(()=>JSON.parse(localStorage.getItem("manabrew.activeMultiplayerGame")||"null"));
    assert.equal(marker?.gameId,original);
    assert.equal(marker?.username,human.username);
    assert(humanAuth.some(a=>a.username===human.username&&human.identity.some(i=>i.Device===a.deviceHash)));
    const authBefore=humanAuth.length;
    const resultsBefore=authResults.length;
    console.log("PWA_BROWSER_GAME_BEFORE_RESTART",JSON.stringify({gameId:original,seatIds,originalBots,human:human.username}));
    const before=promptTypes.length;
    await context.close();context=null;
    await wait("only native host remains",async()=>{const h=await health();return h?.connected_players===1},30000);
    await sleep(8000);
    lastRoom=undefined;context=await browser(origin);page=context.pages()[0]??await context.newPage();observe(page);
    await page.goto(origin+"/lobby",{waitUntil:"domcontentloaded"});
    await board(page);await wait("same prompt after actual browser restart",()=>promptTypes.slice(before).includes("mulligan"),60000);
    // Reclaims emit per-connection auth results and PlayerConnected, not a
    // fresh full RoomUpdate to every existing seat. Require actual original
    // player IDs, cleared durable disconnect deadlines and live relay health.
    await wait("original four seats reconnected",async()=>{
      const record=authorityRecord(), h=await health();
      return record?.game_id===original&&h?.connected_players===5&&
        record.seats.length===4&&record.seats.every(s=>s.owner.reconnect_until===null)&&
        seatIds.every(id=>authResults.slice(resultsBefore).some(a=>a.id===id&&a.reconnected===true));
    },30000);
    console.log("PWA_ALL_FOUR_SEATS_RECLAIMED",JSON.stringify({gameId:original,seatIds}));
    assert(gameIds.filter(id=>id===original).length>=2&&gameIds.every(id=>id===original));
    assert.deepEqual(authorityRecord().seats.map(s=>s.owner.player_id),seatIds);
    assert(humanAuth.slice(authBefore).length>0,"Restart must authenticate");
    assert(humanAuth.slice(authBefore).every(a=>a.username===human.username&&human.identity.some(i=>i.Device===a.deviceHash)),"Restart must use the exact retained human identity");
    console.log("PWA_RECLAIM_IDENTITY_MATCH",human.username);
    assert.equal(leaveFrames.length,0,"Recovery must not send LeaveRoom");
    await page.bringToFront();await page.waitForTimeout(1000);await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur()});
    const journalBefore=decisions();
    await page.keyboard.press("Space");
    await wait("real keep accepted",()=>responses.some(r=>r.includes("mulligan")),20000);
    await wait("real priority after resumed keep",()=>promptTypes.slice(before).includes("chooseAction"),100000);
    assert.equal(leaveFrames.length,0);
    const journalAfter=await wait("actual journal advance",()=>{const n=decisions();return n>journalBefore?n:false},15000);
    console.log("HOSTED_BROWSER_RESTART_PASS",JSON.stringify({gameId:original,seatIds,originalBots,leaveFrames:leaveFrames.length,journalBefore,journalAfter,pageErrors,relaySha256,nativeImage}));
} catch(e){console.error("BROWSER_FIXTURE_ERROR",String(e));if(page&&!page.isClosed())console.log("BROWSER_STATE",(await page.locator("body").innerText().catch(()=>"")).slice(0,1800));throw e;}
finally{
    try{if(context)await context.close();}finally{
      try{if(created)run("rm","-f",node);}finally{
        if(relayProcess&&relayProcess.exitCode===null){relayProcess.kill();await once(relayProcess,"exit").catch(()=>{});}
        if(relayLog!==undefined)closeSync(relayLog);
        web?.closeAllConnections();web?.close();jwks.closeAllConnections();jwks.close();
        console.log("FIXTURE_EVIDENCE",work);
      }
    }
}
