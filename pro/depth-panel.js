import * as ui from './ui.js';
import {DEPTH_URL,DEPTH_DEFAULTS,DepthClient,DepthRenderer,depthKey,depthMatches,cameraPointNear,calibrateDepth,cleanDepth} from './depth.js';

const TARGETS=[[.2,.2],[.5,.8],[.8,.2],[.2,.8],[.5,.2],[.8,.8],[.2,.5],[.8,.5],[.5,.5]];
export class DepthInput{
  constructor({getSettings,edit,message,client,onConnect=()=>{},onDisconnect=()=>{},onCalibrate=()=>{}}){
    this.getSettings=getSettings;this.edit=edit;this.message=message;
    this.client=client||new DepthClient(()=>this.update());this.onConnect=onConnect;this.onDisconnect=onDisconnect;this.onCalibrate=onCalibrate;
    this.renderer=null;this.calibrating=null;this.surfaceCanvas=null;
    this.lastPreview=0;this.displayed=null;this.reason='';this.calibrationError='';this.status=null;this.preview=null;
    this.url=localStorage.getItem('agpro.depth.url')||DEPTH_URL;
  }
  settings(){return this.getSettings()||DEPTH_DEFAULTS;}
  graphics(){return this.renderer||(this.renderer=new DepthRenderer());}
  set(patch,label){this.edit(cleanDepth({...this.settings(),...patch}),label);}
  active(){return this.client.running||this.settings().enabled||!!this.calibrating;}
  connect(){
    this.onConnect(this.url);
    this.calibrating=null;this.calibrationError='';this.displayed=null;this.renderer?.clearBackground();
    this.client.connect(this.url);localStorage.setItem('agpro.depth.url',this.url);
  }
  disconnect(){this.onDisconnect();this.calibrating=null;this.calibrationError='';this.displayed=null;this.client.disconnect();this.renderer?.clearBackground();}
  update(){
    if(!this.status?.isConnected)return;
    const c=this.client,f=c.frame;
    const base=c.fresh()?`${f.source==='synthetic'?'Synthetic':'Live'} · ${f.width}×${f.height} · age ≤ ${Math.round(f.ageBound+performance.now()-f.receivedAt)} ms`:c.note;
    const text=this.calibrating?`Point ${this.calibrating.points.length+1}/9 · ${this.calibrating.error||this.reason||'click board center in phone view'}`:
      this.calibrationError||this.reason||base;
    if(this.status.textContent!==text)this.status.textContent=text;
  }
  begin(width,height,projectors=1){
    if(projectors!==1)throw Error('Live depth requires one projector');
    if(!this.client.fresh())throw Error('Connect a fresh depth stream first');
    this.onCalibrate();
    this.calibrating={points:[],key:depthKey(this.client.frame),aspect:width/height,error:''};this.calibrationError='';
    this.reason='';this.message('Align a matte target with each cross; use at least three different distances');
    this.update();
  }
  sample(x,y){
    const f=this.displayed,c=this.calibrating;
    if(!c)return;
    if(!this.client.fresh()||!f||performance.now()-f.receivedAt+f.ageBound>=500)throw Error('Depth view is stale');
    if(!depthMatches(f,c.key))throw Error('Depth camera changed; restart calibration');
    const p=cameraPointNear(f,Math.max(0,Math.min(f.width-1,x)),Math.max(0,Math.min(f.height-1,y)));
    if(!p)throw Error('No depth near click; choose a solid part of the board');
    c.error='';
    c.points.push([...p,...TARGETS[c.points.length]]);
    if(c.points.length===TARGETS.length){
      let result;
      try{result=calibrateDepth(c.points);}
      catch(error){this.calibrationError=error.message;throw error;}
      finally{this.calibrating=null;}
      this.set({enabled:false,calibration:{...result,key:c.key,aspect:c.aspect,points:c.points}},'Depth calibrated');
      this.message(`Depth calibrated · error ${(result.rms*100).toFixed(2)}% · enable Projection to test`);
    }
    this.update();
  }
  panel(root,{width,height,projectors=1,embedded=false}){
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
    const status=this.status=ui.el('div','depth-status');status.setAttribute('role','status');body.append(status);
    const cv=this.preview=ui.el('canvas');cv.width=256;cv.height=192;cv.style.cssText='width:100%;height:auto;display:block;background:#000;cursor:crosshair';cv.setAttribute('aria-label','Live depth view');
    cv.onclick=e=>{
      const r=cv.getBoundingClientRect(),f=this.displayed;
      try{
        if(!this.calibrating)return;
        if(!f)throw Error('Waiting for a fresh phone depth view');
        this.sample(Math.floor((e.clientX-r.left)/r.width*f.width),Math.floor((e.clientY-r.top)/r.height*f.height));
      }catch(error){
        if(this.calibrating)this.calibrating.error=error.message;else this.calibrationError=error.message;
        this.message(error.message,true);this.update();
      }
    };body.append(cv);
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
    for(const [key,label,min,max,step] of [['near','Near · m',.1,20,.05],['far','Far · m',.11,30,.05],['edge','Edge gap · m',.01,1,.01],['inset','Inset · px',0,5,1],['difference','Background gap · m',.02,1,.01]]){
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
    button(controls,'Cancel','depthCancel',()=>{this.calibrating=null;this.calibrationError='';this.update();});
    button(controls,'Clear','depthClear',()=>{this.calibrating=null;this.calibrationError='';this.set({enabled:false,calibration:null},'Depth calibration cleared');});
    this.update();
  }
  updatePreview(){
    const s=this.settings(),f=this.client.frame;
    if(this.preview?.isConnected&&performance.now()-this.lastPreview>100){
      this.lastPreview=performance.now();
      const p=this.preview,x=p.getContext('2d');x.clearRect(0,0,p.width,p.height);
      if(this.client.fresh()){
        try{
          const c=this.graphics().drawPreview(f,s);if(p.width!==c.width||p.height!==c.height){p.width=c.width;p.height=c.height;}
          x.drawImage(c,0,0);this.displayed=f;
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
      if(!offline&&this.client.fresh()&&depthMatches(f,this.calibrating.key)&&Math.abs(width/height-this.calibrating.aspect)<.001){
        const [u,v]=TARGETS[this.calibrating.points.length],x=u*width,y=v*height;
        ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-12,y);ctx.lineTo(x+12,y);ctx.moveTo(x,y-12);ctx.lineTo(x,y+12);ctx.stroke();
      }else this.reason='Calibration paused: fresh matching depth required';
    }else if(s.enabled){
      if(offline)this.reason='Live depth is unavailable during offline export';
      else if(!this.client.fresh())this.reason='Projection blanked: depth stream stale or disconnected';
      else if(!s.calibration||!depthMatches(f,s.calibration.key)||Math.abs(width/height-s.calibration.aspect)>.001)this.reason='Projection blanked: recalibrate this camera/output';
      else if(s.isolation==='person'&&!f.mask)this.reason='Projection blanked: provider has no person mask';
      else if(s.isolation==='background'&&(!this.renderer?.background||!depthMatches(f,this.renderer.background.key)))this.reason='Projection blanked: capture the empty room';
      if(this.reason)black();
      else try{this.graphics().apply(ctx,f,s,width,height,{transparent});}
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
  dispose(){this.renderer?.dispose();this.renderer=null;this.preview=null;this.status=null;this.surfaceCanvas=null;}
}
