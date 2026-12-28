/** Bounded, cancellable CityGML WFS acquisition. No generic proxy or user-supplied URL.
 * Browser CORS failure is reported as unavailable; it never proves absence.
 */
import {toUTM,parseCityGML,sourceError} from './official-geometry.mjs';
import {readLimited} from './official-archive.mjs';
import {validBounds,intersects,BW_BOUNDS,FIDELITY_VERSION,requireCommercialSource} from './official-policy.mjs';
export const LGL_WFS = 'https://owsproxy.lgl-bw.de/owsproxy/wfs/WFS_INSP_BW_Gebauede_3D_LoD2';
export const LGL_WFS_SOURCE = Object.freeze({provider:'LGL Baden-Württemberg',official:true,url:LGL_WFS,
  license:'dl-de/by-2-0',licenseURL:'https://www.govdata.de/dl-de/by-2-0',
  attribution:'Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0',crs:'EPSG:25832',verticalDatum:'DHHN2016',lod:2,
  detail:'Amtliches generalisiertes LoD2. Keine Dachaufbauten, keine Fassadentexturen; keine LoD3-Zusage.'});
const PAGE_SIZE=100, MAX_PAGES=40, MAX_BYTES=50_000_000;
export function wfsQuery(bounds,startIndex=0,{count=PAGE_SIZE,resultType='results'}={}) {
  validBounds(bounds);
  if (!Number.isSafeInteger(startIndex)||startIndex<0||!Number.isInteger(count)||count<1||count>100) throw sourceError('Ungültige WFS-Seite.','SOURCE_PAGE');
  const pts=[];
  // Densified perimeter, with a small projection-rounding margin, not just two corners.
  for(let i=0;i<=8;i++){const t=i/8,x=bounds[0]+(bounds[2]-bounds[0])*t,y=bounds[1]+(bounds[3]-bounds[1])*t;
    pts.push(toUTM(x,bounds[1]),toUTM(x,bounds[3]),toUTM(bounds[0],y),toUTM(bounds[2],y));}
  const box=[Math.min(...pts.map(p=>p[0]))-1,Math.min(...pts.map(p=>p[1]))-1,Math.max(...pts.map(p=>p[0]))+1,Math.max(...pts.map(p=>p[1]))+1];
  const u=new URL(LGL_WFS);
  u.search=new URLSearchParams({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:'bldg:Building',
    SRSNAME:'urn:ogc:def:crs:EPSG::25832',BBOX:box.map(x=>x.toFixed(3)).join(',')+',urn:ogc:def:crs:EPSG::25832',
    COUNT:String(count),STARTINDEX:String(startIndex),RESULTTYPE:resultType}).toString();
  return u;
}
export function wfsPageInfo(text) {
  if (typeof text!=='string'||/<!DOCTYPE|<!ENTITY/i.test(text)) throw sourceError('Unsicheres WFS-XML.','SOURCE_XML');
  const error=text.match(/<(?:[\w.-]+:)?ExceptionText\b[^>]*>([\s\S]*?)<\//);
  if(error) throw sourceError('Amtlicher Dienst: '+error[1].replace(/<[^>]*>/g,'').slice(0,240),'SOURCE_WFS');
  const root=text.match(/<(?:[\w.-]+:)?FeatureCollection\b([^>]*)>/);
  if(!root || (!/<\/(?:[\w.-]+:)?FeatureCollection\s*>\s*$/.test(text)&&! /\/\s*>$/.test(root[0]))) throw sourceError('Keine WFS-FeatureCollection; Antwort wird nicht als vollständiger Datensatz gewertet.','SOURCE_WFS');
  const attributes=Object.fromEntries([...root[1].matchAll(/([\w:.-]+)\s*=\s*(["'])(.*?)\2/g)].map(m=>[m[1],m[3]]));
  const number=v=>/^\d+$/.test(v||'')?Number(v):null;
  const count=[...text.matchAll(/<(?:[\w.-]+:)?(?:member|cityObjectMember)\b[^>]*>/g)].length;
  const returned=number(attributes.numberReturned),matched=number(attributes.numberMatched);
  if(returned!==null&&returned!==count) throw sourceError('WFS meldet eine andere Objektzahl als geliefert.','SOURCE_INCOMPLETE');
  if(matched!==null&&(!Number.isSafeInteger(matched)||matched<0)||returned!==null&&!Number.isSafeInteger(returned)) throw sourceError('Ungültige WFS-Objektzahl.','SOURCE_WFS');
  return {returned:returned??count,matched,next:attributes.next?.replace(/&amp;/g,'&')||null,timeStamp:attributes.timeStamp||null};
}
export async function loadLGLWFS(bounds,{signal=AbortSignal.timeout(60000),fetcher=fetch,onProgress=()=>{},maxBytes=MAX_BYTES,maxPages=MAX_PAGES}={}) {
  validBounds(bounds); requireCommercialSource(LGL_WFS_SOURCE);
  const report={provider:LGL_WFS_SOURCE.provider,transport:'wfs-citygml',bounds:bounds.slice(),status:'outside',models:0,rejected:0,bytes:0,pages:0,queryComplete:false};
  const out={schema:'rs-official-pack-1',policyVersion:FIDELITY_VERSION,bounds:bounds.slice(),models:[],rejected:[],reports:[report],fetchedAt:Date.now()};
  if(!intersects(bounds,BW_BOUNDS))return out;
  const area=(bounds[2]-bounds[0])*111320*Math.cos((bounds[1]+bounds[3])/2*Math.PI/180)*(bounds[3]-bounds[1])*111320;
  if(area>64_000_000) {report.status='unavailable';report.reason='Amtliche Detailabfrage ist auf 64 km² begrenzt; kleineren Ausschnitt wählen.';return out;}
  const scope=[Math.max(bounds[0],BW_BOUNDS[0]),Math.max(bounds[1],BW_BOUNDS[1]),Math.min(bounds[2],BW_BOUNDS[2]),Math.min(bounds[3],BW_BOUNDS[3])];
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(new DOMException('Amtlicher Dienst: Zeitlimit.','TimeoutError')),60000);
  const combined=AbortSignal.any([signal,controller.signal]);
  let start=0,matched=null,url=wfsQuery(scope),firstID=null; const seenURLs=new Set();
  const ids=new Set(),pageHashes=new Set();report.status='loading';
  try {
    for(let page=0;page<Math.min(MAX_PAGES,maxPages);page++){
      combined.throwIfAborted();if(seenURLs.has(String(url)))throw sourceError('Wiederholter WFS-Folgelink.','SOURCE_PAGINATION');seenURLs.add(String(url));onProgress({step:'Amtliche Dach- und Wandflächen laden',done:start,total:matched||0,pass:1});
      const response=await fetcher(url,{signal:combined,credentials:'omit',redirect:'error'});
      const bytes=await readLimited(response,Math.min(12_000_000,maxBytes-report.bytes));report.bytes+=bytes.length;
      if(report.bytes>maxBytes)throw sourceError('Amtliche Abfrage überschreitet das Gesamtbudget.','SOURCE_LIMIT');
      const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),info=wfsPageInfo(text);
      const fingerprint=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(info.returned&&pageHashes.has(fingerprint))throw sourceError('WFS wiederholt eine Seite; Abfrage bleibt unvollständig.','SOURCE_PAGINATION');
      pageHashes.add(fingerprint);
      const pageIDs=[...text.matchAll(/<(?:[\w.-]+:)?Building\b[^>]*\b(?:gml:)?id=["']([^"']+)/g)].map(m=>m[1]);
      if(page>0&&pageIDs.length&&pageIDs[0]===firstID)throw sourceError('WFS ignoriert die Seitennummer; keine vollständige Abdeckung.','SOURCE_PAGINATION');
      if(page===0)firstID=pageIDs[0]||null;
      if(info.matched!==null){if(matched!==null&&matched!==info.matched)throw sourceError('Quelldaten ändern sich während der Abfrage. Bitte erneut laden.','SOURCE_CHANGED');matched=info.matched;}
      if(info.returned){
        const source={...LGL_WFS_SOURCE,queryURL:String(url),responseSHA256:fingerprint,retrievedAt:new Date().toISOString(),serviceTimeStamp:info.timeStamp};
        const parsed=parseCityGML(text.replace(/<(\/?)(?:[\w.-]+:)?member\b/g,'<$1core:cityObjectMember'),source,bounds);
        for(const m of parsed.models)if(!ids.has(m.id)){ids.add(m.id);out.models.push(m);}
        out.rejected.push(...parsed.rejected);
      }
      report.pages++;start+=info.returned;report.models=out.models.length;report.rejected=out.rejected.length;report.returnedFeatures=start;report.matchedFeatures=matched;
      if(out.models.length>7000||out.models.reduce((n,m)=>n+m.triangles.length,0)>1_800_000)throw sourceError('Amtliche Geometrie überschreitet das Arbeitsbudget.','SOURCE_LIMIT');
      if(!info.next && (matched!==null?start>=matched:info.returned<PAGE_SIZE)){
        report.queryComplete=true;report.coverageBounds=scope.slice();report.status=out.rejected.length?'partial':'complete';
        if(out.rejected.length)report.reason=out.rejected.length+' amtliche Baukörper geometrisch abgelehnt; Lücken bleiben gekennzeichnet.';
        return out;
      }
      if(!info.returned)throw sourceError('Leere WFS-Seite vor Ende der Abfrage.','SOURCE_INCOMPLETE');
      if(info.next){const next=new URL(info.next,url),base=new URL(LGL_WFS);
        if(next.origin!==base.origin||next.pathname!==base.pathname||next.username||next.password||next.hash)throw sourceError('Unzulässiger WFS-Folgelink.','SOURCE_URL');
        // Preserve provider cursor parameters, but never accept a wider query or another service.
        const expected=wfsQuery(scope,start),params=new Map([...next.searchParams].map(([k,v])=>[k.toUpperCase(),v]));
        for(const key of ['SERVICE','VERSION','REQUEST','TYPENAMES','SRSNAME','BBOX']) {
          const value=params.get(key);if(value!==undefined&&value!==expected.searchParams.get(key))throw sourceError('WFS-Folgelink verändert den Ausschnitt.','SOURCE_URL');
        }
        for(const [key,value] of expected.searchParams) {for(const k of [...next.searchParams.keys()])if(k.toUpperCase()===key)next.searchParams.delete(k);next.searchParams.set(key,value);}
        url=next;
      } else url=wfsQuery(scope,start);
    }
    report.status='partial';report.reason='Seitenbudget erreicht; Abdeckung ist nicht vollständig.';
  }catch(e){
    if(signal.aborted)throw signal.reason||e;
    report.status=out.models.length?'partial':'unavailable';report.reason='Amtliche Ausschnittabfrage nicht vollständig: '+String(e.message).slice(0,240);report.code=e.code||e.name;
  }finally{clearTimeout(timeout);}
  return out;
}
