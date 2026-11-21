"""Real PIN-preview code, imported synthetic map, real poster exports; no live providers.

Reconstructs the encrypted preview with its actual loader and checks source parity.
The resulting application runs in Chromium via set_content, which also works in
restricted environments without localhost navigation. No app, canvas, or export
function is replaced. Module-worker/official 3D integration is tested separately.
Run: python tests/studio-app.browser.py (Python Playwright, Chromium, Pillow).
"""
from pathlib import Path
from urllib.parse import unquote, urlparse
import hashlib
import io
import json
import os
import subprocess
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT.parent
REPORT = ROOT / 'reports' / 'studio-app'
REPORT.mkdir(parents=True, exist_ok=True)
HTML = REPORT / 'preview.html'
subprocess.run(['node', str(ROOT / 'tests/render-preview.mjs'), str(HTML)], cwd=ROOT, check=True)
fixture = json.loads((ROOT / 'tests/fixture-poster.json').read_text())
fixture['version'] = 3
fixture['settings'].update(autoSubtitle=False, paper='custom', paperW=100, paperH=150,
                           dpi=150, showAttribution=True, contours=False, hillshade=False)
checks = []
exports = []
errors = []

def check(name, condition):
    checks.append({'name': name, 'passed': bool(condition)})
    assert condition, name

def payload(value, name='synthetic.relief.json'):
    return {'name': name, 'mimeType': 'application/json',
            'buffer': json.dumps(value).encode()}

def local_resource(route):
    url = urlparse(route.request.url)
    if url.netloc == 'relief.test':
        path = (SITE / unquote(url.path).removeprefix('/relief-studio/')).resolve()
        if path.is_relative_to(SITE) and path.is_file():
            content_type = {'.js': 'text/javascript', '.mjs': 'text/javascript',
                            '.css': 'text/css', '.json': 'application/json',
                            '.svg': 'image/svg+xml'}.get(path.suffix, 'application/octet-stream')
            route.fulfill(status=200, content_type=content_type,
                          headers={'Access-Control-Allow-Origin': '*'}, body=path.read_bytes())
            return
    route.abort()

