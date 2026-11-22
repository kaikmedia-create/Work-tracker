/** Reconstruct the verified release; never overwrite an unknown source edit. */
import {readFile, writeFile, rename, unlink} from 'node:fs/promises';
import {resolve, dirname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {applyExportTransport, unapplyExportTransport} from '../public/export-transport.mjs';
import {applyUX29, unapplyUX29} from '../public/relief-ux29.mjs';
import {applySourceEdits} from '../public/release-delta.mjs';
import {removeLegacySimpleStudio} from './source-layers.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(root, '..');
const hash = source => createHash('sha256').update(source).digest('hex');
const chains = new Map();
const planned = [];
const allowedPath = /^(?:public\/(?:data|app|diagnostics|architecture|core|worker|viewer)\.js|public\/index\.html|server\.mjs|tests\/(?:hybrid-buildings|no-height-review|v28_gate)\.test\.mjs|tests\/v(?:12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27)_gate\.test\.mjs)$/;

const cleanupTests = new Set([
  'tests/diagnose19.test.mjs',
  'tests/official.test.mjs',
  'tests/official-live.test.mjs',
  'tests/recovery_v14.test.mjs',
  'tests/reliability_v17.test.mjs',
  'tests/v10.test.mjs',
  'tests/v11.test.mjs',
  'tests/v13.test.mjs',
  'tests/ui29.test.mjs',
  'tests/studio-simple.test.mjs',
  'tests/studio-simple.browser.py',
  'tests/studio-simple.fixture.html'
]);

async function readPatch(file) {
  return JSON.parse(await readFile(resolve(site, file), 'utf8'));
}

function appendPatch(patch) {
  for (const [name, change] of Object.entries({...patch.changes, ...patch.sourceChanges})) {
    if (!allowedPath.test(name) && !cleanupTests.has(name)) throw Error('Unsafe release path: ' + name);
    if (!chains.has(name)) chains.set(name, []);
    chains.get(name).push(change);
  }
}

const changeCounts = {17:4, 18:4, 19:7, 20:5, 21:7, 22:4, 23:5, 24:6, 25:4, 26:6, 27:5, 28:5};
for (const [versionText, count] of Object.entries(changeCounts)) {
  const version = Number(versionText);
  const patch = await readPatch('upgrade' + version + '.json');
  if (patch.version !== version || Object.keys(patch.changes || {}).length !== count) {
    throw Error('Invalid release ' + version);
  }
  appendPatch(patch);
}

const laterPatches = [
  ['upgrade28-phone.json', '28-phone.1', 'public/app.js'],
  ['upgrade28-survey.json', null, null],
  ['upgrade28-atlas.json', '28-global-atlas-1', null],
  ['upgrade28-hybrid.json', '28-hybrid-1', null],
  ['upgrade28-official.json', '28-official-1', null],
  ['upgrade28-bergen.json', '28-bergen-1', 'public/architecture.js'],
  ['upgrade28-cleanup.json', '28-clean-1', 'public/architecture.js,public/app.js'],
  ['upgrade28-preview.json', '28-preview-1', 'public/core.js,public/app.js,public/index.html']
];
for (const [file, version, onlyTarget] of laterPatches) {
  const patch = await readPatch(file);
  if ((version !== null && patch.version !== version)
      || (onlyTarget && Object.keys(patch.changes || {}).join(',') !== onlyTarget)) {
    throw Error('Invalid release package: ' + file);
  }
  appendPatch(patch);
}

async function reconstruct(name, original, chain) {
  const clean = unapplyUX29(name, removeLegacySimpleStudio(name, original));
  let value = name === 'public/app.js' ? unapplyExportTransport(clean) : clean;
  for (let index = 0; index < chain.length; index++) {
    const digest = hash(value);
    // A checked-in source may already contain any later verified release.
    if (chain.slice(index).some(change => change.result === digest)) continue;
    value = await applySourceEdits(value, chain[index], name, hash);
  }
  if (hash(value) !== chain.at(-1).result) throw Error('Final source mismatch: ' + name);
  if (name === 'public/app.js') value = applyExportTransport(value);
  return applyUX29({[name]: value})[name];
}

// Complete validation for every file before performing any disk writes.
for (const [name, chain] of chains) {
  const path = resolve(root, name);
  if (!path.startsWith(root + sep)) throw Error('Unsafe target: ' + name);
  const original = await readFile(path, 'utf8');
  const value = await reconstruct(name, original, chain);
  if (value !== original) planned.push({path, value});
}
const cssName = 'public/style.css';
const cssPath = resolve(root, cssName);
const oldCSS = await readFile(cssPath, 'utf8');
const styled = applyUX29({[cssName]: unapplyUX29(cssName, removeLegacySimpleStudio(cssName, oldCSS))})[cssName];
if (styled !== oldCSS) planned.push({path: cssPath, value: styled});

for (const {path, value} of planned) {
  const temporary = path + '.release28-' + process.pid;
  try {
    await writeFile(temporary, value, 'utf8');
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}
console.log('Release 28 verified; ' + planned.length + ' source file(s) reconstructed.');
