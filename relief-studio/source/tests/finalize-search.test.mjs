/** Selection/conservation tests with an injected kernel stub. Real kernel and
 * actual serialized exports are exercised by the captured WFS/archive suites. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {finalizePrintBody,PRINT_REPAIR_TOLERANCES} from '../public/official-finalize.mjs';
import {inspectPrintMesh} from '../public/official-print.mjs';
const points=[[0,0,0],[10,0,0],[10,10,0],[0,10,0],[0,0,10],[10,0,10],[10,10,10],[0,10,10]];
const faces=[0,3,2,0,2,1,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7,4,5,6,4,6,7];
function raw({bad=false,offset=0}={}){
 return {numVert:8,numProp:4,vertProperties:Float32Array.from(points.flatMap(p=>[p[0]+offset,p[1],p[2],1])),triVerts:Uint32Array.from(bad?[...faces,0,0,1]:faces)};
}
function kernelStub({volume=999.97,area=600,offset=0,validAt=t=>t<1e-4,alreadyValid=false}={}){
 const live=new Set(),calls=[],input=raw({bad:!alreadyValid});
 const own=obj=>{live.add(obj);obj.delete=()=>{assert(live.delete(obj),'temporary freed twice');};return obj;};
 const source={setTolerance(t){calls.push(t);return own({simplify(){return own({status:()=> 'NoError',getMesh:()=>raw({bad:!validAt(t),offset})});}});}};
 const body={...source,getMesh:()=>input,volume:()=>volume,surfaceArea:()=>area,
  asOriginal:()=>own({...source}),delete:()=>assert.fail('borrowed source must never be deleted')};
 return {body,input,live,calls};
}
test('finalizer fills its order-of-magnitude gap without raising its tolerance ceiling',()=>{
 assert(Object.isFrozen(PRINT_REPAIR_TOLERANCES));
 assert.equal(PRINT_REPAIR_TOLERANCES[0],.00001);
 assert.equal(PRINT_REPAIR_TOLERANCES.at(-1),.005);
 assert(PRINT_REPAIR_TOLERANCES.includes(Math.sqrt(1e-5*1e-4)));
 assert(PRINT_REPAIR_TOLERANCES.every((t,i)=>Number.isFinite(t)&&t>0&&(!i||t>PRINT_REPAIR_TOLERANCES[i-1])));
});
test('finalizer accepts the intermediate valid candidate only after conservation checks',()=>{
 const k=kernelStub(),before=JSON.stringify(k.input),result=finalizePrintBody(k.body);
 assert.equal(inspectPrintMesh(result.mesh).status,'passed');
 assert.equal(result.audit[0].toleranceMm,Math.sqrt(1e-5*1e-4));
 assert.equal(result.audit[0].sourceGeometryChanged,false);
 assert.equal(JSON.stringify(k.input),before);assert.equal(k.live.size,0);
});
for(const [name,options] of [
 ['relative-volume cap',{volume:900,validAt:()=>true}],
 ['surface-area cap',{area:.0001,validAt:()=>true}],
 ['displacement cap',{offset:1,validAt:()=>true}],
 ['topology check',{validAt:()=>false}]
])test('finalizer still rejects violations of '+name,()=>{
 const k=kernelStub(options);
 assert.throws(()=>finalizePrintBody(k.body),e=>e.code==='PRINT_TOPOLOGY');
 assert.equal(k.live.size,0);
});
test('finalizer leaves an already-valid body unchanged and does not simplify it',()=>{
 const k=kernelStub({alreadyValid:true}),result=finalizePrintBody(k.body);
 assert.deepEqual(result.audit,[]);assert.equal(k.calls.length,0);assert.equal(k.live.size,0);
});
test('finalizer cancellation is not converted into a repaired substitute',()=>{
 const k=kernelStub(),c=new AbortController();c.abort();
 assert.throws(()=>finalizePrintBody(k.body,{signal:c.signal}),e=>e.name==='AbortError');
 assert.equal(k.calls.length,0);assert.equal(k.live.size,0);
});
