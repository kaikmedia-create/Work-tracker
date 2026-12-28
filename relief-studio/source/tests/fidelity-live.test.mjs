import './finalize-search.test.mjs';
import './captured-wfs.test.mjs';
import './numeric-print.test.mjs';
import './source-preflight.test.mjs';
import './archive-geometry.test.mjs';
import './fidelity.test.mjs';
import './print-precision.test.mjs';
/** Strict upstream-health suite: npm run test:network. Provider outages fail
 * that explicit command. CI release gates independently download native official
 * archives and audit the complete geometry/export path for all five areas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {loadOfficial} from '../public/official-sources.mjs';
import {validateSolid} from '../public/official-geometry.mjs';
import {buildOfficial} from '../public/official-engine.mjs';
import {model3mf} from '../public/official-export.mjs';
import {checkSTL,check3MF} from './export-roundtrip.mjs';
import '../public/core.js';import '../public/architecture.js';
const R=globalThis.RS,skip=process.env.RELIEF_NETWORK_TESTS!=='1';
const areas=[
 ['Windeck',[8.6764,49.5454,8.6787,49.5471],6],
 ['Wachenburg',[8.684,49.5485,8.687,49.5507],11],
 ['Heidelberg Schloss',[8.713,49.408,8.718,49.412],1],
 ['Heidelberg Altstadt / komplexe Dächer',[8.704,49.410,8.710,49.4145],10],
 ['Weinheim Wohngebiet',[8.654,49.549,8.659,49.552],5]
];
let kernelPromise;
async function kernel(){return kernelPromise??=(async()=>{
 const dir=await mkdtemp(join(tmpdir(),'rs-fidelity-kernel-'));
 for(const [name,hash]of [['manifold.js','ca3c8a88df63bb3083013d1eb7f700bf23216594f6e98a2566e34f55d7341ce8'],['manifold.wasm','73e3b419ad31294f6b1cc478173944e50efc4a34bfdeeff0107bdfc12975f11c']]){
  const r=await fetch('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/'+name,{signal:AbortSignal.timeout(30000)});assert(r.ok);const b=Buffer.from(await r.arrayBuffer());assert.equal(createHash('sha256').update(b).digest('hex'),hash);await writeFile(join(dir,name),b);
 }
 await writeFile(join(dir,'package.json'),'{"type":"module"}');const {default:Module}=await import(pathToFileURL(join(dir,'manifold.js'))),lib=await Module({wasmBinary:await readFile(join(dir,'manifold.wasm'))});lib.setup();return lib;
})();}
for(const [name,bounds,minimum]of areas)test('fidelity live: '+name,{skip,timeout:140000},async()=>{
 const start=performance.now(),headers=[];
 const pack=await loadOfficial(bounds,{fetcher:async(url,options)=>{
  if(new URL(url).protocol==='file:')return new Response(await readFile(url));
  const r=await fetch(url,options);headers.push({url:String(url),status:r.status,cors:r.headers.get('access-control-allow-origin')});return r;
 }});
 const acquisitionMs=Math.round(performance.now()-start),live=pack.reports.find(r=>r.transport==='wfs-citygml');
 console.log('FIDELITY_ACQUISITION',JSON.stringify({name,bounds,acquisitionMs,models:pack.models.length,rejected:pack.rejected.length,reports:pack.reports,coverage:pack.coverage,headers}));
 assert(live&&live.pages>0,'Live source must actually respond, not only prepared fallback');assert.equal(live.queryComplete,true,JSON.stringify(live));
 assert(pack.models.length>=minimum,JSON.stringify({name,models:pack.models.length,rejected:pack.rejected.slice(0,8)}));for(const model of pack.models)validateSolid(model);
 assert(headers.every(h=>h.status===200&&h.cors==='*'),'Direct browser transport must be CORS-readable');
 // Analytic slope isolates shell/clipping topology. This is not a real DGM acceptance.
 const data={bounds,buildings:[],roads:[],water:[],parks:[],trees:[],landmarks:[],terrain:{cols:2,rows:2,values:[100,100.3,100.2,100.5]},officialInput:pack};
 const settings=R.cleanSettings({mode:'model',modelWidth:180,resolution:65,frame:1,roadRelief:0});
 const before=JSON.stringify(pack.models),t=performance.now();let mesh;
 try{mesh=await buildOfficial(R,data,settings,{kernelLoader:kernel});}catch(e){console.log('FIDELITY_BUILD_FAILURE',JSON.stringify({name,code:e.code,message:e.message,details:e.details}));throw e;}
 assert.equal(JSON.stringify(pack.models),before,'No source coordinate may be modified');
 assert.equal(mesh.officialAudit.printTopology.status,'passed',JSON.stringify(mesh.officialAudit.printTopology));
 const rejected=mesh.officialAudit.kernelRejected||[];assert.equal(mesh.officialPlacement.length+rejected.length,pack.models.length,'Every source must be placed or explicitly rejected');assert(mesh.officialPlacement.length>=minimum);assert(rejected.length<=Math.max(1,Math.floor(pack.models.length*.05)),'Unexpected mass source rejection');
 const stl=R.stl(mesh),stlAudit=checkSTL(stl,mesh.indices.length/3);
 const archive=Buffer.from(await model3mf(R,mesh,name).arrayBuffer()),threeMFAudit=check3MF(archive,mesh.indices.length/3);
 console.log('FIDELITY_PRINT',JSON.stringify({name,buildAndExportMs:Math.round(performance.now()-t),models:pack.models.length,triangles:mesh.indices.length/3,stlBytes:stl.byteLength,threeMFBytes:archive.length,topology:mesh.officialAudit.printTopology,stlAudit,threeMFAudit,scale:mesh.officialAudit.printResolution.scaleDenominator,undersized:mesh.officialAudit.printResolution.undersizedBuildings.length,terrain:'analytic slope, not surveyed'}));
});
