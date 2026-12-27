/** Full closed source shells are boolean-unioned with the printable terrain.
 * Roofs/walls are not projected into a height field. Only coordinate conversion,
 * uniform scale, one rigid vertical placement, crop and foundation are applied.
 */
import clip from './atlas-clip.mjs';
import {contactEnvelope} from './survey29.js';
import {validateSolid,sourceError} from './official-geometry.mjs';
import {readLimited} from './official-archive.mjs';
import {selectOfficial} from './official-sources.mjs';
import {buildBuildingEvidence} from './official-evidence.mjs';
import {finalizePrintBody} from './official-finalize.mjs';
let kernel;
const vendor='https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/';
const hashes={js:'ca3c8a88df63bb3083013d1eb7f700bf23216594f6e98a2566e34f55d7341ce8',wasm:'73e3b419ad31294f6b1cc478173944e50efc4a34bfdeeff0107bdfc12975f11c'};
async function verified(name,hash,signal){const b=await readLimited(await fetch(vendor+name,{signal,credentials:'omit'}),1100000),sum=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');if(sum!==hash)throw sourceError('Geometriebibliothek hat eine unerwartete Prüfsumme.','KERNEL_INTEGRITY');return b;}
/** Emscripten resolves its WASM URL at module initialization even when
 * the verified WASM bytes are supplied. A blob: import has no relative base.
 * Only rewrite this one known URL expression after verifying the CDN SHA-256.
 */
export function relocateVerifiedWasmURL(bytes){
 const code=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const pattern=/(new URL\(\s*['"]manifold\.wasm['"]\s*,\s*)import\.meta\.url(\s*\))/g;
 const matches=[...code.matchAll(pattern)];
 if(matches.length!==1)throw sourceError('Unerwartetes geprüftes Manifold-Modulformat; keine unkontrollierte Änderung.','KERNEL_INTEGRITY');
 return code.replace(pattern,(_match,a,b)=>a+JSON.stringify(vendor+'manifold.js')+b);
}
export async function loadKernel(){
 return kernel??=(async()=>{
  const signal=AbortSignal.timeout(25000);
  const [js,wasmBinary]=await Promise.all([verified('manifold.js',hashes.js,signal),verified('manifold.wasm',hashes.wasm,signal)]);
  const relocated=relocateVerifiedWasmURL(js);
  const url=URL.createObjectURL(new Blob([relocated],{type:'text/javascript'}));
  try{const {default:Module}=await import(url),lib=await Module({wasmBinary});lib.setup();return lib;}
  finally{URL.revokeObjectURL(url);}
 })().catch(e=>{kernel=null;throw sourceError('Amtliche Körper konnten nicht verbunden werden: '+e.message,e.code||'KERNEL_UNAVAILABLE');});
}
function makeBody(lib,vertices,indices,classes){const props=new Float32Array(vertices.length/3*4);for(let i=0;i<vertices.length/3;i++){props.set(vertices.slice(i*3,i*3+3),i*4);props[i*4+3]=classes?.[i]??1;}const input=new lib.Mesh({numProp:4,vertProperties:props,triVerts:Uint32Array.from(indices)});input.merge();const body=new lib.Manifold(input);if(body.status()!=='NoError'){const reason=body.status();body.delete();throw sourceError('Nicht druckbarer Quellkörper: '+reason,'OFFICIAL_TOPOLOGY');}return body;}
function normalizedFootprints(R,data,models){return models.flatMap(m=>m.footprints.map(rings=>{const r=rings.map(r=>R.normalized(data.bounds,r));return {rings:r,box:R.ringBox(r[0])};}));}
/** Official surfaces replace only the footprints they actually cover.
 * Preserve mapped roofs, separately mapped parts and supplied reference roofs
 * for every untouched building. Only clipped remnants become schematic.
 */
export function schematicBase(R,data,models){
 const polys=normalizedFootprints(R,data,models),bins=new Map();
 const cells=box=>{const out=[];for(let y=Math.max(-1,Math.floor(box[1]*24));y<=Math.min(24,Math.floor(box[3]*24));y++)for(let x=Math.max(-1,Math.floor(box[0]*24));x<=Math.min(24,Math.floor(box[2]*24));x++)out.push(x+','+y);return out;};
 polys.forEach((p,i)=>{for(const key of cells(p.box)){if(!bins.has(key))bins.set(key,[]);bins.get(key).push(i);}});
 const buildings=[],roofAudit={preservedMappedRoofs:0,preservedDetailedRoofs:0,preservedPartRelations:0,clippedFragments:0,clippedRoofDowngrades:0};
 let replaced=0;
 for(const b of data.buildings){
  const hits=[...new Set(cells(R.ringBox(b.rings[0])).flatMap(k=>bins.get(k)||[]))];
  const remaining=hits.length?clip.difference([b.rings],...hits.map(i=>[polys[i].rings])):[b.rings];
  const untouched=JSON.stringify(remaining)===JSON.stringify([b.rings]);
  if(untouched){
   // Original ID and references must remain stable for architecturePatches().
   buildings.push(b);
   if(b.tags?.['roof:shape']||b.tags?.['building:roof:shape'])roofAudit.preservedMappedRoofs++;
   if(b.detailRoof)roofAudit.preservedDetailedRoofs++;
   if(b.partIds?.length)roofAudit.preservedPartRelations++;
   continue;
  }
  replaced++;
  for(let i=0;i<remaining.length;i++){
   const rings=remaining[i];if(!rings.length)continue;
   // A roof description for an original footprint cannot be assumed valid
   // after a complete 3D official body has cut away part of that footprint.
   const tags={...b.tags,'roof:shape':'flat'};
   for(const k of ['roof:height','roof:angle','roof:levels','roof:orientation','roof:direction','building:roof:shape','building:roof:height'])delete tags[k];
   buildings.push({...b,id:'schematic:'+b.id+':'+i,rings,tags,detailRoof:null,partIds:[],height:Math.max(.3,b.height),heightSource:b.heightSource||'Schätzwert'});
   roofAudit.clippedFragments++;
   if(b.detailRoof||b.tags?.['roof:shape']||b.tags?.['building:roof:shape'])roofAudit.clippedRoofDowngrades++;
  }
 }
 // Roof packs are still eligible for untouched OSM buildings. Clipped
 // fragments have an explicit flat shape, and thus cannot match a roof pack.
 return {data:{...data,buildings,trees:[],roofPack:data.roofPack||null},replaced,schematic:buildings.length,roofAudit};
}
function foundation(lib,vertices,triangle){
 let top=triangle.map(i=>Array.from(vertices.slice(i*3,i*3+3)));const cross=(top[1][0]-top[0][0])*(top[2][1]-top[0][1])-(top[1][1]-top[0][1])*(top[2][0]-top[0][0]);
 if(Math.abs(cross)<1e-12)return null;if(cross<0)top.reverse();
 const v=Float32Array.from([...top.map(p=>[p[0],p[1],.02]),...top.map(p=>[p[0],p[1],p[2]+.001])].flat()),ix=[2,1,0,3,4,5,0,1,4,0,4,3,1,2,5,1,5,4,2,0,3,2,3,5];return makeBody(lib,v,ix);
}
/** Reuse identical placement for preflight and union. No source array is changed. */
function placementContext(R,data,s){
 const info=R.boundsInfo(data.bounds),w=s.modelWidth,h=w*info.h/info.w,scale=w/info.w,ground=R.architecture.smoothTerrainGrid(data.terrain,s.terrainSmooth);let low=Infinity;for(const z of data.terrain.values)low=Math.min(low,z);
 const terrainAt=(u,v)=>s.base+Math.max(0,R.sampleTerrain(ground,u,v)-low)*scale*s.terrainFactor;
 return {info,w,h,scale,terrainAt};
}
function placedSource(R,data,context,model){
 const {w,h,scale,terrainAt}=context;
 const uv=R.normalized(data.bounds,model.vertices.map(p=>p.slice(0,2))),groundIDs=new Set(model.triangles.flatMap((t,i)=>model.kinds[i]==='GroundSurface'?t:[]));
 if(!groundIDs.size)throw sourceError('Gebäudeboden fehlt.');
 let shift=-Infinity;
 for(const i of groundIDs){const [u,v]=uv[i];shift=Math.max(shift,terrainAt(R.clamp(u,0,1),R.clamp(v,0,1))-(model.vertices[i][2]-model.ground)*scale);}
 const vertices=Float32Array.from(model.vertices.flatMap((p,i)=>[(uv[i][0]-.5)*w,(.5-uv[i][1])*h,shift+(p[2]-model.ground)*scale]));
 return {vertices,shift};
}
/** An invalid individual source must not abort the city or erase its OSM fallback.
 * Preflight the actual millimetre conversion before subtracting any footprints.
 * Only known source-topology failures are isolated. Kernel, abort and programmer
 * errors still propagate. Rejected originals remain unchanged in the source pack.
 */
export function preflightOfficial(R,data,s,models,lib,{signal}={}){
 const context=placementContext(R,data,s),accepted=[],rejected=[];
 for(const model of models){
  signal?.throwIfAborted();validateSolid(model);const temporary=[];
  try{
   const {vertices}=placedSource(R,data,context,model),body=makeBody(lib,vertices,model.triangles.flat());temporary.push(body);
   if(!(body.volume()>0))throw sourceError('Quellkörper besitzt kein positives Druckvolumen.','OFFICIAL_TOPOLOGY');
   for(let i=0;i<model.triangles.length;i++)if(model.kinds[i]==='GroundSurface'){const f=foundation(lib,vertices,model.triangles[i]);if(f)temporary.push(f);}
   accepted.push(model);
  }catch(e){
   if(e.code!=='OFFICIAL_TOPOLOGY')throw e;
   rejected.push({id:model.id,code:e.code,stage:'print-source-preflight',reason:e.message,fallback:'Mapped footprint retained when available; otherwise explicit data gap',sourceGeometryChanged:false});
  }finally{for(const body of temporary)body.delete();}
 }
 return {models:accepted,rejected};
}
/** Repair disconnected material, not the number of boundary shells.
 * Filter confirmed subresolution fragments before budgeting supports. Retain
 * cavity shells and the trimmed mesh throughout recovery. Source models and
 * roof vertices remain untouched; all print-only changes are audited.
 * The input is borrowed; the caller owns any different returned result.
 */
export function recoverPrintConnectivity(lib,result,w,h,{signal,progress}={}){
 const parts=[],owned=new Set(),audit=[];
 const keep=body=>{owned.add(body);return body;};
 const fail=(message,details)=>{const e=sourceError(message,'OFFICIAL_DISCONNECTED');e.details=details;throw e;};
 const finish=body=>{owned.delete(body);return {result:body,audit};};
 const countMaterial=body=>{
  const shells=body.decompose();
  try{return shells.filter(p=>p.volume()>0).length;}
  finally{for(const p of shells)p.delete();}
 };
 try{
  signal?.throwIfAborted();
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)fail('Ungültiger Druckausschnitt.');
  parts.push(...result.decompose());
  if(parts.length===1)return {result,audit};
  const metrics=parts.map((p,index)=>{
   signal?.throwIfAborted();
   const m=p.getMesh(),v=m.vertProperties,step=m.numProp;
   let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity,zmin=Infinity;
   for(let k=0;k<v.length;k+=step){xmin=Math.min(xmin,v[k]);xmax=Math.max(xmax,v[k]);ymin=Math.min(ymin,v[k+1]);ymax=Math.max(ymax,v[k+1]);zmin=Math.min(zmin,v[k+2]);}
   const volume=p.volume();
   if(![xmin,xmax,ymin,ymax,zmin,volume].every(Number.isFinite))fail('Nicht endliche Geometrie im Druckkörper.',{component:index});
   return {index,area:(xmax-xmin)*(ymax-ymin),xspan:xmax-xmin,yspan:ymax-ymin,zmin,volume};
  });
  const material=metrics.filter(m=>m.volume>0);
  if(!material.length)fail('Druckkörper enthält kein positives Volumen.');
  const plate=material.filter(m=>m.xspan>=w*.9&&m.yspan>=h*.9&&m.zmin<.05).sort((a,b)=>b.area-a.area)[0];
  const baseIndex=(plate||material.slice().sort((a,b)=>b.volume-a.volume)[0]).index;
  // Negative-volume boundary shells represent cavities, not floating solids.
  // Never remove or support them, even when their absolute volume is tiny.
  const tiny=material.filter(m=>m.index!==baseIndex&&m.volume<.02&&(m.xspan<1||m.yspan<.2||m.volume<1e-10));
  const omitted=new Set(tiny.map(m=>m.index));
  audit.push(...tiny.map(m=>({kind:'omitted-subresolution-fragment',component:m.index,sourceGeometryChanged:false,volumeMm3:m.volume,xySpanMm:[m.xspan,m.yspan],reason:'Getrennter Restkörper unter 0.02 mm³; nicht druckbar. Nur Druckmesh verändert.'})));
  const floating=material.filter(m=>m.index!==baseIndex&&!omitted.has(m.index));
  // Budget actual supports AFTER classification, not all decomposed shells.
  // A city crop can contain hundreds of harmless Boolean fragments.
  const maxSupports=2048;
  if(floating.length>maxSupports)fail('Zu viele tragende Druckteile für eine sichere automatische Verbindung.',{initial:parts.length,omitted:tiny.length,supportsRequired:floating.length,maxSupports});
  let working=result;
  if(tiny.length){
   working=keep(lib.Manifold.compose(parts.filter((_p,i)=>!omitted.has(i))));
   if(working.status()!=='NoError')fail('Unterauflösende Körper konnten nicht sicher entfernt werden.');
  }
  if(!floating.length){
   if(countMaterial(working)!==1)fail('Bereinigter Druckkörper ist nicht verbunden.');
   return finish(working);
  }
  const posts=[];
  for(let n=0;n<floating.length;n++){
   signal?.throwIfAborted();
   if(n%32===0)progress?.({step:'Getrennte Druckteile verbinden',done:n,total:floating.length,pass:1});
   const i=floating[n].index,m=parts[i].getMesh(),stride=m.numProp,tris=m.triVerts,props=m.vertProperties;
   let candidate=null;
   for(let j=0;j<tris.length;j+=3){
    const p=Array.from(tris.slice(j,j+3),id=>Array.from(props.slice(id*stride,id*stride+3)));
    const cross=(p[1][0]-p[0][0])*(p[2][1]-p[0][1])-(p[1][1]-p[0][1])*(p[2][0]-p[0][0]);
    // Only outward-facing undersides can receive a support from below.
    if(cross>=-2e-10)continue;
    const x=(p[0][0]+p[1][0]+p[2][0])/3,y=(p[0][1]+p[1][1]+p[2][1])/3,z=(p[0][2]+p[1][2]+p[2][2])/3;
    if(![x,y,z].every(Number.isFinite)||Math.abs(x)>=w/2||Math.abs(y)>=h/2)continue;
    if(!candidate||z<candidate.z)candidate={x,y,z,area:-cross*.5};
   }
   if(!candidate)fail('Abgetrenntes Bauteil besitzt keine tragfähige Unterseite.',{component:i,metrics:metrics[i]});
   const {z,area}=candidate,side=Math.min(1,Math.max(.35,Math.sqrt(area)*.3)),bottom=.01,top=z+.8,edge=.001;
   if(!Number.isFinite(top)||top<=bottom+.1||top>Math.max(65,w)||side+2*edge>=Math.min(w,h))
    fail('Abgetrenntes Bauteil kann nicht innerhalb des Druckausschnitts gestützt werden.',{component:i});
   // Keep edge supports inside the crop, while still covering the underside
   // centroid. Reject rather than move a source vertex or alter a roof.
   const a=side/2,x=Math.max(-w/2+a+edge,Math.min(w/2-a-edge,candidate.x)),y=Math.max(-h/2+a+edge,Math.min(h/2-a-edge,candidate.y));
   if(Math.abs(x-candidate.x)>=a||Math.abs(y-candidate.y)>=a)fail('Bauteil liegt außerhalb des sicheren Stützbereichs.',{component:i});
   const v=Float32Array.from([[x-a,y-a,bottom],[x+a,y-a,bottom],[x+a,y+a,bottom],[x-a,y+a,bottom],[x-a,y-a,top],[x+a,y-a,top],[x+a,y+a,top],[x-a,y+a,top]].flat());
   const faces=[0,3,2,0,2,1,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7,4,5,6,4,6,7];
   posts.push(keep(makeBody(lib,v,faces)));
   audit.push({kind:'print-support',sourceGeometryChanged:false,component:i,widthMm:side,heightMm:top-bottom,xyMm:[x,y]});
  }
  signal?.throwIfAborted();
  const joined=keep(lib.Manifold.union([working,...posts]));
  if(joined.status()!=='NoError'||!(joined.volume()>0))fail('Zusätzliche Druckstützen konnten nicht verbunden werden.');
  const count=countMaterial(joined);
  if(count!==1)fail('Druckkörper konnte nicht vollständig verbunden werden.',{initial:parts.length,final:count,omitted:tiny.length,supports:posts.length});
  progress?.({step:'Getrennte Druckteile verbinden',done:floating.length,total:floating.length,pass:1});
  return finish(joined);
 }finally{for(const p of parts)p.delete();for(const p of owned)p.delete();}
}
/** Exported for deterministic geometry tests with an injected kernel. */
export async function unionOfficial(R,data,s,base,models,lib,{signal}={}){
 const context=placementContext(R,data,s),{info,w,h,scale}=context;
 const alive=new Set(),keep=b=>{alive.add(b);return b;},drop=b=>{if(alive.delete(b))b.delete();};const audit=[];
 try{
  let result=keep(makeBody(lib,base.vertices,base.indices,base.classes));
  const ceiling=Math.max(base.zmax+2000,...models.map(m=>base.zmax+m.height*scale+100)),cube=keep(lib.Manifold.cube([w,h,ceiling])),crop=keep(cube.translate([-w/2,-h/2,0]));drop(cube);
  let batch=[];
  for(let index=0;index<models.length;index++){
   signal?.throwIfAborted();const model=validateSolid(models[index]);R.meshProgress?.({step:'Amtliche Dach- und Wandflächen verbinden',done:index,total:models.length,pass:1});
   const {vertices,shift}=placedSource(R,data,context,model);
   const shell=keep(makeBody(lib,vertices,model.triangles.flat())),parts=[shell];
   for(let i=0;i<model.triangles.length;i++)if(model.kinds[i]==='GroundSurface'){const f=foundation(lib,vertices,model.triangles[i]);if(f)parts.push(keep(f));}
   let supported=keep(lib.Manifold.union(parts));for(const p of parts)drop(p);
   const clipped=keep(supported.intersect(crop));drop(supported);if(clipped.status()!=='NoError')throw sourceError('Amtliche Flächen konnten nicht am Ausschnitt geschnitten werden.','OFFICIAL_CROP');
   if(clipped.isEmpty()){drop(clipped);continue;}batch.push(clipped);
   audit.push({id:model.id,method:model.source.method,uniformScaleMmPerMetre:scale,verticalPlacementMm:shift,foundation:'Separate Bodenstütze; keine Änderung der Dachform',cropped:model.bbox[0]<data.bounds[0]||model.bbox[1]<data.bounds[1]||model.bbox[2]>data.bounds[2]||model.bbox[3]>data.bounds[3]});
   if(batch.length===32||index===models.length-1){const next=keep(lib.Manifold.union([result,...batch]));drop(result);for(const m of batch)drop(m);batch=[];result=next;}
  }
  if(batch.length){const next=keep(lib.Manifold.union([result,...batch]));drop(result);for(const m of batch)drop(m);result=next;}
  if(result.status()!=='NoError'||!(result.volume()>0))throw sourceError('Amtliches Gesamtmodell ist nicht druckbar.','OFFICIAL_BOOLEAN');
  const joined=recoverPrintConnectivity(lib,result,w,h,{signal,progress:p=>R.meshProgress?.(p)});if(joined.result!==result){const next=keep(joined.result);drop(result);result=next;}const printSupportAudit=joined.audit;
  const finalized=finalizePrintBody(result,{signal}),{vertices,classes,indices}=finalized.mesh;let zmax=0;
  printSupportAudit.push(...finalized.audit);for(let i=2;i<vertices.length;i+=3)zmax=Math.max(zmax,vertices[i]);
  return {...base,vertices,classes,indices,zmax,landFaces:undefined,preview:undefined,kind:'architecture',officialPlacement:audit,printSupportAudit,booleanKernel:'Manifold 3.5.4; SHA-256 pinned',buildingCount:base.buildingCount+audit.length};
 }finally{for(const b of alive)b.delete();}
}
export async function buildOfficial(R,data,settings,{signal=AbortSignal.timeout(90000),loader,server=false,kernelLoader=loadKernel}={}){
 const s={...settings,buildingFactor:1,landmarkFactor:1,landmarkWidth:1,architectureMode:'mapped',surfaceMode:'classic'},selected=await selectOfficial(data,{signal,loader,server});
 const lib=selected.models.length?await kernelLoader():null;
 const checked=lib?preflightOfficial(R,data,s,selected.models,lib,{signal}):{models:[],rejected:[]};
 selected.models=checked.models;
 selected.audit={...selected.audit,direct:checked.models.filter(m=>m.source.method==='direct-surfaces').length,derived:checked.models.filter(m=>m.source.method!=='direct-surfaces').length,rejected:[...selected.audit.rejected,...checked.rejected],kernelRejected:checked.rejected};
 const prepared=schematicBase(R,data,selected.models);
 R.meshProgress?.({step:'Gelände und ausdrücklich schematische Datenlücken',pass:1});
 let base;try{base=R.buildMesh(prepared.data,s);}catch(e){if(!data.sourceAudit)throw e;base=contactEnvelope(R,prepared.data,s,e);}
 const mesh=selected.models.length?await unionOfficial(R,data,s,base,selected.models,lib,{signal}):base;
 mesh.officialAudit={...selected.audit,schematic:prepared.schematic,replacedMappedFootprints:prepared.replaced,roofPreservation:prepared.roofAudit,buildingEvidence:buildBuildingEvidence(selected.models,prepared.data.buildings,s),printAdjustments:mesh.printSupportAudit||[],printSupports:(mesh.printSupportAudit||[]).filter(x=>x.kind==='print-support'),strictScale:true,warning:'Amtliche LoD2-Flächen können bereits generalisiert sein. Fehlende Fassadendetails werden nicht erfunden.'};
 mesh.officialCache=selected.cache;
 mesh.surveyReason=`Flächen zuerst: ${selected.audit.direct} direkte Modelle · ${selected.audit.derived} aus klassifizierten Messpunkten · ${prepared.schematic} schematische Kartenkörper. `+(selected.audit.reports.filter(r=>r.reason).map(r=>r.reason).join(' ')||'Dach- und Wandflächen unverändert übernommen; Ausschnitt und Druckfundament gesondert angepasst.');
 if(checked.rejected.length)mesh.surveyReason+=' '+checked.rejected.length+' fehlerhafte Quellkörper einzeln abgelehnt; vorhandene Kartenkörper bleiben ausdrücklich schematischer Ersatz. Details im Quellenbericht.';
 return mesh;
}
