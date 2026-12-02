import {pathToFileURL} from 'node:url';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
import {launchOpts,pickPreset,deckButton,uniqueName} from '../../tests/e2e-ironsmith/lib.mjs';
if(process.env.BASE!=='http://127.0.0.1:28088'||process.env.MANABREW_ISOLATED_HOSTED_TEST!=='1')throw Error('Requires explicitly isolated loopback fixture');
const config=await (await fetch(process.env.BASE+'/config.js')).text();
if(!/relay:\s*\{\s*host:\s*["']127\.0\.0\.1["']\s*,\s*port:\s*29443\b/.test(config))throw Error('Not the expected isolated relay configuration');
// Live assets can keep the network busy; wait for the actual onboarding control.
async function onboard(page,nickname) {
  await page.goto(process.env.BASE+(process.env.ONBOARD_PATH||'/'),{waitUntil:'domcontentloaded',timeout:30000});
  const rename=page.getByRole('button',{name:/Change name/i}).first();
  await rename.waitFor({timeout:20000});
  await page.waitForTimeout(1200);
  await rename.click();
  await page.fill('#guest-username',nickname);
  await page.locator('#guest-username').press('Enter');
  await page.waitForTimeout(1200);
}
const failures=await mkdtemp(join(tmpdir(),'manabrew-hosted-resume-'));
const b=await chromium.launch(launchOpts());
const pages=[], contexts=[], errors=[], prompts=[[],[],[],[]], responses=[[],[],[],[]], ids=[[],[],[],[]], timeouts=[], rooms=[];
const partial=process.env.MANABREW_PARTIAL_HOSTED_TEST==='1';
const lobby=process.env.BASE+'/lobby', name='Commonserver Forge';
const board=p=>p.waitForFunction(()=>document.body.innerText.includes('Game board controls')&&document.querySelectorAll('canvas').length>0,null,{timeout:100000});
try {
 const observe=(p,i)=>{p.on('console',m=>{const t=m.text();const a=t.match(/^\[prompt:Remote\] (\w+)/);if(a){prompts[i].push(a[1]);console.log('PROMPT',i+1,a[1]);}else if(t.includes('guest respond →')){responses[i].push(t.split(': ').pop());console.log('RESPONSE',i+1,t.slice(0,160));}else if(t.includes('[resume]')||t.includes('[store] respond('))console.log('GATE',i+1,t.slice(0,240));});p.on('pageerror',e=>errors.push(String(e).slice(0,200)));
 p.on('websocket',ws=>{ws.on('framereceived',({payload})=>{try{const m=JSON.parse(String(payload));if(m.type==='GameStarted'&&m.game_id)ids[i].push(m.game_id);if(m.room?.reconnect_timeout_s){timeouts.push(m.room.reconnect_timeout_s);rooms[i]=m.room;}}catch{}});});
 };
 for(let i=0;i<4;i++){const c=await b.newContext({viewport:{width:1300,height:850}});contexts.push(c);await c.addInitScript(()=>{localStorage.setItem('manabrew.debugPrompts','1');localStorage.setItem('manabrew.promptPreferences',JSON.stringify({state:{show:{diceRolled:false},fullControl:true},version:0}));});const p=await c.newPage();pages.push(p);observe(p,i);}

 await Promise.all(pages.map(async(p,i)=>{await onboard(p,uniqueName('ForgeFour'));await p.goto(lobby,{waitUntil:'domcontentloaded'});await p.getByText(name,{exact:true}).waitFor({timeout:30000});console.log('LOBBY',i+1);}));
 for(let i=0;i<4;i++){
 const p=pages[i],card=p.getByText(name,{exact:true}).locator('xpath=ancestor::article[1]');
 await card.getByText(new RegExp('^'+i+'/4 seated$')).waitFor({timeout:15000});
 await card.getByRole('button',{name:/^Join(?: table)?$/i}).click({timeout:15000});
 const fmt=p.getByRole('dialog',{name:'Choose a format'});
 const choice=await Promise.race([fmt.waitFor({timeout:20000}).then(()=>true),deckButton(p).waitFor({timeout:20000}).then(()=>false)]);
 if(choice)await fmt.getByRole('button',{name:/^Commander CMD/}).click();
 await deckButton(p).waitFor({timeout:20000});await pickPreset(p,()=>deckButton(p).click(),'Ashling, the Limitless');
 if(i>0)await p.getByRole('button',{name:/^Ready(?: up)?$/i}).click({timeout:15000});
 console.log('SEAT_READY',i+1);
 }
 await pages[0].getByRole('button',{name:/^Start game$/i}).click({timeout:15000});
 await Promise.all(pages.map(board));console.log('FOUR_LIVE_BOARDS');
 for(let n=0;n<40&&!prompts.every(q=>q.includes('diceRolled'));n++)await pages[0].waitForTimeout(500);console.log('DICE_DELIVERY',JSON.stringify(prompts));
 if(!prompts.every(q=>q.includes('diceRolled')))throw Error('Missing dice prompt delivery');
 for(let n=0;n<40&&!prompts.some(q=>q.includes('mulligan'));n++)await pages[0].waitForTimeout(500);console.log('AFTER_DICE',JSON.stringify(prompts));
 if(!prompts.some(q=>q.includes('mulligan')))throw Error('No mulligan after built-in automatic dice acknowledgement');
  
 const actor=prompts.findIndex(q=>q.includes('mulligan'));if(actor<0)throw Error('Missing mulligan');
 const before=prompts[actor].length;
 const originalIds=[...new Set(ids.flat())];
 console.log('BEFORE_DISCONNECT_IDS',JSON.stringify(originalIds),'TIMEOUTS',JSON.stringify([...new Set(timeouts)]));
 if(!timeouts.includes(86400))throw Error('Server did not advertise 86400 seconds');
 if(originalIds.length!==1)throw Error('Could not establish one original game ID');
 const closedSeats=partial?[actor]:[0,1,2,3];
 const survivors=[0,1,2,3].filter(i=>!closedSeats.includes(i));
 await Promise.all(closedSeats.map(i=>pages[i].close({runBeforeUnload:false})));
 const disconnected=Date.now();console.log('DOCUMENTS_CLOSED',closedSeats);
 await new Promise(resolve=>setTimeout(resolve,partial?130000:105000));
 console.log('DISCONNECTED_MS',Date.now()-disconnected);
 if(partial){
   await Promise.all(survivors.map(i=>board(pages[i])));
   for(const i of survivors){const room=rooms[i];if(room?.status!=='InGame'||room.players.length!==4||room.players.filter(p=>p.connected).length!==3)throw Error('Three connected surviving seats not observed');}
   if(prompts.some(q=>q.includes('chooseAction')))throw Error('Game advanced without the disconnected mulligan seat');
   console.log('THREE_CONNECTED_ONE_MISSING_AFTER_130S');
 }
 for(const i of closedSeats){const q=await contexts[i].newPage();pages[i]=q;observe(q,i);}
 await Promise.all(closedSeats.map(i=>pages[i].goto(lobby,{waitUntil:'domcontentloaded'})));
 await Promise.all(pages.map(board));
 const p=pages[actor];for(let n=0;n<40&&!prompts[actor].slice(before).includes('mulligan');n++)await p.waitForTimeout(500);
 if(!prompts[actor].slice(before).includes('mulligan'))throw Error('Pending mulligan not replayed after long disconnect');
 const resumedIds=[...new Set(ids.flat())];console.log('AFTER_RESUME_IDS',JSON.stringify(resumedIds));
 if(resumedIds.length!==1||resumedIds[0]!==originalIds[0]||ids.some((x,i)=>x.filter(id=>id===originalIds[0]).length<(closedSeats.includes(i)?2:1)))throw Error('Same game ID not observed on all four replays');
 console.log(partial?'SAME_GAME_MISSING_SEAT_AFTER_130S':'SAME_GAME_ALL_FOUR_AFTER_105S');

 const acted=new Set();for(let n=0;n<60&&acted.size<4;n++){for(let i=0;i<4;i++){if(acted.has(i)||!prompts[i].includes('mulligan'))continue;const q=pages[i];await q.bringToFront();await q.waitForTimeout(1000);await q.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur()});console.log('KEY_TARGET',i+1,await q.evaluate(()=>({tag:document.activeElement?.tagName,dialogs:document.querySelectorAll('[role=dialog]').length})));await q.keyboard.press('Space');for(let j=0;j<20&&!responses[i].includes('mulligan');j++)await q.waitForTimeout(250);if(!responses[i].includes('mulligan'))throw Error('Keep shortcut produced no response at seat '+(i+1));acted.add(i);console.log('KEEP_SENT',i+1);}if(acted.size<4)await p.waitForTimeout(500);}
 console.log('KEEPS_SENT',acted.size);for(let n=0;n<40&&!prompts.some(q=>q.includes('chooseAction'));n++)await p.waitForTimeout(500);console.log('FINAL_PROMPTS',JSON.stringify(prompts));if(acted.size!==4||!prompts.some(q=>q.includes('chooseAction')))throw Error('No chooseAction after four Keep decisions');console.log('FOUR_KEEPS_AFTER_LONG_RESUME_ACCEPTED',JSON.stringify(errors));if(errors.length)process.exitCode=1;
}catch(e){console.error('FAIL',String(e).slice(0,500));for(let i=0;i<pages.length;i++){const p=pages[i];await p.screenshot({path:join(failures,'failure-'+i+'.png')}).catch(()=>{});console.log('ACCESSIBILITY',i,JSON.stringify(await p.locator('button[title],button[aria-label]').evaluateAll(els=>els.map(e=>({label:e.getAttribute('aria-label'),title:e.title})).filter(e=>/keep|mulligan|dice|pass/i.test(JSON.stringify(e))).slice(0,40)).catch(()=>[])));}for(const p of pages)console.log('STATE',new URL(p.url()).pathname,(await p.locator('body').innerText().catch(()=>'' )).slice(0,1600));process.exitCode=1;}finally{await b.close()}

