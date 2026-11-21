/** Reconstruct the actual encrypted preview offline, then verify its source parity. */
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {composeGate} from '../public/official-gate.mjs';
const root=dirname(dirname(fileURLToPath(import.meta.url))), site=resolve(root,'..');
const elements=Object.fromEntries(['pin','login','status','submit','gate-diagnose'].map(id=>[id,{value:'',textContent:'',hidden:true,disabled:false}]));
elements.pin.value='2808';
let html='';
const document={getElementById:id=>elements[id],createElement:()=>({click(){}}),open(){html='';},write(text){html+=text;},close(){}};
const context={window:{},document,fetch:async url=>new Response(await readFile(join(site,url.split('?')[0]))),AbortController,crypto:webcrypto,DecompressionStream,TextEncoder,Response,Blob,Uint8Array,atob,btoa,unescape,encodeURIComponent,console,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout,clearTimeout};
const code=composeGate(await readFile(join(site,'gate-base-v28.js'),'utf8'));
vm.runInNewContext(code,context,{filename:join(site,'gate-base-v28.js'),importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER});
await elements.login.onsubmit({preventDefault(){}});
assert.ok(context.window.RELIEF_SOURCE_FILES,elements.status.textContent);
for(const name of ['index.html','style.css','app.js','core.js','data.js','architecture.js','worker.js','viewer.js','poster.js','diagnostics.js']) {
  assert.equal(context.window.RELIEF_SOURCE_FILES['public/'+name],await readFile(join(root,'public',name),'utf8'),'preview/source mismatch: '+name);
}
assert.ok(process.argv[2], 'Output HTML path required');
await writeFile(process.argv[2],html);
console.log('Actual PIN preview reconstructed; 10 source files match byte for byte.');
