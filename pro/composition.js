// Pure authored-template grammar. No catalog snapshot, rendering, storage or generated assets.
import {TYPES,HIDDEN_MODES,LIMITS,validate,isEngine,resolveOut,portType,compatible} from './graph.js';
import {BLOCKED_MODES,rng} from './autopilot.js';
import {planningCatalog} from './planner.js';

const copy=value=>structuredClone(value);
const MAX_LAYERS=LIMITS.layers;
const recipeHeroes=new Set(planningCatalog({rules:[],references:[],recipes:[]}).heroes.map(h=>h.id));
const visualTypes=new Set(['shape','image','visual','source','object3d']);
const sourceNode=n=>isEngine(n.type)||TYPES[n.type]?.category==='waveforms'||
  TYPES[n.type]?.group==='Environments'||['image','video','camera','computer','shader'].includes(n.type);
const modeOf=n=>n.type==='cloner'?'simcloner':isEngine(n.type)?n.props?.mode||n.type:n.type;
const nodesOf=p=>(Array.isArray(p?.layers)?p.layers:[])
  .flatMap(g=>Array.isArray(g?.nodes)?g.nodes:[]).filter(n=>n&&typeof n==='object');
function exclusion(project){
  for(const n of nodesOf(project)){
    const mode=modeOf(n);
    if(BLOCKED_MODES.includes(mode))return `Blocked visual mode: ${mode} (Sine, Fractal and Cellular are excluded)`;
    if(HIDDEN_MODES.has(mode))return `Retired visual mode: ${mode}`;
  }
  return '';
}
function upstream(graph,root,visualOnly=false){
  const found=new Set(),pending=[root],byId=new Map(graph.nodes.map(n=>[n.id,n]));
  while(pending.length){
    const id=pending.pop();if(found.has(id))continue;
    found.add(id);
    for(const e of graph.edges)if(e.to===id&&(!visualOnly||
      visualTypes.has(resolveOut(graph,byId.get(e.from),e.out))&&visualTypes.has(portType(byId.get(e.to),e.input))))
      pending.push(e.from);
  }
  return found;
}
function liveVisuals(graph){
  if(!graph.visible||graph.opacity===0)return new Set();
  const output=graph.nodes.find(n=>n.type==='output');
  return output?upstream(graph,output.id,true):new Set();
}
function hasVisual(graph,root){
  const ids=upstream(graph,root,true);
  return graph.nodes.some(n=>ids.has(n.id)&&sourceNode(n)&&!n.bypass&&n.props.compOpacity!==0);
}
function authoredHeroes(project){
  return project.layers.flatMap(g=>{
    const connected=liveVisuals(g);
    return g.nodes.filter(n=>connected.has(n.id)&&sourceNode(n)).map(modeOf).filter(mode=>recipeHeroes.has(mode));
  });
}
function summary(project){
  const nodes=nodesOf(project),sources=nodes.filter(sourceNode);
  return {features:[...new Set(nodes.map(n=>n.type))].sort(),
    modes:[...new Set(sources.map(modeOf))].sort(),voices:sources.length,
    merges:nodes.filter(n=>n.type==='merge').length,layers:project?.layers?.length||0,nodes:nodes.length,
    edges:(project?.layers||[]).reduce((sum,g)=>sum+(g.edges?.length||0),0)};
}

/**
 * Index every built-in/user template; ineligible entries remain visible with a reason.
 * project is a detached, migrated graph.validate result, or null on invalid input.
 * summary: {features:string[], modes:string[], voices, merges, layers, nodes, edges}.
 */
export function indexTemplate({id,name,source,project}){
  let clean=null,reason=exclusion(project);
  try{clean=validate(copy(project));}catch(error){reason||= `Invalid project: ${error.message}`;}
  if(clean)reason||=exclusion(clean);
  reason||=clean.layers.some(g=>{
    const live=liveVisuals(g);
    return g.nodes.some(n=>live.has(n.id)&&sourceNode(n)&&!n.bypass&&n.props.compOpacity!==0);
  })?'':'No connected visual reaches a visible Output';
  if(clean&&!reason&&!authoredHeroes(clean).length)reason='No connected authored hero is representable in the planner recipe schema';
  return {id,name,source,project:clean,summary:summary(clean),eligible:!reason,reason};
}

