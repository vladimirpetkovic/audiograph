import {SCENES,SCENE_FILES} from './scenes.js?v=echo-v1';
import {ORIGINAL_PRESETS} from './templates.js';
import {readUserTemplates} from './template-store.js';
import {describeTemplate,learnTemplates} from './inspiration.js?v=native-v1';

const builtins=new Map();
async function builtin(name){
  if(!builtins.has(name))builtins.set(name,(async()=>{
    let project;
    if(SCENE_FILES[name]){
      const response=await fetch(new URL(SCENE_FILES[name],import.meta.url));
      if(!response.ok)throw Error(`HTTP ${response.status}`);
      project=await response.json();
    }else project=SCENES.find(([title])=>title===name)?.[1]||ORIGINAL_PRESETS.find(p=>p.name===name);
    return describeTemplate({id:'builtin:'+name,name,source:'builtin',project});
  })().catch(error=>{builtins.delete(name);throw error;}));
  return builtins.get(name);
}
let pending=null,running=false;
self.onmessage=async({data})=>{
  pending=data;if(running)return;running=true;
  try{
    while(pending){
      const job=pending;pending=null;
      const records=[],errors=[];
      for(const name of job.names){
        try{records.push(await builtin(name));}
        catch(error){errors.push(name+': '+error.message);}
      }
      try{
        const templates=await readUserTemplates();
        for(const [name,project] of Object.entries(templates)){
          try{records.push(describeTemplate({id:'user:'+name,name,source:'user',project}));}
          catch(error){errors.push(name+': '+error.message);}
        }
      }catch(error){errors.push('Saved templates: '+error.message);}
      if(!pending)self.postMessage({id:job.id,revision:job.revision,records,language:learnTemplates(records),errors});
    }
  }finally{running=false;}
};
