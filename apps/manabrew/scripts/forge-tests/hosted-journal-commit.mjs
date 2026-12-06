import assert from "node:assert/strict";
import {openSync,closeSync,fsyncSync,writeFileSync,readFileSync,renameSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {parseArgs} from "node:util";
import {mock} from "node:test";
import {harness} from "./journal-harness.mjs";
import {join} from "node:path";
import {scriptedAnswer} from "./journal-fixture.mjs";
const sessionId="hosted-four-seat-crash-proof";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const {values}=parseArgs({options:{
  java:{type:"string",default:"java"},
  jar:{type:"string",default:"forge-harness/target/forge-harness-jar-with-dependencies.jar"},
  "forge-home":{type:"string",default:"forge/forge-gui"},
  native:{type:"string"},
  "forge-ai":{type:"boolean",default:false}
}});
const forgeAi=values["forge-ai"];
const request={
 gameId:sessionId,variant:"Commander",startingLife:40,seed:424242,
 snapshotRecording:false,decisionJournal:true,journalRewind:false,decisionJournalCommitBarrier:true,
 ...(forgeAi?{forgeAiPolicy:"deterministic-v1"}:{}),
 players:Array.from({length:4},(_,i)=>({
   name:"Seat "+i,ai:forgeAi&&i!==0,bot:i!==0,commanderNames:["Ghalta, Primal Hunger"],
   deck:[...Array.from({length:99},(_,card)=>({name:forgeAi&&i!==0&&card>=40?"Llanowar Elves":"Forest"})),{name:"Ghalta, Primal Hunger",commander:true}]
 }))
};
const directory=mkdtempSync(join(tmpdir(),"manabrew-hosted-journal-"));
function engine(){
  const e=harness({java:values.java,jar:values.jar,forgeHome:values["forge-home"],
    native:values.native,sessionId,javaOptions:["-Dforge.synchronous=true"]});
  return {...e,kill:()=>e.killAndWait()};
}
const path=join(directory,"checkpoint.json"),wal=join(directory,"journal.json");
function commit(path,value){
 const tmp=path+".partial";writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:"wx"});
 const fd=openSync(tmp,"r");try{fsyncSync(fd)}finally{closeSync(fd)}
 renameSync(tmp,path);const d=openSync(directory,"r");try{fsyncSync(d)}finally{closeSync(d)}
}
async function prompt(e,after){const end=Date.now()+30000;while(Date.now()<end){for(let i=0;i<4;i++){const raw=await e.call("getPrompt",{playerIndex:i});if(raw){const p=JSON.parse(raw);if(p.promptId!==after)return p}}await e.call("getGameOver");await sleep(10)}throw Error("no next prompt")}
async function read(e){const end=Date.now()+30000;while(Date.now()<end){const raw=await e.call("readDecisionJournal");if(raw){const b=JSON.parse(raw);assert(!b.unavailableReason);return b}await sleep(10)}throw Error("journal missing")}
async function views(e){const v=[];for(let i=-1;i<4;i++){const raw=JSON.parse(await e.call("getSnapshot",{viewer:i}));delete raw.checkpoints;delete raw.restoreVote;delete raw.decisionHistory;delete raw.snapshotRecording;v.push(raw)}return v}
let src,restored,invalid;
try{
 const stalled=engine();
 try {
   mock.timers.enable({apis:["setTimeout"]});
   const call=stalled.call("getGameOver");
   const rejected=assert.rejects(call,/timeout in getGameOver/);
   mock.timers.tick(60_000);
   await rejected;
   await assert.rejects(stalled.call("getGameOver"),/timeout in getGameOver/);
   mock.timers.reset();
   let deadline;
   try {
     const exit = await Promise.race([stalled.waitForExit(),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error("timed-out worker remained alive")),5000);})]);
     assert.equal(exit.signal,"SIGKILL");
   } finally { clearTimeout(deadline); }
 } finally {
   mock.timers.reset();
   await stalled.kill();
 }
 console.log("TIMED_OUT_WORKER_REAPED");
 src=engine();await src.call("startGame",{payload:JSON.stringify(request)});
 const m=await read(src);assert(m.commitBarrier&&m.nextSequence===1&&m.startRequest);
 assert.equal(await src.call("getPrompt",{playerIndex:0}),"");
 await assert.rejects(src.call("acknowledgeDecisionJournal",{sequence:"1"}),/exceeds read prefix/);
 const history={version:2,startRequest:m.startRequest,entries:[]};commit(wal,history);
 await src.call("acknowledgeDecisionJournal",{sequence:"0"});
 let p=await prompt(src);
 const seats=new Set();
 async function step(e,p,h){seats.add(p.decidingPlayerId);await e.call("submitAction",{payload:JSON.stringify(scriptedAnswer({prompt:p}))});const b=await read(e);assert.equal(b.entries.length,1);const ent=b.entries[0];assert.equal(ent.sequence,h.entries.length+1);assert.deepEqual(ent.prompt,p);assert.deepEqual(JSON.parse(await e.call("readDecisionJournal")),b);h.entries.push(ent);commit(wal,h);await e.call("acknowledgeDecisionJournal",{sequence:String(ent.sequence)});return prompt(e,p.promptId)}
 for(let i=0;i<35;i++)p=await step(src,p,history);
 if(forgeAi){
   assert.deepEqual([...seats],["player-0"],"only the human seat may need external decisions");
   const state=(await views(src))[0];
   for(let i=1;i<4;i++){
     assert(state.zones.some(zone=>zone.zone==="battlefield"&&zone.ownerId==="player-"+i&&zone.cards.length>0),"built-in AI seat must actually play: "+i);
   }
 }else{
   assert.equal(seats.size,4,"four deciding seats must participate");
 }
 const snap=JSON.parse(await src.call("exportReplaySnapshot",{payload:JSON.stringify(history)}));assert.equal(snap.nextSequence,36);assert.deepEqual(snap.prompt,p);commit(path,snap);
 const expected=[];
 for(let i=0;i<6;i++){expected.push({p,v:await views(src)});p=await step(src,p,history)}
 const terminal={p,v:await views(src)};
 await src.call("submitAction",{payload:JSON.stringify(scriptedAnswer({prompt:p}))});
 const uncommitted=(await read(src)).entries[0];
 assert.equal(uncommitted.sequence,42);
 assert.equal(JSON.parse(readFileSync(wal,"utf8")).entries.length,41);
 await src.kill();src=null;
 console.log("CRASH_BEFORE_DURABLE_COMMIT",42);
 const stored=JSON.parse(readFileSync(path,"utf8"));
 const persisted=JSON.parse(readFileSync(wal,"utf8"));
 assert.deepEqual(persisted.entries.slice(0,35),stored.journal.entries);
 async function restoreTail(e,journal,checkOriginal){
   await e.call("restoreReplaySnapshot",{payload:JSON.stringify(stored)});
   let q=await prompt(e);
   for(const entry of journal.entries.slice(stored.nextSequence-1)){
     const i=entry.sequence-stored.nextSequence;
     if(checkOriginal&&i<expected.length){assert.deepEqual(q,expected[i].p);assert.deepEqual(await views(e),expected[i].v)}
     assert.deepEqual(q,entry.prompt);
     await e.call("submitAction",{payload:JSON.stringify(entry.action)});
     const b=await read(e);
     assert.deepEqual(b.entries,[entry]);
     await e.call("acknowledgeDecisionJournal",{sequence:String(entry.sequence)});
     q=await prompt(e,q.promptId);
   }
   return q;
 }
 restored=engine();let restoredP=await restoreTail(restored,persisted,true);
 assert.deepEqual(restoredP,terminal.p);assert.deepEqual(await views(restored),terminal.v);
 console.log("ACKNOWLEDGED_WAL_TAIL_RESTORED",41);
 await restored.call("submitAction",{payload:JSON.stringify(uncommitted.action)});
 const b=await read(restored);
 assert.deepEqual(b.entries,[uncommitted]);
 persisted.entries.push(uncommitted);commit(wal,persisted);
 await restored.kill();restored=null;
 console.log("CRASH_AFTER_DURABLE_COMMIT_BEFORE_ACK",42);
 restored=engine();restoredP=await restoreTail(restored,JSON.parse(readFileSync(wal,"utf8")),true);
 assert.notEqual(restoredP.promptId,uncommitted.prompt.promptId);
 const checkHistory=JSON.parse(readFileSync(wal,"utf8"));
 const snap42=JSON.parse(await restored.call("exportReplaySnapshot",{payload:JSON.stringify(checkHistory)}));
 assert.equal(snap42.nextSequence,43);assert.deepEqual(snap42.prompt,restoredP);
 commit(path,snap42);
 restoredP=await step(restored,restoredP,checkHistory);
 assert.equal(checkHistory.entries.length,43);
 console.log("DURABLE_TAIL_REPLAY_CONTINUED",JSON.stringify({decisions:42,further:1,externalDecidingSeats:seats.size,builtInForgeBots:forgeAi?3:0,gameId:sessionId}));
 await restored.kill();restored=null;invalid=engine();stored.verification.state="invalid";
 await assert.rejects(invalid.call("restoreReplaySnapshot",{payload:JSON.stringify(stored)}),/terminal state.RNG divergence/);
 console.log("CORRUPT_SNAPSHOT_REJECTED");
 await invalid.kill();invalid=engine();
 const wrongEntry=JSON.parse(readFileSync(path,"utf8"));
 wrongEntry.journal.entries[0].verification.state="invalid";
 await assert.rejects(invalid.call("restoreReplaySnapshot",{payload:JSON.stringify(wrongEntry)}),/divergence at decision 1/);
 await assert.rejects(invalid.call("getPrompt",{playerIndex:0}),/unknown session/);
 console.log("CORRUPT_ENTRY_REJECTED");
 await invalid.kill();invalid=engine();
 const wrongIdentity={...stored,identity:"0".repeat(64)};
 await assert.rejects(invalid.call("restoreReplaySnapshot",{payload:JSON.stringify(wrongIdentity)}),/identity mismatch/);
 console.log("WRONG_ARTIFACT_IDENTITY_REJECTED");
}finally{
  try { await Promise.all([src,restored,invalid].filter(Boolean).map(e=>e.kill())); }
  finally { rmSync(directory,{recursive:true,force:true}); }
}
