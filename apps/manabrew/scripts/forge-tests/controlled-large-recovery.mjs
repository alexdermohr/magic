import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {writeFileSync,readFileSync,openSync,closeSync,fsyncSync,renameSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {harness} from "./journal-harness.mjs";
import {scriptedAnswer} from "./journal-fixture.mjs";
// Diagnostic fixture: deliberately synthetic deck construction, normal engine actions.
// Usage: node controlled-large-recovery.mjs <new-private-dir> <java> <jar> <forge-home> [native-worker]
// The native-worker arm uses the same normal private journal RPCs; the JVM arm is the qualified reference.
const [dir,java,jar,forgeHome,nativeWorker]=process.argv.slice(2);
assert(dir&&java&&jar&&forgeHome,"expected new private output directory, java, jar and Forge home");
mkdirSync(dir,{mode:0o700});
mkdirSync(join(dir,"home"),{mode:0o700});
const sessionId="controlled-large-token-recovery";
const cards=(name,count)=>Array.from({length:count},()=>({name}));
const girl="The Unbeatable Squirrel Girl", general="Chatterfang, Squirrel General";
const req={gameId:sessionId,variant:"Commander",startingLife:40,seed:520202,
 snapshotRecording:false,decisionJournal:true,journalRewind:false,decisionJournalCommitBarrier:true,
 players:Array.from({length:4},(_,i)=>({name:"Seat "+i,ai:false,bot:false,
 commanderNames:[i===0?general:"Ghalta, Primal Hunger"],
 deck:i===0?[...cards("Forest",81),...cards(girl,18),{name:general,commander:true}]:
 [...cards("Forest",99),{name:"Ghalta, Primal Hunger",commander:true}]}))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function engine(){return harness({java,jar,forgeHome,sessionId,native:nativeWorker||undefined,javaOptions:["-Xmx4g","-XX:ActiveProcessorCount=4","-Duser.home="+join(dir,"home"),"-Dforge.synchronous=true"]});}
function persist(name,v){const p=join(dir,name+".json"),tmp=p+".partial";
 writeFileSync(tmp,JSON.stringify(v),{mode:0o600});const fd=openSync(tmp,"r");try{fsyncSync(fd)}finally{closeSync(fd)}
 renameSync(tmp,p);const d=openSync(dir,"r");try{fsyncSync(d)}finally{closeSync(d)}}
function load(n){return JSON.parse(readFileSync(join(dir,n+".json"),"utf8"))}
async function prompt(e,after){const end=Date.now()+90000;while(Date.now()<end){for(let i=0;i<4;i++){const raw=await e.call("getPrompt",{playerIndex:i});if(raw){const q=JSON.parse(raw);if(q.promptId!==after)return q}}
 if(await e.call("getGameOver")==="true")throw Error("engine ended before required boundary");await sleep(5)}throw Error("next prompt deadline")}
async function read(e){const end=Date.now()+30000;while(Date.now()<end){const raw=await e.call("readDecisionJournal");if(raw){const b=JSON.parse(raw);assert(!b.unavailableReason,b.unavailableReason);return b}await sleep(5)}throw Error("journal missing")}
async function view(e,seat=-1){const raw=JSON.parse(await e.call("getSnapshot",{viewer:seat}));for(const k of ["checkpoints","restoreVote","decisionHistory","snapshotRecording"])delete raw[k];return raw}
async function views(e){return Promise.all([]).then(async()=>{let a=[];for(let i=-1;i<4;i++)a.push(await view(e,i));return a})}
function battlefield(v){return v.zones.filter(z=>z.zone==="battlefield"&&z.ownerId==="player-0").flatMap(z=>z.cards??[])}
function squirrelCount(v){return battlefield(v).filter(c=>c.types?.includes("Creature")).length}
function name(c){return c.identity?.name??c.name}
function countName(v,n){return battlefield(v).filter(c=>name(c)===n).length}
let activationTurn=-1,pre=null,post=null,stepCount=0;
function choose(q,v){const i=q.input;if(i.type==="chooseAction"){
 const own=q.decidingPlayerId==="player-0"&&v.activePlayerId==="player-0"&&["main1","main2"].includes(v.step)&&!(v.stack?.length);
 let pick;
 if(own){
  pick=i.actions.find(x=>x.type==="cast"&&x.label==="Play Forest");
  const inPlay=battlefield(v).map(name);
  if(!pick&&!inPlay.includes(general))pick=i.actions.find(x=>x.type==="cast"&&x.label?.includes(general));
  if(!pick&&inPlay.includes(general)&&!inPlay.includes(girl))pick=i.actions.find(x=>x.type==="cast"&&x.label?.includes(girl));
  if(!pick&&inPlay.includes(girl)&&inPlay.includes(general)&&activationTurn!==v.turn){
    pick=i.actions.find(x=>/I LOVE Squirrels|Create X 1\/1 green Squirrel/i.test(x.label??x.description??"")&&!x.isManaAbility);
    if(pick)activationTurn=v.turn;
  }
 }
 if(pick)console.log("ACT",v.turn,squirrelCount(v),pick.label??pick.description,pick.type);
 return {type:i.type,output:pick?{type:"act",actionId:pick.id}:{type:"pass"}};
 }
 if(i.type==="chooseFromSelection"&&i.options?.length){
   // Replacement ordering is a genuine engine prompt; choose its first legal option.
   return scriptedAnswer({prompt:q});
 }
 return scriptedAnswer({prompt:q});}
async function submit(e,q,a,h){
 await e.call("submitAction",{payload:JSON.stringify(a)});
 const b=await read(e);assert.equal(b.entries.length,1);const ent=b.entries[0];assert.equal(ent.sequence,h.entries.length+1);assert.deepEqual(ent.prompt,q);assert.deepEqual(ent.action,a);
 h.entries.push(ent);await e.call("acknowledgeDecisionJournal",{sequence:String(ent.sequence)});
 return prompt(e,q.promptId);
}
async function snapshot(e,h,q,v,label){
 const p=JSON.parse(await e.call("exportReplaySnapshot",{payload:JSON.stringify(h)}));
 assert.equal(p.nextSequence,h.entries.length+1);assert.deepEqual(p.prompt,q);assert(p.verification?.state&&p.verification?.rng!==undefined);
 const all=await views(e);const w={snapshot:p,views:all.map(digest),creatures:squirrelCount(v),turn:v.turn,step:v.step,tokenNames:battlefield(v).filter(c=>name(c)==="Squirrel Token").length};
 persist(label,w);console.log("BOUNDARY",label,JSON.stringify({sequence:p.nextSequence,creatures:w.creatures,tokens:w.tokenNames,turn:v.turn,step:v.step,identity:p.identity}));return w;
}
async function verify(e,h,q,w,label){
 const p=JSON.parse(await e.call("exportReplaySnapshot",{payload:JSON.stringify(h)}));
 for(const k of ["identity","nextSequence","prompt","verification","journal"])assert.deepEqual(p[k],w.snapshot[k],label+" "+k);
 assert.deepEqual((await views(e)).map(digest),w.views,label+" five views");assert.deepEqual(q,w.snapshot.prompt);
 console.log("RECOVERED_EXACT",label,JSON.stringify({sequence:p.nextSequence,creatures:w.creatures,tokens:w.tokenNames,turn:w.turn}));
}
let src,restored;
try{
 src=engine();await src.call("startGame",{payload:JSON.stringify(req)});
 const m=await read(src);assert(m.commitBarrier&&m.startRequest&&m.nextSequence===1);
 const h={version:2,startRequest:m.startRequest,entries:[]};await src.call("acknowledgeDecisionJournal",{sequence:"0"});
 let q=await prompt(src,-1),lastTurn=-1;
 for(let n=0;n<1600;n++){
   const v=await view(src);const c=squirrelCount(v);
   if(v.turn!==lastTurn){lastTurn=v.turn;console.log("TURN",v.turn,c,battlefield(v).filter(x=>x.types?.includes("Land")).length)}
   assert(v.turn<=48,"fixture exceeded bounded turn horizon");
   // Four existing real squirrels grow 4->12->36->108->324->972.
   // Snapshot at an actual offered activated ability before the last batch.
   const a=choose(q,v);
   if(!pre&&c>=324&&c<972&&q.input.type==="chooseAction"&&a.output.type==="act"){
     const chosen=q.input.actions.find(x=>x.id===a.output.actionId);
     if(/I LOVE Squirrels|Create X 1\/1 green Squirrel/i.test(chosen?.label??chosen?.description??""))pre=await snapshot(src,h,q,v,"before");
   }
   if(pre&&!post&&c===pre.creatures*3){
      post=await snapshot(src,h,q,v,"after");
      assert(post.creatures-pre.creatures>=600,"large batch not demonstrated");
   }else if(post&&h.entries.length+1>post.snapshot.nextSequence){
      await snapshot(src,h,q,v,"continued");break;
   }
   q=await submit(src,q,a,h);
 }
 assert(pre&&post,"missing large batch boundaries");const continued=load("continued");
 await src.killAndWait();src=null;console.log("SOURCE_KILLED");
 for(const [from,to] of [[pre,post],[post,continued]]){
  restored=engine();await restored.call("restoreReplaySnapshot",{payload:JSON.stringify(from.snapshot)});
  let p=await prompt(restored,-1);const history=structuredClone(from.snapshot.journal);await verify(restored,history,p,from,"cold-before-"+from.creatures);
  for(const ent of to.snapshot.journal.entries.slice(history.entries.length)){
   assert.deepEqual(p,ent.prompt);p=await submit(restored,p,ent.action,history);assert.deepEqual(history.entries.at(-1),ent);
  }
  await verify(restored,history,p,to,"continued-to-"+to.creatures);await restored.killAndWait();restored=null;
 }
 console.log(nativeWorker?"CONTROLLED_LARGE_NATIVE_RECOVERY_PASS":"CONTROLLED_LARGE_JVM_RECOVERY_PASS",JSON.stringify({before:pre.creatures,after:post.creatures,delta:post.creatures-pre.creatures,fromSequence:pre.snapshot.nextSequence,toSequence:post.snapshot.nextSequence,identity:pre.snapshot.identity}));
}finally{await Promise.all([src,restored].filter(Boolean).map(e=>e.killAndWait()))}
