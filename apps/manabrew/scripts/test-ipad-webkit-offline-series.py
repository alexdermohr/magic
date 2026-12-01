#!/usr/bin/env python3
import pathlib
import sys


def probe():
    import json,threading,http.server,urllib.parse,urllib.request,pathlib,re,datetime
    from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError
    from importlib.metadata import version
    root=pathlib.Path("/release")
    expected=json.loads((root/"offline-version.json").read_text())["version"]
    assert json.loads((root/"offline-version.json").read_text())["version"]==expected
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(root),**kw)
        def log_message(self,*a):pass
        def end_headers(self):
            for key,val in [("Cross-Origin-Opener-Policy","same-origin"),("Cross-Origin-Embedder-Policy","require-corp"),("Cross-Origin-Resource-Policy","same-origin"),("Cache-Control","no-store")]:self.send_header(key,val)
            super().end_headers()
        def do_GET(self):
            u=urllib.parse.urlsplit(self.path)
            if u.path=="/" or u.path.startswith("/play"):self.path="/index.html"
            elif u.path.startswith(("/api/","/auth/","/hub-api/")):self.send_error(503);return
            return super().do_GET()
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin="http://127.0.0.1:"+str(server.server_port)
    closed=False
    try:
        with sync_playwright() as p:
            browser=p.webkit.launch(headless=True,timeout=30000)
            print("BROWSER_VERSION",version("playwright"),browser.version,flush=True)
            assert version("playwright")=="1.65.0" and browser.version=="27.2",browser.version
            context=browser.new_context(service_workers="allow",viewport={"width":1180,"height":820},is_mobile=True,has_touch=True,user_agent="Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1")
            context.add_init_script('''Object.defineProperty(navigator,"standalone",{value:true,configurable:true});
    const pref=JSON.parse(localStorage.getItem("manabrew-preferences")??'{"version":6,"state":{}}');localStorage.setItem("manabrew-preferences",JSON.stringify({...pref,state:{...pref.state,soundMuted:true}}));
    const W=window.Worker;window.Worker=class extends W {constructor(url,options){super(url,options);this.addEventListener("message",e=>{let m=e.data;try{if(typeof m==="string")m=JSON.parse(m)}catch{};if(m?.error||m?.type==="error"||m?.event==="game:forced_end"||m?.payload?.stage==="error")console.log("PROBE_WORKER_ERROR",JSON.stringify({worker:String(url).split("/").pop(),name:m.name,message:String(m.message??m.error??m.payload?.message??"").slice(0,600)}))});this.addEventListener("error",e=>console.log("PROBE_WORKER_ERROR",JSON.stringify({worker:String(url).split("/").pop(),name:e.type,message:e.message})));this.addEventListener("messageerror",e=>console.log("PROBE_WORKER_ERROR",JSON.stringify({worker:String(url).split("/").pop(),name:e.type})))}};''')
            page=context.new_page();errors=[];warnings=[];crashes=[];forge_errors=[]
            page.set_default_timeout(15000)
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.on("crash",lambda: (crashes.append(True),print("RENDERER_CRASH",flush=True)))
            def con(m):
                if m.type in ("error","warning") and len(warnings)<60:warnings.append(m.text[:600])
                if m.text.startswith("PROBE_WORKER_ERROR") and ("forge-engine.worker" in m.text or "game:forced_end" in m.text):forge_errors.append(m.text)
                if m.text.startswith("PROBE_WORKER_ERROR") or "[store] Failed to start" in m.text:print("LIVE_DIAG",m.text[:1800],flush=True)
            page.on("console",con)
            diag=lambda:page.evaluate('()=>JSON.parse(localStorage.getItem("manabrew.offlineResumeDiagnostics.v1")??"null")')
            try:
                page.goto(origin+"/offline-setup.html",wait_until="domcontentloaded",timeout=30000)
                print("INSTALL_ENV",json.dumps(page.evaluate("()=>({online:navigator.onLine,secure:isSecureContext,coi:crossOriginIsolated,standalone:navigator.standalone})")),flush=True)
                page.wait_for_url("**/play/offline/constructed",timeout=180000,wait_until="domcontentloaded")
                ready=page.evaluate('async v=>({coi:crossOriginIsolated,controlled:!!navigator.serviceWorker.controller,ready:await(await(await caches.open("manabrew-ipad-offline-"+v)).match("/offline-ready.json"))?.text()})',expected)
                assert ready=={"coi":True,"controlled":True,"ready":expected},ready
                print("SERIES_READY",json.dumps(ready),flush=True)
                server.shutdown();server.server_close();closed=True
                try:
                    urllib.request.urlopen(origin+"/offline-version.json",timeout=2)
                except OSError:print("ORIGIN_STOPPED",origin,flush=True)
                else:raise AssertionError("Isolated test origin still reachable")
                page.goto(origin+"/play",wait_until="domcontentloaded",timeout=30000)
                page.get_by_role("heading",name="Ready to play?").wait_for(timeout=30000)
                page.locator('a[href="/play/offline/constructed"]').first.click(timeout=30000)
                page.wait_for_url("**/play/offline/constructed")
                doc=None;passed=0
                for cycle in range(1,9):
                    d=diag() or {"events":[]}
                    prior=next((x["at"] for x in reversed(d["events"]) if x["event"]=="offline_start_acknowledged"),"")
                    launch=page.evaluate("()=>new Date().toISOString()")
                    before=page.evaluate('()=>({m:(window.__engineDecisions??[]).filter(x=>x.type==="mulligan").length,c:(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length})')
                    page.get_by_role("button",name=re.compile("^Kaalia of the Vast")).first.click(timeout=30000)
                    bot=page.get_by_role("button",name=re.compile("^Choose deck for Bot 1$"))
                    if bot.count():bot.click()
                    page.get_by_role("button",name=re.compile("^Hearthhull, the Worldseed")).first.click()
                    page.get_by_role("button",name=re.compile("^Fight!?$")).first.click()
                    page.get_by_role("dialog").get_by_role("button",name=re.compile("^Fight!?$")).click()
                    seats=page.get_by_role("dialog").get_by_role("button",name=re.compile("1v1"))
                    if seats.count():seats.click()
                    print("SERIAL_FIGHT",cycle,flush=True)
                    page.wait_for_function('p=>{const d=JSON.parse(localStorage.getItem("manabrew.offlineResumeDiagnostics.v1")??"null");return d?.events?.some(x=>x.event==="offline_start_failed"&&x.at>=p.launch)||d?.events?.some(x=>x.event==="offline_start_acknowledged"&&x.at>p.prior&&x.at>=p.launch)&&document.body.innerText.includes("Game board controls")&&document.body.innerText.includes("Your hand, 7 cards")}',arg={"launch":launch,"prior":prior},timeout=60000)
                    d=diag();fail=[x for x in d["events"] if x["event"]=="offline_start_failed" and x["at"]>=launch];assert not fail,fail
                    ack=[x for x in d["events"] if x["event"]=="offline_start_acknowledged" and x["at"]>prior and x["at"]>=launch][-1]
                    if doc is None:doc=ack["instanceId"]
                    assert ack["instanceId"]==doc and ack["selectedRelease"]==expected,ack
                    m=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="mulligan").length');assert m>before["m"]
                    page.keyboard.press("Space")
                    page.wait_for_function('n=>(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length>n',arg=before["c"],timeout=45000)
                    c=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length')
                    print("SERIAL_PLAYABLE_FRESH_PASS",cycle,json.dumps({"ack":ack,"mulligan":[before["m"],m],"chooseAction":[before["c"],c]}),flush=True)
                    try:page.go_back(wait_until="commit",timeout=15000)
                    except PlaywrightTimeoutError as e:print("BACK_OBSERVATION",str(e)[:250],flush=True)
                    leave=page.get_by_role("button",name=re.compile("^(Leave game|Leave and end game|Concede)$")).first
                    leave.wait_for(state="visible",timeout=15000);game_over_before=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="gameOver").length');label=leave.inner_text().strip();print("SERIAL_LEAVE_DIALOG",cycle,label,flush=True);leave.click()
                    if label=="Concede":
                        page.wait_for_function('n=>/Game over|You lost|You conceded|Defeat/i.test(document.body.innerText)||(window.__engineDecisions??[]).filter(x=>x.type==="gameOver").length>n',arg=game_over_before,timeout=45000)
                        page.keyboard.press("Space")
                    page.wait_for_function('p=>{const d=JSON.parse(localStorage.getItem("manabrew.offlineResumeDiagnostics.v1")??"null");return d?.activeOfflineGame===false&&d.events.some(x=>x.event==="offline_game_ended"&&x.at>=p)&&!document.body.innerText.includes("Game board controls")}',arg=ack["at"],timeout=30000)
                    end=diag();assert not any(x["event"]=="offline_start_failed" and x["at"]>=launch for x in end["events"]);assert all(x["instanceId"]==doc for x in end["events"] if x["at"]>=launch)
                    passed+=1;print("SERIAL_END_PASS",cycle,json.dumps({"instance":doc,"events":[x for x in end["events"] if x["at"]>=launch]}),flush=True)
                    if cycle<8:
                        page.wait_for_url(re.compile(r"/play(?:\?.*)?$"),timeout=30000)
                        page.get_by_role("heading",name="Ready to play?").wait_for(timeout=45000)
                        page.locator('a[href="/play/offline/constructed"]').first.click(timeout=30000)
                        page.wait_for_url("**/play/offline/constructed")
                print("WEBKIT27_UI_ORIGIN_DOWN_RESULT",json.dumps({"version":browser.version,"manifest":expected,"passed":passed,"instance":doc,"pageErrors":errors,"warnings":warnings,"crashes":crashes,"forgeErrors":forge_errors}),flush=True)
                assert passed==8 and not crashes and not errors and not forge_errors
            except Exception as e:
                try:diagnostics=diag()
                except Exception:diagnostics=None
                print("WEBKIT27_UI_FAILURE",json.dumps({"error":str(e),"errors":errors,"warnings":warnings,"crashes":crashes,"diagnostics":diagnostics}),flush=True)
                raise
            finally:context.close();browser.close()
    finally:
        if not closed:server.shutdown();server.server_close()


