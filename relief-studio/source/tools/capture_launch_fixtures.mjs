/** Bounded official archive and live WFS capture for repeatable QA. */
import {mkdir,writeFile,readFile} from 'node:fs/promises';import {join} from 'node:path';import {gzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {parseCityGML} from '../public/official-geometry.mjs';import {readLimited,readGMLZip} from '../public/official-archive.mjs';import {LGL,loadOfficial} from '../public/official-sources.mjs';
import {verifyFidelityCapture} from './verify_fidelity_capture.mjs';
const minimumModels={'windeck':6,'wachenburg':11,'heidelberg-schloss':1,'heidelberg-altstadt':10,'weinheim-wohngebiet':5};
const dir='test-artifacts/sources';await mkdir(dir,{recursive:true});
const areas=[['windeck',[8.6764,49.5454,8.6787,49.5471],['475_5488']],['wachenburg',[8.684,49.5485,8.687,49.5507],['477_5488']],['heidelberg-schloss',[8.713,49.408,8.718,49.412],['479_5472']],['heidelberg-altstadt',[8.704,49.410,8.710,49.4145],['477_5472']],['weinheim-wohngebiet',[8.654,49.549,8.659,49.552],['473_5488','475_5488']]];
const archives=new Map(),reports=[];
const strictHealth=process.env.RELIEF_NETWORK_TESTS==='1';
let probeUnavailable=false;
for(const [name,bounds]of areas){
 if(probeUnavailable&&!strictHealth){console.log('LAUNCH_WFS_NOT_REQUESTED',JSON.stringify({name,reason:'First provider probe unavailable; no additional automatic requests. Run npm run test:network for strict five-area health.'}));continue;}
 const pack=await loadOfficial(bounds,{signal:AbortSignal.timeout(strictHealth?65000:15000),fetcher:async(url,options)=>new URL(url).protocol==='file:'?new Response(await readFile(url)):fetch(url,options)});
 await writeFile(join(dir,name+'-wfs.json.gz'),gzipSync(JSON.stringify(pack)));
 console.log('LAUNCH_WFS_CAPTURE',JSON.stringify({name,models:pack.models.length,rejected:pack.rejected.length,reports:pack.reports}));
 if(!pack.reports.some(r=>r.transport==='wfs-citygml'&&r.queryComplete)){
  probeUnavailable=true;if(strictHealth)process.exitCode=1;
  console.log('::warning::LGL WFS probe unavailable. This is not a successful live acquisition. Native archive and export acceptance remain mandatory; npm run test:network preserves strict health failures.');
 }else{
  // Acquisition alone is not launch acceptance. Build exactly the captured
  // response, verify source immutability and read back BOTH actual exports.
  // Geometry failures propagate; only provider unavailability may warn above.
  await verifyFidelityCapture({name,bounds,minimum:minimumModels[name],pack,saveExports:true});
 }
}
for(const tile of [...new Set(areas.flatMap(a=>a[2]))]){
 const url=`https://opengeodata.lgl-bw.de/data/lod2/LoD2_32_${tile}_2_bw.zip`,start=performance.now();
 try{const response=await fetch(url,{signal:AbortSignal.timeout(25000)}),raw=await readLimited(response,45000000),sha256=createHash('sha256').update(raw).digest('hex');await writeFile(join(dir,tile+'.zip'),raw);archives.set(tile,{files:await readGMLZip(raw),url,sha256});reports.push({tile,url,status:'downloaded',sha256,bytes:raw.length,ms:Math.round(performance.now()-start),cors:response.headers.get('access-control-allow-origin')});}
 catch(e){reports.push({tile,url,status:'unavailable',message:e.message,ms:Math.round(performance.now()-start)});}
 console.log('LAUNCH_ARCHIVE',JSON.stringify(reports.at(-1)));
}
for(const [name,bounds,tiles]of areas){
 const pack={schema:'rs-official-pack-1',bounds,models:[],rejected:[],reports:[],fetchedAt:Date.now(),capture:'fresh-official-archive'};
 for(const tile of tiles){const a=archives.get(tile);if(!a){pack.reports.push(reports.find(r=>r.tile===tile));continue;}for(const file of a.files){const parsed=parseCityGML(file.text,{...LGL,url:a.url,archiveSHA256:a.sha256,file:file.name},bounds);pack.models.push(...parsed.models);pack.rejected.push(...parsed.rejected);}pack.reports.push({provider:LGL.provider,transport:'official-archive',status:'partial',url:a.url,archiveSHA256:a.sha256,bounds,queryComplete:false,reason:'Amtlicher Archivausschnitt; LoD2-Generalisation und abgelehnte Einzelkörper bleiben dokumentiert. Keine WFS-Verfügbarkeitszusage.'});}
 pack.models=[...new Map(pack.models.map(m=>[m.id,m])).values()];await writeFile(join(dir,name+'.json.gz'),gzipSync(JSON.stringify(pack)));console.log('LAUNCH_CAPTURE',JSON.stringify({name,models:pack.models.length,rejected:pack.rejected.length}));
}
await writeFile(join(dir,'acquisition.json'),JSON.stringify(reports,null,2));
if(reports.some(r=>r.status!=='downloaded'))process.exitCode=1;
