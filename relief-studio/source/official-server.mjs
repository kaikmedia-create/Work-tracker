/** Authenticated caller only. Two bounded workers; no arbitrary upstream URL. */
import {Worker} from 'node:worker_threads';
import {validBounds} from './public/official-policy.mjs';
const cache=new Map();let active=0,cacheBytes=0;
export function parseOfficialBounds(value){
 if(typeof value!=='string'||value.length>150||!/^[-+0-9.eE,]+$/.test(value))throw Error('Ungültiger Ausschnitt.');
 const parts=value.split(',');if(parts.some(x=>!x))throw Error('Ungültiger Ausschnitt.');
 return validBounds(parts.map(Number));
}
export async function serveOfficial(req,res,url,send){
 let bounds;try{bounds=parseOfficialBounds(url.searchParams.get('bbox'));}catch(e){send(res,400,JSON.stringify({error:e.message}),'application/json');return;}
 const id=JSON.stringify(bounds),entry=cache.get(id);
 if(entry&&entry.until>Date.now()){send(res,200,entry.body,'application/json');return;}
 if(active>=2){send(res,429,JSON.stringify({error:'Amtliche Geometrie wird bereits verarbeitet. Bitte erneut versuchen.'}),'application/json',{'Retry-After':'5'});return;}
 active++;let worker,timer,closed=false;
 const cancel=()=>{closed=true;worker?.terminate().catch(()=>{});};
 res.once('close',cancel);
 try{
  const pack=await new Promise((resolve,reject)=>{
   worker=new Worker(new URL('./official-worker.mjs',import.meta.url),{workerData:{bounds},resourceLimits:{maxOldGenerationSizeMb:384}});
   timer=setTimeout(()=>{worker.terminate().catch(()=>{});reject(Error('Zeitlimit der amtlichen Geometrieverarbeitung.'));},65000);
   worker.once('message',m=>m.error?reject(Error(m.error)):resolve(m.pack));
   worker.once('error',reject);worker.once('exit',code=>reject(Error('Geometrieprozess beendet ('+code+').')));
  });
  if(closed)return;
  const body=Buffer.from(JSON.stringify(pack));
  if(body.length>100_000_000)throw Error('Amtlicher Datensatz überschreitet das Antwortbudget.');
  if(body.length<16_000_000){
   if(cache.has(id)){cacheBytes-=cache.get(id).body.length;cache.delete(id);}
   while(cache.size>=8||cacheBytes+body.length>32_000_000){const k=cache.keys().next().value;if(k===undefined)break;cacheBytes-=cache.get(k).body.length;cache.delete(k);}
   const complete=pack.reports.every(r=>r.status==='complete'&&r.queryComplete);
   cache.set(id,{body,until:Date.now()+(complete?3600000:60000)});cacheBytes+=body.length;
  }
  send(res,200,body,'application/json');
 }catch(e){if(!closed)send(res,502,JSON.stringify({error:String(e.message).slice(0,400)}),'application/json');}
 finally{clearTimeout(timer);res.removeListener('close',cancel);await worker?.terminate().catch(()=>{});active--;}
}
