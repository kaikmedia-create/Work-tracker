/** Source eligibility and spatial accounting, shared by worker, server and exports.
 * Coverage means a source was queried, never that every real-world detail exists.
 */
export const FIDELITY_VERSION = 'fidelity-1';
export const BW_BOUNDS = Object.freeze([7.5, 47.5, 10.5, 49.85]);
export const NL_BOUNDS = Object.freeze([3.2, 50.7, 7.3, 53.7]);
export const intersects = (a,b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
export function validBounds(b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite) ||
      b[0] < -180 || b[2] > 180 || b[1] < -85 || b[3] > 85 || b[0] >= b[2] || b[1] >= b[3]) {
    throw Object.assign(new Error('Ungültiger geografischer Ausschnitt.'), {code:'SOURCE_BOUNDS'});
  }
  return b;
}
const policies = {
  'dl-de/by-2-0': {url:'https://www.govdata.de/dl-de/by-2-0', attribution:true, changes:true},
  'dl-de/zero-2-0': {url:'https://www.govdata.de/dl-de/zero-2-0', attribution:false, changes:false},
  'cc-by-4.0': {url:'https://creativecommons.org/licenses/by/4.0/', attribution:true, changes:true},
  'cc0-1.0': {url:'https://creativecommons.org/publicdomain/zero/1.0/', attribution:false, changes:false},
  'odbl-1.0': {url:'https://opendatacommons.org/licenses/odbl/1-0/', attribution:true, changes:true, shareAlike:true}
};
const aliases = new Map([
  ['dl-de-by-2.0','dl-de/by-2-0'], ['datenlizenz deutschland – namensnennung – version 2.0','dl-de/by-2-0'],
  ['cc by 4.0','cc-by-4.0'], ['cc0','cc0-1.0'], ['cc0 1.0','cc0-1.0'], ['odbl 1.0','odbl-1.0'],
  ...Object.entries(policies).flatMap(([id,p])=>[[id,id],[p.url.replace(/\/$/,''),id]])
]);
/** A licence string is a declared licence, not proof of the uploader's rights. */
export function sourceRights(source) {
  const declared = String(source?.license || '').trim();
  const id = aliases.get(declared.toLowerCase().replace(/\/$/,''));
  let validURL = false;
  try { const u = new URL(source?.url); validURL = ['http:','https:'].includes(u.protocol) && !u.username && !u.password; } catch {}
  const policy = policies[id];
  const attribution = typeof source?.attribution === 'string' && !!source.attribution.trim();
  return {declared, id:id || null, commercial:!!policy && validURL && attribution,
    licenseURL:policy?.url || null, requiresAttribution:policy?.attribution ?? true,
    requiresChangeNotice:policy?.changes ?? true, shareAlike:!!policy?.shareAlike,
    authority:source?.imported ? 'uploader-declared' : 'provider-declared',
    reason:!policy ? 'Lizenz für bearbeitete kommerzielle Ausgaben nicht freigegeben.' :
      !validURL || !attribution ? 'Quellenverweis oder Namensnennung fehlt.' : null};
}
export function requireCommercialSource(source) {
  const rights = sourceRights(source);
  if (!rights.commercial) throw Object.assign(new Error(rights.reason), {code:'SOURCE_LICENSE'});
  return rights;
}
/** Subtract a rectangle without double-counting overlaps. Coordinates are geographic;
 * ratios below describe bbox query coverage, NOT surveyed/accurate building coverage. */
function subtract(a,b) {
  if (!intersects(a,b)) return [a];
  const x=Math.max(a[0],b[0]), y=Math.max(a[1],b[1]), X=Math.min(a[2],b[2]), Y=Math.min(a[3],b[3]);
  return [[a[0],a[1],x,a[3]], [X,a[1],a[2],a[3]], [x,a[1],X,y], [x,Y,X,a[3]]]
    .filter(r=>r[2]>r[0] && r[3]>r[1]);
}
export function sourceCoverage(bounds,reports=[]) {
  validBounds(bounds);
  let gaps=[bounds.slice()], searched=0;
  for (const r of reports) {
    if (!r.queryComplete || !r.coverageBounds) continue;
    try { validBounds(r.coverageBounds); } catch { continue; }
    searched++;
    gaps=gaps.flatMap(g=>subtract(g,r.coverageBounds));
    // Fail conservatively on a pathological imported report; never invent coverage.
    if (gaps.length > 4096) return {status:'unknown', queriedFraction:null, gaps:[bounds.slice()], reason:'Abdeckungsbudget überschritten.'};
  }
  const area=r=>(r[2]-r[0])*(r[3]-r[1]);
  const fraction=Math.max(0,Math.min(1,1-gaps.reduce((s,r)=>s+area(r),0)/area(bounds)));
  return {status:!gaps.length?'queried':searched?'partial':'unknown',queriedFraction:fraction,gaps,
    geometricCompleteness:'unknown', note:'Abgefragte Fläche; keine Zusage vollständiger oder vermessungstreuer Architekturdetails.'};
}
export function sourcePlan(bounds,{server=false}={}) {
  validBounds(bounds);
  const providers=[];
  if (intersects(bounds,BW_BOUNDS)) providers.push({id:'lgl-bw-lod2',kind:'authoritative-surfaces',lod:2,
    commercial:true,license:'dl-de/by-2-0',transport:server?'authenticated-server-wfs':'cors-wfs-with-prepared-fallback',
    geographicStatus:'candidate',limitation:'Generalisiertes LoD2; Dachaufbauten und Fassadentexturen fehlen.'});
  if (intersects(bounds,NL_BOUNDS)) providers.push({id:'3dbag',kind:'reconstructed-surfaces',lod:2.2,
    commercial:true,license:'CC-BY-4.0',transport:'cityjson-api',geographicStatus:'candidate',
    limitation:'Rekonstruktion aus BAG/AHN; nicht unmittelbar amtliche Einzelflächenvermessung.'});
  return {version:FIDELITY_VERSION,bounds:bounds.slice(),providers,
    unavailableDetailSources:['LoD3 ohne passende Quelle','Klassifizierte LiDAR-Rohdaten ohne gebäudebezogene Messbasis','Mehrblick-Luftbildblock ohne geklärte Nutzungsrechte'],
    fallback:'Kartierte Geometrie, ausdrücklich schematisch; keine erfundenen Vermessungsdetails.'};
}
