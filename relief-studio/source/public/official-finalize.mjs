/** Bounded finalization of derived print geometry; source coordinates stay immutable. */
import {inspectPrintMesh} from './official-print.mjs';
import {sourceError} from './official-geometry.mjs';
import {repairFloat32Degeneracies} from './official-numeric.mjs';
import {separatePrintContacts} from './official-contact.mjs';
function unpack(out){
 const vertices=new Float32Array(out.numVert*3),classes=new Uint8Array(out.numVert);
 for(let i=0;i<out.numVert;i++){vertices.set(out.vertProperties.slice(i*out.numProp,i*out.numProp+3),i*3);classes[i]=Math.round(Math.max(0,Math.min(7,out.vertProperties[i*out.numProp+3]||0)));}
 return {vertices,classes,indices:Uint32Array.from(out.triVerts)};
}
function kernelView(mesh){const numVert=mesh.vertices.length/3,vertProperties=new Float32Array(numVert*4);for(let i=0;i<numVert;i++){vertProperties.set(mesh.vertices.slice(i*3,i*3+3),i*4);vertProperties[i*4+3]=mesh.classes[i];}return {numVert,numProp:4,vertProperties,triVerts:mesh.indices};}
function bounds(mesh){const b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];for(let i=0;i<mesh.vertices.length;i++){const k=i%3,x=mesh.vertices[i];b[k]=Math.min(b[k],x);b[k+3]=Math.max(b[k+3],x);}return b;}
// A whole decade between the two smallest candidates skipped a safe solution
// for the captured Weinheim WFS union. Sample its geometric midpoint without
// relaxing ANY topology, volume, surface-area or displacement acceptance cap.
export const PRINT_REPAIR_TOLERANCES=Object.freeze([1e-5,Math.sqrt(1e-5*1e-4),1e-4,0.0005,0.001,0.002,0.005]);
export function finalizePrintBody(body,{signal}={}){
 const original=unpack(body.getMesh()),before=inspectPrintMesh(original);
 if(before.status!=='failed')return {mesh:original,audit:[]};
 const originalBounds=bounds(original),volume=body.volume(),area=body.surfaceArea(),attempts=[];
 for(const resetFaces of [false,true])for(const toleranceMm of PRINT_REPAIR_TOLERANCES){
  signal?.throwIfAborted();let source=body,candidate,precise;
  try{
   if(resetFaces)source=body.asOriginal();
   precise=source.setTolerance(toleranceMm);candidate=precise.simplify(toleranceMm);
   if(candidate.status()!=='NoError')continue;
   const raw=candidate.getMesh();let mesh=unpack(raw),after=inspectPrintMesh(mesh),contact=null,numeric=null,contactRaw=raw;
   if(after.degenerateTriangles){const fixed=repairFloat32Degeneracies(raw);if(fixed){mesh=fixed.mesh;numeric=fixed.audit;contactRaw=kernelView(mesh);after=inspectPrintMesh(mesh);}}
   if(after.status==='failed'&&!after.degenerateTriangles){for(const distanceMm of [0.00002,0.00005,0.0001]){const separated=separatePrintContacts(contactRaw,{distanceMm});if(!separated)continue;const proof=inspectPrintMesh(separated.mesh);if(proof.status==='passed'){mesh=separated.mesh;after=proof;contact=separated.audit;break;}}}
   const candidateBounds=bounds(mesh);
   const volumeDeltaMm3=Math.abs(after.volumeMm3-volume),boundsDeltaMm=Math.max(...candidateBounds.map((x,i)=>Math.abs(x-originalBounds[i])));
   const safe=volumeDeltaMm3<=Math.max(1e-7,Math.abs(volume)*0.0005)&&volumeDeltaMm3<=Math.max(1e-7,area*Math.max(toleranceMm,contact?.maxDisplacementMm||0)*4)&&boundsDeltaMm<=Math.max(toleranceMm,contact?.maxDisplacementMm||0)*4;
   attempts.push({toleranceMm,resetFaces,volumeDeltaMm3,boundsDeltaMm,safe,contact,numeric,topology:after});
   if(after.status==='passed'&&safe)return {mesh,audit:[{kind:'numeric-print-sliver-repair',sourceGeometryChanged:false,printGeometryChanged:true,toleranceMm,resetFaceTracking:resetFaces,volumeDeltaMm3,boundsDeltaMm,trianglesBefore:before.triangles,trianglesAfter:after.triangles,reason:'Kernel vereinfacht ausschließlich das abgeleitete Druckmesh mit höchstens 0,005 mm lokaler Toleranz; kein Schließen fehlender Quellflächen.'},...(numeric?[numeric]:[]),...(contact?[contact]:[])]};
  }finally{candidate?.delete();precise?.delete();if(source!==body)source.delete();}
 }
 const error=sourceError('Numerische Schnittstellen des Druckmeshes konnten nicht sicher repariert werden.','PRINT_TOPOLOGY');error.details={before,attempts};throw error;
}
