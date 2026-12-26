import test from 'node:test';
import assert from 'node:assert/strict';
import {toUTM} from '../public/official-geometry.mjs';
import {readLimited} from '../public/official-archive.mjs';
const endpoint='https://owsproxy.lgl-bw.de/owsproxy/wfs/WFS_INSP_BW_Gebauede_3D_LoD2';
test('live LGL WFS capabilities and native geometry response',{skip:!process.env.CI&&process.env.RELIEF_NETWORK_TESTS!=='1',timeout:95000},async()=>{
 const cap=await fetch(endpoint+'?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities',{signal:AbortSignal.timeout(30000),headers:{Origin:'https://kaikmedia-create.github.io'}});
 const xml=new TextDecoder().decode(await readLimited(cap,1000000));
 console.log('FIDELITY_CAPABILITIES',JSON.stringify({status:cap.status,cors:cap.headers.get('access-control-allow-origin'),xml}));
 assert.match(xml,/WFS_Capabilities/);
 const names=[...xml.matchAll(/<(?:[\w.-]+:)?Name>([^<]+)<\//g)].map(m=>m[1]);
 assert(names.includes('bldg:Building'));
 const a=toUTM(8.6764,49.5454),b=toUTM(8.6787,49.5471),url=new URL(endpoint);
 url.search=new URLSearchParams({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:'bldg:Building',COUNT:'2',STARTINDEX:'0',SRSNAME:'urn:ogc:def:crs:EPSG::25832',BBOX:[a[0]-3,a[1]-3,b[0]+3,b[1]+3].join(',')+',urn:ogc:def:crs:EPSG::25832'}).toString();
 const r=await fetch(url,{signal:AbortSignal.timeout(55000),headers:{Origin:'https://kaikmedia-create.github.io'}}),raw=await readLimited(r,4000000),text=new TextDecoder().decode(raw);
 console.log('FIDELITY_WFS_SAMPLE',JSON.stringify({url:String(url),status:r.status,cors:r.headers.get('access-control-allow-origin'),bytes:raw.length,xml:text}));
 assert.match(text,/RoofSurface/);assert.match(text,/WallSurface/);assert.match(text,/GroundSurface/);
});
