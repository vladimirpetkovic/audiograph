import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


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
    errors, inference = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: print("Browser:", message.text[:500], flush=True) if message.type == "error" else None)

    def model(route):
        path = route.request.url.rsplit("/", 1)[-1]
        if path == "tags":
            result = {"models": [{"name": "test-vision:local"}]}
        elif path == "show":
            result = {"capabilities": ["completion", "vision"]}
        else:
            inference.append(path)
            route.fulfill(status=503, json={"error": "Model deliberately unavailable"})
            return
        route.fulfill(json=result, headers={"Access-Control-Allow-Origin": "*"})

    page.route("http://127.0.0.1:11434/**", model)
    page.goto(os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/") + "?demo")
    page.wait_for_load_state("networkidle")
    try:
        page.wait_for_function("window.pro && pro.pixels()>1")
    except Exception:
        print("Initial load:",errors,page.evaluate("window.pro?pro.stats():document.body.innerText.slice(0,200)"),flush=True)
        raise
    resolution = int(os.environ.get("AUDIOGRAPH_RESOLUTION", "540"))
    page.evaluate("""resolution=>{
      const project=pro.getProject();project.settings.resolution=resolution;
      project.settings.performance={...project.settings.performance,fps:30};pro.importProject(project);
    }""", resolution)
    assert page.evaluate("document.querySelector('#preview').height") == resolution
    page.wait_for_function("pro.pixels()>1")
    page.evaluate("pro.autopilot.planner.connect('test-vision:local')")
    if os.environ.get("AUDIOGRAPH_DISSOLVE_OFF"):
        page.evaluate("pro.dissolve(false)")
    page.evaluate("""() => {
      const cv=document.createElement('canvas');cv.width=64;cv.height=36;
      const ctx=cv.getContext('2d',{willReadFrequently:true}),preview=document.querySelector('#preview');
      window.livePhase='startup';window.liveSamples=[];window.liveMonitor=true;let previous=performance.now(),frame=pro.stats().frame,previousPixels=null;
      const sample=now=>{
        if(!window.liveMonitor)return;
        const next=pro.stats().frame;
        if(next===frame){requestAnimationFrame(sample);return;}
        ctx.drawImage(preview,0,0,64,36);
        const data=ctx.getImageData(0,0,64,36).data;let energy=0,difference=0;
        for(let i=0;i<data.length;i+=4){
          energy+=data[i]+data[i+1]+data[i+2];
          if(previousPixels)for(let k=0;k<3;k++)difference+=Math.abs(data[i+k]-previousPixels[i+k]);
        }
        const average=energy/(64*36*3);
        liveSamples.push({dt:now-previous,frames:next-frame,energy:average,difference:difference/(64*36*3),phase:window.livePhase,
          ...(average<.5?{status:pro.autopilot.status()}: {})});
        previousPixels=data;frame=next;previous=now;requestAnimationFrame(sample);
      };requestAnimationFrame(sample);
    }""")
    page.evaluate("layers=>pro.autopilot.settings({changes:'everything',write:false,prompt:'',layers,match:87,trigger:'song',every:60,hold:true,live:true})",
                  os.environ.get("AUDIOGRAPH_LAYERS", "auto"))
    try:
        page.wait_for_function("pro.autopilot.status().changes>0&&!pro.autopilot.status().fading", timeout=45000)
    except Exception:
        print("Startup:", page.evaluate("pro.autopilot.status()"), page.evaluate("pro.stats()"), errors, flush=True)
        raise
    page.evaluate("pro.autopilot.settings({hold:true})")
    graphs, palettes, timings, pictures, families, renderers = [], [], [], [], set(), set()
    artifacts = os.environ.get("AUDIOGRAPH_ARTIFACTS")
    if artifacts:
        Path(artifacts).mkdir(parents=True, exist_ok=True)
    scenes = os.environ.get("AUDIOGRAPH_SCENES", ",".join(["generated"]*8)).split(",")
    for i, scene in enumerate(scenes):
        immediate = page.evaluate("""({scene,index}) => {
          window.livePhase=scene+'-'+index;
          const before=pro.autopilot.status().changes,start=performance.now();
          if(scene==='generated'){
            pro.autopilot.change('groove',.6);
            if(index===6)pro.autopilot.change('drop',.6);
          }else pro.autopilot.scene(scene);
          return {ms:performance.now()-start,changed:pro.autopilot.status().changes>before,
            auditioning:pro.autopilot.status().auditioning};
        }""", {"scene":scene,"index":i})
        assert immediate["changed"] and not immediate["auditioning"], immediate
        timings.append(immediate["ms"])
        page.wait_for_function("!pro.autopilot.status().fading", timeout=45000)
        page.wait_for_timeout(1800)
        assert page.evaluate("pro.pixels()") > 1, (scene, page.evaluate("pro.stats()"))
        project = page.evaluate("pro.getProject()")
        active = [g for g in project["layers"] if g["visible"] and g["opacity"] > .01]
        assert active
        graphs.append(json.dumps([[n["type"], n["props"]] for g in active for n in g["nodes"]], sort_keys=True))
        palettes.append(json.dumps([n["props"] for g in active for n in g["nodes"] if n["type"] in ["background","palette"]], sort_keys=True))
        if scene == "generated":
            nodes = [n for g in active for n in g["nodes"]]
            assert not any(n["type"] in ["shader", "templateMorph"] for n in nodes), "Automatic scenes must be native compositions, not custom shaders or preset copies"
            types = {n["type"] for n in nodes}
            renderers.update(types & {"cloner", "waveform2d", "gpuParticles", "attractor"})
            families.add(page.evaluate("pro.autopilot.status().quality.native.family"))
            assert {"audioIn", "smooth", "map", "output"} <= types, types
            assert types & {"material", "flowField", "vorticity", "wave", "feedback"}, types
            assert types & {"lens", "bloom", "grade"}, types
            assert all(len(g["nodes"]) >= 8 for g in active), active
            if i == 0:
                drivers = [n["id"] for g in active for n in g["nodes"] if n["type"] == "map"]
                before = page.evaluate("ids=>ids.map(id=>pro.value(id))", drivers)
                page.wait_for_timeout(400)
                after = page.evaluate("ids=>ids.map(id=>pro.value(id))", drivers)
                assert any(isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a-b) > 1e-6
                           for a, b in zip(before, after)), "Native parameter drivers must respond to the real demo audio"
            print("Native scene:", i+1, page.evaluate("""() => ({family:pro.autopilot.status().quality.native.family,
              camera:pro.getProject().settings.camera,engines:Object.fromEntries(Object.entries(pro.stats().engines)
                .map(([id,e])=>[id,{gpuMs:e.sim?.gpuMs,mode:e.mode,radius:pro.engine(id)?.w?.__agScene?.boundsRadius}]))})"""), flush=True)
        if i == 3:
            page.evaluate("pro.dissolve(false)")
        assert page.locator('iframe[title="Audiograph offscreen audition"]').count() == 0
        assert not page.evaluate("pro.autopilot.status().designing||pro.autopilot.status().readyDesign")
        assert not page.evaluate("pro.autopilot.status().quality.composition")
        assert page.evaluate("!!pro.validate(pro.getProject())")
        picture = page.evaluate("""() => {
          const cv=document.createElement('canvas');cv.width=64;cv.height=36;
          const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(document.querySelector('#preview'),0,0,64,36);
          return Array.from(ctx.getImageData(0,0,64,36).data).filter((_,i)=>i%4!==3);
        }""")
        if pictures and scene == "generated":
            assert sum(abs(a-b) for a,b in zip(picture,pictures[-1]))/len(picture) > 4, "Rendered images must change substantially, not merely node metadata"
        pictures.append(picture)
        if artifacts:
            page.locator("#preview").screenshot(path=str(Path(artifacts) / f"live-{i+1}-{scene}.png"))
    page.wait_for_function("pro.autopilot.inspiration().state==='ready'", timeout=30000)
    inspiration = page.evaluate("pro.autopilot.inspiration()")
    assert len(inspiration["records"]) == page.evaluate("pro.templates.length"), inspiration
    page.evaluate("window.liveMonitor=false;pro.autopilot.stop()")
    samples = page.evaluate("window.liveSamples")
    deltas = sorted(s["dt"] for s in samples[5:])
    dark = [s for s in samples if s["energy"] < .5]
    frozen, longest_frozen = 0, 0
    for sample in samples[5:]:
        frozen = frozen + 1 if sample["difference"] == 0 else 0
        longest_frozen = max(longest_frozen, frozen)
    metrics = {"resolution": resolution,"changesMs": timings, "frames": len(samples),
               "renderFps": sum(s["frames"] for s in samples[5:])/sum(deltas)*1000,
               "frameP95Ms": deltas[int(len(deltas)*.95)],
               "worstFrameMs": max(deltas), "darkFrames": len(dark),"longestFrozenFrames":longest_frozen}
    for phase in dict.fromkeys(s["phase"] for s in samples):
        subset=[s for s in samples if s["phase"]==phase]
        phase_fps=sum(s["frames"] for s in subset)/sum(s["dt"] for s in subset)*1000
        print("Phase:",phase,{"fps":round(phase_fps,1),
          "worstMs":round(max(s["dt"] for s in subset),1)},flush=True)
        assert phase_fps >= 24, (phase, phase_fps)
    if artifacts:
        (Path(artifacts)/"samples.json").write_text(json.dumps(samples))
    print(json.dumps(metrics), flush=True)
    if dark:
        print("Dark samples:", json.dumps(dark[:8]), flush=True)
    assert len(set(graphs)) == len(graphs), "The connected visuals must change, not just the prompt"
    assert len(set(palettes)) >= min(6,len(scenes)), "Fresh generation must not inherit fixed template colors"
    assert not inference, inference
    assert not dark, "Live output must remain visible throughout transitions"
    assert metrics["frameP95Ms"] < 100, metrics
    assert metrics["renderFps"] >= 24, metrics
    assert metrics["worstFrameMs"] < 250, metrics
    if all(scene == "generated" for scene in scenes):
        assert len(families) >= 4 and len(renderers) >= 3, (families, renderers)
        assert longest_frozen < 15, "Rendered output must keep animating between scene changes"
    assert max(timings) < 500, metrics
    assert not errors, errors
    browser.close()