try:
    with sync_playwright() as pw:
        options = {'headless': True, 'args': ['--no-sandbox']}
        executable = os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium')
        if Path(executable).exists():
            options['executable_path'] = executable
        browser = pw.chromium.launch(**options)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000}, accept_downloads=True)
        context.route('**/*', local_resource)
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(10000)
        page.set_content(HTML.read_text().replace('<head>', '<head><base href="https://relief.test/relief-studio/">'))
        page.wait_for_function('!!window.ReliefStudio && document.body.classList.contains("studio-simple")')
        check('Actual application boots with both workflows', page.locator('#choose-poster').is_visible() and page.locator('#choose-model').is_visible())
        page.locator('#choose-poster').click()
        page.locator('[data-step="3"]').click()
        check('Empty project keeps poster export blocked', page.locator('#export-poster').get_attribute('aria-disabled') == 'true')
        page.locator('#export-poster').click(force=True)
        check('Blocked export explains missing data and creates no file', page.locator('#notice.warning').is_visible() and not page.locator('#export-dialog').is_visible())
        page.locator('#project-file').set_input_files(payload(fixture))
        page.wait_for_function('ReliefStudio.data && ReliefStudio.settings.title === "Teststadt"')
        check('Synthetic project imports without changing the poster workflow', page.evaluate('ReliefStudio.mode === "poster" && ReliefStudio.data.buildings.length > 0'))
        page.locator('[data-step="1"]').click()
        expected_ranges = {'major': ('0', '5', '0.1'), 'secondary': ('0', '4', '0.1'),
                           'local': ('0', '3', '0.05'), 'paths': ('0', '2', '0.05')}
        for key, expected in expected_ranges.items():
            node = page.locator('#' + key)
            check(key + ': unchanged range and directly visible', node.is_visible() and tuple(node.get_attribute(attr) for attr in ['min', 'max', 'step']) == expected)
            before = page.evaluate('(key) => ReliefStudio.settings[key]', key)
            node.focus()
            node.press('ArrowRight')
            after = page.evaluate('(key) => ReliefStudio.settings[key]', key)
            check(key + ': keyboard updates real application state', after > before)
        # Real exported geometry must respond to the road settings, not only labels.
        # about:blank may not expose WebCrypto in all engines; compare binary export bytes instead.
        image_bytes = '''async () => {const r=await ReliefStudio.exportPoster();return Array.from(new Uint8Array(await r.blob.arrayBuffer()));}'''
        page.locator('[data-step="3"]').click()
        page.locator('[data-format="png"]').click()
        before = bytes(page.evaluate(image_bytes))
        page.locator('[data-step="1"]').click()
        page.locator('#local').evaluate("el => {el.value='2.5';el.dispatchEvent(new Event('input',{bubbles:true}));}")
        after = bytes(page.evaluate(image_bytes))
        check('Road thickness changes real exported raster pixels', before != after and Image.open(io.BytesIO(before)).size == Image.open(io.BytesIO(after)).size)
        page.locator('[data-step="2"]').click()
        page.locator('[data-setting="title"]').fill('Codeprüfung')
        page.locator('[data-setting="caption"]').fill('Synthetischer Test · kein echter Ort')
        check('Title editing updates real poster settings', page.evaluate('ReliefStudio.settings.title === "Codeprüfung"'))
        page.locator('#landscape').click()
        check('Landscape changes physical print dimensions', page.evaluate('ReliefStudio.settings.paperW === 150 && ReliefStudio.settings.paperH === 100'))
        page.locator('#portrait').click()
        page.locator('[data-step="3"]').click()
        for extension in ['pdf', 'png', 'jpeg']:
            page.locator('[data-format="' + extension + '"]').click()
            page.locator('#export-poster').click()
            page.wait_for_function('document.getElementById("export-dialog").open', timeout=20000)
            check(extension + ': actual export review opens', page.locator('#export-filename').inner_text().endswith('.' + ('jpg' if extension == 'jpeg' else extension)))
            with page.expect_download() as download_info:
                page.locator('#download-ready').click()
            download = download_info.value
            path = REPORT / ('poster.' + extension)
            download.save_as(path)
            raw = path.read_bytes()
            check(extension + ': nonempty file respects the 8 MB limit', 100 < len(raw) <= 8000000)
            if extension == 'pdf':
                check('PDF has a valid header, page and completed trailer', raw.startswith(b'%PDF-') and b'/Type /Page' in raw and raw.rstrip().endswith(b'%%EOF'))
            else:
                image = Image.open(path)
                image.load()
                check(extension + ': raster dimensions match 100 × 150 mm at 150 dpi', image.size == (591, 886))
            exports.append({'format': extension, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
        page.locator('#simple-project > summary').click()
        with page.expect_download() as download_info:
            page.locator('#save-project').click()
        saved_path = REPORT / 'roundtrip.relief.json'
        download_info.value.save_as(saved_path)
        saved = json.loads(saved_path.read_text())
        check('Save preserves road thickness and title', saved['settings']['local'] == 2.5 and saved['settings']['title'] == 'Codeprüfung')
        page.locator('#project-file').set_input_files(str(saved_path))
        page.wait_for_function('ReliefStudio.settings.title === "Codeprüfung"')
        check('Saved project reopens with unchanged map data', page.evaluate('ReliefStudio.data.roads.length') == len(fixture['data']['roads']))
        # Invalid import must show an actionable diagnostic without losing the good project.
        page.locator('#project-file').set_input_files({'name': 'broken.json', 'mimeType': 'application/json', 'buffer': b'{not-json'})
        page.wait_for_selector('#notice.error:not([hidden])')
        check('Invalid JSON leaves the previous project intact', page.evaluate('ReliefStudio.settings.title === "Codeprüfung" && ReliefStudio.data.roads.length > 0'))
        check('Invalid import exposes the diagnostic download action', page.locator('#notice-diagnose').is_visible())
        page.locator('#notice-close').click()
        page.locator('[data-step="1"]').click()
        for width, height in [(1440, 1000), (768, 1024), (390, 844)]:
            page.set_viewport_size({'width': width, 'height': height})
            check(str(width) + 'px: actual app has no horizontal overflow', page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
            check(str(width) + 'px: actual road slider remains usable', page.locator('#major').bounding_box()['width'] >= 150)
            page.screenshot(path=str(REPORT / ('actual-app-' + str(width) + '.png')), full_page=True)
        # Actual loader + UI failure handling: only the external provider responses are fixtures.
        # Both cultural providers fail while mandatory map geometry remains available.
        requests = []
        center = fixture['settings']
        lon, lat = center['lon'], center['lat']
        geometry = {'elements': [{'type': 'way', 'id': 741, 'tags': {'building': 'yes'},
            'geometry': [{'lon': lon, 'lat': lat}, {'lon': lon + .0005, 'lat': lat},
                         {'lon': lon + .0005, 'lat': lat + .0005},
                         {'lon': lon, 'lat': lat + .0005}, {'lon': lon, 'lat': lat}]}]}
        def provider_fixture(route):
            from urllib.parse import parse_qs
            query = parse_qs(route.request.post_data or '').get('data', [''])[0]
            if query:
                cultural = 'nwr[historic]' in query
                requests.append('pois' if cultural else 'required')
                route.fulfill(status=503 if cultural else 200, content_type='application/json',
                              headers={'Access-Control-Allow-Origin': '*'},
                              body=json.dumps({'error': 'synthetic provider outage'} if cultural else geometry))
            else:
                local_resource(route)
        page.route('**/*', provider_fixture)
        page.locator('[data-step="0"]').click()
        page.locator('#load-data').click()
        page.wait_for_function('document.querySelector("#loader").hidden && document.querySelector("#notice.warning:not([hidden])")', timeout=30000)
        check('Optional cultural-provider failure does not discard loaded map', page.evaluate('ReliefStudio.data.realData && ReliefStudio.data.buildings.length === 1'))
        check('Cultural-provider failure is visible as warning, not false success', 'historische und kulturelle Orte' in page.locator('#notice-message').inner_text())
        check('Cultural-provider retries remain bounded', requests.count('pois') == 2)
        check('No uncaught JavaScript errors in the actual poster application', not errors)
        browser.close()
finally:
    report = {'scope': 'Actual encrypted preview and poster application, synthetic imported data; external providers blocked. No native module-worker/official 3D browser test.',
              'checks': checks, 'passed': sum(x['passed'] for x in checks), 'total': len(checks), 'exports': exports, 'pageErrors': errors}
    (REPORT / 'result.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(report, indent=2, ensure_ascii=False))
