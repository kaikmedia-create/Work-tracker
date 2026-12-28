import {readFile,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
let promise;
export async function launchKernel(){return promise??=(async()=>{
 const dir=process.env.RELIEF_MANIFOLD_DIR||await mkdtemp(join(tmpdir(),'rs-launch-kernel-'));
 for(const [name,hash]of [['manifold.js','ca3c8a88df63bb3083013d1eb7f700bf23216594f6e98a2566e34f55d7341ce8'],['manifold.wasm','73e3b419ad31294f6b1cc478173944e50efc4a34bfdeeff0107bdfc12975f11c']]){
  let b;if(process.env.RELIEF_MANIFOLD_DIR)b=await readFile(join(dir,name));else{const r=await fetch('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/'+name,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Kernel HTTP '+r.status);b=Buffer.from(await r.arrayBuffer());await writeFile(join(dir,name),b);}
  if(createHash('sha256').update(b).digest('hex')!==hash)throw Error('Kernel checksum '+name);
 }
 await writeFile(join(dir,'package.json'),'{"type":"module"}');const {default:Module}=await import(pathToFileURL(join(dir,'manifold.js'))),lib=await Module({wasmBinary:await readFile(join(dir,'manifold.wasm'))});lib.setup();return lib;
})();}
