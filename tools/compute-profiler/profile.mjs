// Sierra Water compute profiler: hydro solver timing + static GPU inventory.
// Usage: node tools/compute-profiler/profile.mjs [--json]
import {createHydro} from '../../src/hydro.js';
import {center} from '../../src/world.js';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
const json=process.argv.includes('--json');
function bench(name,fn,n){
  fn(); // warm
  const t0=performance.now(); let sink=0;
  for(let i=0;i<n;i++) sink+=fn(i)||0;
  const ms=performance.now()-t0;
  return {name,n,totalMs:+ms.toFixed(2),perCallUs:+(ms*1000/n).toFixed(1),sink:+sink.toFixed(3)};
}
const results=[];
for(const [label,opts,upd] of [
  ['table flow0.4 erosion', {narrows:'table'}, {flow:0.4,speed:1,sediment:1,erosion:true}],
  ['table flow1.0 erosion', {narrows:'table'}, {flow:1,speed:1,sediment:1,erosion:true}],
  ['table flow2.0 erosion', {narrows:'table'}, {flow:2,speed:1,sediment:1,erosion:true}],
  ['table flow1.0 no-erosion', {narrows:'table'}, {flow:1,speed:1,sediment:1,erosion:false}],
  ['base flow1.0 erosion', {}, {flow:1,speed:1,sediment:1,erosion:true}],
]){
  const river=createHydro(opts);
  // update(1/8) = one 8Hz hydraulic tick
  results.push(bench('hydro update 1/8 '+label,()=>{river.update(1/8,upd);return river.grid.vz[10000];},200));
  const s={};
  results.push(bench('hydro sample '+label,()=>{river.sample(center(143),143,s);return s.vz;},20000));
}
// frame-cost model: solver ticks at 8Hz, amortized per 60fps frame
const tick=results.find(r=>r.name.includes('flow1.0 erosion'));
const amortizedUs=tick.perCallUs*8/60;
// static inventory
const root=new URL('../../',import.meta.url).pathname;
let srcBytes=0,srcLines=0,shaderChars=0,files=0;
for(const f of readdirSync(join(root,'src'))){
  if(!f.endsWith('.js'))continue; files++;
  const t=readFileSync(join(root,'src',f),'utf8');
  srcBytes+=t.length; srcLines+=t.split('\n').length;
  for(const m of t.matchAll(/`([^`]*(?:void main|gl_Position|gl_FragColor)[^`]*)`/g)) shaderChars+=m[1].length;
}
let terrainBytes=0; for(const f of readdirSync(join(root,'public/terrain'))) terrainBytes+=statSync(join(root,'public/terrain',f)).size;
const grid={nx:44,nz:460,cells:44*460,fieldsFloat32:12,bytesFloat32Fields:44*460*12*4,
  note:'plus Float64 sediment stores 3x cells x8B = '+44*460*3*8+'B, load arrays same again'};
const tiers={
  low:{pixelBudget:680000,shadow:1024,mirrorScale:0.38,waterColumns:58,msaa:0},
  defaultAdaptive:{pixelBudget:2073600,shadow:2048,mirrorScale:0.55,vesselScale:0.329,waterColumns:144,msaa:0},
  high:{pixelBudget:3200000,shadow:4096,mirrorScale:0.55,vesselScale:0.329,waterColumns:144,msaa:2},
  software:{pixelBudget:195000,shadow:1024}};
const passes=['sun shadow (PCFSoft, autoUpdate off, on dirty)','refraction terrain RT (full res + terrain margin, HalfFloat+depth)','reflection mirror RT (0.38-0.55 scale, mipmapped, period-gated on low)','vessel reflection RT (0.329 scale, high/default only)','main scene to lens frame RT','lens/temporal final pass to canvas'];
const out={node:process.version,platform:process.platform+'/'+process.arch,grid,results,
  amortizedSolverUsPer60fpsFrame:+amortizedUs.toFixed(1),
  inventory:{srcFiles:files,srcLines,srcBytes,shaderCharsApprox:shaderChars,terrainBytes},
  tiers,passes};
if(json) console.log(JSON.stringify(out,null,2));
else{
  console.log('Sierra Water compute profile, node',out.node,out.platform);
  console.log('grid',grid);
  for(const r of results) console.log(r.name, r.perCallUs+'us/call', '('+r.n+' calls)');
  console.log('amortized solver per 60fps frame:',out.amortizedSolverUsPer60fpsFrame,'us');
  console.log('inventory',out.inventory); console.log('tiers',tiers); console.log('passes',passes);
}
