/** Preview, STL and 3MF share an exactly sewn, independently checked print mesh. */
import {buildOfficial as buildBase} from './official-mesh.mjs';
import {inspectPrintMesh,printResolution} from './official-print.mjs';
import {compactExactMesh} from './official-topology.mjs';
import {sourceError} from './official-geometry.mjs';
export async function buildOfficial(R,data,settings,options={}){
 const mesh=compactExactMesh(await buildBase(R,data,settings,options)),placed=new Set((mesh.officialPlacement||[]).map(p=>p.id));
 const models=[...new Map([...(data.officialInput?.models||[]),...(mesh.officialCache?.models||[])].filter(m=>placed.has(m.id)).map(m=>[m.id,m])).values()];
 mesh.officialAudit.printTopology=inspectPrintMesh(mesh);
 mesh.officialAudit.printResolution=printResolution(R,data,settings,mesh,models);
 mesh.officialAudit.printResolution.footprintsNotChecked=Math.max(0,placed.size-models.length);
 mesh.aerialReference={bounds:data.bounds.slice(),mapWidth:settings.modelWidth};
 if(mesh.officialAudit.printTopology.status==='failed'){
  const e=sourceError('Druckmesh hat die unabhängige Geometrieprüfung nicht bestanden. Kleineren Ausschnitt wählen oder Diagnose prüfen.','PRINT_TOPOLOGY');
  e.details=mesh.officialAudit.printTopology;throw e;
 }
 if(mesh.officialAudit.printTopology.status==='not-checked')mesh.surveyReason+=' Unabhängige Druckprüfung wegen Größenbudget nicht durchgeführt; keine Druckfreigabe. '+mesh.officialAudit.printTopology.reason;
 if(mesh.officialAudit.printResolution.undersizedBuildings.length)mesh.surveyReason+=' '+mesh.officialAudit.printResolution.undersizedBuildings.length+' Baukörper unter dem 0,5-mm-Orientierungswert.';
 return mesh;
}
