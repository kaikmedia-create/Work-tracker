import {parentPort,workerData} from 'node:worker_threads';
import {loadLGLWFS} from './public/official-wfs.mjs';
import {sourceCoverage} from './public/official-policy.mjs';
try {
 const pack=await loadLGLWFS(workerData.bounds);
 pack.coverage=sourceCoverage(pack.bounds,pack.reports);
 parentPort.postMessage({pack});
} catch(e) {parentPort.postMessage({error:String(e.message).slice(0,400),code:e.code||'SOURCE_WORKER'});}
