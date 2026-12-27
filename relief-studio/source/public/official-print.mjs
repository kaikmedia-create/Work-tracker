/** Independent exported-mesh audit. No rounding, smoothing or guessed welding. */
import {toUTM,sourceError} from './official-geometry.mjs';
import {compactExactMesh} from './official-topology.mjs';
export function inspectPrintMesh(mesh,{maxTriangles=1_000_000}={}) {
 const original=mesh.vertices,t=mesh.indices;
 if(!original||!t||original.length%3||t.length%3||original.length<12||t.length<12)throw sourceError('Ungültiges Druckmesh.','PRINT_GEOMETRY');
 const count=t.length/3,report={schema:'rs-print-audit-1',vertices:original.length/3,triangles:count,toleranceMm:0,positionIdentity:'exact',selfIntersections:'not-independently-tested',wallThickness:'not-certified'};
 if(count>maxTriangles||original.length>9_000_000)return {...report,status:'not-checked',reason:'Unabhängiges Kantenprüfungsbudget überschritten; kleineren Ausschnitt wählen.'};
 const compact=compactExactMesh(mesh),v=compact.vertices,ix=compact.indices,N=v.length/3;
 const parents=new Int32Array(ix.length),faces=new Int32Array(count);
 for(let i=0;i<parents.length;i++)parents[i]=i;
 for(let i=0;i<count;i++)faces[i]=i;
 const find=(p,x)=>{while(p[x]!==x){p[x]=p[p[x]];x=p[x];}return x;};
 const join=(p,a,b)=>{a=find(p,a);b=find(p,b);if(a!==b)p[b]=a;};
 const edges=new Map(),triVolumes=new Float64Array(count),base=[v[0],v[1],v[2]];
 let degenerate=0,volume=0;
 for(let i=0;i<ix.length;i+=3){
  const ids=[ix[i],ix[i+1],ix[i+2]],p=ids.map(id=>[v[id*3]-base[0],v[id*3+1]-base[1],v[id*3+2]-base[2]]),[a,b,c]=p;
  const u=b.map((x,k)=>x-a[k]),w=c.map((x,k)=>x-a[k]),cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
  if(new Set(ids).size<3||cross.every(x=>x===0))degenerate++;
  const vol=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
  triVolumes[i/3]=vol;volume+=vol;
  for(let j=0;j<3;j++){
   const x=ids[j],y=ids[(j+1)%3],key=Math.min(x,y)*N+Math.max(x,y),ca=i+j,cb=i+(j+1)%3;
   const e=edges.get(key);
   if(!e){edges.set(key,{count:1,direction:x<y?1:-1,x,y,ca,cb,face:i/3});continue;}
   e.count++;e.direction+=x<y?1:-1;
   join(faces,e.face,i/3);
   join(parents,e.x===x?e.ca:e.cb,ca);join(parents,e.y===y?e.cb:e.ca,cb);
  }
 }
 let boundaryEdges=0,nonManifoldEdges=0,orientationErrors=0;
 for(const e of edges.values()){if(e.count===1)boundaryEdges++;if(e.count>2)nonManifoldEdges++;if(e.count===2&&e.direction!==0)orientationErrors++;}
 // Edge closure alone misses two shells touching at a single non-manifold vertex.
 const vertexFans=new Map(),badVertices=new Set();
 for(let i=0;i<ix.length;i++){const id=ix[i],root=find(parents,i);if(!vertexFans.has(id))vertexFans.set(id,root);else if(vertexFans.get(id)!==root)badVertices.add(id);}
 const shells=new Map();for(let i=0;i<count;i++){const root=find(faces,i);shells.set(root,(shells.get(root)||0)+triVolumes[i]);}
 const components=shells.size,positiveMaterials=[...shells.values()].filter(x=>x>0).length,cavityShells=[...shells.values()].filter(x=>x<0).length,zeroVolumeShells=[...shells.values()].filter(x=>x===0).length;
 const nonManifoldVertices=badVertices.size,passed=!boundaryEdges&&!nonManifoldEdges&&!orientationErrors&&!degenerate&&!nonManifoldVertices&&!zeroVolumeShells&&Number.isFinite(volume)&&volume>0&&positiveMaterials===1;
 return {...report,canonicalVertices:N,status:passed?'passed':'failed',boundaryEdges,nonManifoldEdges,orientationErrors,nonManifoldVertices,degenerateTriangles:degenerate,components,positiveMaterials,cavityShells,zeroVolumeShells,volumeMm3:volume,
  note:'Exakte Kanten-, Vertex-Fächer-, Orientierungs- und Volumenprüfung; innere Hohlraumschalen sind zulässig. Keine unabhängige Selbstüberschneidungs- oder lokale Wandstärkenprüfung; Slicerprüfung und Probedruck bleiben erforderlich.'};
}
function footprintWidth(points){
 // Convex-hull width is NOT a measurement of the thinnest local wall.
 const pts=points.map(p=>toUTM(p[0],p[1])).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 if(pts.length<3||pts.length>2000)return null;
 const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
 const chain=seq=>{const h=[];for(const p of seq){while(h.length>1&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p);}return h;};
 const hull=[...chain(pts).slice(0,-1),...chain(pts.slice().reverse()).slice(0,-1)];let width=Infinity;
 for(let i=0;i<hull.length;i++){const a=hull[i],b=hull[(i+1)%hull.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(!len)continue;let lo=Infinity,hi=-Infinity;for(const p of hull){const d=(-(p[0]-a[0])*dy+(p[1]-a[1])*dx)/len;lo=Math.min(lo,d);hi=Math.max(hi,d);}width=Math.min(width,hi-lo);}
 return Number.isFinite(width)?width:null;
}
export function printResolution(R,data,settings,mesh,models){
 const dims=R.boundsInfo(data.bounds),mmPerM=settings.modelWidth/dims.w;
 if(!(mmPerM>0&&Number.isFinite(mmPerM)))throw sourceError('Ungültiger Druckmaßstab.','PRINT_SCALE');
 const minimumWallMm=.5,undersized=[];
 for(const m of models){for(const poly of m.footprints){const width=footprintWidth(poly[0]);if(width!==null&&width*mmPerM<minimumWallMm){undersized.push({id:m.id,wholeFootprintWidthMm:width*mmPerM});break;}}}
 return {scaleDenominator:1000/mmPerM,mmPerM,minimumWallMm,referenceOnly:true,minimumRealFeatureM:minimumWallMm/mmPerM,
  wallThickness:'not-certified',undersizedBuildings:undersized,geometryModified:false,
  note:'Orientierungswert 0,5 mm (kein hinterlegtes Druckerprofil); lokale Wände, Gauben, Überhänge und Druckmaterial benötigen zusätzliche Slicerprüfung. Keine automatische Verbreiterung vermessener Architektur.'};
}
