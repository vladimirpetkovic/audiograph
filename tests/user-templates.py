import os
from playwright.sync_api import sync_playwright


url = os.environ.get("AUDIOGRAPH_PRO_URL", "http://127.0.0.1:8766/pro/")
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True, args=["--ignore-gpu-blocklist"],
    )
    try:
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url + "../tests/")
        page.evaluate("""() => {
          const project={format:'audiograph-pro',version:10,layers:[{id:'legacy',name:'Legacy',
            visible:true,opacity:1,blend:'source-over',nodes:[
              {id:'background',type:'background',x:0,y:0,props:{fill:'flat',c1:'#123456'}},
              {id:'out',type:'output',x:400,y:0,props:{}}],
            edges:[{from:'background',out:'image',to:'out',input:'image'}]}]};
          localStorage.setItem('audiograph-pro-user-templates',JSON.stringify({Legacy:project}));
          let fill='';try{for(;;){fill+='x'.repeat(1024*1024);localStorage.setItem('quota-fixture',fill);}}
          catch(error){if(error.name!=='QuotaExceededError')throw error;}
        }""")
        page.goto(url + "?demo")
        page.wait_for_load_state("networkidle")
        page.wait_for_function("() => window.pro")
        legacy = page.locator('#templateMenu [data-value="user:Legacy"]')
        legacy.wait_for(state="attached")
        assert page.evaluate("() => localStorage.getItem('audiograph-pro-user-templates')") is None
        page.locator("#templates").click()
        legacy.locator(".tpl-name").click()
        page.wait_for_function("() => pro.getProject().layers[0].name==='Legacy'")
        page.evaluate("""() => {
          const project=pro.getProject();
          for(let i=0;i<3;i++)project.layers[0].nodes.push({id:'large'+i,type:'lut',x:i*200,y:300,
            props:{lutName:'Storage fixture',lutData:'A'.repeat(2100000)}});
          pro.importProject(project);
        }""")
        quota = page.evaluate("""() => {
          try{localStorage.setItem('old-template-save',JSON.stringify({Large:pro.getProject()}));return false;}
          catch(error){if(error.name!=='QuotaExceededError')throw error;return true;}
        }""")
        assert quota, "The original template-save operation must exceed localStorage quota"
        page.once("dialog", lambda dialog: dialog.accept("Large"))
        page.locator("#save").select_option("template")
        large = page.locator('#templateMenu [data-value="user:Large"]')
        large.wait_for(state="attached")
        assert page.evaluate("""async() => {
          const {loadUserTemplates}=await import('./template-store.js'),all=await loadUserTemplates();
          return all.Large.layers[0].nodes.filter(n=>n.type==='lut').every(n=>n.props.lutData.length===2100000)&&!!all.Legacy;
        }""")
        page.evaluate("() => {window.largeSceneFixture=JSON.stringify(pro.getProject());window.showSaveFilePicker=undefined;}")
        with page.expect_download() as downloading:
            page.locator("#save").select_option("scene")
        scene_file = downloading.value.path()
        assert os.path.getsize(scene_file) > 6_000_000
        page.locator("#templates").click()
        legacy.locator(".tpl-name").click()
        page.wait_for_function("() => pro.getProject().layers[0].nodes.length===2")
        page.locator("#import").set_input_files(scene_file)
        page.wait_for_function("() => /^(Opened |Open:)/.test(document.getElementById('status').textContent)")
        assert page.evaluate("() => pro.getProject().layers[0].nodes.filter(n=>n.type==='lut').length") == 3, page.locator("#status").inner_text()
        bundled = page.evaluate("""async() => {
          const {zip}=await import('./media-store.js'),project=JSON.parse(window.largeSceneFixture);
          project.layers[0].name='Large bundled scene';
          const encoder=new TextEncoder(),file=new File([zip([{name:'scene.ag',data:encoder.encode(JSON.stringify(project))}])],'large.ag'),
            transfer=new DataTransfer(),input=document.getElementById('import');
          transfer.items.add(file);input.files=transfer.files;await input.onchange();
          return {name:pro.getProject().layers[0].name,status:document.getElementById('status').textContent};
        }""")
        assert bundled["name"] == "Large bundled scene", bundled
        reported = page.evaluate("""async() => {
          const project=JSON.parse(window.largeSceneFixture);project.layers[0].name='No scene-size cap';
          const file=new File([JSON.stringify(project)],'reported.ag'),transfer=new DataTransfer(),
            input=document.getElementById('import'),size=Object.getOwnPropertyDescriptor(Blob.prototype,'size');
          transfer.items.add(file);input.files=transfer.files;
          Object.defineProperty(Blob.prototype,'size',{...size,get(){return this.name==='reported.ag'?2*1024**3+1:size.get.call(this);}});
          try{await input.onchange();return {name:pro.getProject().layers[0].name,status:document.getElementById('status').textContent};}
          finally{Object.defineProperty(Blob.prototype,'size',size);}
        }""")
        assert reported["name"] == "No scene-size cap", reported
        page.locator("#import").set_input_files({"name": "invalid.ag", "mimeType": "application/json", "buffer": b"not JSON"})
        page.wait_for_function("() => document.getElementById('status').textContent==='Open: not an Audiograph scene'")
        assert page.evaluate("() => pro.getProject().layers[0].name") == "No scene-size cap"
        page.reload()
        page.wait_for_load_state("networkidle")
        large.wait_for(state="attached")
        page.locator("#templates").click()
        large.locator(".tpl-name").click()
        page.wait_for_function("() => pro.getProject().layers[0].nodes.filter(n=>n.type==='lut').length===3")
        page.locator("#templates").click()
        legacy.locator(".tpl-name").click()
        replace_dialog = lambda dialog: dialog.accept("Large" if dialog.type == "prompt" else "")
        page.on("dialog", replace_dialog)
        page.locator("#save").select_option("template")
        page.wait_for_function("""async() => {
          const {loadUserTemplates}=await import('./template-store.js'),all=await loadUserTemplates();
          return all.Large.layers[0].nodes.length===2;
        }""")
        page.remove_listener("dialog", replace_dialog)
        page.locator("#templates").click()
        page.once("dialog", lambda dialog: dialog.accept())
        large.locator(".tpl-x").click()
        large.wait_for(state="detached")
        page.reload()
        page.wait_for_load_state("networkidle")
        legacy.wait_for(state="attached")
        assert large.count() == 0
        migration = page.evaluate("""async() => {
          const module=await import('./template-store.js'),original=IDBObjectStore.prototype.put;
          localStorage.setItem('audiograph-pro-user-templates',JSON.stringify({Kept:{format:'fixture'}}));
          IDBObjectStore.prototype.put=function(value,key){
            const request=original.call(this,value,key);
            if(key==='Kept')this.transaction.abort();
            return request;
          };
          try{
            let failed=false;try{await module.loadUserTemplates();}catch(error){failed=true;}
            return {failed,kept:localStorage.getItem('audiograph-pro-user-templates')!==null};
          }finally{IDBObjectStore.prototype.put=original;localStorage.removeItem('audiograph-pro-user-templates');}
        }""")
        assert migration == {"failed": True, "kept": True}, migration
        assert not errors, errors
        print("ok - Full-quota templates, >6 MB scene save/open and bundles, no scene-size cap, invalid-file handling and migration recovery")
    finally:
        browser.close()