// Ignore color-only differences: grafting a different palette alone is not crossover.
function signature(graph,root){
  const byId=new Map(graph.nodes.map(n=>[n.id,n])),closure=upstream(graph,root);
  const uncolored=id=>{
    const n=byId.get(id),edge=graph.edges.find(e=>e.to===id&&visualTypes.has(portType(n,e.input)));
    return TYPES[n.type].category==='color'&&edge?uncolored(edge.from):n;
  };
  const tag=n=>[n.type,sourceNode(n)?modeOf(n):'',n.type==='cloner'?n.props.layout:'',
    n.type==='waveform3d'?n.props.render:''].join(':');
  const nodes=graph.nodes.filter(n=>closure.has(n.id)&&TYPES[n.type].category!=='color');
  return JSON.stringify([tag(uncolored(root)),nodes.map(tag).sort(),
    graph.edges.filter(e=>closure.has(e.to)&&TYPES[byId.get(e.to).type].category!=='color')
      .map(e=>[tag(uncolored(e.from)),tag(byId.get(e.to)),e.input]).sort()]);
}
function cuts(project,targets=false){
  return project.layers.flatMap((graph,layer)=>{
    const live=liveVisuals(graph),byId=new Map(graph.nodes.map(n=>[n.id,n]));
    return graph.edges.filter(e=>{
      const n=byId.get(e.to),type=resolveOut(graph,byId.get(e.from),e.out);
      return live.has(e.to)&&visualTypes.has(type)&&['shape','image','visual'].includes(portType(n,e.input))&&
        (!targets||n.type!=='output'&&!sourceNode(n))&&hasVisual(graph,e.from);
    }).map(edge=>({layer,edge,graph,signature:signature(graph,edge.from),
      priority:byId.get(edge.to).type==='merge'?0:1}));
  });
}
function freshIds(project){
  const used=new Set(project.layers.flatMap(g=>[g.id,...g.nodes.map(n=>n.id)]));let i=0;
  return ()=>{let id;do{id='cx'+i++;}while(used.has(id));used.add(id);return id;};
}
function graft(project,target,donor){
  const trial=copy(project),graph=trial.layers[target.layer],edge=target.edge;
  const closure=upstream(graph,edge.from),preserve=new Set();
  const cut=graph.edges.find(e=>e.to===edge.to&&e.input===edge.input);
  // Shared masks, audio, object sources and controls still used by a sibling stay intact.
  for(const e of graph.edges)if(e!==cut&&
    closure.has(e.from)&&!closure.has(e.to))
    for(const id of upstream(graph,e.from))preserve.add(id);
  const removed=new Set([...closure].filter(id=>!preserve.has(id)));
  graph.nodes=graph.nodes.filter(n=>!removed.has(n.id));
  graph.edges=graph.edges.filter(e=>!removed.has(e.from)&&!removed.has(e.to)&&!(e.to===edge.to&&e.input===edge.input));
  const donorIds=upstream(donor.graph,donor.edge.from),next=freshIds(trial);
  const ids=new Map(donor.graph.nodes.filter(n=>donorIds.has(n.id)).map(n=>[n.id,next()]));
  graph.nodes.push(...donor.graph.nodes.filter(n=>donorIds.has(n.id)).map(n=>({...copy(n),id:ids.get(n.id)})));
  graph.edges.push(...donor.graph.edges.filter(e=>donorIds.has(e.from)&&donorIds.has(e.to))
    .map(e=>({...copy(e),from:ids.get(e.from),to:ids.get(e.to)})));
  graph.edges.push({...copy(edge),from:ids.get(donor.edge.from),out:donor.edge.out});
  // In addition to graph.js's per-layer caps, composition bounds the whole project.
  const nodes=nodesOf(trial);
  if(nodes.length>LIMITS.nodes||trial.layers.reduce((n,g)=>n+g.edges.length,0)>LIMITS.edges||
    nodes.filter(n=>isEngine(n.type)).length>LIMITS.emitters)return null;
  return {project:validate(trial),operation:{op:'replaceBranch',layer:graph.id,
    target:{node:edge.to,input:edge.input,from:edge.from,out:edge.out},
    donorLayer:donor.graph.id,donorRoot:{node:donor.edge.from,out:donor.edge.out},
    nodes:Object.fromEntries(ids),removed:[...removed]}};
}
function shuffled(values,random){
  const result=values.slice();
  for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
function richness(project){
  const active=project.layers.flatMap(g=>{
    const live=liveVisuals(g);return g.nodes.filter(n=>live.has(n.id));
  });
  return active.filter(sourceNode).length*4+active.filter(n=>n.type==='merge').length*3+
    new Set(active.filter(n=>!sourceNode(n)&&!['output','merge'].includes(n.type)).map(n=>n.type)).size;
}
function recipe(project,name){
  const graph=project.layers.find(g=>liveVisuals(g).size),live=liveVisuals(graph);
  const palette=graph.nodes.find(n=>live.has(n.id)&&n.type==='palette');
  return {name:String(name).trim().slice(0,80)||'Template composition',hero:authoredHeroes(project)[0],
    palette:palette?(palette.props.mode==='solid'?[palette.props.solid,palette.props.solid]:
      palette.props.stops.map(s=>s.c)):['#000000','#ffffff'],properties:{},features:[]};
}
function candidate(project,entry,donor,operations=[]){
  const name=donor?`${entry.name} × ${donor.name}`:entry.name;
  return {project:copy(project),recipe:recipe(project,name),
    composition:{foundation:entry.id,...(donor&&{donor:donor.id}),operations:copy(operations)},
    foundation:{name:entry.name,project:copy(entry.project)}};
}

/**
 * Deterministic, nonmutating authored branch crossover; returns up to count candidates.
 * One exact foundation always comes first. Other candidates graft a complete typed
 * upstream motif, including its audio/masks/objects/controls, below retained foundation FX.
 * Explicit layers select complete matching foundations, never truncate/duplicate layers;
 * an unavailable count throws RangeError. No eligible foundation returns [] in auto mode.
 * Fresh foundations take precedence over every supplied recent/reserved ID (the
 * caller bounds history); within that pool, seeded
 * richness favors connected voices, compositing and feature diversity. Simple
 * templates remain available as donors and as foundations when richer ones are recent.
 * Baselines retain graph.js limits: 4 layers, 60 nodes/160 edges per layer and
 * 8 engine emitters per project. Crossover results additionally cap total nodes
 * at 60 and total edges at 160; larger valid authored baselines remain unchanged
 * and can still supply bounded upstream motifs to smaller foundations.
 * Authored code/media is copied verbatim, never synthesized. No viable novel graft means
 * fewer candidates, not palette churn or a playlist of unrelated templates.
 * recipe uses the planner HEROES catalog and only schema fields. Hero always names
 * a connected authored voice; arbitrary graph features stay in project, not the
 * planner's narrower feature whitelist. Planner owns authored-scene context policy.
 */
export function composeTemplates(entries,{seed=1,recent=[],count=3,layers='auto',webgpu=true}={}){
  if(!['auto','1','2','3','4'].includes(layers))throw new RangeError('layers must be auto, 1, 2, 3 or 4');
  if(!Number.isSafeInteger(count)||count<1)throw new RangeError('count must be a positive integer');
  const random=rng(seed),available=entries.filter(e=>e.eligible&&e.project&&!exclusion(e.project)&&
    e.project.layers.length<=MAX_LAYERS&&authoredHeroes(e.project).length&&
    (webgpu||!nodesOf(e.project).some(n=>n.type==='gpuParticles'||n.type==='cloner')))
    .slice().sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const matching=available.filter(e=>layers==='auto'||e.project.layers.length===+layers);
  const excludedFoundations=new Set(recent);
  const fresh=matching.filter(e=>!excludedFoundations.has(e.id));
  const pool=(fresh.length?fresh:matching).map(entry=>({entry,rank:richness(entry.project)*(.85+random()*.3)}))
    .sort((a,b)=>b.rank-a.rank).map(({entry})=>entry);
  if(!pool.length){
    if(layers!=='auto')throw new RangeError(`No eligible complete foundation has ${layers} layers within composition limits`);
    return [];
  }
  const donors=shuffled(available,random).map(entry=>({entry,cuts:cuts(entry.project)}));
  const entry=pool[0],results=[candidate(entry.project,entry)],seen=new Set();
  if(count===1)return results;
  const targets=shuffled(cuts(entry.project,true),random).sort((a,b)=>a.priority-b.priority);
  for(const target of targets)for(const donor of donors){
    if(donor.entry.id===entry.id)continue;
    for(const motif of shuffled(donor.cuts,random)){
      const from=motif.graph.nodes.find(n=>n.id===motif.edge.from);
      const to=target.graph.nodes.find(n=>n.id===target.edge.to);
      const key=target.layer+':'+target.edge.to+':'+target.edge.input+':'+motif.signature;
      if(motif.signature===target.signature||seen.has(key)||
        !compatible(resolveOut(motif.graph,from,motif.edge.out),portType(to,target.edge.input)))continue;
      seen.add(key);
      const crossed=graft(entry.project,target,motif);
      if(!crossed)continue;
      if(!authoredHeroes(crossed.project).length)continue;
      results.push(candidate(crossed.project,entry,donor.entry,[crossed.operation]));
      if(results.length===count)return results;
    }
  }
  return results;
}
