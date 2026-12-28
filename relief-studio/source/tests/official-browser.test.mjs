/** Real Chromium UI, module worker and exports; native LGL packs are tested separately from QA. */
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,stat,mkdir} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve,extname} from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {createServer} from 'node:http';import {gunzipSync} from 'node:zlib';
import {checkSTL,check3MF} from './export-roundtrip.mjs';
import '../public/core.js';import {solidFromSurfaces,fromUTM} from '../public/official-geometry.mjs';
const run=promisify(execFile),root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
test('Chromium: PIN, policy, exact exports, native LGL shells on terrain',{skip:!process.env.CI&&!process.env.RELIEF_BROWSER,timeout:300000},async()=>{
 const local=process.env.RELIEF_PLAYWRIGHT_DIR,temp=local||await mkdtemp(join(tmpdir(),'rs-browser-'));
 if(!local)await run('npm',['install','--prefix',temp,'--ignore-scripts','--no-audit','--no-fund','playwright@1.57.0'],{timeout:60000});
 const packageDir=local||join(temp,'node_modules/playwright');
 const {chromium}=await import(pathToFileURL(join(packageDir,'index.mjs')));
 let downloadOK=true;
 if(!process.env.RELIEF_CHROMIUM)try{await run(process.execPath,[join(packageDir,'cli.js'),'install','chromium','--only-shell'],{timeout:120000});}
 catch(e){downloadOK=false;console.log('OFFICIAL_BROWSER_DOWNLOAD_ERROR',String(e.stderr||e.stdout||e.message).slice(0,4000));}
 // GitHub-hosted Linux runners also provide system Chrome. Always run the
 // browser assertions; a temporary Playwright CDN failure must not hide them.
 let browser,lastError;
 const choices=process.env.RELIEF_CHROMIUM?[{executablePath:process.env.RELIEF_CHROMIUM}]:(downloadOK?[{}, {channel:'chrome'}]:[{channel:'chrome'}, {}]);
 for(const options of choices){try{browser=await chromium.launch({...options,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});console.log('OFFICIAL_BROWSER_ENGINE',options.channel||'playwright-chromium');break;}catch(e){lastError=e;console.log('OFFICIAL_BROWSER_START_ERROR',String(e.message).slice(0,1000));}}
 if(!browser)throw Error('Neither Playwright Chromium nor installed Chrome could launch: '+String(lastError?.message||'unknown').slice(0,2000));
 const server=createServer(async(req,res)=>{try{let path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));if(path!==root&&!path.startsWith(root+'/'))throw Error('path');if((await stat(path)).isDirectory())path=join(path,'index.html');const body=await readFile(path);res.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.wasm':'application/wasm'}[extname(path)]||'application/octet-stream')});res.end(body);}catch{res.writeHead(404);res.end('missing');}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/';
 try{
  const native={};for(const name of ['windeck','wachenburg']){native[name]=JSON.parse(gunzipSync(await readFile(join(root,'source/public/official-data/'+name+'.json.gz'))));assert(native[name].models.length>0);}
  const R=globalThis.RS,P=[[476900,5488400,100],[476930,5488400,100],[476930,5488430,100],[476900,5488430,100],[476900,5488400,115],[476930,5488400,120],[476930,5488430,120],[476900,5488430,115]],f=[[0,3,2,1],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]],types=['GroundSurface','WallSurface','WallSurface','WallSurface','WallSurface','RoofSurface'];
  const m=solidFromSurfaces('synthetic-ui',f.map((a,i)=>({kind:types[i],rings:[a.map(j=>P[j])]})),{url:'https://example.test/qa',license:'CC0-1.0',attribution:'Synthetic QA, not surveyed architecture',crs:'EPSG:25832'}),[lon,lat]=fromUTM(476915,5488415),data={bounds:R.boundsFor(lon,lat,.1,.1),buildings:[],roads:[],water:[],parks:[],trees:[],landmarks:[],terrain:{cols:2,rows:2,values:[100,100,100,100]},officialInput:{schema:'rs-official-pack-1',models:[m],rejected:[]}},settings=R.cleanSettings({mode:'model',modelWidth:100,resolution:65,frame:1,roadRelief:0,autoSubtitle:false}),project=Buffer.from(JSON.stringify({version:3,settings,data}));
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,acceptDownloads:true,serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   if(process.env.RELIEF_BROWSER_OFFLINE&&!process.env.RELIEF_MANIFOLD_DIR)throw Error('Offline browser QA requires the pinned real kernel');
   await ctx.route('**/*',route=>route.request().url().startsWith(url)||route.request().url().startsWith('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/')||route.request().url().startsWith('https://owsproxy.lgl-bw.de/')?route.continue():route.abort());
   if(process.env.RELIEF_BROWSER_OFFLINE)await ctx.route('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/*',async route=>{const name=new URL(route.request().url()).pathname.split('/').at(-1);assert(['manifold.js','manifold.wasm'].includes(name));await route.fulfill({body:await readFile(join(process.env.RELIEF_MANIFOLD_DIR,name)),contentType:name.endsWith('.js')?'text/javascript':'application/wasm'});});
   await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#submit').disabled);await page.fill('#pin','2808');await page.click('#submit');await page.waitForSelector('#choose-model');assert.equal(await page.evaluate(()=>ReliefStudio.settings.surfaceMode),'official');
   await page.locator('#project-file').setInputFiles({name:'qa.relief.json',mimeType:'application/json',buffer:project});
   await page.waitForFunction(()=>ReliefStudio.mesh||document.querySelector('#notice.error:not([hidden])'),null,{timeout:90000});
   const report=await page.evaluate(()=>({ready:!!ReliefStudio.mesh,notice:document.querySelector('#notice').textContent,direct:ReliefStudio.mesh?.officialAudit?.direct,triangles:ReliefStudio.mesh?.indices.length/3,preview:!!ReliefStudio.mesh?.preview,kind:ReliefStudio.mesh?.kind,mode:ReliefStudio.settings.surfaceMode}));assert(report.ready,JSON.stringify(report));assert.equal(report.direct,1);assert.equal(report.preview,false);assert.equal(report.kind,'architecture');
   await mkdir(join(root,'source/test-artifacts'),{recursive:true});await page.screenshot({path:join(root,'source/test-artifacts/browser-'+viewport.width+'.png'),fullPage:true});
   // Inspect the real viewer; never append a test canvas or overwrite its controls.
   await page.waitForFunction(()=>ReliefStudio.renderDiagnostics?.shadowReady,null,{timeout:30000});
   const fidelity=await page.evaluate(()=>({topology:ReliefStudio.mesh.officialAudit.printTopology,scale:ReliefStudio.mesh.officialAudit.printResolution,...ReliefStudio.renderDiagnostics}));
   assert.equal(fidelity.topology.status,'passed',JSON.stringify(fidelity));assert.equal(fidelity.scale.geometryModified,false);assert.equal(fidelity.glError,0);assert.equal(fidelity.software,false);assert(fidelity.shadowReady);console.log('FIDELITY_BROWSER_RENDER',JSON.stringify(fidelity));
   if(await page.locator('#phone-edit').isVisible())await page.click('#phone-edit');await page.locator('[data-step="3"]').click();let promise=page.waitForEvent('download',{timeout:45000});await page.click('#export-stl');let file=await promise,raw=await readFile(await file.path());assert.equal(raw.readUInt32LE(80),report.triangles);assert.equal(raw.length,84+50*report.triangles);checkSTL(raw,report.triangles);
   promise=page.waitForEvent('download',{timeout:45000});await page.click('#export-3mf');file=await promise;raw=await readFile(await file.path());assert(raw.includes(Buffer.from('Metadata/sources.json')));assert(raw.includes(Buffer.from('surfaces-first-v1')));check3MF(raw,report.triangles);
   if(viewport.width>1000){for(const [name,pack] of Object.entries(native)){const bb=pack.bounds,padded=[bb[0]-.0003,bb[1]-.0003,bb[2]+.0003,bb[3]+.0003],d={...data,bounds:padded,officialInput:pack},payload=Buffer.from(JSON.stringify({version:3,settings,data:d}));await page.locator('#project-file').setInputFiles({name:name+'.relief.json',mimeType:'application/json',buffer:payload});await page.waitForFunction(n=>ReliefStudio.mesh?.officialAudit?.direct===n||document.querySelector('#notice.error:not([hidden])'),pack.models.length,{timeout:90000});const proof=await page.evaluate(()=>({direct:ReliefStudio.mesh?.officialAudit?.direct,kind:ReliefStudio.mesh?.kind,triangles:ReliefStudio.mesh?.indices.length/3,connected:ReliefStudio.mesh?.booleanKernel,placementCount:ReliefStudio.mesh?.officialPlacement?.length,notice:document.querySelector('#notice').textContent}));assert.equal(proof.direct,pack.models.length,JSON.stringify(proof));assert.equal(proof.placementCount,pack.models.length);console.log('OFFICIAL_NATIVE_BROWSER',name,JSON.stringify(proof));}}
   if(viewport.width>1000&&process.env.RELIEF_NETWORK_TESTS==='1'&&!process.env.RELIEF_BROWSER_OFFLINE){const cors=await page.evaluate(async()=>{const {loadLGLWFS}=await import(new URL('source/public/official-wfs.mjs',location.href));const p=await loadLGLWFS([8.6764,49.5454,8.6787,49.5471]);return {models:p.models.length,reports:p.reports};});assert(cors.models>0,JSON.stringify(cors));assert(cors.reports[0].queryComplete);console.log('FIDELITY_BROWSER_CORS',JSON.stringify(cors));}
   // A service outage must retain usable real prepared shells and disclose the
   // failed live query. This exercises the worker's automatic acquisition path,
   // not an injected successful geometry or a modified application setting.
   const unavailable=route=>route.fulfill({status:503,body:'QA: upstream unavailable',headers:{'Access-Control-Allow-Origin':'*'}});
   await ctx.route('https://owsproxy.lgl-bw.de/**',unavailable);
   const fallbackData={...data,bounds:native.windeck.bounds};delete fallbackData.officialInput;
   await page.locator('#project-file').setInputFiles({name:'source-outage.relief.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:3,settings,data:fallbackData}))});
   await page.waitForFunction(()=>ReliefStudio.mesh?.officialAudit?.reports?.some(r=>r.transport==='wfs-citygml'&&r.status==='unavailable')||document.querySelector('#notice.error:not([hidden])'),null,{timeout:90000});
   const outage=await page.evaluate(()=>({direct:ReliefStudio.mesh?.officialAudit?.direct,coverage:ReliefStudio.mesh?.officialAudit?.coverage,topology:ReliefStudio.mesh?.officialAudit?.printTopology?.status,reason:ReliefStudio.mesh?.surveyReason,reports:ReliefStudio.mesh?.officialAudit?.reports}));
   assert.equal(outage.direct,native.windeck.models.length,JSON.stringify(outage));assert.equal(outage.coverage.queriedFraction,0);assert.equal(outage.topology,'passed');assert(outage.reports.some(r=>r.transport==='prepared-pack'));assert.match(outage.reason,/nicht vollständig|unavailable|HTTP 503/);
   console.log('FIDELITY_BROWSER_OUTAGE',JSON.stringify({viewport,...outage}));await ctx.unroute('https://owsproxy.lgl-bw.de/**',unavailable);
   assert.deepEqual(errors,[]);console.log('OFFICIAL_BROWSER',JSON.stringify({...report,viewport,exports:['STL exact triangle count','3MF source metadata'],providerProbe:process.env.RELIEF_NETWORK_TESTS==='1'&&!process.env.RELIEF_BROWSER_OFFLINE?'live':'separate-strict-health-suite',errors}));await ctx.close();
  }
  if(process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF==='refs/heads/main'){
   const liveURL='https://kaikmedia-create.github.io/Work-tracker/relief-studio/';
   for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
    const ctx=await browser.newContext({viewport,acceptDownloads:true,serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    let deployed=false;for(let i=0;i<24;i++){const r=await ctx.request.get(liveURL+'source/public/official-finalize.mjs?verify='+Date.now());if(r.ok()&&(await r.text())===await readFile(join(root,'source/public/official-finalize.mjs'),'utf8')){deployed=true;break;}await new Promise(r=>setTimeout(r,5000));}assert(deployed,'Pages must expose the launch fix, not an earlier release');
    await page.goto(liveURL+'?release=28-fidelity-2');await page.waitForFunction(()=>!document.querySelector('#submit').disabled);await page.fill('#pin','2808');await page.click('#submit');await page.waitForSelector('#choose-model');
    await page.locator('#project-file').setInputFiles({name:'deployment-qa.relief.json',mimeType:'application/json',buffer:project});
    await page.waitForFunction(()=>ReliefStudio.mesh||document.querySelector('#notice.error:not([hidden])'),null,{timeout:90000});
    await page.waitForFunction(()=>ReliefStudio.renderDiagnostics?.shadowReady,null,{timeout:30000});
    const result=await page.evaluate(()=>({triangles:ReliefStudio.mesh?.indices.length/3,topology:ReliefStudio.mesh?.officialAudit?.printTopology?.status,renderer:ReliefStudio.renderDiagnostics,notice:document.querySelector('#notice').textContent}));assert.equal(result.topology,'passed',JSON.stringify(result));assert.equal(result.renderer.glError,0);
    if(await page.locator('#phone-edit').isVisible())await page.click('#phone-edit');await page.locator('[data-step="3"]').click();
    for(const kind of ['stl','3mf']){const promise=page.waitForEvent('download',{timeout:45000});await page.click('#export-'+kind);const file=await promise,raw=await readFile(await file.path());if(kind==='stl')checkSTL(raw,result.triangles);else check3MF(raw,result.triangles);}
    assert.deepEqual(errors,[]);console.log('FIDELITY_LIVE_DEPLOYMENT',JSON.stringify({url:liveURL,release:'28-fidelity-2',viewport,...result,exports:['STL round-trip','3MF round-trip'],errors}));await ctx.close();
   }
  }
 }catch(e){console.log('OFFICIAL_BROWSER_ERROR',e.message.slice(0,4000));throw e;}finally{await browser.close();await new Promise(r=>server.close(r));}
});
