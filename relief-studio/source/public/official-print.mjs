/** Independent exported-mesh audit. It never rounds, smooths or thickens source geometry. */
import {toUTM,sourceError} from './official-geometry.mjs';
export function inspectPrintMesh(mesh,{maxTriangles=1_000_000,toleranceMm=0.00001}={}) {
 const v=mesh.vertices,t=mesh.indices;
 if(!v||!t||v.length%3||t.length%3||v.length<12||t.length<12)throw sourceError('Ungültiges Druckmesh.','PRINT_GEOMETRY');
 const count=t.length/3,report={schema:'rs-print-audit-1',vertices:v.length/3,triangles:count,toleranceMm,selfIntersections:'not-independently-tested',wallThickness:'not-certified'};
 if(count>maxTriangles)return {...report,status:'not-checked',reason:'Unabhängiges Kantenprüfungsbudget überschritten; kein pauschales Druckfreigabeversprechen.'};
 const canonical=new Uint32Array(v.length/3),byPosition=new Map(),coords=[],parent=[];
 for(let i=0;i<v.length;i+=3){const p=[v[i],v[i+1],v[i+2]];if(!p.every(Number.isFinite))throw sourceError('Nicht endliche Druckkoordinaten.','PRINT_GEOMETRY');
  const key=p.map(x=>Math.round(x/toleranceMm)).join(',');let id=byPosition.get(key);if(id===undefined){id=coords.length;byPosition.set(key,id);coords.push(p);parent.push(id);}canonical[i/3]=id;}
 const find=x=>{while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}return x;};
 const join=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent[b]=a;};
 const edges=new Map(),used=new Set(),base=coords[0],N=coords.length,triVolumes=new Float64Array(count);let degenerate=0,volume=0;
 for(let i=0;i<t.length;i+=3){const original=[t[i],t[i+1],t[i+2]];
  if(original.some(x=>!Number.isInteger(x)||x<0||x>=canonical.length))throw sourceError('Ungültiger Druckdreiecksindex.','PRINT_GEOMETRY');
  const ids=original.map(x=>canonical[x]),[a,b,c]=ids.map(x=>coords[x].map((q,k)=>q-base[k]));
  const u=b.map((x,k)=>x-a[k]),w=c.map((x,k)=>x-a[k]),cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
  if(new Set(ids).size<3||Math.hypot(...cross)<1e-12)degenerate++;
  triVolumes[i/3]=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;volume+=triVolumes[i/3];
  for(let j=0;j<3;j++){const x=ids[j],y=ids[(j+1)%3],key=Math.min(x,y)*N+Math.max(x,y),e=edges.get(key)||[0,0];e[0]++;e[1]+=x<y?1:-1;edges.set(key,e);used.add(x);join(x,y);}
 }
 let boundaryEdges=0,nonManifoldEdges=0,orientationErrors=0;
 for(const [count,direction]of edges.values()){if(count===1)boundaryEdges++;if(count>2)nonManifoldEdges++;if(count===2&&direction!==0)orientationErrors++;}
 const shells=new Map();for(let i=0;i<t.length;i+=3){const root=find(canonical[t[i]]);shells.set(root,(shells.get(root)||0)+triVolumes[i/3]);}
 const components=shells.size,positiveMaterials=[...shells.values()].filter(v=>v>1e-10).length,cavityShells=[...shells.values()].filter(v=>v<0).length;
 const passed=!boundaryEdges&&!nonManifoldEdges&&!orientationErrors&&!degenerate&&volume>0&&positiveMaterials===1;
 return {...report,status:passed?'passed':'failed',boundaryEdges,nonManifoldEdges,orientationErrors,degenerateTriangles:degenerate,components,positiveMaterials,cavityShells,volumeMm3:volume,
  note:'Kanten-, Orientierungs- und Volumenprüfung; innere Hohlraumschalen sind zulässig. Keine unabhängige Prüfung der Vertex-Mannigfaltigkeit; kein Ersatz für Wandstärkenprüfung, Slicer oder Probedruck.'};
}
function footprintWidth(points){
 // Convex-hull minimum width is an upper bound on the thinnest local wall, NOT a wall-thickness measurement.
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
 const minimumWallMm=.5; // Explicit planning reference, not a printer/material certification.
 const undersized=[];
 for(const m of models){for(const poly of m.footprints){const width=footprintWidth(poly[0]);if(width!==null&&width*mmPerM<minimumWallMm){undersized.push({id:m.id,wholeFootprintWidthMm:width*mmPerM});break;}}}
 return {scaleDenominator:1000/mmPerM,mmPerM,minimumWallMm,referenceOnly:true,minimumRealFeatureM:minimumWallMm/mmPerM,
  wallThickness:'not-certified',undersizedBuildings:undersized,geometryModified:false,
  note:'Orientierungswert 0,5 mm (kein hinterlegtes Druckerprofil); lokale Wände, Gauben, Überhänge und Druckmaterial benötigen zusätzliche Slicerprüfung. Keine automatische Verbreiterung vermessener Architektur.'};
}
