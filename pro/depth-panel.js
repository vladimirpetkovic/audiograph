import * as ui from './ui.js';
import {DEPTH_URL,DEPTH_DEFAULTS,DepthClient,DepthRenderer,depthKey,depthMatches,cameraPointNear,calibrateDepth,cleanDepth} from './depth.js';

const TARGETS=[[.2,.2],[.5,.8],[.8,.2],[.2,.8],[.5,.2],[.8,.8],[.2,.5],[.8,.5],[.5,.5]];
export class DepthInput{
  constructor({getSettings,getTexture=()=>null,edit,message,client,onConnect=()=>{},onDisconnect=()=>{},onCalibrate=()=>{},
    onProjector=()=>{},getOutputIssue=()=>''}){
    this.getSettings=getSettings;this.edit=edit;this.message=message;
    this.getTexture=getTexture;this.meshView={yaw:15,pitch:-10,distance:1};this.meshDrag=null;
    this.client=client||new DepthClient(()=>this.update());this.onConnect=onConnect;this.onDisconnect=onDisconnect;this.onCalibrate=onCalibrate;
    this.onProjector=onProjector;this.getOutputIssue=getOutputIssue;
    this.renderer=null;this.calibrating=null;this.surfaceCanvas=null;
    this.lastPreview=0;this.displayed=null;this.displayedMirrored=false;this.reason='';this.calibrationError='';this.depthWaitError='';this.status=null;this.preview=null;
    this.url=localStorage.getItem('agpro.depth.url')||DEPTH_URL;
    this.dialog=null;this.largePreview=null;this.largeStatus=null;this.pointControls=null;this.viewControls=[];this.flipControls=[];this.meshControls=[];
  }
  settings(){return this.getSettings()||DEPTH_DEFAULTS;}
  previewMirrored(){return localStorage.getItem('agpro.depth.previewMirror')==='1';}
  previewMode(){
    const mode=localStorage.getItem('agpro.depth.previewMode');
    if(mode==='mesh'&&!this.calibrating)return 'mesh';
    return this.client.wantRgb!==false&&this.client.cameraFrame?.rgb&&mode!=='depth'?'camera':'depth';
  }
  pointIndex(){return this.calibrating?.retry??this.calibrating?.points.length??0;}
  refreshPreview(){this.lastPreview=-Infinity;this.updatePreview();this.update();}
  cancel(){this.calibrating=null;this.calibrationError='';this.depthWaitError='';this.closePreview();this.update();}
  graphics(){return this.renderer||(this.renderer=new DepthRenderer());}
  set(patch,label){this.edit(cleanDepth({...this.settings(),...patch}),label);}
  active(){return this.client.running||this.settings().enabled||!!this.calibrating;}
  connect(){
    this.closePreview();
    this.onConnect(this.url);
    this.calibrating=null;this.calibrationError='';this.displayed=null;this.renderer?.clearBackground();
    this.client.connect(this.url);localStorage.setItem('agpro.depth.url',this.url);
  }
  disconnect(){this.closePreview();this.onDisconnect();this.calibrating=null;this.calibrationError='';this.displayed=null;this.client.disconnect();this.renderer?.clearBackground();}
  update(){
    if(this.depthWaitError&&this.client.fresh()&&(!this.calibrating||
      this.displayed&&performance.now()-this.displayed.receivedAt+this.displayed.ageBound<500)){
      if(this.calibrationError===this.depthWaitError)this.calibrationError='';
      if(this.calibrating?.error===this.depthWaitError)this.calibrating.error='';
      this.depthWaitError='';
    }
    for(const root of this.viewControls)for(const b of root.querySelectorAll('button')){
      const on=b.dataset.value===this.previewMode();b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
      b.disabled=b.dataset.value==='camera'&&this.settings().enabled&&!this.calibrating||b.dataset.value==='mesh'&&!!this.calibrating;
      if(b.dataset.value==='camera')b.title=this.settings().enabled&&!this.calibrating?'Camera preview pauses during projection':'Camera image available after connecting';
    }
    for(const b of this.flipControls){const on=this.previewMirrored();b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));}
    for(const b of this.meshControls){b.hidden=this.previewMode()!=='mesh';b.disabled=!!this.calibrating;}
    for(const b of this.pointControls?.querySelectorAll('button')||[]){
      const i=Number(b.dataset.depthPoint)-1;b.disabled=!this.calibrating||i>=this.calibrating.points.length;
      b.classList.toggle('on',!!this.calibrating&&i===this.pointIndex());
    }
    if(this.pointControls)this.pointControls.hidden=!this.calibrating;
    if(this.dialogTitle){
      const title=this.calibrating?'Depth calibration':'Live depth';
      this.dialogTitle.textContent=title;this.dialog.setAttribute('aria-label',title);
    }
    const statuses=[this.status,this.largeStatus].filter(s=>s?.isConnected);if(!statuses.length)return;
    const c=this.client,f=c.frame;
    const base=c.fresh()?`${f.source==='synthetic'?'Synthetic':'Live'} · ${f.width}×${f.height} · age ≤ ${Math.round(f.ageBound+performance.now()-f.receivedAt)} ms${c.detailUnsupported?' · update USB bridge for full detail':''}`:c.note;
    const instruction=this.previewMode()==='camera'?'click projected X in camera view':'click board center in depth view';
    const text=this.calibrating?`Point ${this.pointIndex()+1}/9 · ${this.calibrating.error||this.reason||instruction}`:
      this.calibrationError||this.reason||base;
    for(const status of statuses){if(status.textContent!==text)status.textContent=text;status.classList.toggle('error',!!(this.calibrating?.error||this.calibrationError));}
    if(this.backButton){this.backButton.disabled=!this.calibrating?.points.length;this.backButton.hidden=!this.calibrating;}
    if(this.restartButton)this.restartButton.textContent=this.calibrating?'Restart':'Calibrate';
  }
  begin(width,height,projectors=1){
    this.depthWaitError='';
    try{
      if(projectors!==1)throw Error('Live depth requires one projector');
      // Freshness is enforced for targets and samples; initialization only needs camera metadata.
      if(this.client.state!=='connected'||!this.client.frame){
        this.depthWaitError=this.client.state==='connected'?'Waiting for depth: '+this.client.note:
          "Connect the phone's depth stream first";
        throw Error(this.depthWaitError);
      }
      this.onCalibrate();
    }catch(error){
      this.calibrationError=error.message;if(this.calibrating)this.calibrating.error=error.message;
      this.update();throw error;
    }
    this.client.wantRgb=true;this.client.nextRgbAt=0;
    this.calibrating={points:[],key:depthKey(this.client.frame),aspect:width/height,error:'',retry:null};this.calibrationError='';
    this.reason=this.client.fresh()?'':'Waiting for a newer depth frame';
    this.message('Align a matte target with each cross; use at least three different distances');
    this.openPreview(width,height,projectors);
    this.update();
  }
  sample(x,y){
    const f=this.displayed,c=this.calibrating;
    if(!c)return;
    const outputIssue=this.getOutputIssue();if(outputIssue)throw Error(outputIssue);
    if(!this.client.fresh()||!f||performance.now()-f.receivedAt+f.ageBound>=500){
      this.depthWaitError='Waiting for a newer camera/depth frame';throw Error(this.depthWaitError);
    }
    if(!depthMatches(f,c.key))throw Error('Depth camera changed; restart calibration');
    const p=cameraPointNear(f,Math.max(0,Math.min(f.width-1,x)),Math.max(0,Math.min(f.height-1,y)));
    if(!p)throw Error('No depth near click; choose a solid part of the board');
    c.error='';
    const index=this.pointIndex();c.points[index]=[...p,...TARGETS[index]];c.retry=null;
    if(c.points.length===TARGETS.length){
      let result;
      try{result=calibrateDepth(c.points);}
      catch(error){c.retry=Number.isInteger(error.pointIndex)?error.pointIndex:(index+1)%TARGETS.length;c.error=error.message;this.update();throw error;}
      this.calibrating=null;this.closePreview();
      this.set({enabled:false,calibration:{...result,key:c.key,aspect:c.aspect,points:c.points}},'Depth calibrated');
      this.message(`Depth calibrated · error ${(result.rms*100).toFixed(2)}% · enable Projection to test`);
    }
    this.update();
  }
  panel(root,{width,height,projectors=1,embedded=false}){
    this.closePreview();this.viewControls=[];this.flipControls=[];this.meshControls=[];
    const s=this.settings(),parts=embedded?{root:ui.el('div','map-sub')}:ui.panel({id:'map.depth',title:'Live depth',open:false});
    const section=parts.root,body=parts.body||section;section.dataset.depthPanel='';root.append(section);
    const url=ui.el('input');url.type='text';url.value=this.url;url.dataset.property='depthURL';url.setAttribute('aria-label','Depth bridge');
    url.onchange=()=>{this.url=url.value.trim();};body.append(ui.field('Bridge',url));
    const row=ui.el('div','map-actions');body.append(row);
    const button=(parent,label,property,fn,title)=>{
      const b=ui.el('button','mbtn',label);b.type='button';b.dataset.property=property;if(title)b.title=title;
      b.onclick=()=>{try{fn();}catch(error){this.message(error.message,true);}};parent.append(b);return b;
    };
    button(row,'Connect','depthConnect',()=>this.connect());
    button(row,'Disconnect','depthDisconnect',()=>this.disconnect());
    this.previewControls(body,{width,height,projectors});
    const status=this.status=ui.el('div','depth-status');status.setAttribute('role','status');body.append(status);
    const cv=this.preview=ui.el('canvas');cv.width=256;cv.height=192;cv.style.cssText='width:100%;height:auto;display:block;background:#000;cursor:crosshair';cv.setAttribute('aria-label','Live depth view');
    this.bindPreview(cv);body.append(cv);
    body.append(ui.field('Mapping',ui.chips({options:[['mesh','3D mesh'],['mask','Mask']],value:s.mapping,property:'depthMapping',
      onChange:mapping=>this.set({mapping},'Depth mapping')})));
    if(s.mapping==='mesh'){
      const placement=ui.el('div','map-depth-placement');body.append(placement);
      for(const [key,label,min,max,step] of [['textureScale','Scale',.05,8,.05],['textureX','X',-2,2,.01],['textureY','Y',-2,2,.01],['textureRotation','Rotate',-180,180,1]]){
        const input=ui.el('input');Object.assign(input,{type:'number',min,max,step,value:s[key]});input.dataset.property='depth'+key;
        input.onchange=()=>{try{this.set({[key]:Number(input.value)},'Depth texture '+label);}catch(error){input.value=s[key];this.message(error.message,true);}};
        placement.append(ui.field(label,input));
      }
    }
    body.append(ui.field('Projection',ui.toggle({value:s.enabled,property:'depthEnabled',labels:['On','Off'],
      onChange:v=>{
        if(v&&projectors!==1){this.message('Live depth requires one projector',true);return;}
        if(v&&!s.calibration){this.message('Calibrate depth before enabling projection',true);return;}
        if(v&&!this.client.fresh()){this.message('Connect a fresh depth stream first',true);return;}
        this.set({enabled:v},v?'Depth projection on':'Depth projection off');
      }})));
    const isolation=ui.el('select');isolation.dataset.property='depthIsolation';
    for(const [id,label] of [['range','Depth range'],['background','Empty-room subtraction'],['person','Provider person mask']])isolation.append(new Option(label,id));
    isolation.value=s.isolation;isolation.onchange=()=>this.set({isolation:isolation.value},'Depth isolation');body.append(ui.field('Isolate',isolation));
    for(const [key,label,min,max,step] of [['near','Near · m',.1,20,.05],['far','Far · m',.11,30,.05],['edge','Edge gap · m',.01,1,.01],
      ['inset','Inset · px',0,5,1],['softness','Softness · px',0,8,.5],['difference','Background gap · m',.02,1,.01]]){
      if(key==='difference'&&s.isolation!=='background')continue;
      const n=ui.el('input');Object.assign(n,{type:'number',min,max,step,value:s[key]});n.dataset.property='depth'+key;
      n.onchange=()=>{
        try{this.set({[key]:Number(n.value)},'Depth '+label);}
        catch(error){n.value=s[key];this.message(error.message,true);}
      };body.append(ui.field(label,n));
    }
    const controls=ui.el('div','map-actions');body.append(controls);
    button(controls,'Capture room','depthBackground',()=>{
      if(!this.client.fresh())throw Error('Connect a fresh depth stream first');
      this.graphics().capture(this.client.frame);this.reason='';this.message('Empty-room depth captured');this.update();
    },'Capture the empty room with nobody in the performance area; repeat after moving the camera');
    button(controls,'Calibrate','depthCalibrate',()=>this.begin(width,height,projectors),'Nine point pairs at varied distances: place a matte target in each projected cross, then click it in the depth view');
    button(controls,'Cancel','depthCancel',()=>this.cancel());
    button(controls,'Clear','depthClear',()=>{this.cancel();this.set({enabled:false,calibration:null},'Depth calibration cleared');});
    this.update();
  }
  previewControls(root,{width,height,projectors},expanded=false){
    const modes=ui.chips({options:[['mesh','Mesh'],['camera','Camera'],['depth','Depth']],value:this.previewMode(),property:'depthView',
      onChange:mode=>{localStorage.setItem('agpro.depth.previewMode',mode);this.refreshPreview();}});
    this.viewControls.push(modes);root.append(ui.field('View',modes));
    const row=ui.el('div','map-actions');root.append(row);
    const flip=ui.el('button','mbtn','Flip view');flip.type='button';flip.dataset.property='depthFlipView';flip.title='Flip only the camera/depth preview left to right';
    flip.onclick=()=>{localStorage.setItem('agpro.depth.previewMirror',this.previewMirrored()?'0':'1');this.refreshPreview();};this.flipControls.push(flip);row.append(flip);
    if(!expanded){
      const large=ui.el('button','mbtn','Enlarge');large.type='button';large.dataset.property='depthEnlarge';
      large.onclick=()=>this.openPreview(width,height,projectors);row.append(large);
    }
    const reset=ui.el('button','mbtn','Reset 3D view');reset.type='button';reset.dataset.property='depthMeshReset';
    reset.onclick=()=>{this.meshView={yaw:15,pitch:-10,distance:1};this.renderer?.resetPreviewView();
      localStorage.setItem('agpro.depth.previewMode','mesh');this.refreshPreview();};
    this.meshControls.push(reset);row.append(reset);
  }
  bindPreview(cv){
    cv.onclick=e=>this.clickPreview(e);
    cv.onpointerdown=e=>{
      if(this.previewMode()!=='mesh'||this.calibrating)return;
      e.preventDefault();cv.setPointerCapture(e.pointerId);this.meshDrag={id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    cv.onpointermove=e=>{
      const drag=this.meshDrag;if(!drag||drag.id!==e.pointerId||!cv.hasPointerCapture(e.pointerId))return;
      this.meshView.yaw+=(e.clientX-drag.x)*.35;
      this.meshView.pitch=Math.max(-75,Math.min(75,this.meshView.pitch+(e.clientY-drag.y)*.35));
      drag.x=e.clientX;drag.y=e.clientY;this.lastPreview=-Infinity;
    };
    cv.onpointerup=cv.onpointercancel=()=>{this.meshDrag=null;};
    cv.addEventListener('wheel',e=>{
      if(this.previewMode()!=='mesh'||this.calibrating)return;
      e.preventDefault();this.meshView.distance=Math.max(.25,Math.min(8,this.meshView.distance*Math.exp(e.deltaY*.001)));
      this.lastPreview=-Infinity;
    },{passive:false});
  }
  clickPreview(e){
    const r=e.currentTarget.getBoundingClientRect(),f=this.displayed;
    try{
      if(!this.calibrating)return;
      if(!f){this.depthWaitError='Waiting for a newer camera/depth frame';throw Error(this.depthWaitError);}
      const x=Math.floor((e.clientX-r.left)/r.width*f.width),y=Math.floor((e.clientY-r.top)/r.height*f.height);
      this.sample(this.displayedMirrored?f.width-1-x:x,y);
    }catch(error){
      if(this.calibrating)this.calibrating.error=error.message;else this.calibrationError=error.message;
      this.message(error.message,true);this.update();
    }
  }
  openPreview(width,height,projectors=1){
    if(this.dialog?.open)return;
    const title=this.calibrating?'Depth calibration':'Live depth';
    const dialog=this.dialog=ui.el('dialog','ag-dialog depth-dialog');dialog.setAttribute('aria-label',title);
    const head=ui.el('div','depth-dialog-head');this.dialogTitle=ui.el('strong','',title);head.append(this.dialogTitle);
    const close=ui.el('button','mbtn','Close');close.type='button';close.onclick=()=>this.cancel();head.append(close);dialog.append(head);
    this.previewControls(dialog,{width,height,projectors},true);
    this.largeStatus=ui.el('div','depth-status');this.largeStatus.setAttribute('role','status');dialog.append(this.largeStatus);
    const cv=this.largePreview=ui.el('canvas','depth-large-preview');cv.setAttribute('aria-label','Calibration camera view');this.bindPreview(cv);dialog.append(cv);
    const points=this.pointControls=ui.el('div','map-actions');dialog.append(points);
    for(let i=0;i<TARGETS.length;i++){
      const b=ui.el('button','mbtn',String(i+1));b.type='button';b.dataset.depthPoint=String(i+1);b.title='Redo point '+(i+1);
      b.onclick=()=>{if(this.calibrating&&i<this.calibrating.points.length){this.calibrating.retry=i;this.calibrating.error='';this.update();}};points.append(b);
    }
    const actions=ui.el('div','map-actions');dialog.append(actions);
    const button=(label,property,fn)=>{
      const b=ui.el('button','mbtn',label);b.type='button';b.dataset.property=property;b.onclick=()=>{try{fn();}catch(error){this.message(error.message,true);}};actions.append(b);return b;
    };
    button('Show output','depthShowOutput',()=>{
      this.onProjector();if(this.calibrating)this.calibrating.error='';this.calibrationError='';this.reason='';this.update();
    }).title='Move the output window to the projector and double-click for fullscreen';
    this.backButton=button('Back','depthBack',()=>{if(this.calibrating){this.calibrating.points.pop();this.calibrating.retry=null;this.calibrating.error='';this.update();}});
    this.restartButton=button(this.calibrating?'Restart':'Calibrate','depthRestart',()=>this.begin(width,height,projectors));
    button('Cancel','depthDialogCancel',()=>this.cancel());
    dialog.oncancel=()=>{this.calibrating=null;this.update();};
    dialog.onclose=()=>{if(this.dialog===dialog)this.closePreview();};
    document.body.append(dialog);dialog.showModal();this.refreshPreview();
  }
  closePreview(){
    const dialog=this.dialog;this.dialog=null;this.dialogTitle=null;this.largePreview=null;this.largeStatus=null;this.pointControls=null;this.backButton=null;this.restartButton=null;
    if(dialog){dialog.close();dialog.remove();}
    this.viewControls=this.viewControls.filter(c=>c.isConnected);this.flipControls=this.flipControls.filter(c=>c.isConnected);
  }
  updatePreview(){
    const s=this.settings(),f=this.previewMode()==='camera'?this.client.cameraFrame:this.client.frame;
    const previews=[this.preview,this.largePreview].filter(p=>p?.isConnected);
    if(previews.length&&performance.now()-this.lastPreview>100){
      this.lastPreview=performance.now();
      for(const p of previews)p.getContext('2d').clearRect(0,0,p.width,p.height);
      if(this.client.fresh()&&f&&performance.now()-f.receivedAt+f.ageBound<500){
        try{
          const mode=this.previewMode(),large=this.largePreview?.isConnected,c=mode==='mesh'?this.graphics().drawMeshPreview(f,s,
            {...this.meshView,width:large?800:360,height:large?600:270,texture:s.mapping==='mesh'?this.getTexture():null}):
            this.graphics().drawPreview(f,s,{camera:mode==='camera'});
          const mirrored=this.previewMirrored();
          for(const p of previews){
            p.dataset.view=mode;p.style.cursor=mode==='mesh'?'grab':'crosshair';p.style.touchAction=mode==='mesh'?'none':'auto';
            if(p.width!==c.width||p.height!==c.height){p.width=c.width;p.height=c.height;}
            if(p===this.largePreview){const aspect=c.width/c.height;p.style.width=`min(100%, calc(${85*aspect}dvh / var(--uiz) - ${240*aspect}px))`;}
            const x=p.getContext('2d');x.save();if(mirrored){x.translate(p.width,0);x.scale(-1,1);}x.drawImage(c,0,0);x.restore();
          }
          this.displayed=f;this.displayedMirrored=mirrored;
        }catch(error){this.reason=error.message;this.message(error.message,true);}
      }else this.displayed=null;
    }
  }
  output(ctx,width,height,{offline=false,projectors=1,transparent=false}={}){
    const s=this.settings(),f=this.client.frame;this.reason='';this.updatePreview();
    const black=()=>{
      ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      if(transparent)ctx.clearRect(0,0,width,height);
      else{ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);}
    };
    if((s.enabled||this.calibrating)&&projectors!==1){
      black();this.reason='Projection blanked: live depth requires one projector';this.update();return;
    }
    if(this.calibrating){
      black();
      const outputIssue=this.getOutputIssue();
      if(outputIssue)this.reason='Calibration paused: '+outputIssue;
      else if(!offline&&this.client.fresh()&&depthMatches(f,this.calibrating.key)&&Math.abs(width/height-this.calibrating.aspect)<.001){
        const [u,v]=TARGETS[this.pointIndex()],x=u*width,y=v*height;
        const r=Math.max(16,width*.015);ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(3,width/320);
        ctx.beginPath();ctx.moveTo(x-r,y);ctx.lineTo(x+r,y);ctx.moveTo(x,y-r);ctx.lineTo(x,y+r);ctx.stroke();
      }else this.reason=!this.client.fresh()?'Waiting for a newer depth frame':'Calibration paused: matching camera/output required';
    }else if(s.enabled){
      if(offline)this.reason='Live depth is unavailable during offline export';
      else if(!this.client.fresh()){
        const c=this.client;
        if(!c.running)this.reason='Projection blanked: disconnected; click Connect';
        else if(c.state!=='connected'||!c.frame)this.reason='Projection blanked: '+c.note;
        else if(c.frame.ageMs>=500)this.reason=`Projection blanked: phone depth is stale (${Math.round(c.age())} ms)`;
        else this.reason=`Projection blanked: depth stale (${Math.round(c.age())} ms); try lower output resolution`;
      }
      else if(!s.calibration||!depthMatches(f,s.calibration.key)||Math.abs(width/height-s.calibration.aspect)>.001)this.reason='Projection blanked: recalibrate this camera/output';
      else if(s.isolation==='person'&&!f.mask)this.reason='Projection blanked: provider has no person mask';
      else if(s.isolation==='background'&&(!this.renderer?.background||!depthMatches(f,this.renderer.background.key)))
        this.reason='Projection blanked: capture the empty room';
      if(this.reason)black();
      else try{
        if(s.mapping==='mesh')this.graphics().applyMesh(ctx,f,s,width,height,{transparent});
        else this.graphics().apply(ctx,f,s,width,height,{transparent});
        if(!this.client.fresh()){
          black();this.reason=`Projection blanked: depth stale (${Math.round(this.client.age())} ms); try lower output resolution`;
        }
      }
      catch(error){black();this.reason=error.message;this.message(error.message,true);}
    }
    this.update();
  }
  renderSurface(ctx,s,image,width,height,options){
    if(!this.settings().enabled||!image)return;
    const c=this.surfaceCanvas||(this.surfaceCanvas=document.createElement('canvas'));
    if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
    const x=c.getContext('2d');x.clearRect(0,0,width,height);x.drawImage(image,0,0,width,height);
    this.output(x,width,height,{...options,transparent:true});
    ctx.save();ctx.globalAlpha=s.opacity;ctx.globalCompositeOperation='lighter';ctx.drawImage(c,0,0);ctx.restore();
  }
  dispose(){this.closePreview();this.renderer?.dispose();this.renderer=null;this.preview=null;this.status=null;this.surfaceCanvas=null;}
}
