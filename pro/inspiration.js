const voices=new Set(['waveform2d','waveform3d','gpuParticles','cloner','shader','attractor','epicycles','polarPlot','oscilloscope','radar','techLines']);

export function describeTemplate({id,name,source,project}){
  const layers=Array.isArray(project)?project:project?.layers;
  if(!Array.isArray(layers)||!layers.length)throw Error('Missing template layers');
  const features=new Set(),forms=new Set(),arrangements=new Set(),connections=new Set();let voiceCount=0,merges=0,density=0;
  for(const [key,type] of [['pfxBloom','bloom'],['pfxTrails','trails'],['pfxVignette','lens']])
    if(project.postFx?.[key])features.add(type);
  for(const graph of layers){
    if(graph.visible===false||graph.opacity===0)continue;
    if(!Array.isArray(graph.nodes)){
      if(!graph.layout)throw Error('Missing template graph');
      features.add('palette');voiceCount++;
      if(['sphere','cube','torus','knot','ico','frame','cylinder','tetrahedron','dna'].includes(graph.layout))forms.add(graph.layout);
      const look=graph.look||{};
      if(look._postFx?.pfxBloom)features.add('bloom');
      if(look._postFx?.pfxTrails)features.add('trails');
      if(look._postFx?.pfxVignette)features.add('lens');
      if(look._symmetryMode&&look._symmetryMode!=='none')features.add('symmetry');
      continue;
    }
    const live=new Set(),pending=graph.nodes.filter(n=>n.type==='output').map(n=>n.id);
    while(pending.length){
      const key=pending.pop();if(live.has(key))continue;live.add(key);
      for(const edge of graph.edges||[])if(edge.to===key)pending.push(edge.from);
    }
    for(const node of graph.nodes){
      if(!live.has(node.id)||node.bypass)continue;
      features.add(node.type);
      if(node.type==='waveform3d'&&node.props?.mode!=='model'&&node.props?.mode!=='text3d')forms.add(node.props?.mode||'sphere');
      if(voices.has(node.type))voiceCount++;
      if(node.type==='merge')merges++;
      if(node.type==='cloner'){
        const p=node.props||{};
        arrangements.add(p.layout||'grid');
        density+=Math.max(1,Number(p.countX)||1)*Math.max(1,Number(p.countY)||1)*Math.max(1,Number(p.countZ)||1);
      }
    }
    const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
    for(const edge of graph.edges||[])if(live.has(edge.from)&&live.has(edge.to))
      connections.add(nodes.get(edge.from).type+'>'+nodes.get(edge.to).type);
  }
  return {id,name,source,features:[...features].sort(),voices:voiceCount,merges,
    forms:[...forms].sort(),arrangements:[...arrangements].sort(),connections:[...connections].sort(),
    layers:layers.length,density:Math.log2(1+Math.min(216000,density))};
}

export function learnTemplates(records){
  const features={},forms={},arrangements={},connections={};
  for(const record of records)for(const [key,dest] of Object.entries({features,forms,arrangements,connections}))
    for(const value of new Set(record[key]||[]))dest[value]=(dest[value]||0)+1;
  const densities=records.filter(r=>r.density>0).map(r=>r.density).sort((a,b)=>a-b);
  return {templates:records.length,features,forms,arrangements,connections,
    density:densities.length?densities[Math.floor(densities.length/2)]:0};
}
