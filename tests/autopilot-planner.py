import json
import os
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True,
        args=["--ignore-gpu-blocklist"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors, requests, held = [], [], []
    mode = {"value": "good"}
    page.on("pageerror", lambda error: errors.append(str(error)))

    def respond(route):
        body = route.request.post_data_json if route.request.post_data else {}
        path = route.request.url.rsplit("/", 1)[-1]
        requests.append({"path": path, "body": body})
        if path == "tags":
            result = {"models": [{"name": "test-vision:local"}]}
        elif path == "show":
            result = {"capabilities": ["completion", "vision"]}
        else:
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
                if mode["value"] in ["good", "edit", "scale", "budget", "reject-edited", "hold-edited"] and not edited:
                    sphere = data.get("stage") == "sketch" or any(
                        n["id"] == "ap-r0" and n["type"] == "waveform3d"
                        for n in data["candidates"][0]["scene"]["layers"][0]["nodes"])
                    action = {"action": "edit", "candidate": 0, "reason": "Recover structure and frame the surface deliberately",
                              "edits": [*([{"op": "setNode", "layer": "ap-L0", "node": "ap-r0",
                                            "props": {"render": "waveform"}}] if sphere else []),
                                        {"op": "setNode", "layer": "ap-L0", "node": "ap-r0", "props": {"thick": 1.25}},
                                        {"op": "setCamera", "props": {"turn": 20}},
                                        {"op": "setCamera", "props": {"tilt": 18}}]}
                    if mode["value"] == "scale":
                        action["edits"] = [{"op": "setNode", "layer": "ap-L0", "node": "ap-r0", "props": {"size": 75}}]
                if action["action"] == "reject":
                    action.pop("candidate", None)
                elif data.get("stage") == "sketch":
                    action = {"action": "select", "candidate": 999 if mode["value"] == "bad-winner" else len(data["candidates"]) - 1,
                              "reason": "Develop the most readable starting composition"}
                result = {"message": {"content": json.dumps(action)}}
            else:
                context = data["context"]
                hero = "sphere" if "sphere" in context["prompt"] else "circle"
                if not context["prompt"]:
                    available = {h["id"] for h in data["catalog"]["heroes"]}
                    hero = next(h for h in ["circle", "sphere", "linear", "concentric", "spiral", "torus", "knot"] if h in available)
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
                if mode["value"] == "budget":
                    for recipe in recipes:
                        recipe["features"].append({"type": "grade", "props": {}})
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
        assert status["quality"]["status"] == expected, status
        if expected == "selected":
            page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
        return status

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
    assert page.evaluate("pro.autopilot.planner.status().last.rating") == 1
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro")
    assert page.evaluate("pro.autopilot.planner.status().enabled")
    assert page.evaluate("JSON.parse(localStorage.getItem('agpro.planner.v1')).recipes.at(-1).rating") == 1
    assert page.evaluate("JSON.parse(localStorage.getItem('agpro.planner.v1')).recipes.at(-1).scene.layers.length") == 2
    page.evaluate("pro.autopilot.settings({write:true,layers:'auto',match:85})")
    create("")
    assert page.evaluate("pro.autopilot.status().slots.some(s=>s.role===0&&s.layout==='circle')"), "Model, not the random prompt writer, chooses the automatic hero"
    chats = [r["body"] for r in requests if r["path"] == "chat"]
    assert any("experience" in r["messages"][1]["content"] and
               any(e["rating"] == 1 for e in json.loads(r["messages"][1]["content"]).get("experience", []))
               for r in chats)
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
      n.type==='waveform3d'&&n.props.render==='waveform'&&n.props.thick===1.25))""")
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
    assert resumed["quality"]["recipe"]["hero"] != rejected_hero, "Automatic design must move past a rejected concept instead of retrying it indefinitely"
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
