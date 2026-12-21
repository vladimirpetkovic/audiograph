import json
import os
import time
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True,
        args=["--ignore-gpu-blocklist"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.add_init_script("""(() => {
      const random=crypto.getRandomValues.bind(crypto);let seed=0x5eed1234;
      crypto.getRandomValues=values=>{
        if(values instanceof Uint32Array&&values.length===1){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;values[0]=seed;return values;
        }
        return random(values);
      };
    })()""")
    errors, requests, held, console_errors = [], [], [], []
    mode = {"value": "good"}
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)

    def respond(route):
        body = route.request.post_data_json if route.request.post_data else {}
        path = route.request.url.rsplit("/", 1)[-1]
        requests.append({"path": path, "body": body})
        if path == "tags":
            result = {"models": [{"name": "test-vision:local"}]}
        elif path == "show":
            result = {"capabilities": ["completion", "vision"]}
        else:
            if mode["value"] == "hold-plan":
                held.append(route)
                return
            if mode["value"] == "offline-plan":
                route.fulfill(status=503, json={"error": "Controlled local model outage"},
                              headers={"Access-Control-Allow-Origin": "*"})
                return
            data = json.loads(body["messages"][1]["content"])
            if "images" in body["messages"][1]:
                assert all(len(image) > 500 for image in body["messages"][1]["images"])
                assert len(data["candidates"]) + len(data.get("references", [])) == len(body["messages"][1]["images"])
                edited = any(step["action"] == "edit" for step in data.get("history", []))
                if mode["value"] == "hold-review" or mode["value"] == "hold-edited" and edited:
                    held.append(route)
                    return
                action = {
                    "action": "reject" if mode["value"] == "reject" or mode["value"] == "reject-edited" and edited else "accept",
                    "candidate": 999 if mode["value"] == "bad-winner" else len(data["candidates"]) - 1,
                    "reason": "Controlled highlights and a readable silhouette",
                }
                if mode["value"] in ["good", "edit", "scale", "budget", "reject-edited", "hold-edited", "repeat", "sculpture", "surface"] and not edited:
                    cloner = data.get("stage") != "sketch" and any(
                        n["id"] == "ap-r0" and n["type"] == "cloner"
                        for n in data["candidates"][0]["scene"]["layers"][0]["nodes"])
                    sphere = data.get("stage") == "sketch" or any(
                        n["id"] == "ap-r0" and n["type"] == "waveform3d"
                        for n in data["candidates"][0]["scene"]["layers"][0]["nodes"])
                    action = {"action": "edit", "candidate": 0, "reason": "Recover structure and frame the surface deliberately",
                              "edits": [*([{"op": "setNode", "layer": "ap-L0", "node": "ap-r0",
                                            "props": {"render": "waveform"}}] if sphere else []),
                                        {"op": "setNode", "layer": "ap-L0", "node": "ap-r0", "props": {"cloneSpin": 10} if cloner else {"thick": 3}},
                                        {"op": "setCamera", "props": {"turn": 20}},
                                        {"op": "setCamera", "props": {"tilt": 18}}]}
                    if mode["value"] == "scale":
                        action["edits"] = [{"op": "setNode", "layer": "ap-L0", "node": "ap-r0", "props": {"size": 75}}]
                    if mode["value"] == "surface":
                        action["edits"] = [{"op": "setNode", "layer": "ap-L0", "node": "ap-r0",
                                            "props": {"opts": {"pSpAmount": 90}}},
                                           {"op": "setNode", "layer": "ap-L0", "node": "ap-r0",
                                            "props": {"opts": {"pSpSize": 7}}}]
                    if data.get("qualityTarget") and data.get("stage") != "sketch":
                        layer = data["candidates"][0]["scene"]["layers"][0]
                        action["edits"] = [{"op": "setLayer", "layer": layer["id"],
                                            "opacity": .9 if layer["opacity"] == .95 else .95}]
                if action["action"] == "reject":
                    action.pop("candidate", None)
                elif data.get("stage") == "sketch":
                    readable = [i for i, candidate in enumerate(data["candidates"]) if candidate["rendering"]["accepted"]]
                    action = {"action": "select", "candidate": 999 if mode["value"] == "bad-winner" else (readable[-1] if readable else len(data["candidates"]) - 1),
                              "reason": "Develop the most readable starting composition"}
                result = {"message": {"content": json.dumps(action)}}
            else:
                context = data["context"]
                if mode["value"] == "repeat":
                    time.sleep(10)
                hero = "sphere" if "sphere" in context["prompt"] else "circle"
                if not context["prompt"]:
                    available = {h["id"] for h in data["catalog"]["heroes"]}
                    hero = next(h for h in ["sphere", "torus", "knot", "cube", "ico", "pyramid", "cone", "simcloner"] if h in available)
                if mode["value"] == "sculpture":
                    hero = "cone"
                if mode["value"] == "surface":
                    hero = "simparticles"
                recipes = [{
                    "name": "Model composition " + str(i),
                    "hero": hero,
                    "palette": ["#082038", "#16a6b0", "#ecc56d"],
                    "properties": {"thick": 1.5, "height": 40, "outline": True,
                                   "outlineStyle": "connected", "outlineWeight": 1.5, "outlineOpacity": 95},
                    "features": [{"type": "lens", "props": {"vignette": 40}},
                                 {"type": "wave", "props": {"amount": 25}},
                                 {"type": "bulge", "props": {"amount": 15}}],
                } for i in range(3)]
                if not context["prompt"]:
                    for recipe in recipes:
                        recipe["features"] = [{"type": "lens", "props": {"vignette": 40}}]
                if mode["value"] == "budget":
                    for recipe in recipes:
                        recipe["features"].append({"type": "grade", "props": {}})
                if mode["value"] == "sculpture":
                    for recipe in recipes:
                        recipe["properties"]["render"] = "normal"
                        recipe["features"] = [{"type": "lens", "props": {"vignette": 40}}]
                if mode["value"] == "surface":
                    for recipe in recipes:
                        recipe["properties"] = {}
                        recipe["features"] = [{"type": "lens", "props": {"vignette": 40}}]
                if mode["value"] == "bad-plan":
                    for recipe in recipes:
                        recipe["hero"] = "fractal"
                result = {"message": {"content": json.dumps({"recipes": recipes[:1]})}}
        route.fulfill(status=200, json=result, headers={"Access-Control-Allow-Origin": "*"})

    page.route("http://127.0.0.1:11434/**", respond)
    base = os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/")
    page.goto(urljoin(base, "../index.html"))
    page.wait_for_load_state("networkidle")
    page.wait_for_function("typeof pmNormalize==='function'")
    assert page.evaluate("""() => {
      if([...document.querySelectorAll('.mbtn')].some(b=>(b.getAttribute('onclick')||'').includes("setLayout('sine'")))return false;
      if(document.querySelector('[id^="pSine"]'))return false;
      const st=getState();st.stackLayouts=[{layout:'sine',opacity:100,
        params:{...getDefaultLayerParams(),pSineAmp:80,_wave:0}}];st.activeLayerIdx=0;
      applyState(st);
      if(layoutMode!=='linear'||stackLayouts[0].params._wave!==0)return false;
      applyState({layoutMode:'sine',sliders:{}});
      if(layoutMode!=='linear')return false;
      return pmNormalize({stackLayouts:[{layout:'sine',opacity:100,params:{}}]}).layers[0].layout==='linear';
    }"""), "Retired Sine controls and visuals must stay removed, including legacy imports"
    page.goto(base + "?demo")
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro")
    page.evaluate("pro.autopilot.settings({write:false,layers:'auto',match:100})")
    page.evaluate("pro.workspace('auto')")
    assert page.locator('[data-property="apRead"]').count() == 0, "The description interpretation summary must stay removed"
    assert page.get_by_role("button", name="Connect", exact=True).count() == 1
    page.get_by_role("button", name="Connect", exact=True).click()
    page.wait_for_function("['ready','error'].includes(pro.autopilot.planner.status().state)")
    assert page.evaluate("pro.autopilot.planner.status().state") == "ready", (
        page.evaluate("pro.autopilot.planner.status()"), errors, requests)

    def create(prompt, expected="selected", ui=False):
        if ui:
            page.locator('[data-property="apPrompt"]').fill(prompt)
            page.locator('[data-property="apPrompt"]').press("Enter")
        else:
            page.evaluate("prompt=>pro.autopilot.create(prompt)", prompt)
        page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
        status = page.evaluate("pro.autopilot.status()")
        if status["quality"]["status"] != expected:
            print("Designer feedback:", [
                {key: data.get(key) for key in ["stage", "feedback", "history"]}
                for r in requests if r["path"] == "chat"
                for data in [json.loads(r["body"]["messages"][1]["content"])]
                if "stage" in data][-3:], flush=True)
        assert status["quality"]["status"] == expected, status
        if expected == "selected":
            page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
        return status

    def surface_case():
        mode["value"] = "surface"
        page.evaluate("pro.autopilot.settings({write:false,layers:'auto',live:false})")
        surface = create("3D particles flow across the surface of a torus, no floor")
        assert surface["quality"]["recipe"]["hero"] == "simparticles"
        assert page.evaluate("""() => pro.getProject().layers.some(g=>{
          if(!g.visible||g.opacity<=.5)return false;
          const particle=g.nodes.find(n=>n.type==='gpuParticles');
          return particle?.props.space==='3d'&&particle.props.particleSurfaceFlow&&
            particle.props.opts.pSpAmount===90&&particle.props.opts.pSpSize===7&&
            g.edges.some(e=>e.to===particle.id&&e.input==='emit'&&
              g.nodes.some(n=>n.id===e.from&&n.type==='waveform3d'&&n.props.mode==='torus'));
        })"""), ("Particle designs must render the requested 3D surface with effective simulation controls",
                  page.evaluate("pro.getProject()"))
        assert not page.evaluate("pro.getProject().settings.ground.enabled")
        if os.environ.get("AUDIOGRAPH_ARTIFACTS"):
            page.locator("#preview").screenshot(path=os.path.join(os.environ["AUDIOGRAPH_ARTIFACTS"], "autopilot-developed-surface.png"))

    if os.environ.get("AUDIOGRAPH_CASE") == "surface":
        page.evaluate("pro.autopilot.settings({write:true,layers:'auto',match:87,live:false})")
        surface_case()
        assert not errors, errors
        browser.close()
        raise SystemExit(0)

    def live_case():
        mode["value"] = "hold-plan"
        count = page.evaluate("pro.autopilot.status().changes")
        page.evaluate("pro.autopilot.settings({write:true,layers:'auto',match:87,changes:'everything',trigger:'song',every:8,hold:false,live:true})")
        foundations = []
        graphs = []
        for _ in range(3):
            page.wait_for_function("count=>pro.autopilot.status().changes>count&&!pro.autopilot.status().fading&&!pro.autopilot.status().auditioning", arg=count, timeout=60000)
            status = page.evaluate("pro.autopilot.status()")
            count = status["changes"]
            assert status["quality"].get("source") == "procedural", status
            foundation = status["quality"]["composition"]["foundation"]
            assert foundation not in foundations, status
            graph = page.evaluate("""() => JSON.stringify(pro.getProject().layers.filter(g=>g.visible&&g.opacity>0)
              .map(g=>({blend:g.blend,nodes:g.nodes.map(n=>({type:n.type,props:n.props})),edges:g.edges})))""")
            assert graph not in graphs, "Actual connected compositions must change, not only their names"
            assert page.evaluate("pro.getProject().layers.filter(g=>g.visible&&g.opacity>0).reduce((sum,g)=>sum+g.nodes.length,0)") >= 6
            assert page.evaluate("!!pro.validate(pro.getProject())"), "Crossfade slots must not consume the authored scene's renderer budget"
            foundations.append(foundation)
            graphs.append(graph)
        assert len(held) == 1, "A hung model must not block scene changes or start overlapping inference"
        assert page.evaluate("pro.autopilot.status().designing")
        mode["value"] = "good"
        respond(held.pop())
        page.wait_for_function("pro.autopilot.status().readyDesign||pro.autopilot.status().quality?.source==='local-ai'", timeout=120000)
        try:
            page.wait_for_function("pro.autopilot.status().quality?.source==='local-ai'&&!pro.autopilot.status().fading", timeout=60000)
        except PlaywrightTimeoutError:
            print("Queued playback:", page.evaluate("pro.autopilot.status()"),
                  page.evaluate("pro.autopilot.planner.status()"), errors, console_errors[-5:], flush=True)
            raise
        assert page.evaluate("pro.autopilot.planner.status().saved") > 0
        page.evaluate("pro.autopilot.stop()")
        assert not page.evaluate("pro.autopilot.status().designing||pro.autopilot.status().readyDesign")
        for route in held:
            route.fulfill(status=200, json={"message": {"content": '{"recipes":[]}'}})
        held.clear()
        mode["value"] = "offline-plan"
        count = page.evaluate("pro.autopilot.status().changes")
        page.evaluate("pro.autopilot.settings({live:true})")
        for _ in range(2):
            page.wait_for_function("count=>pro.autopilot.status().changes>count&&!pro.autopilot.status().fading", arg=count, timeout=45000)
            count = page.evaluate("pro.autopilot.status().changes")
        page.evaluate("pro.autopilot.stop()")
        assert not errors, errors
        print("Live Autopilot keeps changing with a hung/offline model and plays completed AI designs on later triggers")

    def library_case():
        mode["value"] = "good"
        initial = page.evaluate("pro.autopilot.library()")
        builtins = page.evaluate("pro.templates")
        assert {entry["name"] for entry in initial if entry["source"] == "builtin"} == set(builtins)
        page.evaluate("pro.loadTemplate('Cell')")
        names = ["Library regression %02d" % i for i in range(20)]
        for name in names:
            page.once("dialog", lambda dialog, name=name: dialog.accept(name))
            page.locator("#save").select_option("template")
            page.wait_for_function("name=>!!document.querySelector('[data-value=\"user:'+name+'\"]')", arg=name)
        indexed = page.evaluate("pro.autopilot.library()")
        assert {entry["name"] for entry in indexed if entry["source"] == "user"} >= set(names)
        assert all(entry["eligible"] for entry in indexed if entry["name"] in names), indexed
        page.evaluate("pro.autopilot.settings({write:true,layers:'auto',live:false})")
        composition = create("")
        assert composition["quality"]["composition"]["foundation"]
        payloads = [json.loads(r["body"]["messages"][1]["content"]) for r in requests if r["path"] == "chat"]
        assert any({entry["name"] for entry in data["context"].get("templateLibrary", [])} >= set(names)
                   and data.get("qualityTarget") and data.get("references") for data in payloads)
        for name in names:
            page.once("dialog", lambda dialog, name=name: dialog.accept(name))
            page.locator("#save").select_option("remove")
            page.wait_for_function("name=>!document.querySelector('[data-value=\"user:'+name+'\"]')", arg=name)
        refreshed = page.evaluate("pro.autopilot.library()")
        assert not any(entry["name"] in names for entry in refreshed), "Deleting saved templates must refresh the design library"
        print("All built-ins and 20 live user templates are indexed, supplied to the designer, and refreshed after deletion")

    if os.environ.get("AUDIOGRAPH_CASE") == "library":
        library_case()
        assert not errors, errors
        browser.close()
        raise SystemExit(0)

    if os.environ.get("AUDIOGRAPH_CASE") == "storage":
        page.evaluate("pro.loadTemplate('Web')")
        assert page.evaluate("""async () => {
          const {Planner}=await import('./planner.js');
          const {indexTemplate,composeTemplates}=await import('./composition.js');
          const project=pro.getProject(),data=project.settings.environment.data;
          if(data.length<5_000_000)throw Error('The real authored HDR regression fixture must exceed localStorage quota');
          const index=indexTemplate({id:'builtin:Web',name:'Web',source:'builtin',project});
          const candidate=composeTemplates([index],{seed:1,count:1,webgpu:true,layers:'auto'})[0];
          const planner=new Planner({catalog:()=>pro.autopilot.catalog()});
          await planner.historyReady;
          planner.remember({...candidate,design:{steps:[{action:'edit'}]},quality:{score:80},review:'HDR persistence fixture'},
            {prompt:'',webgpu:true});
          await planner.historyWrite;
          planner.feedback(1);await planner.historyWrite;
          if(planner.status().last.key.length>2048)throw Error('Status must not repeat embedded HDR data');
          const restored=new Planner({catalog:()=>pro.autopilot.catalog()});
          await restored.historyReady;
          const entry=restored.recipes.at(-1);
          return entry.rating===1&&entry.scene.settings.environment.data===data&&
            !JSON.parse(localStorage.getItem('agpro.planner.v1')).recipes.length;
        }""")
        assert not errors, errors
        browser.close()
        print("Large authored HDR scenes and ratings persist losslessly in IndexedDB and restore correctly")
        raise SystemExit(0)

    if os.environ.get("AUDIOGRAPH_CASE") == "four":
        page.evaluate("""async () => {
          await pro.loadTemplate('Echo');
          const project=pro.getProject(),layer=structuredClone(project.layers.at(-1));
          layer.id='fourth-layer';layer.name='Fourth voice';
          const ids=new Map(layer.nodes.map(n=>[n.id,n.id+'-4']));
          for(const node of layer.nodes)node.id=ids.get(node.id);
          for(const edge of layer.edges){edge.from=ids.get(edge.from);edge.to=ids.get(edge.to);}
          project.layers.push(layer);pro.importProject(project);
        }""")
        page.once("dialog", lambda dialog: dialog.accept("Four layer regression"))
        page.locator("#save").select_option("template")
        page.wait_for_function("!!document.querySelector('[data-value=\"user:Four layer regression\"]')")
        page.evaluate("pro.autopilot.settings({write:true,layers:'4',live:false})")
        for _ in range(2):
            selection = create("")
            assert selection["quality"]["composition"]["foundation"] == "user:Four layer regression"
            assert page.evaluate("pro.validate(pro.getProject()).layers.filter(g=>g.visible&&g.opacity>0).length") == 4
        assert not errors, errors
        browser.close()
        print("Four-layer authored scenes survive design and repeated snapshot-budgeted playback")
        raise SystemExit(0)

    if os.environ.get("AUDIOGRAPH_CASE") == "live":
        live_case()
        browser.close()
        raise SystemExit(0)

    selected = create("sphere, no glow", ui=True)
    assert selected["quality"]["source"] == "local-ai"
    assert selected["quality"]["recipe"]["name"].startswith("Model composition")
    assert len(selected["quality"]["receipts"]) == 3, "A single concise model plan still gets three rendered auditions"
    assert selected["quality"]["recipe"]["properties"]["outlineOpacity"] == 75
    assert any(a["property"] == "properties.outlineOpacity" for a in selected["quality"]["adjustments"])
    assert selected["quality"]["seed"] == [r["seed"] for r in selected["quality"]["receipts"] if r["accepted"]][-1]
    assert page.evaluate("""() => pro.getProject().layers.some(g=>g.opacity>0&&
      g.nodes.some(n=>n.type==='waveform3d'&&n.props.mode==='sphere')&&
      g.nodes.some(n=>n.type==='lens'&&n.props.vignette===40)&&
      g.nodes.some(n=>n.type==='wave'&&n.props.amount===25)&&
      g.nodes.some(n=>n.type==='bulge'&&n.props.amount===15))""")
    assert page.evaluate("pro.autopilot.planner.status().saved") == 1
    preview = next(r["body"]["messages"][1]["images"][0] for r in requests
                   if r["path"] == "chat" and "images" in r["body"]["messages"][1])
    assert page.evaluate("""async data => {
      const image=new Image();image.src='data:image/jpeg;base64,'+data;await image.decode();
      return [image.naturalWidth,image.naturalHeight];
    }""", preview) == [960, 180]
    create("sphere and circle, two layers")
    assert page.evaluate("pro.getProject().layers.filter(g=>g.visible&&g.opacity>0).length") == 2
    page.get_by_role("button", name="Like", exact=True).click()
    page.wait_for_function("pro.autopilot.planner.status().last.rating===1")
    assert page.evaluate("pro.autopilot.planner.status().last.rating") == 1
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro")
    assert page.evaluate("pro.autopilot.planner.status().enabled")
    persisted = page.evaluate("""async () => {
      const {loadDesignHistory}=await import('./planner-store.js');
      return (await loadDesignHistory()).at(-1);
    }""")
    assert persisted["rating"] == 1
    assert len(persisted["scene"]["layers"]) == 2
    page.evaluate("pro.autopilot.settings({write:true,layers:'auto',match:85})")
    create("")
    assert page.evaluate("!!pro.autopilot.status().quality.composition.foundation"), "Automatic design develops complete authored compositions"
    chats = [r["body"] for r in requests if r["path"] == "chat"]
    assert any(e["rating"] == 1 for r in chats
               for data in [json.loads(r["messages"][1]["content"])]
               for key in ["experience", "preferences"] for e in data.get(key, []))
    page.evaluate("pro.autopilot.settings({write:false,live:false})")

    for failure, expected in [("bad-plan", "error"), ("bad-winner", "error"), ("reject", "rejected")]:
        mode["value"] = failure
        before = page.evaluate("pro.getProject()")
        create("sphere", expected)
        assert page.evaluate("pro.getProject()") == before, failure
        assert page.evaluate("pro.autopilot.planner.status().saved") == 3, "Unreviewed or rejected scenes must not be saved"

    mode["value"] = "edit"
    edited = create("sphere")
    assert [s["action"] for s in edited["quality"]["design"]["steps"]] == ["select", "edit", "accept"]
    assert page.evaluate("pro.getProject().settings.camera.turn") == 20
    assert page.evaluate("pro.getProject().settings.camera.tilt") == 18
    assert page.evaluate("""pro.getProject().layers.some(g=>g.opacity>0&&g.nodes.some(n=>
      n.type==='waveform3d'&&n.props.render==='waveform'&&n.props.thick===3))""")
    mode["value"] = "scale"
    scaled = create("sphere")
    baseline = next(r for r in scaled["quality"]["receipts"] if r["seed"] == scaled["quality"]["seed"])
    revised = scaled["quality"]["design"]["receipts"][0]
    assert revised["samples"][0]["extent"] > baseline["samples"][0]["extent"] + .025, (
        "Camera auto-fit must not undo the designer's explicit size edits", baseline, revised)
    mode["value"] = "budget"
    budgeted = create("sphere with glow and film grain")
    assert any(a.get("reason") == "rendering cost budget" for a in budgeted["quality"]["adjustments"]), (
        "Unaffordable optional effects must be trimmed, not abort the audition", budgeted)
    assert page.evaluate("""async () => {
      const {FX_COST}=await import('./autopilot.js');
      return pro.getProject().layers.filter(g=>g.visible&&g.opacity>0).reduce((sum,g)=>
        sum+g.nodes.reduce((n,node)=>n+(FX_COST[node.type]||0),0),0)<=5;
    }"""), "Compiling a rich prompt cannot bypass the actual scene rendering budget"
    mode["value"] = "good"
    page.evaluate("pro.autopilot.settings({layers:'3',write:false})")
    trio = create("circle, no glow")
    assert page.evaluate("pro.getProject().layers.filter(g=>g.visible&&g.opacity>0).length") == 3
    assert trio["quality"]["design"]["receipts"], "Three compatible layers must complete a rendered design edit"
    page.evaluate("pro.autopilot.settings({layers:'1',write:true})")
    mode["value"] = "reject"
    create("", "rejected")
    sketch = next(json.loads(r["body"]["messages"][1]["content"]) for r in reversed(requests)
                  if r["path"] == "chat" and json.loads(r["body"]["messages"][1]["content"]).get("stage") == "sketch")
    rejected_hero = sketch["candidates"][0]["recipe"]["hero"]
    mode["value"] = "good"
    resumed = create("")
    assert resumed["quality"]["composition"]["foundation"], "Automatic design must recover after a rejected composition"
    assert any(rejected_hero in json.loads(r["body"]["messages"][1]["content"])["context"].get("rejectedHeroes", [])
               for r in requests if r["path"] == "chat"), "Rejected concepts inform the next automatic proposal"
    page.evaluate("pro.autopilot.settings({write:false})")
    mode["value"] = "reject-edited"
    before = page.evaluate("pro.getProject()")
    create("sphere", "rejected")
    assert page.evaluate("pro.getProject()") == before

    for pending in ["hold-review", "hold-edited"]:
        mode["value"] = pending
        before = page.evaluate("pro.getProject()")
        page.evaluate("pro.autopilot.create('sphere')")
        page.wait_for_function("pro.autopilot.planner.status().state==='designing'", timeout=120000)
        for _ in range(1200):
            if held:
                break
            page.wait_for_timeout(100)
        assert held, pending
        page.evaluate("pro.autopilot.stop()")
        assert not page.evaluate("pro.autopilot.status().auditioning")
        assert page.locator('iframe[title="Audiograph offscreen audition"]').count() == 0
        held.pop().fulfill(status=200, json={"message": {"content": '{"action":"accept","candidate":0,"reason":"stale"}'}})
        page.wait_for_timeout(150)
        assert page.evaluate("pro.getProject()") == before, pending
    mode["value"] = "repeat"
    page.evaluate("pro.autopilot.settings({changes:'everything',write:true,layers:'auto',every:8,gap:4,level:40,hold:false,trigger:'full',live:true})")
    changes = page.evaluate("pro.autopilot.status().changes")
    seen = []
    for cycle in range(3):
        try:
            page.wait_for_function("count=>pro.autopilot.status().changes>count&&!pro.autopilot.status().fading", arg=changes, timeout=120000)
        except PlaywrightTimeoutError:
            print("Automatic cycle timeout:", page.evaluate("pro.autopilot.status()"),
                  page.evaluate("pro.autopilot.planner.status()"), flush=True)
            raise
        current = page.evaluate("""() => ({
          status:pro.autopilot.status(),
          visuals:pro.getProject().layers.filter(g=>g.visible&&g.opacity>.5).flatMap(g=>
            g.nodes.filter(n=>['waveform2d','waveform3d'].includes(n.type)).map(n=>n.props.mode))
        })""")
        print("Automatic cycle:", cycle + 1, current["status"]["changes"], current["status"]["quality"].get("recipe", {}).get("hero"), current["visuals"], flush=True)
        changes = current["status"]["changes"]
        foundation = current["status"]["quality"]["composition"]["foundation"]
        assert foundation not in seen, "Consecutive procedural compositions must advance beyond recent foundations"
        assert page.evaluate("pro.getProject().layers.filter(g=>g.visible&&g.opacity>0).some(g=>g.nodes.length>=6)")
        seen.append(foundation)
    page.evaluate("pro.autopilot.stop()")
    mode["value"] = "sculpture"
    page.evaluate("pro.autopilot.settings({write:true,layers:'auto',match:87,live:false})")
    before_prompt = page.evaluate("pro.autopilot.status().prompt")
    page.evaluate("pro.autopilot.change('groove',0.5)")
    assert page.evaluate("pro.autopilot.status().prompt") == before_prompt, "Planning must not overwrite Describe with a random prompt for a scene that is not playing"
    page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
    sculpture = page.evaluate("pro.autopilot.status()")
    assert sculpture["quality"]["status"] == "selected", sculpture
    page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
    assert sculpture["quality"]["composition"]["foundation"]
    assert page.evaluate("pro.getProject().layers.filter(g=>g.visible&&g.opacity>0).some(g=>g.nodes.length>=6)"), (
        "Autonomous concepts retain full authored structure, not bare primitive starters")
    if os.environ.get("AUDIOGRAPH_ARTIFACTS"):
        page.locator("#preview").screenshot(path=os.path.join(os.environ["AUDIOGRAPH_ARTIFACTS"], "autopilot-developed-sculpture.png"))
    surface_case()
    library_case()
    live_case()
    page.evaluate("pro.autopilot.planner.disconnect()")
    mode["value"] = "good"
    count = len(requests)
    result = create("circle")
    assert result["quality"]["source"] == "rules"
    assert len(requests) == count, "Disconnect makes no model requests"
    page.evaluate("pro.autopilot.stop()")
    assert not errors, errors
    browser.close()
    print("Local planner browser integration, real preview capture, preferences, errors, rejection, cancellation and rule-based fallback passed")
