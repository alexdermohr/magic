#!/usr/bin/env python3
import pathlib
import sys


def probe():
    import json,threading,http.server,urllib.parse,urllib.request,urllib.error,pathlib,re
    from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError
    from importlib.metadata import version
    root=pathlib.Path("/release")
    expected=json.loads((root/"offline-version.json").read_text())["version"]
    assert json.loads((root/"offline-assets.json").read_text())["version"] == expected, "Manifest/release mismatch"
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(root),**kw)
        def log_message(self,*a):pass
        def end_headers(self):
            for key,val in [("Cross-Origin-Opener-Policy","same-origin"),("Cross-Origin-Embedder-Policy","require-corp"),("Cross-Origin-Resource-Policy","same-origin"),("Cache-Control","no-store")]:self.send_header(key,val)
            super().end_headers()
        def do_GET(self):
            u=urllib.parse.urlsplit(self.path)
            if u.path=="/" or ((u.path=="/play" or u.path.startswith("/play/")) and not pathlib.Path(self.translate_path(u.path)).is_file()):self.path="/index.html"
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
    const W=window.Worker;window.Worker=class extends W {constructor(url,options){super(url,options);this.addEventListener("message",e=>{let m=e.data;try{if(typeof m==="string")m=JSON.parse(m)}catch{};if(m?.error||m?.type==="error"||m?.event==="game:forced_end"||m?.payload?.stage==="error")console.log("PROBE_WORKER_ERROR",JSON.stringify({worker:String(url).split("/").pop(),name:m.name,event:m.event,message:String(m.message??m.error??m.payload?.message??m.payload?.reason??"").slice(0,600)}))});this.addEventListener("error",e=>console.log("PROBE_WORKER_ERROR",JSON.stringify({worker:String(url).split("/").pop(),name:e.type,message:e.message})));this.addEventListener("messageerror",e=>console.log("PROBE_WORKER_ERROR",JSON.stringify({worker:String(url).split("/").pop(),name:e.type})))}};''')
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
                # A loopback-only browser correctly reports navigator.onLine=false.
                # Exercise the real manual download affordance instead of spoofing it.
                if not page.evaluate("()=>navigator.onLine"):
                    page.get_by_role("button", name="Offline-Daten herunterladen", exact=True).click(timeout=30000)
                page.wait_for_url("**/play/offline/constructed",timeout=180000,wait_until="domcontentloaded")
                ready=page.evaluate('async v=>({coi:crossOriginIsolated,controlled:!!navigator.serviceWorker.controller,ready:await(await(await caches.open("manabrew-ipad-offline-"+v)).match("/offline-ready.json"))?.text()})',expected)
                assert ready=={"coi":True,"controlled":True,"ready":expected},ready
                print("SERIES_READY",json.dumps(ready),flush=True)
                server.shutdown();server.server_close();closed=True
                try:
                    urllib.request.build_opener(urllib.request.ProxyHandler({})).open(origin+"/offline-version.json",timeout=2)
                except urllib.error.URLError as e:
                    assert isinstance(e.reason, ConnectionRefusedError), f"Origin shutdown not established: {e}"
                    print("ORIGIN_STOPPED",origin,flush=True)
                else:raise AssertionError("Isolated test origin still reachable")
                page.goto(origin+"/play",wait_until="domcontentloaded",timeout=30000)
                page.get_by_role("heading",name="Ready to play?").wait_for(timeout=30000)
                page.locator('a[href="/play/offline/constructed"]').first.click(timeout=30000)
                page.wait_for_url("**/play/offline/constructed")
                doc=next(x["instanceId"] for x in reversed(diag()["events"]) if x["event"]=="document_start");passed=0;selected=0
                for cycle in range(1,17):
                    d=diag() or {"events":[]}
                    prior=next((x["at"] for x in reversed(d["events"]) if x["event"]=="offline_start_acknowledged"),"")
                    launch=page.evaluate("()=>new Date().toISOString()")
                    before=page.evaluate('()=>({m:(window.__engineDecisions??[]).filter(x=>x.type==="mulligan").length,c:(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length,start:(window.__engineDecisions??[]).filter(x=>x.type==="chooseStartingPlayer").length})')
                    page.get_by_role("button",name=re.compile("^Anowon, the Ruin Thief")).first.click(timeout=30000)
                    bot=page.get_by_role("button",name=re.compile("^Choose deck for Bot 1$"))
                    if bot.count():bot.click()
                    page.get_by_role("button",name=re.compile("^(?:Jetmir, Nexus of Revels|Gahiji, Honored One)")).first.click()
                    page.get_by_role("button",name=re.compile("^Fight!?$")).first.click()
                    page.get_by_role("dialog").get_by_role("button",name=re.compile("^Fight!?$")).click()
                    seats=page.get_by_role("dialog").get_by_role("button",name=re.compile("1v1"))
                    if seats.count():seats.click()
                    print("SERIAL_FIGHT",cycle,flush=True)
                    page.wait_for_function('p=>{const d=JSON.parse(localStorage.getItem("manabrew.offlineResumeDiagnostics.v1")??"null");return d?.events?.some(x=>x.event==="offline_start_failed"&&x.at>=p.launch)||d?.events?.some(x=>x.event==="offline_start_acknowledged"&&x.at>p.prior&&x.at>=p.launch)&&document.body.innerText.includes("Game board controls")&&(document.body.innerText.includes("Your hand, 7 cards")||(window.__engineDecisions??[]).filter(x=>x.type==="chooseStartingPlayer").length>p.start)}',arg={"launch":launch,"prior":prior,"start":before["start"]},timeout=60000)
                    start_player_prompt=page.evaluate('n=>(window.__engineDecisions??[]).filter(x=>x.type==="chooseStartingPlayer").length>n',before["start"])
                    if start_player_prompt:
                        # Upstream #1319 displays a Pixi selection modal before
                        # opening hands. At the fixed 1180x820 iPad viewport,
                        # select "You" then CONFIRM via real touchscreen taps.
                        # The observed layout is centered, with first row at
                        # y=370 and confirm at x=502,y=509.
                        page.wait_for_timeout(600)
                        page.touchscreen.tap(380,370)
                        page.wait_for_timeout(350)
                        page.touchscreen.tap(502,509)
                    page.wait_for_function('p=>{const d=JSON.parse(localStorage.getItem("manabrew.offlineResumeDiagnostics.v1")??"null");return d?.events?.some(x=>x.event==="offline_start_failed"&&x.at>=p.launch)||d?.events?.some(x=>x.event==="offline_start_acknowledged"&&x.at>p.prior&&x.at>=p.launch)&&document.body.innerText.includes("Game board controls")&&document.body.innerText.includes("Your hand, 7 cards")}',arg={"launch":launch,"prior":prior},timeout=60000)
                    d=diag();fail=[x for x in d["events"] if x["event"]=="offline_start_failed" and x["at"]>=launch];assert not fail,fail
                    ack=[x for x in d["events"] if x["event"]=="offline_start_acknowledged" and x["at"]>prior and x["at"]>=launch][-1]
                    assert ack["instanceId"]==doc and ack["selectedRelease"]==expected,ack
                    # The engine sends the board, hand included, before it reports the prompt.
                    page.wait_for_function('n=>(window.__engineDecisions??[]).filter(x=>x.type==="mulligan").length>n',arg=before["m"],timeout=15000)
                    m=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="mulligan").length')
                    if start_player_prompt:
                        selected+=1;print("SERIAL_START_PLAYER_SELECTED",cycle,flush=True)
                    page.wait_for_timeout(3500)
                    keep_before=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length')
                    page.keyboard.press("Space")
                    page.wait_for_function('n=>(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length>n',arg=keep_before,timeout=45000)
                    c=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="chooseAction").length')
                    print("SERIAL_PLAYABLE_FRESH_PASS",cycle,json.dumps({"ack":ack,"mulligan":[before["m"],m],"chooseAction":[keep_before,c]}),flush=True)
                    try:page.go_back(wait_until="commit",timeout=15000)
                    except PlaywrightTimeoutError as e:print("BACK_OBSERVATION",str(e)[:250],flush=True)
                    leave=page.get_by_role("button",name=re.compile("^(Leave game|Leave and end game|Concede)$")).first
                    leave.wait_for(state="visible",timeout=15000);game_over_before=page.evaluate('()=>(window.__engineDecisions??[]).filter(x=>x.type==="gameOver").length');label=leave.inner_text().strip();print("SERIAL_LEAVE_DIALOG",cycle,label,flush=True);leave.click()
                    if label=="Concede":
                        page.wait_for_function('n=>/Game over|You lost|You conceded|Defeat/i.test(document.body.innerText)||(window.__engineDecisions??[]).filter(x=>x.type==="gameOver").length>n',arg=game_over_before,timeout=45000)
                        page.keyboard.press("Space")
                    page.wait_for_function('p=>{const d=JSON.parse(localStorage.getItem("manabrew.offlineResumeDiagnostics.v1")??"null");return d?.activeOfflineGame===false&&d.events.some(x=>x.event==="offline_game_ended"&&x.at>=p)&&!document.body.innerText.includes("Game board controls")}',arg=ack["at"],timeout=30000)
                    end=diag();assert not any(x["event"]=="offline_start_failed" and x["at"]>=launch for x in end["events"]);assert all(x["instanceId"]==doc for x in end["events"] if x["at"]>=launch)
                    page.wait_for_url(re.compile(r"/play(?:\?.*)?$"),timeout=30000)
                    page.get_by_role("heading",name="Ready to play?").wait_for(timeout=45000)
                    passed+=1;print("SERIAL_END_PASS",cycle,json.dumps({"instance":doc,"events":[x for x in end["events"] if x["at"]>=launch]}),flush=True)
                    if passed>=8 and selected: break
                    if cycle<16:
                        page.locator('a[href="/play/offline/constructed"]').first.click(timeout=30000)
                        page.wait_for_url("**/play/offline/constructed")
                assert passed>=8 and selected>=1 and not crashes and not errors and not forge_errors, {"passed":passed,"crashes":crashes,"errors":errors,"forgeErrors":forge_errors}
                print("WEBKIT27_UI_ORIGIN_DOWN_RESULT",json.dumps({"version":browser.version,"manifest":expected,"passed":passed,"selectedStartPlayer":selected,"instance":doc,"pageErrors":errors,"warnings":warnings,"crashes":crashes,"forgeErrors":forge_errors}),flush=True)
            except Exception as e:
                try:diagnostics=diag()
                except Exception:diagnostics=None
                print("WEBKIT27_UI_FAILURE",json.dumps({"error":str(e),"errors":errors,"warnings":warnings,"crashes":crashes,"diagnostics":diagnostics}),flush=True)
                raise
            finally:context.close();browser.close()
    finally:
        if not closed:server.shutdown();server.server_close()


# The registry manifest pins the whole Linux/amd64 image, including WebKit
# revision 2388 and native libraries. The Python wheels are separately locked.
IMAGE = "mcr.microsoft.com/playwright/python@sha256:3eb610b2fa7741aea0679a251150e63bd6cf1a31b9fcd94df7498945e734b493"
IMAGE_ID = "32cfab2f09595b0266babd6ef76ee175ef024617f4077797bcecf235fe88eb68"
# Verified Requires-Dist of the exact 1.65.0 wheel below: greenlet<4.0.0,>=3.1.1.
# Greenlet 3.5.6 has no non-extra runtime dependencies. In this version pyee
# and typing_extensions are not required. pip --require-hashes verifies closure.
WHEEL_LOCK = """playwright==1.65.0 --hash=sha256:e8e4d4a177bef2c2f2a17019febadded1c84cd1499b80f7100bb30ff20df7bad
greenlet==3.5.6 --hash=sha256:975736b002ed080d124cf81a79cb7e05cb26d6b3f5c7a7b651c0fcce70353aa1
"""


def run_container(base, args, timeout):
    import subprocess
    import uuid

    name = "manabrew-webkit-gate-" + uuid.uuid4().hex
    # Podman/conmon owns the real container deadline; the outer client timeout
    # is only a second bound. Cleanup targets this invocation's unique name.
    try:
        subprocess.run(
            base + ["--name", name, "--timeout", str(timeout)] + args,
            check=True,
            timeout=timeout + 20,
        )
    finally:
        subprocess.run(
            ["podman", "rm", "--force", "--ignore", name],
            check=True,
            timeout=30,
        )


def launch():
    import os
    import platform
    import subprocess
    import tempfile

    if platform.machine() != "x86_64":
        raise SystemExit("The locked WebKit gate currently supports Linux x86_64 only")
    release = str(pathlib.Path(sys.argv[1]).resolve(strict=True))
    for filename in ("offline-version.json", "offline-assets.json", "offline-sw.js"):
        if not pathlib.Path(release, filename).is_file():
            raise SystemExit(f"Pass a prepared offline dist directory: missing {filename}")
    image_id = subprocess.check_output(
        ["podman", "image", "inspect", IMAGE, "--format", "{{.Id}}"], text=True
    ).strip().removeprefix("sha256:")
    if image_id != IMAGE_ID:
        raise SystemExit(f"Unexpected image identity: {image_id}")
    with tempfile.TemporaryDirectory(prefix="magic-webkit27-") as tmp:
        root = pathlib.Path(tmp)
        (root / "deps").mkdir()
        (root / "requirements.txt").write_text(WHEEL_LOCK)
        base = [
            "podman", "run", "--rm", "--pull=never",
            "--userns=keep-id", "--user", f"{os.getuid()}:{os.getgid()}",
            "--read-only", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges",
            "--tmpfs", "/tmp:rw,nosuid,nodev,size=1024m,mode=1777",
            "--env", "HOME=/tmp", "--env", "PYTHONDONTWRITEBYTECODE=1",
        ]
        print("PREPARE_HASH_LOCKED_PLAYWRIGHT_1.65.0", flush=True)
        run_container(
            base,
            [
                "--mount", f"type=bind,source={root}/deps,target=/deps",
                "--mount", f"type=bind,source={root}/requirements.txt,target=/requirements.txt,readonly",
                IMAGE, "python", "-m", "pip", "--isolated", "install",
                "--index-url", "https://pypi.org/simple",
                "--disable-pip-version-check", "--no-cache-dir",
                "--only-binary=:all:", "--require-hashes",
                "--target", "/deps", "-r", "/requirements.txt",
            ],
            120,
        )
        print("ISOLATED_ORIGIN_DOWN_WEBKIT27_UI", flush=True)
        run_container(
            base,
            [
                "--network=none",
                "--env", "PYTHONPATH=/deps",
                "--env", "PLAYWRIGHT_BROWSERS_PATH=/ms-playwright",
                "--mount", f"type=bind,source={root}/deps,target=/deps,readonly",
                "--mount", f"type=bind,source={pathlib.Path(__file__).resolve()},target=/fixture/probe.py,readonly",
                "--mount", f"type=bind,source={release},target=/release,readonly",
                IMAGE, "python", "/fixture/probe.py", "--inside",
            ],
            600,
        )

if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Assertions must be enabled for the release gate")
    if len(sys.argv)!=2:
        raise SystemExit("Usage: test-ipad-webkit-offline-series.py DIST")
    if sys.argv[1]=="--inside":
        probe()
    else:
        launch()
