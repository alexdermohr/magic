// Real hosted Forge regression: run only against a dedicated loopback fixture
// serving the tested frontend at :28088, native hosted Forge room on relay :29443,
// with MANABREW_HOSTED_FORGE_RECONNECT_TIMEOUT_S=86400 and no personal decks.
// BASE=http://127.0.0.1:28088 MANABREW_ISOLATED_HOSTED_TEST=1 ONBOARD_PATH=/play
// PLAYWRIGHT_MODULE=<absolute playwright/index.mjs> node tests/e2e-ironsmith/hosted-bot-resume-fault.mjs
// Test restores the same game and all three seats after a real 130s disconnect
// and one intentionally rejected bot WebSocket constructor. Never use live rooms.
import {pathToFileURL} from 'node:url';
import {launchOpts,pickPreset,pickBotPreset,deckButton,uniqueName} from './lib.mjs';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
if(process.env.BASE!=='http://127.0.0.1:28088'||process.env.MANABREW_ISOLATED_HOSTED_TEST!=='1')throw Error('Requires isolated fixture');
const config=await (await fetch(process.env.BASE+'/config.js')).text();
if(!/relay:\s*\{\s*host:\s*["']127\.0\.0\.1["']\s*,\s*port:\s*29443\b/.test(config))throw Error('Unexpected relay config');
const b=await chromium.launch(launchOpts());
const c=await b.newContext({viewport:{width:1300,height:850}});
await c.addInitScript(()=>{localStorage.setItem('manabrew.debugPrompts','1');localStorage.setItem('manabrew.promptPreferences',JSON.stringify({state:{show:{diceRolled:false,revealCards:false},fullControl:true},version:0}));});
const ids=[],prompts=[],responses=[],errors=[];let injected=0,rejectedBotSpawn=0;
let latestRoom;
const observe=p=>{
  p.on('console',m=>{const t=m.text();if(t.includes('INJECTED_TRANSIENT_BOT_SOCKET_FAILURE')){injected++;console.log('INJECTED_BOT_SOCKET_FAILURE_OBSERVED');}if(t.includes('[resume] failed to respawn bot')){rejectedBotSpawn++;console.log('RESUME_SPAWN_REJECTION_OBSERVED');}const a=t.match(/^\[prompt:Remote\] (\w+)/);if(a){prompts.push(a[1]);console.log('HUMAN_PROMPT',a[1]);}else if(t.includes('guest respond →')){responses.push(t.split(': ').pop());console.log('HUMAN_RESPONSE',t.slice(0,160));}else if(t.includes('[resume] bot-respawn-effect'))console.log('BOT_RESUME',t.slice(0,300));});
  p.on('pageerror',e=>errors.push(String(e).slice(0,200)));
  p.on('websocket',ws=>ws.on('framereceived',({payload})=>{try{const m=JSON.parse(String(payload));if(m.type==='GameStarted'&&m.game_id)ids.push(m.game_id);if(m.room?.reconnect_timeout_s)latestRoom=m.room;}catch{}}));
};
const wait=async(p,predicate,label,ms=60000)=>{const end=Date.now()+ms;while(Date.now()<end){if(predicate())return;await p.waitForTimeout(300);}throw Error(label);};
const board=p=>p.waitForFunction(()=>document.body.innerText.includes('Game board controls')&&document.querySelectorAll('canvas').length>0,null,{timeout:100000});
const botNames=()=>latestRoom?.players?.filter(x=>x.is_bot).map(x=>x.username).sort()??[];
const allConnected=()=>latestRoom?.players?.length===4&&latestRoom.players.every(x=>x.connected)&&botNames().length===3;
let p;
try {
  p=await c.newPage();observe(p);
  await p.goto(process.env.BASE+'/play',{waitUntil:'domcontentloaded'});
  const terms=p.getByRole('button',{name:/Dismiss terms notice/i}); await terms.waitFor({timeout:15000}); await terms.click();
  const rename=p.getByRole('button',{name:/Change name/i}).first();
  await rename.waitFor({timeout:20000});await p.waitForTimeout(1200);await rename.click();await p.fill('#guest-username',uniqueName('ForgeResume'));await p.locator('#guest-username').press('Enter');await p.waitForTimeout(1200);
  await p.goto(process.env.BASE+'/lobby',{waitUntil:'domcontentloaded'});
  const table=p.getByText('Commonserver Forge',{exact:true});await table.waitFor({timeout:30000});await table.locator('xpath=ancestor::article[1]').getByRole('button',{name:/^Join(?: table)?$/i}).click();
  const fmt=p.getByRole('dialog',{name:'Choose a format'});
  if(await Promise.race([fmt.waitFor({timeout:20000}).then(()=>true),deckButton(p).waitFor({timeout:20000}).then(()=>false)]))await fmt.getByRole('button',{name:/^Commander CMD/}).click();
  await deckButton(p).waitFor({timeout:20000});await pickPreset(p,()=>deckButton(p).click(),'Ashling, the Limitless');
  for(let i=0;i<3;i++){await pickBotPreset(p,'Ashling, the Limitless');await wait(p,()=>botNames().length===i+1,'bot did not join');console.log('BOT_JOINED',i+1,botNames());}
  await wait(p,allConnected,'four connected seats missing');
  const originalBots=botNames();
  if(latestRoom.reconnect_timeout_s!==86400)throw Error('wrong room reconnect timeout');
  await p.getByRole('button',{name:/^Start game$/i}).click({timeout:30000});
  await board(p);await wait(p,()=>prompts.includes('mulligan'),'human mulligan missing',100000);
  const originalId=ids[0];if(!originalId||ids.some(x=>x!==originalId))throw Error('no unique original game ID');
  console.log('BEFORE_CLOSE',originalId,originalBots,latestRoom.reconnect_timeout_s);
  const previousPromptCount=prompts.length;
  await p.close({runBeforeUnload:false});
  const disconnected=Date.now();console.log('OWNER_AND_BOTS_DOCUMENT_CLOSED');
  await new Promise(resolve=>setTimeout(resolve,130000));console.log('DISCONNECTED_MS',Date.now()-disconnected);
  await c.addInitScript(()=>{
    const Native=window.WebSocket;
    let attempts=0;
    window.WebSocket=class extends Native {
      constructor(url,protocols){
        if(String(url).includes('127.0.0.1:29443')&&++attempts===2){
          console.log('INJECTED_TRANSIENT_BOT_SOCKET_FAILURE');
          throw new Error('injected transient bot socket failure');
        }
        if(protocols===undefined)super(url);else super(url,protocols);
      }
    };
  });
  latestRoom=undefined;p=await c.newPage();observe(p);
  await p.goto(process.env.BASE+'/lobby',{waitUntil:'domcontentloaded'});
  await board(p);await wait(p,()=>prompts.slice(previousPromptCount).includes('mulligan'),'human prompt not replayed',60000);
  await wait(p,()=>allConnected()&&JSON.stringify(botNames())===JSON.stringify(originalBots),'same three bots not restored',60000);
  if(ids.some(x=>x!==originalId)||ids.filter(x=>x===originalId).length<2)throw Error('game identity changed');
  console.log('SAME_GAME_AND_THREE_BOTS',originalId,botNames());
  await p.bringToFront();await p.waitForTimeout(1000);await p.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur()});
  await p.keyboard.press('Space');await wait(p,()=>responses.includes('mulligan'),'human keep missing',20000);
  await wait(p,()=>prompts.includes('chooseAction'),'no priority after human keep and three bots',100000);
  if(injected!==1||rejectedBotSpawn<1)throw Error('fault injection did not reach actual bot retry path: '+injected+'/'+rejectedBotSpawn);if(errors.length)throw Error('page errors: '+JSON.stringify(errors));
  console.log('HUMAN_KEEP_ACCEPTED_AFTER_130S_AND_TRANSIENT_BOT_FAILURE',originalId);
}catch(e){console.error('FAIL',String(e).slice(0,4000));if(p&&!p.isClosed())console.log('STATE',(await p.locator('body').innerText().catch(()=>'' )).slice(0,2400));process.exitCode=1;}finally{await b.close()}
