import os
from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True,
        args=["--ignore-gpu-blocklist"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: print("Browser:", m.text[:250], flush=True) if m.type == "error" else None)
    page.goto(os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/") + "?demo")
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro && Object.values(pro.stats().engines).some(e=>e.status==='ready')")
    page.evaluate("pro.autopilot.settings({layers:'1',write:false,match:100})")
    before = page.evaluate("pro.getProject()")
    page.evaluate("pro.autopilot.create('blue concentric circles, no glow, no trails, not spinning')")
    page.wait_for_function("pro.autopilot.status().auditioning")
    assert page.evaluate("pro.getProject()") == before, "Audition must not alter the visible project"
    page.wait_for_function("!pro.autopilot.status().auditioning && pro.autopilot.status().quality?.status!=='auditioning'", timeout=120000)
    status = page.evaluate("pro.autopilot.status()")
    print("Selection:", status["quality"]["status"], status["quality"].get("score"), flush=True)
    assert status["quality"]["status"] == "selected", status
    assert len(status["quality"]["receipts"]) == 3
    assert all(len(r["samples"]) == 3 for r in status["quality"]["receipts"])
    page.wait_for_function("!pro.autopilot.status().fading && pro.pixels()>1", timeout=45000)
    print("Crossfade passed", flush=True)
    graph = page.evaluate("pro.getProject()")
    active = next(g for g in graph["layers"] if g["opacity"] > 0.1)
    visual = next(n for n in active["nodes"] if n["type"] == "waveform2d")
    assert visual["props"]["mode"] == "concentric", visual
    assert not any(n["type"] in ["bloom", "trails"] for n in active["nodes"])
    assert all(n["props"]["spin"] == 0 for n in active["nodes"] if n["type"] == "spin")
    print("Prompt fidelity passed", flush=True)
    if os.environ.get("AUDIOGRAPH_ARTIFACTS"):
        page.locator("#preview").screenshot(path=os.path.join(os.environ["AUDIOGRAPH_ARTIFACTS"], "autopilot-taste.png"))
    assert page.evaluate("""async () => {
      const {Generator}=await import('./pilot.js'),g=new Generator(77),w=pro.engine(pro.getProject().layers.find(g=>g.opacity>.1).nodes.find(n=>n.type==='waveform2d').id).w;
      return ['lissajous','sacred','graph'].every(layout=>{
        const a=g.fork(123),b=g.fork(123),s={layout,shape:'straight',colors:['#002244','#4488ff'],energy:50,density:40,thickness:20,spin:0,warp:0,glow:0,trails:0,symmetry:'none'};
        return JSON.stringify(a.toLayer(w,s))===JSON.stringify(b.toLayer(w,s));
      });
    }""")
    page.evaluate("pro.autopilot.stop()")
    rejected = page.evaluate("""async () => {
      const {Auditioner}=await import('./taste.js'),a=new Auditioner(),good=pro.getProject();
      good.layers=good.layers.filter(g=>g.opacity>.1);
      const g=good.layers[0],id=type=>g.nodes.find(n=>n.type===type).id;
      g.nodes=g.nodes.filter(n=>['audioIn','waveform2d','palette','symmetry','spin','output'].includes(n.type));
      g.edges=[{from:id('audioIn'),out:'audio',to:id('waveform2d'),input:'audio'},
        {from:id('waveform2d'),out:'shape',to:id('palette'),input:'shape'},
        {from:id('palette'),out:'shape',to:id('symmetry'),input:'shape'},
        {from:id('symmetry'),out:'shape',to:id('spin'),input:'shape'},
        {from:id('spin'),out:'shape',to:id('output'),input:'image'}];
      const bad=structuredClone(good);
      bad.layers.forEach(g=>g.opacity=0);
      try{return await a.select([{seed:1,project:bad},{seed:2,project:good}],{prompt:'blue circles',background:'#000000',audio:{
        freq:Array(1024).fill(90),wave:Array.from({length:2048},(_,i)=>Math.sin(i*.08)*.25),bands:{bass:.2,mids:.15,high:.1,full:.2},live:true}},()=>true);}
      finally{a.dispose();}
    }""")
    assert rejected["best"]["seed"] == 2
    assert "empty" in rejected["receipts"][0]["reasons"], rejected
    print("Offscreen rejection passed", flush=True)
    before = page.evaluate("pro.getProject()")
    page.evaluate("pro.autopilot.create('red spiral, no glow')")
    page.wait_for_function("pro.autopilot.status().auditioning")
    page.evaluate("pro.autopilot.stop()")
    page.wait_for_timeout(1500)
    assert page.evaluate("pro.getProject()") == before, "Stop must discard unseen candidates"
    assert page.locator("iframe[title='Audiograph offscreen audition']").count() == 0
    print("Stop passed", flush=True)
    page.evaluate("pro.autopilot.create('magenta spiral, no glow')")
    page.wait_for_function("pro.autopilot.status().auditioning")
    page.evaluate("pro.autopilot.create('cyan lissajous, no glow, one layer')")
    page.wait_for_function("pro.autopilot.status().quality?.status==='selected' && !pro.autopilot.status().auditioning && pro.autopilot.status().prompt.includes('lissajous')", timeout=120000)
    page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
    graph = page.evaluate("pro.getProject()")
    assert any(n["props"].get("mode") == "lissajous" for g in graph["layers"] if g["opacity"] > 0.1 for n in g["nodes"]), graph
    print("Prompt race passed", flush=True)
    page.evaluate("pro.autopilot.create('gold particles, no glow, one layer')")
    page.wait_for_function("pro.autopilot.status().auditioning")
    page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
    status = page.evaluate("pro.autopilot.status()")
    assert status["quality"]["status"] == "selected", status
    page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
    page.evaluate("pro.autopilot.create('blue cubes, no glow, one layer')")
    page.wait_for_function("pro.autopilot.status().auditioning")
    page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
    status = page.evaluate("pro.autopilot.status()")
    assert status["quality"]["status"] == "selected", status
    page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
    page.evaluate("pro.autopilot.create('purple spiral')")
    page.wait_for_function("pro.autopilot.status().auditioning")
    page.evaluate("pro.loadTemplate('Doppler')")
    page.wait_for_timeout(1500)
    assert not page.evaluate("pro.autopilot.status().auditioning")
    assert page.locator("iframe[title='Audiograph offscreen audition']").count() == 0
    page.evaluate("pro.autopilot.settings({live:true,layers:'1',write:true})")
    page.evaluate("pro.autopilot.change('groove',0.5)")
    page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
    status = page.evaluate("pro.autopilot.status()")
    assert status["live"] and status["quality"]["status"] == "generated", status
    assert not status["auditioning"] and status["quality"]["source"] == "procedural", status
    page.evaluate("pro.autopilot.stop()")
    assert not errors, errors
    browser.close()
    print("Autopilot taste browser checks passed")
