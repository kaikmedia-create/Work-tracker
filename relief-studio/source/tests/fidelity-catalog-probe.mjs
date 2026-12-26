import {readLimited} from '../public/official-archive.mjs';
const endpoint='https://owsproxy.lgl-bw.de/owsproxy/wfs/WFS_LGL-BW_LoD2_Aktualitaet';
export async function inspectCatalog(){
 const url=new URL(endpoint);url.search=new URLSearchParams({SERVICE:'WFS',VERSION:'1.1.0',REQUEST:'GetFeature',TYPENAME:'verm:v_lod2_aktualitaet',MAXFEATURES:'10',OUTPUTFORMAT:'application/json',SRSNAME:'EPSG:25832',BBOX:'476500,5488000,476900,5488400,EPSG:25832'}).toString();
 const r=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{Origin:'https://kaikmedia-create.github.io'}}),text=new TextDecoder().decode(await readLimited(r,1000000));
 console.log('FIDELITY_CATALOG',JSON.stringify({url:String(url),status:r.status,cors:r.headers.get('access-control-allow-origin'),text}));
 return text;
}
