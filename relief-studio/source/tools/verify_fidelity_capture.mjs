/** Audit the exact WFS response captured by launch QA, not a second request or
 * a prepared-archive substitute. A complete query can still contain rejected
 * source bodies; these stay explicit. This module does not alter source data.
 */
import assert from 'node:assert/strict';
import {mkdir, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import '../public/core.js';
import '../public/architecture.js';
import {validateSolid} from '../public/official-geometry.mjs';
import {buildOfficial} from '../public/official-engine.mjs';
import {model3mf} from '../public/official-export.mjs';
import {checkSTL, check3MF} from '../tests/export-roundtrip.mjs';
import {launchKernel} from '../tests/launch-kernel.mjs';

export async function verifyFidelityCapture({name, bounds, minimum, pack,
  outputDir='test-artifacts', saveExports=false}) {
  assert(/^[a-z0-9-]+$/.test(name), 'Invalid QA case name');
  assert(Number.isSafeInteger(minimum) && minimum > 0);
  assert.deepEqual(pack.bounds, bounds, 'Captured query must match the test crop');
  const live = pack.reports?.find(r => r.transport === 'wfs-citygml');
  assert(live?.queryComplete === true && live.pages > 0,
    'A prepared fallback or partial download is not successful live WFS acquisition');
  assert.deepEqual(live.bounds, bounds);
  assert(pack.models.length >= minimum, 'Live geometry coverage unexpectedly regressed');
  for (const model of pack.models) validateSolid(model);
  const before = JSON.stringify(pack);
  const captureSHA256 = createHash('sha256').update(before).digest('hex');
  const R = globalThis.RS;
  // Analytic slope isolates the original intersection defects. Never describe
  // this fixture as a surveyed terrain or architectural-accuracy acceptance.
  const data = {bounds, buildings:[], roads:[], water:[], parks:[], trees:[],
    landmarks:[], terrain:{cols:2, rows:2, values:[100,100.3,100.2,100.5]},
    officialInput:pack};
  const settings = R.cleanSettings({mode:'model', modelWidth:180, resolution:65,
    frame:1, roadRelief:0});
  const start = performance.now();
  let mesh;
  try { mesh = await buildOfficial(R, data, settings, {kernelLoader:launchKernel}); }
  catch (error) {
    await mkdir(outputDir, {recursive:true});
    await writeFile(join(outputDir, name+'-wfs-failure.json'), JSON.stringify({name,code:error.code,message:error.message,details:error.details},null,2));
    throw error;
  }
  assert.equal(JSON.stringify(pack), before, 'Source geometry and provenance must not change');
  assert.equal(mesh.officialAudit.printTopology.status, 'passed');
  const rejected = mesh.officialAudit.kernelRejected || [];
  assert.equal(mesh.officialPlacement.length + rejected.length, pack.models.length,
    'Every accepted source must be placed or explicitly rejected');
  assert(mesh.officialPlacement.length >= minimum);
  assert(rejected.length <= Math.max(1, Math.floor(pack.models.length * .05)),
    'Unexpected mass source rejection');
  const triangles = mesh.indices.length / 3;
  const stl = R.stl(mesh);
  const threeMF = await model3mf(R, mesh, name).arrayBuffer();
  const report = {
    schema:'rs-captured-wfs-qa-1', name, bounds, captureSHA256,
    acquisition:'captured-wfs-response', fetchedAt:pack.fetchedAt ?? null,
    sourceModels:pack.models.length, sourceRejected:pack.rejected.length,
    placed:mesh.officialPlacement.length, kernelRejected:rejected,
    reports:pack.reports, triangles,
    elapsedMs:Math.round(performance.now()-start),
    terrain:'analytic test slope; not surveyed DGM',
    stlBytes:stl.byteLength, threeMFBytes:threeMF.byteLength,
    stlAudit:checkSTL(stl, triangles), threeMFAudit:check3MF(threeMF, triangles),
    adjustments:mesh.officialAudit.printAdjustments
  };
  await mkdir(outputDir, {recursive:true});
  await writeFile(join(outputDir, name+'-wfs-export.json'), JSON.stringify(report,null,2));
  if (saveExports) {
    await writeFile(join(outputDir, name+'-wfs.stl'), new Uint8Array(stl));
    await writeFile(join(outputDir, name+'-wfs.3mf'), new Uint8Array(threeMF));
  }
  await rm(join(outputDir,name+'-wfs-failure.json'),{force:true});
  console.log('WFS_CAPTURE_GEOMETRY_EXPORT', JSON.stringify(report));
  return report;
}
