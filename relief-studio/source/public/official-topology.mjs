/** Sew only bit-exact duplicate positions (material seams). Never quantize nearby
 * points: even micrometre-scale Boolean edges carry real topological identity.
 * Source arrays remain immutable. STL and 3MF receive the same compact mesh.
 */
import {sourceError} from './official-geometry.mjs';
export function compactExactMesh(mesh){
 const v=mesh.vertices,t=mesh.indices;
 if(!v||!t||v.length%3||t.length%3)throw sourceError('Ungültiges Druckmesh.','PRINT_GEOMETRY');
 const positions=[],classes=[],remap=new Uint32Array(v.length/3),lookup=new Map();
 for(let i=0;i<v.length;i+=3){
  const p=[v[i],v[i+1],v[i+2]];
  if(!p.every(Number.isFinite))throw sourceError('Nicht endliche Druckkoordinaten.','PRINT_GEOMETRY');
  const key=p.join(',');let id=lookup.get(key);
  if(id===undefined){id=positions.length/3;lookup.set(key,id);positions.push(...p);classes.push(mesh.classes?.[i/3]||0);}
  else classes[id]=Math.max(classes[id],mesh.classes?.[i/3]||0);
  remap[i/3]=id;
 }
 const indices=new Uint32Array(t.length);
 for(let i=0;i<t.length;i++){
  if(!Number.isInteger(t[i])||t[i]<0||t[i]>=remap.length)throw sourceError('Ungültiger Druckdreiecksindex.','PRINT_GEOMETRY');
  indices[i]=remap[t[i]];
 }
 // Retain the input precision. Casting Float64 to Float32 here can collapse edges.
 const vertices=v instanceof Float32Array?Float32Array.from(positions):Float64Array.from(positions);
 return {...mesh,vertices,indices,classes:Uint8Array.from(classes)};
}
