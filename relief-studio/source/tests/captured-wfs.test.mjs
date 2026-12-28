/** Replay the exact fresh WFS captures from launch QA without another network
 * request. No capture is generated or replaced with synthetic buildings. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {verifyFidelityCapture} from '../tools/verify_fidelity_capture.mjs';
const dir = process.env.RELIEF_WFS_CAPTURE_DIR;
const cases = [
 ['windeck',[8.6764,49.5454,8.6787,49.5471],6],
 ['wachenburg',[8.684,49.5485,8.687,49.5507],11],
 ['heidelberg-schloss',[8.713,49.408,8.718,49.412],1],
 ['heidelberg-altstadt',[8.704,49.410,8.710,49.4145],10],
 ['weinheim-wohngebiet',[8.654,49.549,8.659,49.552],5]
];
for (const [name,bounds,minimum] of cases) test('captured WFS geometry and exports: '+name,
 {skip:!dir, timeout:120000}, async()=>{
  const pack = JSON.parse(gunzipSync(await readFile(join(dir,name+'-wfs.json.gz'))));
  const report = await verifyFidelityCapture({name,bounds,minimum,pack,
    saveExports:process.env.RELIEF_SAVE_EXPORTS === '1'});
  assert.equal(report.stlAudit.status,'passed');
  assert.equal(report.threeMFAudit.status,'passed');
 });
test('captured WFS rejects unavailable/partial sources before attempting a build', async()=>{
 const bounds=[8.6764,49.5454,8.6787,49.5471];
 for (const reports of [[],[{transport:'prepared-pack',queryComplete:true,pages:1}],
  [{transport:'wfs-citygml',queryComplete:false,pages:1}]]) {
  await assert.rejects(verifyFidelityCapture({name:'unavailable',bounds,minimum:1,
   pack:{bounds,reports,models:[],rejected:[]}}), /not successful live WFS/);
 }
});
