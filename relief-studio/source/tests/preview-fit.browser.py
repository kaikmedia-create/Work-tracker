"""Actual PIN-preview regression for fitting, always-on layers and visible refresh.
Synthetic map, real canvas renderer/settings/import/export, local resources only.
Run: npm run test:preview (Python Playwright, Chromium and Pillow required).
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import copy
import json
import os
import subprocess
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT.parent
REPORT = ROOT / 'reports' / 'preview-fit'
REPORT.mkdir(parents=True, exist_ok=True)
HTML = REPORT / 'preview.html'
subprocess.run(['node', str(ROOT / 'tests/render-preview.mjs'), str(HTML)], cwd=ROOT, check=True)
fixture = json.loads((ROOT / 'tests/fixture-poster.json').read_text())
fixture['version'] = 3
fixture['settings'].update(autoSubtitle=False, contours=False, hillshade=False,
    showBuildings=False, showLabels=False, paper='custom', paperW=100, paperH=150,
    dpi=150, customColors=True, buildingColor='#ff00ff', mapFit='contain')
# Four corner probes prove the whole map is drawn, not merely an empty fitted canvas.
fixture['data']['buildings'] = []
for index, (x,y) in enumerate([(.01,.01),(.94,.01),(.01,.94),(.94,.94),(.45,.45)]):
    fixture['data']['buildings'].append({'id':'probe/'+str(index), 'name':'',
        'rings':[[[x,y],[x+.05,y],[x+.05,y+.05],[x,y+.05],[x,y]]],
        'height':10, 'heightSource':'Schätzwert', 'landmark':False, 'tags':{'building':'yes'}})
fixture['data']['landmarks'] = [{'id':'probe/place','name':'Testdenkmal','point':[.5,.5]}]
checks, errors, measurements = [], [], []

def check(name, condition):
    checks.append({'name':name, 'passed':bool(condition)})
    assert condition, name

def local_resource(route):
    url = urlparse(route.request.url)
    if url.netloc == 'relief.test':
        path = (SITE / unquote(url.path).removeprefix('/relief-studio/')).resolve()
        if path.is_relative_to(SITE) and path.is_file():
            mime = {'.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
                    '.json':'application/json', '.svg':'image/svg+xml'}.get(path.suffix, 'application/octet-stream')
            route.fulfill(status=200, content_type=mime,
                          headers={'Access-Control-Allow-Origin':'*'}, body=path.read_bytes())
            return
    route.abort()

def boot(context):
    context.route('**/*', local_resource)
    page = context.new_page()
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.set_default_timeout(10000)
    html = HTML.read_text().replace('<head>', '<head><base href="https://relief.test/relief-studio/">')
    page.set_content(html)
    page.wait_for_function('!!window.ReliefStudio && document.body.classList.contains("studio-simple")')
    return page

def load(page, value):
    page.locator('#project-file').set_input_files({'name':'preview-regression.relief.json',
        'mimeType':'application/json', 'buffer':json.dumps(value).encode()})
    page.wait_for_function('!!ReliefStudio.data && ReliefStudio.mode === "poster"')
    page.locator('[data-step="1"]').click()

FIT = '''() => {
 const canvas=document.getElementById('design-canvas'), view=document.getElementById('view-design'),
 stage=document.querySelector('.stage'), a=canvas.getBoundingClientRect(), v=view.getBoundingClientRect(), b=stage.getBoundingClientRect(), cs=getComputedStyle(view);
 const info=RS.boundsInfo(ReliefStudio.data.bounds), physicalW=Math.min(700,1500/Math.max(.01,info.h/info.w)), physicalH=physicalW*info.h/info.w;
 const maxW=Math.max(1,view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)-2),
 maxH=Math.max(1,view.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-2), f=Math.min(maxW/physicalW,maxH/physicalH);
 return !view.hidden && a.width>0 && a.height>0 && a.left>=b.left-1 && a.top>=b.top-1 && a.right<=b.right+1 && a.bottom<=b.bottom+1
 && Math.abs(a.width-physicalW*f)<1.1 && Math.abs(a.height-physicalH*f)<1.1;
}'''

def verify_fit(page, name):
    page.wait_for_function(FIT, timeout=6000)
    state=page.evaluate('''() => {
      const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}};
      const c=document.getElementById('design-canvas'),ctx=c.getContext('2d');
      return {stage:rect('.stage'),view:rect('#view-design'),canvas:rect('#design-canvas'),
        corners:[[.035,.035],[.965,.035],[.035,.965],[.965,.965]].map(([x,y])=>Array.from(ctx.getImageData(Math.floor(c.width*x),Math.floor(c.height*y),1,1).data)),
        noOverflow:document.documentElement.scrollWidth<=innerWidth+1,
        bounds:ReliefStudio.data.bounds};
    }''')
    check(name+': complete canvas fits the visible stage', page.evaluate(FIT))
    check(name+': all four map-corner buildings are rendered', all(rgb[:3]==[255,0,255] for rgb in state['corners']))
    check(name+': no horizontal page overflow',state['noOverflow'])
    measurements.append({'name':name,**state})

try:
    with sync_playwright() as pw:
        options={'headless':True,'args':['--no-sandbox']}
        executable=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium')
        if Path(executable).exists():options['executable_path']=executable
        browser=pw.chromium.launch(**options)
        context=browser.new_context(viewport={'width':1728,'height':886},accept_downloads=True)
        page=boot(context)
        load(page, fixture)
        check('Legacy false layer flags become true in real application state',page.evaluate('ReliefStudio.settings.showBuildings && ReliefStudio.settings.showLabels'))
        for selector in ['[data-setting="showBuildings"]','[data-setting="showLabels"]']:
            check(selector+': switch hidden, layer checked',not page.locator(selector).is_visible() and page.locator(selector).is_checked())
        check('Posterebenen heading no longer visible',not page.get_by_role('heading',name='Posterebenen').is_visible())
        check('Available landmark names remain in the actual poster scene',page.evaluate('RS.posterScene(ReliefStudio.data,ReliefStudio.settings).ops.some(o=>o.role==="landmark"&&o.value==="Testdenkmal")'))
        check('Four street-width sliders remain visible',all(page.locator('#'+x).is_visible() for x in ['major','secondary','local','paths']))
        before=page.evaluate('JSON.stringify(ReliefStudio.data.bounds)')
        for width,height in [(1728,886),(1366,768),(1920,1080),(2560,1440),(1024,600),(768,1024),(390,844)]:
            page.set_viewport_size({'width':width,'height':height})
            verify_fit(page,str(width)+'×'+str(height)+' with notice')
        page.set_viewport_size({'width':1728,'height':886})
        page.locator('#notice-close').click()
        verify_fit(page,'Notice closed')
        page.locator('#sidebar-toggle').click()
        verify_fit(page,'Sidebar collapsed')
        page.locator('#sidebar-toggle').click()
        verify_fit(page,'Sidebar restored')
        check('Window/menu changes do not alter the selected geographic bounds',page.evaluate('JSON.stringify(ReliefStudio.data.bounds)')==before)
        for label,w,h in [('portrait',1.6,4),('landscape',4,1.6),('square',3,3)]:
            custom=copy.deepcopy(fixture)
            custom['data']['bounds']=page.evaluate('([w,h])=>RS.boundsFor(8.6808,49.548,w,h)',[w,h])
            custom['settings'].update(widthKm=w,heightKm=h,title='Test '+label)
            load(page,custom)
            verify_fit(page,label+' geographic map')
        page.screenshot(path=str(REPORT/'desktop-after.png'),full_page=False)
        # Real poster preview also remains entirely inside its stage in both orientations.
        page.locator('[data-step="2"]').click()
        for button in ['portrait','landscape']:
            page.locator('#'+button).click()
            page.wait_for_function('''() => {
             const a=document.getElementById('poster-paper').getBoundingClientRect(),b=document.querySelector('.stage').getBoundingClientRect();
             return a.width>0&&a.height>0&&a.left>=b.left&&a.top>=b.top&&a.right<=b.right+1&&a.bottom<=b.bottom+1
                &&Math.abs(a.width/a.height-ReliefStudio.settings.paperW/ReliefStudio.settings.paperH)<.005;
            }''')
            check(button+': complete poster paper fits',True)
        # Reload is directly discoverable and no longer nested in a closed disclosure.
        page.locator('[data-step="0"]').click()
        check('Refresh is directly visible, outside disclosures',page.locator('#force-refresh').is_visible() and page.locator('#force-refresh').evaluate('e=>!e.closest("details")'))
        check('Refresh has clear visible wording', 'Kartendaten erneut abrufen' in page.locator('#force-refresh').locator('..').inner_text())
        page.locator('#force-refresh').check()
        check('Refresh option is still operable',page.locator('#force-refresh').is_checked())
        # Export and save/reopen verify that forced layers are not just a checkbox illusion.
        page.locator('[data-step="3"]').click()
        page.locator('[data-format="png"]').click()
        page.locator('#export-poster').click()
        page.wait_for_function('document.getElementById("export-dialog").open')
        with page.expect_download() as download:
            page.locator('#download-ready').click()
        path=REPORT/'poster-layers.png';download.value.save_as(path)
        image=Image.open(path).convert('RGB')
        check('Real PNG export still contains building-color pixels',any(count>0 and rgb==(255,0,255) for count,rgb in image.getcolors(image.width*image.height)))
        page.locator('#simple-project > summary').click()
        with page.expect_download() as download: page.locator('#save-project').click()
        path=REPORT/'roundtrip.relief.json';download.value.save_as(path)
        saved=json.loads(path.read_text())
        check('Saved project records both layers enabled',saved['settings']['showBuildings'] is True and saved['settings']['showLabels'] is True)
        load(page,saved)
        verify_fit(page,'Saved project reopened')
        # Touch/mobile uses the real phone module and existing preview dock.
        mobile=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2)
        phone=boot(mobile)
        phone.wait_for_function('document.body.hasAttribute("data-phone")')
        load(phone,fixture)
        phone.locator('#phone-preview').click()
        verify_fit(phone,'Touch phone portrait')
        phone.screenshot(path=str(REPORT/'mobile-after.png'),full_page=False)
        phone.set_viewport_size({'width':844,'height':390})
        verify_fit(phone,'Touch phone landscape')
        check('No uncaught browser exceptions',not errors)
        browser.close()
finally:
    report={'scope':'Actual encrypted preview, synthetic map, real poster renderer/export; no live map providers or native 3D worker tests.',
      'checks':checks,'passed':sum(c['passed'] for c in checks),'total':len(checks),'errors':errors,'measurements':measurements}
    (REPORT/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='measurements'},ensure_ascii=False,indent=2))
