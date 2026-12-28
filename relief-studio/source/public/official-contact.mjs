/** Preserve explicit kernel vertex identity before handling Float32 contacts.
 * Coincident but topologically different sheets must not be welded together.
 * Only derived print surfaces move inward, at most 0.00015 mm. Open edges,
 * missing faces and non-manifold input are never repaired here.
 */
import {sourceError} from './official-geometry.mjs';
export function kernelTopology(out){
 const count=out.numVert??out.vertProperties.length/out.numProp,parents=Uint32Array.from({length:count},(_,i)=>i);
 const root=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
 const from=out.mergeFromVert||[],to=out.mergeToVert||[];
 if(from.length!==to.length)throw sourceError('Ungültige Kernel-Kantenidentität.','PRINT_GEOMETRY');
 for(let i=0;i<from.length;i++){const a=from[i],b=to[i];if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>=count||b>=count)throw sourceError('Ungültiger Kernel-Verweis.','PRINT_GEOMETRY');for(let k=0;k<3;k++)if(out.vertProperties[a*out.numProp+k]!==out.vertProperties[b*out.numProp+k])throw sourceError('Kernel verbindet ungleiche Positionen.','PRINT_GEOMETRY');parents[root(a)]=root(b);}
 const ids=new Map(),vertices=[],classes=[],indices=[];
 for(const source of out.triVerts){if(!Number.isInteger(source)||source<0||source>=count)throw sourceError('Ungültiger Kernel-Index.','PRINT_GEOMETRY');const r=root(source);let id=ids.get(r);if(id===undefined){id=vertices.length/3;ids.set(r,id);vertices.push(...out.vertProperties.slice(source*out.numProp,source*out.numProp+3));classes.push(Math.round(out.vertProperties[source*out.numProp+3]||0));}else classes[id]=Math.max(classes[id],Math.round(out.vertProperties[source*out.numProp+3]||0));indices.push(id);}
 return {vertices:Float32Array.from(vertices),classes:Uint8Array.from(classes),indices:Uint32Array.from(indices)};
}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const minus=(a,b)=>a.map((x,k)=>x-b[k]);
export function separatePrintContacts(out,{distanceMm=0.00005,maxDisplacementMm=0.00015}={}){
 if(!(distanceMm>0&&distanceMm<=0.0001&&maxDisplacementMm>0&&maxDisplacementMm<=0.00015))throw sourceError('Unsichere Kontaktreparatur-Toleranz.','PRINT_GEOMETRY');
 const mesh=kernelTopology(out),v=mesh.vertices,t=mesh.indices,N=v.length/3,groups=new Map(),edges=new Map(),normals=Array.from({length:N},()=>new Map());
 for(let i=0;i<N;i++){const key=Array.from(v.slice(3*i,3*i+3)).join(',');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);}
 const collisions=[...groups.values()].filter(g=>g.length>1),moved=new Set(collisions.flat());
 if(!collisions.length)return {mesh,audit:null};
 if(moved.size>256)return null;
 const point=(a,id)=>Array.from(a.slice(id*3,id*3+3));
 for(let i=0;i<t.length;i+=3){const ids=Array.from(t.slice(i,i+3)),p=ids.map(id=>point(v,id)),n=cross(minus(p[1],p[0]),minus(p[2],p[0])),len=Math.hypot(...n);if(!(len>0))return null;const unit=n.map(x=>x/len),key=unit.map(x=>Math.round(x*1e7)).join(',');for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],edge=Math.min(a,b)*N+Math.max(a,b),old=edges.get(edge)||[0,0];old[0]++;old[1]+=a<b?1:-1;edges.set(edge,old);normals[a].set(key,unit);}}
 if([...edges.values()].some(e=>e[0]!==2||e[1]!==0))return null;
 const vertices=v.slice();let displacement=0;
 const changed=new Set();
 for(const ids of collisions){let stationary=0;
  for(const id of ids){const ns=[...normals[id].values()];let direction=[0,0,0];
   // Project into the inward normal cone. Concave contacts need not have
   // a feasible inward direction; one original point may remain stationary.
   for(let pass=0;pass<96;pass++)for(const u of ns){const d=dot(direction,u);if(d> -1)for(let k=0;k<3;k++)direction[k]-=(d+1)*u[k];}
   const len=Math.hypot(...direction);direction=direction.map(x=>x/len);
   if(!(len>0)||ns.some(u=>dot(direction,u)>-1e-6)){if(++stationary>1)return null;continue;}
   const candidate=point(v,id).map((x,k)=>Math.fround(x+direction[k]*distanceMm)),actual=minus(candidate,point(v,id)),d=Math.hypot(...actual);
   if(!d||d>maxDisplacementMm||ns.some(u=>dot(actual,u)>=0)){if(++stationary>1)return null;continue;}
   vertices.set(candidate,id*3);changed.add(id);displacement=Math.max(displacement,d);
  }
  if(new Set(ids.map(id=>point(vertices,id).join(','))).size!==ids.length)return null;
 }

 for(let i=0;i<t.length;i+=3){const ids=Array.from(t.slice(i,i+3));if(!ids.some(id=>moved.has(id)))continue;const p=ids.map(id=>point(v,id)),q=ids.map(id=>point(vertices,id)),a=cross(minus(p[1],p[0]),minus(p[2],p[0])),b=cross(minus(q[1],q[0]),minus(q[2],q[0]));if(!(dot(a,b)>0)||Math.hypot(...b)<Math.hypot(...a)*.25)return null;for(let j=0;j<3;j++)if(changed.has(ids[j])&&dot(minus(q[j],p[j]),a)>=0)return null;}
 return {mesh:{...mesh,vertices},audit:{kind:'float32-print-contact-separation',sourceGeometryChanged:false,printGeometryChanged:true,contactGroups:collisions.length,movedVertices:changed.size,maxDisplacementMm:displacement,reason:'Explizit getrennte Kernel-Kanten im Druckmesh nach innen separiert. Keine Quellfläche ergänzt oder Gebäudekoordinate geändert.'}};
}