def launch():
    import os, subprocess, tempfile
    img="sha256:17c62ea0e231dc5999c470e5e0352549803953d2044b4b17c4cd2f56b4c1df88"
    release=str(pathlib.Path(sys.argv[1]).resolve(strict=True))
    if not pathlib.Path(release,"offline-version.json").is_file():
        raise SystemExit("Pass a prepared offline dist directory")
    with tempfile.TemporaryDirectory(prefix="magic-webkit27-") as tmp:
        root=pathlib.Path(tmp)
        for name in ("deps","browsers"): (root/name).mkdir()
        base=["podman","run","--rm","--pull=never","--userns=keep-id","--user",f"{os.getuid()}:{os.getgid()}","--read-only","--cap-drop","ALL","--security-opt","no-new-privileges","--tmpfs","/tmp:rw,nosuid,nodev,size=1024m,mode=1777","--env","HOME=/tmp","--env","PYTHONDONTWRITEBYTECODE=1"]
        def run(args,timeout):
            p=subprocess.run(args,timeout=timeout,check=True)
            return p.returncode
        print("PREPARE_PINNED_PLAYWRIGHT_1.65.0",flush=True)
        run(base+["--mount",f"type=bind,source={root}/deps,target=/deps",img,"python","-m","pip","install","--disable-pip-version-check","--no-cache-dir","--only-binary=:all:","--target","/deps","playwright==1.65.0"],120)
        deps=["--env","PYTHONPATH=/deps","--env","PLAYWRIGHT_BROWSERS_PATH=/browsers","--mount",f"type=bind,source={root}/deps,target=/deps,readonly"]
        print("DOWNLOAD_WEBKIT_ONLY",flush=True)
        run(base+deps+["--mount",f"type=bind,source={root}/browsers,target=/browsers",img,"python","-m","playwright","install","webkit"],180)
        print("ISOLATED_ORIGIN_DOWN_WEBKIT27_UI",flush=True)
        run(base+deps+["--mount",f"type=bind,source={root}/browsers,target=/browsers,readonly","--mount",f"type=bind,source={pathlib.Path(__file__).resolve()},target=/fixture/probe.py,readonly","--mount",f"type=bind,source={release},target=/release,readonly",img,"python","/fixture/probe.py","--inside"],600)


if __name__ == "__main__":
    if len(sys.argv)!=2:
        raise SystemExit("Usage: test-ipad-webkit-offline-series.py DIST")
    if sys.argv[1]=="--inside":
        probe()
    else:
        launch()
