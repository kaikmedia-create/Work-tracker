import {BASE_EXPORT_TRANSFER, AUDITED_EXPORT_TRANSFER} from './export-transport.mjs';

export const baseSHA256 = '858f35084c9173b64ab7ae211cbf4c1940bdacbc9ebe2a8e6cacc678a8cd9a09';
export const uiRelease = '28-fidelity-1';
const previewPatches = [
  ['upgrade28-official.json', '28-official-1', ['public/core.js', 'public/app.js', 'public/index.html', 'public/worker.js']],
  ['upgrade28-bergen.json', '28-bergen-1', ['public/architecture.js']],
  ['upgrade28-cleanup.json', '28-clean-1', ['public/architecture.js', 'public/app.js']],
  ['upgrade28-preview.json', '28-preview-1', ['public/core.js', 'public/app.js', 'public/index.html']]
];

/** Insert verified deltas before the original gate creates HTML and workers. */
export function composeGate(base) {
  const anchor = "  let html=files['public/index.html'];";
  if (base.split(anchor).length !== 2) throw Error('Unbekannter Vorschau-Ausgangsstand.');
  const patches = `
  const {applyVerifiedDelta} = await import('./source/public/release-delta.mjs?v=${uiRelease}');
  for (const [file, version, names] of ${JSON.stringify(previewPatches)}) {
    const delta = await (await get(file)).json();
    await applyVerifiedDelta(files, delta, version, names, hash);
  }
`;
  const transport = `
  const exportOld = ${JSON.stringify(BASE_EXPORT_TRANSFER)}, exportNew = ${JSON.stringify(AUDITED_EXPORT_TRANSFER)};
  if (files['public/app.js'].split(exportOld).length !== 2) throw Error('Unbekannter geprüfter Export-Quellstand.');
  files['public/app.js'] = files['public/app.js'].replace(exportOld, exportNew);
`;
  const ui = `
  const {applyUX29} = await import('./source/public/relief-ux29.mjs?v=${uiRelease}');
  applyUX29(files);
`;
  return base.replace(anchor, patches + transport + ui + anchor);
}
