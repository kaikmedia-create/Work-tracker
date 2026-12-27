/** Control-flow regressions run offline; CI additionally uses the real pinned
 * Manifold kernel. Box doubles test ownership/filtering, not CSG correctness. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const source=await readFile(new URL('../public/official-mesh.mjs',import.meta.url),'utf8');
const start=source.indexOf('export function recoverPrintConnectivity('),end=source.indexOf('/** Exported for deterministic geometry tests',start);
assert(start>=0&&end>start,'Production recovery must be available to regression tests');
const functionText=source.slice(start,end).replace('export function','function');
const faces=[0,3,2,0,2,1,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7,4,5,6,4,6,7];
const box=(id,x,y,z,dx,dy,dz,volume=dx*dy*dz)=>({id,b:[x,y,z,x+dx,y+dy,z+dz],volume});
function mesh(b){const [x,y,z,X,Y,Z]=b;return {numProp:3,vertProperties:Float32Array.from([[x,y,z],[X,y,z],[X,Y,z],[x,Y,z],[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]].flat()),triVerts:Uint32Array.from(faces)};}
function harness({disconnect=false}={}){
 const allocations=[],supports=[];
 class Body{
  constructor(shapes){this.shapes=shapes;this.deleted=false;allocations.push(this);}
  delete(){assert(!this.deleted,'double deletion');this.deleted=true;}
  decompose(){assert(!this.deleted);return this.shapes.map(s=>new Body([s]));}
  status(){return 'NoError';}
  volume(){return this.shapes.reduce((v,s)=>v+s.volume,0);}
  getMesh(){return mesh(this.shapes[0].b);}
  static compose(parts){return new Body(parts.flatMap(p=>p.shapes));}
  static union(parts){
   const all=parts.flatMap(p=>p.shapes);
   if(disconnect)return new Body(all);
   const positive=all.filter(s=>s.volume>0),negative=all.filter(s=>s.volume<=0),joined=[];
   // AABB connectivity suffices for the axis-aligned control-flow fixtures.
   while(positive.length){const group=[positive.shift()];let changed=true;
    while(changed){changed=false;for(let i=positive.length-1;i>=0;i--)if(group.some(a=>[0,1,2].every(k=>Math.min(a.b[k+3],positive[i].b[k+3])>Math.max(a.b[k],positive[i].b[k])))){group.push(positive.splice(i,1)[0]);changed=true;}}
    joined.push({id:group.map(s=>s.id).join('+'),b:group[0].b,volume:group.reduce((n,s)=>n+s.volume,0)});
   }
   return new Body([...joined,...negative]);
  }
 }
 const makeBody=(_lib,vertices)=>{const a=Array.from(vertices),bounds=[0,1,2].map(k=>Math.min(...a.filter((_v,i)=>i%3===k))).concat([0,1,2].map(k=>Math.max(...a.filter((_v,i)=>i%3===k))));supports.push(bounds);return new Body([{id:'support',b:bounds,volume:(bounds[3]-bounds[0])*(bounds[4]-bounds[1])*(bounds[5]-bounds[2])}]);};
 const recover=runInNewContext(functionText+'\nrecoverPrintConnectivity',{makeBody,sourceError:(message,code)=>Object.assign(new Error(message),{code})});
 const input=shapes=>new Body(shapes),run=(body,options)=>recover({Manifold:Body},body,200,200,options);
 const clean=(input,output)=>{if(output&&output!==input)output.delete();assert(!input.deleted,'borrowed input was deleted');input.delete();assert(allocations.every(p=>p.deleted),'temporary WASM body leaked');};
 return {input,run,clean,supports};
}
const plate=()=>box('plate',-100,-100,0,200,200,3);
const tiny=n=>Array.from({length:n},(_,i)=>box('tiny'+i,-90+(i%20)*4,-80+Math.floor(i/20)*4,5,.1,.1,.1));
const buildings=n=>Array.from({length:n},(_,i)=>box('building'+i,-80+(i%20)*8,-50+Math.floor(i/20)*8,6,2,2,2));

test('connectivity: connected input is borrowed, not rebuilt or deleted',()=>{const h=harness(),p=h.input([plate()]),out=h.run(p);assert.equal(out.result,p);assert.equal(out.audit.length,0);h.clean(p,out.result);});
test('connectivity: >64 tiny fragments are filtered before support budgeting',()=>{const h=harness(),p=h.input([plate(),...tiny(200)]),out=h.run(p);assert.equal(out.audit.length,200);assert(out.audit.every(a=>a.kind==='omitted-subresolution-fragment'));assert.equal(h.supports.length,0);assert.equal(out.result.volume(),120000);assert.equal(p.shapes.length,201);h.clean(p,out.result);});
test('connectivity: trimmed fragments stay removed when a real building needs support',()=>{const h=harness(),p=h.input([plate(),...tiny(80),...buildings(1)]),out=h.run(p);assert.equal(out.audit.filter(a=>a.kind==='print-support').length,1);assert.equal(out.audit.filter(a=>a.kind==='omitted-subresolution-fragment').length,80);assert(!out.result.shapes.some(s=>s.id.includes('tiny')));assert(out.audit.every(a=>a.sourceGeometryChanged===false));h.clean(p,out.result);});
test('connectivity: >64 real floating bodies are supported, never discarded',()=>{const h=harness(),p=h.input([plate(),...buildings(80)]),progress=[],out=h.run(p,{progress:p=>progress.push(p)});assert.equal(h.supports.length,80);assert.equal(out.audit.length,80);assert.equal(out.result.shapes.length,1);assert.equal(progress.at(-1).done,80);assert(out.result.shapes[0].id.includes('building79'));h.clean(p,out.result);});
test('connectivity: negative-volume cavity shells are preserved without supports',()=>{const h=harness(),cavity=box('cavity',0,0,1,.1,.1,.1,-.001),p=h.input([plate(),cavity,...tiny(80)]),out=h.run(p);assert(out.result.shapes.some(s=>s.id==='cavity'));assert.equal(h.supports.length,0);assert.equal(out.result.volume(),119999.999);h.clean(p,out.result);});
test('connectivity: an in-bounds edge underside gets an in-bounds support',()=>{const h=harness(),p=h.input([plate(),box('edge',99.8,0,6,.2,2,2)]),out=h.run(p);assert.equal(h.supports.length,1);assert(h.supports[0][3]<100);assert(h.supports[0][0]>-100);h.clean(p,out.result);});
test('connectivity: broad zero-volume numerical fragments do not consume supports',()=>{const h=harness(),p=h.input([plate(),box('collapsed',0,0,5,3,2,1e-19,6e-19)]),out=h.run(p);assert.equal(out.audit.length,1);assert.equal(out.audit[0].kind,'omitted-subresolution-fragment');assert.equal(h.supports.length,0);h.clean(p,out.result);});
test('connectivity: threshold is strict; 0.02 mm3 is not removed',()=>{const h=harness(),p=h.input([plate(),box('threshold',0,0,5,.2,.2,.5,.02)]),out=h.run(p);assert.equal(out.audit[0].kind,'print-support');h.clean(p,out.result);});
test('connectivity: support budget fails closed with useful counts and no leak',()=>{const h=harness(),p=h.input([plate(),...buildings(2049),...tiny(80)]);assert.throws(()=>h.run(p),e=>e.code==='OFFICIAL_DISCONNECTED'&&e.details.supportsRequired===2049&&e.details.omitted===80);h.clean(p);});
test('connectivity: abort during support creation frees trimmed and support bodies',()=>{const h=harness(),p=h.input([plate(),...tiny(80),...buildings(80)]),c=new AbortController();assert.throws(()=>h.run(p,{signal:c.signal,progress:p=>{if(p.done===32)c.abort();}}),{name:'AbortError'});h.clean(p);});
test('connectivity: failed final union is rejected and frees every temporary',()=>{const h=harness({disconnect:true}),p=h.input([plate(),...tiny(80),...buildings(1)]);assert.throws(()=>h.run(p),e=>e.code==='OFFICIAL_DISCONNECTED'&&e.details.final>1);h.clean(p);});
test('connectivity: nonfinite geometry is not silently discarded',()=>{const h=harness(),p=h.input([plate(),box('bad',NaN,0,5,1,1,1)]);assert.throws(()=>h.run(p),{code:'OFFICIAL_DISCONNECTED'});h.clean(p);});
test('connectivity: a non-supportable source remains an error, not a false success',()=>{const h=harness(),p=h.input([plate(),box('outside',101,0,5,2,2,2)]);assert.throws(()=>h.run(p),{code:'OFFICIAL_DISCONNECTED'});h.clean(p);});

let kernelPromise;
async function realKernel(){return kernelPromise??=(async()=>{
 let dir=process.env.RELIEF_MANIFOLD_DIR;
 if(!dir){dir=await mkdtemp(join(tmpdir(),'rs-connectivity-'));for(const [name,hash] of [['manifold.js','ca3c8a88df63bb3083013d1eb7f700bf23216594f6e98a2566e34f55d7341ce8'],['manifold.wasm','73e3b419ad31294f6b1cc478173944e50efc4a34bfdeeff0107bdfc12975f11c']]){const r=await fetch('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/'+name,{signal:AbortSignal.timeout(30000)});assert(r.ok);const b=Buffer.from(await r.arrayBuffer());assert.equal(createHash('sha256').update(b).digest('hex'),hash);await writeFile(join(dir,name),b);}await writeFile(join(dir,'package.json'),'{"type":"module"}');}
 const {default:Module}=await import(pathToFileURL(join(dir,'manifold.js'))),lib=await Module({wasmBinary:await readFile(join(dir,'manifold.wasm'))});lib.setup();return lib;
})();}
const integration={skip:!process.env.CI&&!process.env.RELIEF_MANIFOLD_DIR&&!process.env.RELIEF_GEOMETRY,timeout:120000};
async function realCase(tinyCount,buildingCount,edge=false){
 const lib=await realKernel(),{recoverPrintConnectivity}=await import('../public/official-mesh.mjs'),owned=[];
 const keep=b=>(owned.push(b),b),cube=(size,at)=>{const c=keep(lib.Manifold.cube(size));return keep(c.translate(at));};
 try{
  const base=cube([200,200,3],[-100,-100,0]);
  const pieces=tiny(tinyCount).concat(edge?[box('edge',99.8,0,6,.2,2,2)]:buildings(buildingCount)).map(s=>cube([s.b[3]-s.b[0],s.b[4]-s.b[1],s.b[5]-s.b[2]],s.b.slice(0,3)));
  const input=keep(lib.Manifold.compose([base,...pieces])),before=input.volume(),out=recoverPrintConnectivity(lib,input,200,200);if(out.result!==input)keep(out.result);
  assert.equal(out.result.status(),'NoError');
  const parts=out.result.decompose();try{assert.equal(parts.filter(p=>p.volume()>0).length,1);}finally{parts.forEach(p=>p.delete());}
  assert.equal(out.audit.filter(a=>a.kind==='omitted-subresolution-fragment').length,tinyCount);
  assert.equal(out.audit.filter(a=>a.kind==='print-support').length,edge?1:buildingCount);
  assert.equal(input.volume(),before,'borrowed source must not mutate');
  const expected=keep(lib.Manifold.compose([base,...pieces.slice(tinyCount)])),lost=keep(expected.subtract(out.result));assert(Math.abs(lost.volume())<1e-5,'retained material must not be lost');
  console.log('REAL_CONNECTIVITY',JSON.stringify({tinyCount,buildingCount,edge,volume:out.result.volume(),adjustments:out.audit.length}));
 }finally{for(const p of owned.reverse())p.delete();}
}
test('Manifold 3.5.4: 200 slivers do not trigger the former 64-shell limit',integration,()=>realCase(200,0));
test('Manifold 3.5.4: omitted slivers stay removed during support union',integration,()=>realCase(2,1));
test('Manifold 3.5.4: 80 real bodies plus 80 slivers keep every building',integration,()=>realCase(80,80));
test('Manifold 3.5.4: support for a cropped edge building',integration,()=>realCase(0,0,true));
test('Manifold 3.5.4: a closed cavity is not mistaken for floating material',integration,async()=>{
 const lib=await realKernel(),{recoverPrintConnectivity}=await import('../public/official-mesh.mjs'),owned=[];const keep=b=>(owned.push(b),b);
 try{const c=keep(lib.Manifold.cube([200,200,3])),outer=keep(c.translate([-100,-100,0])),v=keep(lib.Manifold.cube([1,1,1])),voidBody=keep(v.translate([0,0,1])),hollow=keep(outer.subtract(voidBody));const before=hollow.volume(),out=recoverPrintConnectivity(lib,hollow,200,200);if(out.result!==hollow)keep(out.result);assert.equal(out.audit.length,0);assert(Math.abs(out.result.volume()-before)<1e-8);}finally{owned.reverse().forEach(b=>b.delete());}
});
