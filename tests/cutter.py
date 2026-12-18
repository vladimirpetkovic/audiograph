import os
from playwright.sync_api import sync_playwright


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True,
    )
    try:
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/") + "?demo")
        page.wait_for_load_state("networkidle")
        page.wait_for_function("() => window.pro")
        result = page.evaluate("""async() => {
          const C=await import('./cutter.js'),{defaults}=await import('./graph.js'),
            W=320,H=180,src=Object.assign(document.createElement('canvas'),{width:W,height:H}),
            out=Object.assign(document.createElement('canvas'),{width:W,height:H}),
            source=src.getContext('2d'),ctx=out.getContext('2d'),gradient=source.createLinearGradient(0,0,W,H);
          gradient.addColorStop(0,'#ff4010');gradient.addColorStop(1,'#1040ff');
          source.fillStyle=gradient;source.fillRect(0,0,W,H);
          source.fillStyle='#ffffff';source.fillRect(25,30,70,20);source.fillRect(210,110,35,45);
          const run=(react,fps,signal,extra={})=>{
            const state=C.createState(),props={...defaults('cutter'),pattern:'grid',pieces:9,react,
              shuffle:100,scale:100,move:100,rotate:0,recolor:0,...extra},hits=[],changes=[];
            let previous;
            for(let f=0;f<fps*6;f++){
              const time=f/fps,level=signal(time),sig={beat:Math.floor(time*2),bands:{bass:0,high:0,full:0}};
              if(react==='high')sig.bands.high=level/1.6;
              else sig.bands[react==='level'?'full':'bass']=level;
              if(C.render(ctx,src,state,props,sig,time,1/fps,W,H))hits.push(time);
              if(f%Math.round(fps/4)===0){
                const pixels=ctx.getImageData(0,0,W,H).data;
                if(previous){let difference=0;for(let i=0;i<pixels.length;i+=4)difference+=Math.abs(pixels[i]-previous[i]);
                  changes.push(difference/(W*H));}
                previous=pixels.slice();
              }
            }
            return {hits,changes};
          };
          const bed=time=>.55+.35*Math.exp(-(time%.5)*18),
            pulsed=Object.fromEntries(['bass','high','level'].map(react=>[react,run(react,60,bed)])),
            rates=[30,120].map(fps=>({fps,...run('bass',fps,bed)})),
            silence=run('bass',60,()=>0),
            below=run('bass',60,time=>.1+.2*Math.exp(-(time%.5)*18)),
            held=run('bass',60,()=>.8),
            gated=run('bass',60,time=>time%.5<.1?.8:0),
            zeroThreshold=run('bass',60,time=>time%.5<.1?.05:0,{threshold:0}),
            beats=run('beat',60,()=>.7,{every:'2'}),
            steady=run('tempo',60,()=>0,{rate:2});
          return {pulsed,rates,silence,below,held,gated,zeroThreshold,beats,steady};
        }""")
        for mode, receipt in result["pulsed"].items():
            assert 10 <= len(receipt["hits"]) <= 12, (mode, receipt["hits"])
            assert sum(change > 5 for change in receipt["changes"][4:]) > 5, (mode, receipt["changes"])
        for receipt in result["rates"]:
            assert 10 <= len(receipt["hits"]) <= 12, receipt
        assert not result["silence"]["hits"], result["silence"]
        assert not result["below"]["hits"], result["below"]
        assert len(result["held"]["hits"]) == 1, result["held"]
        assert len(result["gated"]["hits"]) == 12, result["gated"]
        assert len(result["zeroThreshold"]["hits"]) == 12, result["zeroThreshold"]
        assert len(result["beats"]["hits"]) == 5, result["beats"]
        assert len(result["steady"]["hits"]) == 11, result["steady"]
        assert not errors, errors
        print("ok - Cutter follows repeated band hits over sustained audio, stays quiet below threshold, and preserves beat/rate timing")
    finally:
        browser.close()
