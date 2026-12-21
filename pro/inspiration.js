const voices=new Set(['waveform2d','waveform3d','gpuParticles','cloner','shader','attractor','epicycles','polarPlot','oscilloscope','radar','techLines']);

export function describeTemplate({id,name,source,project}){
  const layers=Array.isArray(project)?project:project?.layers;
  if(!Array.isArray(layers)||!layers.length)throw Error('Missing template layers');
  const features=new Set();let voiceCount=0,merges=0,density=0;
  for(const [key,type] of [['pfxBloom','bloom'],['pfxTrails','trails'],['pfxVignette','lens']])
    if(project.postFx?.[key])features.add(type);
  for(const graph of layers){
    if(graph.visible===false||graph.opacity===0)continue;
    if(!Array.isArray(graph.nodes)){
      if(!graph.layout)throw Error('Missing template graph');
      features.add('palette');voiceCount++;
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
      if(voices.has(node.type))voiceCount++;
      if(node.type==='merge')merges++;
      if(node.type==='cloner'){
        const p=node.props||{};
        density+=Math.max(1,Number(p.countX)||1)*Math.max(1,Number(p.countY)||1)*Math.max(1,Number(p.countZ)||1);
      }
    }
  }
  return {id,name,source,features:[...features].sort(),voices:voiceCount,merges,
    layers:layers.length,density:Math.log2(1+Math.min(216000,density))};
}

export function learnTemplates(records){
  const features={};
  for(const record of records)for(const feature of new Set(record.features))
    features[feature]=(features[feature]||0)+1;
  const densities=records.filter(r=>r.density>0).map(r=>r.density).sort((a,b)=>a-b);
  return {templates:records.length,features,density:densities.length?densities[Math.floor(densities.length/2)]:0};
}
