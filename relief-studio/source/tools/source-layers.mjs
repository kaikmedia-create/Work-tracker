/** Node-only migration: remove only byte-exact, previously published UI footers. */
import {createHash} from 'node:crypto';
const legacyLayers = Object.freeze({
  'public/app.js': [
    {marker:'/* RELIEF_SIMPLE_APP_V1 */', length:9025, sha256:'2ae57bcefa70983152f5bf01b315955a202be29ed7e73fde3ff556982a8d9b6b'},
    {marker:'/* RELIEF_SIMPLE_APP_V2 */', length:9793, sha256:'926984875a6997c23dcf11e54369ad5c7029de3d4f3815d53c1ee3b9b3cbea4d'}
  ],
  'public/style.css': [
    {marker:'/* RELIEF_SIMPLE_CSS_V1', length:8455, sha256:'749ffa31914f899776920ce81216d5bc25f8b5391e3d6d02ca84b221f4e394e5'}
  ]
});
export function removeLegacySimpleStudio(name, source) {
  const legacy = legacyLayers[name]?.find(layer => source.includes(layer.marker));
  if (!legacy) return source;
  const footer = source.slice(-legacy.length);
  if (createHash('sha256').update(footer).digest('hex') !== legacy.sha256) {
    throw Error('Simple Studio: refusing to remove modified legacy UI layer in ' + name);
  }
  return source.slice(0, -legacy.length);
}
