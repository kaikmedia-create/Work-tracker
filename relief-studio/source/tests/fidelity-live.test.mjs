import test from 'node:test';
import assert from 'node:assert/strict';
import {toUTM,parseCityGML} from '../public/official-geometry.mjs';
import {readLimited,readGMLZip} from '../public/official-archive.mjs';
import {LGL} from '../public/official-sources.mjs';
import {inspectCatalog} from './fidelity-catalog-probe.mjs';
const endpoint='https://owsproxy.lgl-bw.de/owsproxy/wfs/WFS_INSP_BW_Gebauede_3D_LoD2';
test('live official transport investigation; native roof surfaces required',{skip:!process.env.CI&&process.env.RELIEF_NETWORK_TESTS!=='1',timeout:180000},async()=>{
 await inspectCatalog();
 const bounds=[8.6764,49.5454,8.6787,49.5471],a=toUTM(...bounds.slice(0,2)),b=toUTM(...bounds.slice(2)),url=new URL(endpoint);
 url.search=new URLSearchParams({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:'bldg:Building',COUNT:'100',STARTINDEX:'0',SRSNAME:'urn:ogc:def:crs:EPSG::25832',BBOX:[a[0]-3,a[1]-3,b[0]+3,b[1]+3].join(',')+',urn:ogc:def:crs:EPSG::25832'}).toString();
 const r=await fetch(url,{signal:AbortSignal.timeout(55000),headers:{Origin:'https://kaikmedia-create.github.io'}}),raw=await readLimited(r,12000000),text=new TextDecoder().decode(raw);
 console.log('FIDELITY_WFS_FULL',JSON.stringify({url:String(url),status:r.status,cors:r.headers.get('access-control-allow-origin'),bytes:raw.length,root:text.match(/<wfs:FeatureCollection[^>]*>/)?.[0],lod1:(text.match(/lod1Solid/g)||[]).length,lod2:(text.match(/lod2Solid/g)||[]).length,roof:(text.match(/RoofSurface/g)||[]).length,wall:(text.match(/WallSurface/g)||[]).length,ground:(text.match(/GroundSurface/g)||[]).length}));
 assert.match(text,/FeatureCollection/);
 const archive='https://opengeodata.lgl-bw.de/data/lod2/LoD2_32_475_5488_2_bw.zip';
 const response=await fetch(archive,{signal:AbortSignal.timeout(55000),headers:{Origin:'https://kaikmedia-create.github.io'}}),zip=await readLimited(response,40000000);
 const models=[],rejected=[];for(const f of await readGMLZip(zip)){const parsed=parseCityGML(f.text,{...LGL,url:archive,file:f.name},bounds);models.push(...parsed.models);rejected.push(...parsed.rejected);}
 console.log('FIDELITY_ARCHIVE',JSON.stringify({url:archive,status:response.status,cors:response.headers.get('access-control-allow-origin'),bytes:zip.length,models:models.length,rejected}));
 assert(models.length>=6,'Native archive must supply the actual Windeck roof/wall geometry');
});
