import json
import os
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
                assert len(data["candidates"]) == len(body["messages"][1]["images"])
                if mode["value"] == "hold-review":
                    held.append(route)
                    return
                result = {"message": {"content": json.dumps({
                    "winner": None if mode["value"] == "reject" else
                        999 if mode["value"] == "bad-winner" else len(data["candidates"]) - 1,
                    "reason": "Controlled highlights and a readable silhouette",
                })}}
            else:
                context = data["context"]
                hero = "sphere" if "sphere" in context["prompt"] else "circle"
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
                if mode["value"] == "bad-plan":
                    for recipe in recipes:
                        recipe["hero"] = "fractal"
                result = {"message": {"content": json.dumps({"recipes": recipes[:1]})}}
        route.fulfill(status=200, json=result, headers={"Access-Control-Allow-Origin": "*"})

    page.route("http://127.0.0.1:11434/**", respond)
    page.goto(os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/") + "?demo")
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro")
    page.evaluate("pro.autopilot.settings({write:false,layers:'auto',match:100})")
    page.evaluate("pro.workspace('auto')")
    assert page.get_by_role("button", name="Connect", exact=True).count() == 1
    page.get_by_role("button", name="Connect", exact=True).click()
    page.wait_for_function("['ready','error'].includes(pro.autopilot.planner.status().state)")
    assert page.evaluate("pro.autopilot.planner.status().state") == "ready", (
        page.evaluate("pro.autopilot.planner.status()"), errors, requests)

    def create(prompt, expected="selected"):
        page.evaluate("prompt=>pro.autopilot.create(prompt)", prompt)
        page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
        status = page.evaluate("pro.autopilot.status()")
        assert status["quality"]["status"] == expected, status
        if expected == "selected":
            page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
        return status

    selected = create("sphere, no glow")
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
    assert page.evaluate("JSON.parse(localStorage.getItem('agpro.planner.v1')).recipes[0].rating") == 1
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
        assert page.evaluate("pro.autopilot.planner.status().saved") == 2, "Unreviewed or rejected recipes must not be saved"

    mode["value"] = "hold-review"
    before = page.evaluate("pro.getProject()")
    page.evaluate("pro.autopilot.create('sphere')")
    page.wait_for_function("pro.autopilot.planner.status().state==='reviewing'", timeout=120000)
    page.wait_for_timeout(100)
    assert held
    page.evaluate("pro.autopilot.stop()")
    assert not page.evaluate("pro.autopilot.status().auditioning")
    assert page.locator('iframe[title="Audiograph offscreen audition"]').count() == 0
    held.pop().fulfill(status=200, json={"message": {"content": '{"winner":0,"reason":"stale"}'}})
    page.wait_for_timeout(150)
    assert page.evaluate("pro.getProject()") == before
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
