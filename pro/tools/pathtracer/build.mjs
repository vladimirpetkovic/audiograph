import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
await build({entryPoints:['entry.js'],bundle:true,format:'esm',minify:true,legalComments:'eof',outfile:'../../vendor/pathtracer.js'});
const packages=['three','three-gpu-pathtracer','three-mesh-bvh'];
const licenses=await Promise.all(packages.map(async name=>{
  const {version}=JSON.parse(await readFile(`node_modules/${name}/package.json`,'utf8'));
  return `${name} ${version}\n\n${await readFile(`node_modules/${name}/LICENSE`,'utf8')}`;
}));
await writeFile('../../vendor/pathtracer.LICENSE',licenses.join('\n\n--------------------\n\n'));
