import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args=["--ignore-gpu-blocklist"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/") + "?demo")
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro")
    page.evaluate("pro.autopilot.settings({write:false,layers:'auto',match:100})")

    def create(prompt):
        page.evaluate("prompt=>pro.autopilot.create(prompt)", prompt)
        page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
        status = page.evaluate("pro.autopilot.status()")
        assert status["quality"]["status"] == "selected", (prompt, status)
        page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
        return page.evaluate("""() => pro.getProject().layers.filter(g=>g.visible&&g.opacity>0)
          .map(g=>({id:g.id,nodes:g.nodes}))""")

    for prompt in ["Lorenz attractor", "polar rose", "harmonograph"]:
        layers = create(prompt)
        assert len(layers) == 1, (prompt, layers)
    assert page.evaluate("""() => document.querySelector('iframe[title="Audiograph offscreen audition"]')
      .contentWindow.document.getElementById('preview').height""") == 270
    page.evaluate("""() => window.testAudition=document.querySelector('iframe[title="Audiograph offscreen audition"]')""")
    create("circle")
    assert page.evaluate("""() => window.testAudition===document.querySelector('iframe[title="Audiograph offscreen audition"]')"""), "Create reuses the isolated renderer instead of recompiling it"
    live = page.evaluate("pro.getProject()")
    circle = next(n for g in live["layers"] if g["opacity"] > 0 for n in g["nodes"] if n["type"] == "waveform2d" and n["props"]["mode"] == "circle")
    assert circle["props"]["height"] <= 95, circle
    count = page.evaluate("""async () => {
      let count=0;const channel=new BroadcastChannel('audiograph-remote');
      channel.onmessage=()=>count++;await new Promise(r=>setTimeout(r,650));channel.close();return count;
    }""")
    assert count <= 2, ("Remote state messages must not echo between studio and audition", count)
    for prompt in ["fractal tree", "cellular automaton"]:
        before = page.evaluate("pro.getProject()")
        page.evaluate("prompt=>pro.autopilot.create(prompt)", prompt)
        page.wait_for_function("!pro.autopilot.status().auditioning")
        assert page.evaluate("pro.autopilot.status().quality.status") == "error"
        assert page.evaluate("pro.getProject()") == before, "Forbidden generation preserves the current project"
    particles = create("particles, no glow, one layer")
    look = next(n["props"]["look"] for n in particles[0]["nodes"] if n["type"] == "gpuParticles")
    assert look.get("pSpSize", 3) <= 3 and look.get("pSpTrail", 38) <= 38, look
    page.evaluate("pro.autopilot.settings({write:true,layers:'auto',match:85})")
    modes = []
    for i in range(8):
        layers = create("")
        primary = layers[0]["nodes"]
        mode = next(n["type"] if n["type"] in ["attractor", "epicycles", "polarPlot", "oscilloscope", "radar", "techLines"] else
                    "simcloner" if n["type"] == "cloner" else n["props"].get("mode")
                    for n in primary if n["id"].startswith("ap-r") and n["type"] in ["waveform2d", "waveform3d", "gpuParticles", "cloner", "attractor", "epicycles", "polarPlot", "oscilloscope", "radar", "techLines"])
        assert mode not in ["fractal", "cellular"], mode
        assert mode not in modes[-3:], (mode, modes)
        modes.append(mode)
        print("Automatic selection:", mode, flush=True)
        if os.environ.get("AUDIOGRAPH_ARTIFACTS"):
            page.locator("#preview").screenshot(path=os.path.join(os.environ["AUDIOGRAPH_ARTIFACTS"], "variety-" + str(i) + ".png"))
    assert len(set(modes)) >= 6, modes
    assert page.evaluate("pro.autopilot.catalog('polarPlot').nodes[0].parameters.curve.choices.includes('rose')")
    page.evaluate("pro.autopilot.stop()")
    assert page.locator('iframe[title="Audiograph offscreen audition"]').count() == 0
    assert not errors, errors
    browser.close()
    print("Autopilot variety, restrictions, renderer isolation and reuse passed")
