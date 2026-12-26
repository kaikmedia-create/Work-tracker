/** Keep the established boolean/placement engine; audit its canonical output, never a visual substitute. */
import {buildOfficial as buildBase} from './official-mesh.mjs';
import {inspectPrintMesh,printResolution} from './official-print.mjs';
export async function buildOfficial(R,data,settings,options={}){
 const mesh=await buildBase(R,data,settings,options),placed=new Set((mesh.officialPlacement||[]).map(p=>p.id));
 const models=[...new Map([...(data.officialInput?.models||[]),...(mesh.officialCache?.models||[])].filter(m=>placed.has(m.id)).map(m=>[m.id,m])).values()];
 mesh.officialAudit.printTopology=inspectPrintMesh(mesh);
 mesh.officialAudit.printResolution=printResolution(R,data,settings,mesh,models);
 mesh.officialAudit.printResolution.footprintsNotChecked=Math.max(0,placed.size-models.length);
 mesh.aerialReference={bounds:data.bounds.slice(),mapWidth:settings.modelWidth};
 if(mesh.officialAudit.printTopology.status!=='passed')mesh.surveyReason+=' Druckkantenprüfung: '+mesh.officialAudit.printTopology.status+'; Export vor dem Druck im Slicer prüfen.';
 if(mesh.officialAudit.printResolution.undersizedBuildings.length)mesh.surveyReason+=' '+mesh.officialAudit.printResolution.undersizedBuildings.length+' Baukörper unter dem 0,5-mm-Orientierungswert.';
 return mesh;
}
