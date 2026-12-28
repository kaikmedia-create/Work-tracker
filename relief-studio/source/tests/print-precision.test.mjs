import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPrintMesh} from '../public/official-print.mjs';
import {compactExactMesh} from '../public/official-topology.mjs';
import './launch-geometry.test.mjs';
const faces=[0,3,2,0,2,1,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7,4,5,6,4,6,7];
function cube(x=0,y=0,z=0,width=1){return {vertices:Float32Array.from([[x,y,z],[x+width,y,z],[x+width,y+1,z],[x,y+1,z],[x,y,z+1],[x+width,y,z+1],[x+width,y+1,z+1],[x,y+1,z+1]].flat()),indices:Uint32Array.from(faces)};}
test('print precision: a closed sub-quantization edge is not rounded away',()=>{
 const mesh=cube(0,0,0,1e-6),before=Array.from(mesh.vertices),audit=inspectPrintMesh(mesh);
 assert.equal(audit.status,'passed',JSON.stringify(audit));assert.equal(audit.canonicalVertices,8);assert.equal(audit.toleranceMm,0);assert.deepEqual(Array.from(mesh.vertices),before);
});
test('print precision: exact material seams are sewn in actual export indices',()=>{
 const mesh=cube(),vertices=Float32Array.from([...mesh.indices].flatMap(id=>[...mesh.vertices.slice(id*3,id*3+3)]));
 const soup={vertices,indices:Uint32Array.from({length:mesh.indices.length},(_,i)=>i)};
 const sewn=compactExactMesh(soup);assert.equal(sewn.vertices.length,24);assert.equal(inspectPrintMesh(sewn).status,'passed');
 for(let i=0;i<soup.indices.length;i++)assert.deepEqual([...sewn.vertices.slice(sewn.indices[i]*3,sewn.indices[i]*3+3)],[...soup.vertices.slice(i*3,i*3+3)]);
});
test('print precision: vertex-only contact is not one printable material',()=>{
 const a=cube(),b=cube(1,1,1),mesh={vertices:Float32Array.from([...a.vertices,...b.vertices]),indices:Uint32Array.from([...a.indices,...b.indices.map(i=>i+8)])},audit=inspectPrintMesh(mesh);
 assert.equal(audit.boundaryEdges,0);assert.equal(audit.nonManifoldEdges,0);assert.equal(audit.nonManifoldVertices,1);assert.equal(audit.positiveMaterials,2);assert.equal(audit.status,'failed');
});
test('print precision: holes, reversed faces, zero-area triangles and bad indices remain errors',()=>{
 const mesh=cube();assert.equal(inspectPrintMesh({...mesh,indices:mesh.indices.slice(3)}).status,'failed');
 const reversed=mesh.indices.slice();[reversed[0],reversed[1]]=[reversed[1],reversed[0]];assert.equal(inspectPrintMesh({...mesh,indices:reversed}).status,'failed');
 const zero=mesh.indices.slice();zero[0]=zero[1];assert(inspectPrintMesh({...mesh,indices:zero}).degenerateTriangles>0);
 const bad=mesh.indices.slice();bad[0]=999;assert.throws(()=>inspectPrintMesh({...mesh,indices:bad}),{code:'PRINT_GEOMETRY'});
 assert.equal(inspectPrintMesh(mesh,{maxTriangles:1}).status,'not-checked');
});
test('print precision: a correctly wound cavity is retained, not counted as floating material',()=>{
 const a=cube(),b=cube(.2,.2,.2,.2);b.vertices=b.vertices.map((x,i)=>i%3===0?x:.2+(x-.2)*.2);
 const mesh={vertices:Float32Array.from([...a.vertices,...b.vertices]),indices:Uint32Array.from([...a.indices,...b.indices.slice().reverse().map(i=>i+8)])};
 const audit=inspectPrintMesh(mesh);assert.equal(audit.status,'passed',JSON.stringify(audit));assert.equal(audit.cavityShells,1);assert.equal(audit.positiveMaterials,1);
});
