/** Repair only Float32 zero-area degeneracies using the kernel's explicit
 * topology. Never globally weld coincident sheets or fill a missing surface.
 * Collapses have ZERO displacement; flips subdivide an existing coplanar face.
 * The independent position-based audit must still accept the final mesh.
 */
import {kernelTopology} from './official-contact.mjs';
const minus=(a,b)=>a.map((x,k)=>x-b[k]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0);
export function repairFloat32Degeneracies(out,{maxOperations=4096}={}){
 const mesh=kernelTopology(out),v=mesh.vertices,N=v.length/3,point=id=>Array.from(v.slice(3*id,3*id+3));
 const faces=Array.from({length:mesh.indices.length/3},(_,i)=>Array.from(mesh.indices.slice(3*i,3*i+3)));
 const at=Array.from({length:N},()=>new Set()),edges=new Map(),key=(a,b)=>Math.min(a,b)*N+Math.max(a,b);
 const normal=f=>cross(minus(point(f[1]),point(f[0])),minus(point(f[2]),point(f[0])));
 const zero=f=>normal(f).every(x=>x===0),same=(a,b)=>[0,1,2].every(k=>v[3*a+k]===v[3*b+k]);
 function remove(i){const f=faces[i];if(!f)return;for(let j=0;j<3;j++){at[f[j]].delete(i);const k=key(f[j],f[(j+1)%3]),e=edges.get(k);e.delete(i);if(!e.size)edges.delete(k);}faces[i]=null;}
 function put(i,f){faces[i]=f;for(let j=0;j<3;j++){at[f[j]].add(i);const k=key(f[j],f[(j+1)%3]);if(!edges.has(k))edges.set(k,new Set());edges.get(k).add(i);}}
 for(let i=0;i<faces.length;i++)put(i,faces[i]);
 // This is a closed-kernel repair only, not a general hole repair service.
 for(const ids of edges.values())if(ids.size!==2)return null;
 let collapsedEdges=0,flippedEdges=0,operations=0;
 let sweep=0,lastChanges=-1;const queue=faces.map((f,i)=>zero(f)?i:-1).filter(i=>i>=0);
 for(let cursor=0;cursor<queue.length;cursor++){
  if(cursor===queue.length-1&&collapsedEdges+flippedEdges!==lastChanges&&sweep++<8){lastChanges=collapsedEdges+flippedEdges;for(let k=0;k<faces.length;k++)if(faces[k]&&zero(faces[k]))queue.push(k);}
  const i=queue[cursor],f=faces[i];if(!f||!zero(f))continue;if(++operations>maxOperations)return null;
  let done=false;
  for(let j=0;j<3&&!done;j++){
   const a=f[j],b=f[(j+1)%3];if(!same(a,b))continue;
   const shared=[...(edges.get(key(a,b))||[])];if(shared.length!==2)continue;
   const opposite=new Set(shared.flatMap(k=>faces[k].filter(x=>x!==a&&x!==b)));
   if(opposite.size!==2)continue;
   // Collapse only an explicit zero-length edge, never unrelated sheets.
   // Opposing coincident facets are cancelled below; the full independent
   // vertex-fan/edge audit remains mandatory after this candidate repair.
   const change=[...at[b]],replacement=change.map(k=>[k,shared.includes(k)?null:faces[k].map(x=>x===b?a:x)]);
   for(const k of change)remove(k);
   for(const [k,g]of replacement)if(g){put(k,g);if(zero(g))queue.push(k);}
   collapsedEdges++;done=true;
  }
  if(done)continue;
  for(let j=0;j<3&&!done;j++){
   const a=f[j],b=f[(j+1)%3],mid=f[(j+2)%3],A=point(a),B=point(b),M=point(mid),ab=minus(B,A),am=minus(M,A),len=dot(ab,ab),projection=dot(am,ab);
   if(!(len>0&&projection>0&&projection<len))continue;
   const adjacent=[...(edges.get(key(a,b))||[])].filter(k=>k!==i);if(adjacent.length!==1)continue;
   const k=adjacent[0],g=faces[k],d=g.find(x=>x!==a&&x!==b);
   if(d===undefined||d===mid)continue;
   const n=normal(g),left=[mid,a,d],right=[mid,d,b];
   if(!(dot(normal(left),n)>0&&dot(normal(right),n)>0))continue;
   remove(i);remove(k);put(i,left);put(k,right);flippedEdges++;done=true;
  }
 }
 let cancelledPairs=0;const faceKeys=new Map();
 for(let i=0;i<faces.length;i++){const f=faces[i];if(!f)continue;const k=f.slice().sort((a,b)=>a-b).join(',');const other=faceKeys.get(k);if(other===undefined){faceKeys.set(k,i);continue;}const g=faces[other];const pos=g.indexOf(f[0]);if(g[(pos+2)%3]===f[1]){faces[i]=null;faces[other]=null;faceKeys.delete(k);cancelledPairs++;}}
 const indices=Uint32Array.from(faces.filter(Boolean).flat());
 return {mesh:{...mesh,indices},audit:collapsedEdges||flippedEdges||cancelledPairs?{kind:'exact-zero-area-print-repair',sourceGeometryChanged:false,printGeometryChanged:true,collapsedEdges,flippedEdges,cancelledPairs,maxDisplacementMm:0,reason:'Nur exakt zusammengefallene Kernel-Kanten kollabiert und exakt kollineare Nullflächen auf vorhandenen Flächen umtrianguliert; gegenläufige identische Flächenpaare aufgehoben; keine Position verschoben, kein Loch gefüllt.'}:null};
}
