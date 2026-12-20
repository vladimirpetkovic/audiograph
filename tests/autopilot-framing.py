import base64
import os
from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        args=["--ignore-gpu-blocklist"],
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/") + "?demo")
    page.wait_for_load_state("networkidle")
    page.wait_for_function("window.pro")
    page.evaluate("""() => pro.importProject({format:'audiograph-pro',version:21,
      layers:[{id:'empty',name:'Empty',visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]}]})""")
    camera = page.evaluate("pro.getProject().settings.camera")
    node = page.evaluate("pro.addNode('waveform3d',200,100,{mode:'cube'})")
    assert page.evaluate("pro.getProject().settings.camera.zoom") > camera["zoom"] * 4
    page.wait_for_function("id=>pro.engine(id)?.status==='ready'", arg=node)
    page.wait_for_timeout(1200)

    def metrics():
        return page.evaluate("""async () => {
          const {measure}=await import('./taste.js'),c=document.createElement('canvas');
          c.width=160;c.height=90;const ctx=c.getContext('2d');ctx.drawImage(document.getElementById('preview'),0,0,160,90);
          return measure(ctx.getImageData(0,0,160,90).data,160,90,pro.getProject().settings.background);
        }""")

    assert metrics()["extent"] > 0.4, metrics()
    if os.environ.get("AUDIOGRAPH_ARTIFACTS"):
        page.locator("#preview").screenshot(path=os.path.join(os.environ["AUDIOGRAPH_ARTIFACTS"], "framing-default-object.png"))
    page.evaluate("pro.undo()")
    assert page.evaluate("pro.getProject().settings.camera") == camera, "Default framing belongs to the same undo step as object insertion"
    page.evaluate("pro.redo()")
    page.evaluate("pro.setSceneCamera({zoom:25})")
    page.evaluate("pro.addNode('waveform3d',500,100,{mode:'torus'})")
    assert page.evaluate("pro.getProject().settings.camera.zoom") == 25, "Adding objects preserves an intentional camera"
    page.evaluate("""() => pro.importProject({format:'audiograph-pro',version:21,settings:{camera:{zoom:25}},
      layers:[{id:'empty',name:'Empty',visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]}]})""")
    page.evaluate("pro.addNode('waveform3d',200,100,{mode:'cube'})")
    assert page.evaluate("pro.getProject().settings.camera.zoom") == 25, "The first object also preserves an intentional camera"
    page.evaluate("pro.autopilot.settings({layers:'1',write:false,match:100})")
    for subject in ["sphere", "torus", "knot", "cubes", "default-sphere"]:
        prompt = "sphere" if subject == "default-sphere" else "cyan " + subject + ", no glow, one layer"
        page.evaluate("prompt=>pro.autopilot.create(prompt)", prompt)
        page.wait_for_function("pro.autopilot.status().auditioning")
        page.wait_for_function("!pro.autopilot.status().auditioning", timeout=120000)
        status = page.evaluate("pro.autopilot.status()")
        assert status["quality"]["status"] == "selected", status
        receipt = next(r for r in status["quality"]["receipts"] if r["seed"] == status["quality"]["seed"])
        assert min(s["extent"] for s in receipt["samples"]) >= 0.4, receipt
        page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
        actual = metrics()
        print(subject, "visible extent:", round(actual["extent"], 2), flush=True)
        assert actual["extent"] > 0.4, (subject, actual)
        if os.environ.get("AUDIOGRAPH_ARTIFACTS"):
            page.locator("#preview").screenshot(path=os.path.join(os.environ["AUDIOGRAPH_ARTIFACTS"], "framing-" + subject + ".png"))
    if os.environ.get("AUDIOGRAPH_BAD_REFERENCE"):
        with open(os.environ["AUDIOGRAPH_BAD_REFERENCE"], "rb") as f:
            image = base64.b64encode(f.read()).decode()
        quality = page.evaluate("""async image=>{
          const {measure,assess}=await import('./taste.js'),img=new Image();img.src='data:image/png;base64,'+image;await img.decode();
          const c=document.createElement('canvas');c.width=160;c.height=90;const ctx=c.getContext('2d');ctx.drawImage(img,0,0,160,90);
          return assess([measure(ctx.getImageData(0,0,160,90).data,160,90)]);
        }""", image)
        assert not quality["accepted"], quality
        print("Reported image rejected:", quality["reasons"], flush=True)
    page.evaluate("pro.autopilot.stop()")
    assert not errors, errors
    browser.close()
    print("3D framing and blob regressions passed")
