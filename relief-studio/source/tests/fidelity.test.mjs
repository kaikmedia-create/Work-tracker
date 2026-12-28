import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validBounds,sourceRights,sourceCoverage,sourcePlan,FIDELITY_VERSION} from '../public/official-policy.mjs';
import {loadLGLWFS,wfsPageInfo,wfsQuery,LGL_WFS_SOURCE,LGL_WFS} from '../public/official-wfs.mjs';
import {reusableOfficialCache,selectOfficial,loadOfficial} from '../public/official-sources.mjs';
import {inspectPrintMesh,printResolution} from '../public/official-print.mjs';
import {applyFidelity,unapplyFidelity} from '../public/fidelity-layer.mjs';
import {parseOfficialBounds,serveOfficial} from '../official-server.mjs';
import '../public/core.js';
const bounds=[8.6764,49.5454,8.6787,49.5471],R=globalThis.RS;
const P=[[476600,5488000,100],[476630,5488000,100],[476630,5488030,100],[476600,5488030,100],[476600,5488000,110],[476630,5488000,115],[476630,5488030,115],[476600,5488030,110]];
const faces=[[0,3,2,1],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]],kinds=['GroundSurface','WallSurface','WallSurface','WallSurface','WallSurface','RoofSurface'];
function member(id,{lod=2}={}){return `<wfs:member><bldg:Building gml:id="${id}">`+(lod===1?'<bldg:lod1Solid/>':faces.map((ring,i)=>`<bldg:boundedBy><bldg:${kinds[i]}><bldg:lod2MultiSurface><gml:MultiSurface><gml:surfaceMember><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>${[...ring,ring[0]].flatMap(j=>P[j]).join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></gml:surfaceMember></gml:MultiSurface></bldg:lod2MultiSurface></bldg:${kinds[i]}></bldg:boundedBy>`).join(''))+'</bldg:Building></wfs:member>';}
function collection(members,{matched=members.length,next}={}){return `<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml" xmlns:bldg="http://www.opengis.net/citygml/building/1.0" srsName="EPSG:25832" numberReturned="${members.length}" numberMatched="${matched}"${next?' next="'+next.replaceAll('&','&amp;')+'"':''}>${members.join('')}</wfs:FeatureCollection>`;}
const all=[8.67,49.54,8.69,49.56],respond=text=>async()=>new Response(text,{headers:{'Content-Type':'application/xml'}});
test('fidelity bounds and endpoint input reject ambiguity and arbitrary URLs',()=>{
 for(const b of [[0,0,0,1],[0,1,1,0],[0,0,181,1],[0,0,1,NaN],[0,0,1]])assert.throws(()=>validBounds(b));
 assert.deepEqual(parseOfficialBounds(bounds.join(',')),bounds);for(const q of ['', '1,,3,4','https://example.test/','1,2,3,4,5'])assert.throws(()=>parseOfficialBounds(q));
 const query=wfsQuery(bounds);assert.equal(query.origin,new URL(LGL_WFS).origin);assert.equal(query.searchParams.get('TYPENAMES'),'bldg:Building');assert.match(query.searchParams.get('BBOX'),/urn:ogc:def:crs:EPSG::25832$/);
});
test('source licence eligibility is explicit and never inferred from official branding',()=>{
 assert(sourceRights(LGL_WFS_SOURCE).commercial);
 for(const license of ['unknown','CC-BY-NC-4.0','all rights reserved'])assert.equal(sourceRights({...LGL_WFS_SOURCE,license}).commercial,false);
 assert.equal(sourceRights({...LGL_WFS_SOURCE,url:'javascript:alert(1)'}).commercial,false);
 assert.equal(sourceRights({...LGL_WFS_SOURCE,attribution:''}).commercial,false);
 assert.equal(sourceRights({...LGL_WFS_SOURCE,imported:true}).authority,'uploader-declared');
 assert.equal(sourceRights({...LGL_WFS_SOURCE,license:'ODbL-1.0'}).shareAlike,true);
});
test('prepared extracts and duplicate bbox coverage cannot imply full surveyed detail',()=>{
 const b=[0,0,2,2];assert.equal(sourceCoverage(b,[{status:'complete',bounds:b}]).queriedFraction,0);
 const half={queryComplete:true,coverageBounds:[0,0,1,2]};assert.equal(sourceCoverage(b,[half,half]).queriedFraction,.5);
 const full=sourceCoverage(b,[half,{queryComplete:true,coverageBounds:[1,0,2,2]}]);assert.equal(full.queriedFraction,1);assert.equal(full.geometricCompleteness,'unknown');
 assert(sourcePlan(bounds).providers.some(p=>p.id==='lgl-bw-lod2'));assert.equal(sourcePlan([-74,40,-73.9,40.1]).providers.length,0);
});
test('cache key includes bbox, policy, age and partial-acquisition retry window',()=>{
 const now=10000000,c={policyVersion:FIDELITY_VERSION,bounds,fetchedAt:now-100000,reports:[{queryComplete:true,status:'complete'}]};
 assert(reusableOfficialCache(c,bounds,now));assert(!reusableOfficialCache(c,all,now));assert(!reusableOfficialCache({...c,policyVersion:'old'},bounds,now));assert(!reusableOfficialCache({...c,fetchedAt:now+1},bounds,now));
 assert(!reusableOfficialCache({...c,reports:[{status:'unavailable'}]},bounds,now));assert(reusableOfficialCache({...c,fetchedAt:now-1000,reports:[{status:'partial'}]},bounds,now));
});
test('WFS accepts semantic source faces, not a product name or LoD1 cube',async()=>{
 const out=await loadLGLWFS(all,{fetcher:respond(collection([member('qa-2'),member('qa-1',{lod:1})]))});
 assert.equal(out.models.length,1,JSON.stringify(out.reports));assert.equal(out.models[0].height,15);assert.equal(out.models[0].source.method,'direct-surfaces');assert.match(out.models[0].source.responseSHA256,/^[a-f0-9]{64}$/);assert.equal(out.rejected.length,1);assert.equal(out.reports[0].queryComplete,true);assert.equal(out.reports[0].status,'partial');
});
test('WFS follows bounded provider cursors and preserves page provenance',async()=>{
 const next=wfsQuery(all,1);next.searchParams.set('pageId','cursor-2');let calls=0;
 const out=await loadLGLWFS(all,{fetcher:async url=>{calls++;if(calls===1)return new Response(collection([member('first')],{matched:2,next:String(next)}));assert.equal(new URL(url).searchParams.get('pageId'),'cursor-2');assert.equal(new URL(url).searchParams.get('STARTINDEX'),'1');return new Response(collection([member('second')],{matched:2}));}});
 assert.equal(calls,2);assert.equal(out.models.length,2,JSON.stringify(out.reports));assert.equal(out.reports[0].queryComplete,true);
});
test('WFS refuses hostile cursor, truncated XML, OWS errors and dishonest counts',async()=>{
 assert.throws(()=>wfsPageInfo(collection([]).replace('</wfs:FeatureCollection>','')));
 assert.throws(()=>wfsPageInfo('<!DOCTYPE x><wfs:FeatureCollection/>'));
 assert.throws(()=>wfsPageInfo('<ows:ExceptionText>Denied</ows:ExceptionText>'));
 assert.throws(()=>wfsPageInfo(collection([]).replace('numberReturned="0"','numberReturned="1"')));
 const p=await loadLGLWFS(all,{fetcher:respond(collection([member('first')],{matched:2,next:'https://evil.test/?query=all'}))});assert.equal(p.models.length,1);assert.equal(p.reports[0].queryComplete,false);assert.equal(p.reports[0].code,'SOURCE_URL');
});
test('WFS network failure, page budget and byte cap never become confirmed absence',async()=>{
 const failed=await loadLGLWFS(all,{fetcher:async()=>new Response('busy',{status:503})});assert.equal(failed.reports[0].status,'unavailable');assert.equal(failed.reports[0].queryComplete,false);
 const limited=await loadLGLWFS(all,{fetcher:respond(collection([member('first')],{matched:101})),maxPages:1});assert.equal(limited.reports[0].queryComplete,false);assert.equal(limited.models.length,1);
 const bytes=await loadLGLWFS(all,{fetcher:respond(collection([member('first')])),maxBytes:100});assert.equal(bytes.reports[0].code,'SOURCE_LIMIT');
 const controller=new AbortController();controller.abort();await assert.rejects(()=>loadLGLWFS(all,{signal:controller.signal,fetcher:respond(collection([]))}));
});
test('WFS repeats and shifting feature counts cannot create a complete coverage report',async()=>{
 const page=collection([member('first')],{matched:200});const repeat=await loadLGLWFS(all,{fetcher:respond(page)});assert.equal(repeat.reports[0].code,'SOURCE_PAGINATION');assert.equal(repeat.models.length,1);
 let calls=0;const changed=await loadLGLWFS(all,{fetcher:async()=>new Response(++calls===1?page:collection([member('second')],{matched:201}))});assert.equal(changed.reports[0].code,'SOURCE_CHANGED');
});
test('prepared source fallback survives network failure without claiming area coverage',async()=>{
 const result=await loadOfficial(bounds,{fetcher:async url=>{
  const u=new URL(url);if(u.protocol==='file:')return new Response(await readFile(u));throw Error('offline');
 }});
 assert(result.models.length>=6);assert.equal(result.coverage.queriedFraction,0);assert(result.reports.some(r=>r.status==='unavailable'));assert(result.reports.some(r=>r.transport==='prepared-pack'));
});
const cube={vertices:Float32Array.from([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]].flat()),indices:Uint32Array.from(faces.flatMap(f=>[f[0],f[1],f[2],f[0],f[2],f[3]]))};
test('print audit checks topology and orientation without modifying source coordinates',()=>{
 const before=Buffer.from(cube.vertices.buffer).toString('hex'),good=inspectPrintMesh(cube);assert.equal(good.status,'passed');assert(Math.abs(good.volumeMm3-1)<1e-12);assert.equal(good.positiveMaterials,1);assert.equal(Buffer.from(cube.vertices.buffer).toString('hex'),before);
 const open=inspectPrintMesh({...cube,indices:cube.indices.slice(3)});assert(open.boundaryEdges>0);assert.equal(open.status,'failed');
 const reversed=inspectPrintMesh({...cube,indices:Uint32Array.from(cube.indices).reverse()});assert.equal(reversed.status,'failed');
 assert.equal(inspectPrintMesh(cube,{maxTriangles:2}).status,'not-checked');
 const bad=Float32Array.from(cube.vertices);bad[0]=NaN;assert.throws(()=>inspectPrintMesh({...cube,vertices:bad}));
});
test('print scale is physical, not a cosmetic building exaggeration or claimed wall certificate',()=>{
 const audit=printResolution(R,{bounds},R.cleanSettings({modelWidth:200}),cube,[]);assert(audit.scaleDenominator>100);assert.equal(audit.minimumWallMm,.5);assert.equal(audit.referenceOnly,true);assert.equal(audit.geometryModified,false);assert.equal(audit.wallThickness,'not-certified');
});
test('geometry-first layer is reversible, idempotent and atomically rejects incompatible code',async()=>{
 for(const name of ['public/viewer.js','server.mjs']){const live=await readFile(new URL('../'+name,import.meta.url),'utf8'),base=unapplyFidelity(name,live),again=applyFidelity({[name]:base});assert.equal(again[name],live);assert.equal(applyFidelity({...again})[name],live);assert.equal(unapplyFidelity(name,again[name]),base);}
 const input={'server.mjs':'incompatible'};assert.throws(()=>applyFidelity(input));assert.equal(input['server.mjs'],'incompatible');
});
test('server rejects malformed bbox before creating a reconstruction worker',async()=>{
 let status;await serveOfficial({}, {},new URL('http://local/api/official?bbox=bad'),(_res,s)=>{status=s;});assert.equal(status,400);
});
