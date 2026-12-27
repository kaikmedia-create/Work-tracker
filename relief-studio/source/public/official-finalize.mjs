/** Finalize a Boolean body for Float32 STL/3MF. Never quantize coordinates or
 * fill holes. Retry only bounded kernel simplification of numeric slivers.
 * The caller owns body; every temporary body is deleted here.
 */
import {inspectPrintMesh} from './official-print.mjs';
import {sourceError} from './official-geometry.mjs';
function unpack(out){
 const vertices=new Float32Array(out.numVert*3),classes=new Uint8Array(out.numVert);
 for(let i=0;i<out.numVert;i++){vertices.set(out.vertProperties.slice(i*out.numProp,i*out.numProp+3),i*3);classes[i]=Math.round(Math.max(0,Math.min(7,out.vertProperties[i*out.numProp+3]||0)));}
 return {vertices,classes,indices:Uint32Array.from(out.triVerts)};
}
function bounds(mesh){const b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];for(let i=0;i<mesh.vertices.length;i++){const k=i%3,x=mesh.vertices[i];b[k]=Math.min(b[k],x);b[k+3]=Math.max(b[k+3],x);}return b;}
export function finalizePrintBody(body,{signal}={}){
 const original=unpack(body.getMesh()),before=inspectPrintMesh(original);
 if(before.status!=='failed')return {mesh:original,audit:[]};
 const originalBounds=bounds(original),volume=body.volume(),area=body.surfaceArea(),attempts=[];
 for(const resetFaces of [false,true])for(const toleranceMm of [1e-5,1e-4]){
  signal?.throwIfAborted();let source=body,candidate;
  try{
   if(resetFaces)source=body.asOriginal();
   candidate=source.simplify(toleranceMm);
   if(candidate.status()!=='NoError')continue;
   const mesh=unpack(candidate.getMesh()),after=inspectPrintMesh(mesh),candidateBounds=bounds(mesh);
   const volumeDeltaMm3=Math.abs(candidate.volume()-volume),boundsDeltaMm=Math.max(...candidateBounds.map((x,i)=>Math.abs(x-originalBounds[i])));
   const safe=volumeDeltaMm3<=Math.max(1e-7,area*toleranceMm*4)&&boundsDeltaMm<=toleranceMm*4;
   attempts.push({toleranceMm,resetFaces,volumeDeltaMm3,boundsDeltaMm,safe,topology:after});
   if(after.status==='passed'&&safe)return {mesh,audit:[{kind:'numeric-print-sliver-repair',sourceGeometryChanged:false,printGeometryChanged:true,toleranceMm,resetFaceTracking:resetFaces,volumeDeltaMm3,boundsDeltaMm,trianglesBefore:before.triangles,trianglesAfter:after.triangles,reason:'Kernel vereinfacht ausschließlich das abgeleitete Druckmesh mit höchstens 0,0001 mm lokaler Toleranz; kein Schließen fehlender Quellflächen.'}]};
  }finally{candidate?.delete();if(source!==body)source.delete();}
 }
 const error=sourceError('Numerische Schnittstellen des Druckmeshes konnten nicht sicher repariert werden.','PRINT_TOPOLOGY');error.details={before,attempts};throw error;
}
