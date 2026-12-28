/** Inspect bytes that actually leave the exporter, not just its input mesh. */
import assert from 'node:assert/strict';
import {inspectPrintMesh} from '../public/official-print.mjs';
export function checkSTL(raw,triangles){
 const b=Buffer.from(raw);assert.equal(b.readUInt32LE(80),triangles);assert.equal(b.length,84+50*triangles);
 const vertices=new Float32Array(triangles*9),indices=Uint32Array.from({length:triangles*3},(_,i)=>i);
 for(let f=0;f<triangles;f++)for(let j=0;j<9;j++)vertices[f*9+j]=b.readFloatLE(84+50*f+12+4*j);
 const audit=inspectPrintMesh({vertices,indices});assert.equal(audit.status,'passed','STL round-trip: '+JSON.stringify(audit));return audit;
}
export function check3MF(raw,triangles){
 // The existing writer emits stored ZIP entries; parse the actual model XML.
 const text=Buffer.from(raw).toString('utf8');assert(text.includes('Metadata/sources.json'));assert(text.includes('rs-print-audit-1'));
 const vertices=Float32Array.from([...text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].flatMap(m=>m.slice(1).map(Number)));
 const indices=Uint32Array.from([...text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)].flatMap(m=>m.slice(1).map(Number)));
 assert.equal(indices.length/3,triangles);const audit=inspectPrintMesh({vertices,indices});assert.equal(audit.status,'passed','3MF round-trip: '+JSON.stringify(audit));
 // Every stored vertex must have an index identity, not only a coincident seam.
 assert.equal(audit.canonicalVertices,vertices.length/3,'3MF must contain sewn vertex indices');return audit;
}
