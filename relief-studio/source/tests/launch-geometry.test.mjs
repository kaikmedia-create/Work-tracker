/** Reproduce the actual browser crop and fresh-source crop independently of WFS. */
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {gunzipSync} from 'node:zlib';
import '../public/core.js';import '../public/architecture.js';
import {buildOfficial} from '../public/official-engine.mjs';import {model3mf} from '../public/official-export.mjs';
import {checkSTL,check3MF} from './export-roundtrip.mjs';import {launchKernel} from './launch-kernel.mjs';
const R=globalThis.RS,skip=!process.env.CI&&!process.env.RELIEF_MANIFOLD_DIR&&process.env.RELIEF_NETWORK_TESTS!=='1';
for(const name of ['windeck','wachenburg'])for(const width of [100,180])test('launch geometry: '+name+' / '+width+' mm',{skip,timeout:60000},async()=>{
 const pack=JSON.parse(gunzipSync(await readFile(new URL('../public/official-data/'+name+'.json.gz',import.meta.url)))),bb=pack.bounds;
 const bounds=width===100?[bb[0]-.0003,bb[1]-.0003,bb[2]+.0003,bb[3]+.0003]:name==='windeck'?[8.6764,49.5454,8.6787,49.5471]:[8.684,49.5485,8.687,49.5507];
 const data={bounds,buildings:[],roads:[],water:[],parks:[],trees:[],landmarks:[],terrain:{cols:2,rows:2,values:width===100?[100,100,100,100]:[100,100.3,100.2,100.5]},officialInput:pack};
 const settings=R.cleanSettings({mode:'model',modelWidth:width,resolution:65,frame:1,roadRelief:0}),before=JSON.stringify(pack);let mesh;
 try{mesh=await buildOfficial(R,data,settings,{kernelLoader:launchKernel});}catch(e){console.log('LAUNCH_GEOMETRY_FAILURE',JSON.stringify({name,width,code:e.code,message:e.message,details:e.details}));throw e;}
 assert.equal(JSON.stringify(pack),before);assert.equal(mesh.officialPlacement.length,pack.models.length);
 checkSTL(R.stl(mesh),mesh.indices.length/3);check3MF(await model3mf(R,mesh,name).arrayBuffer(),mesh.indices.length/3);
 console.log('LAUNCH_GEOMETRY',JSON.stringify({name,width,models:pack.models.length,topology:mesh.officialAudit.printTopology,adjustments:mesh.officialAudit.printAdjustments}));
});
