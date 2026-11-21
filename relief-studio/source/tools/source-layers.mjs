/** Node-only migration: remove only a byte-exact, previously published UI footer. */
import {createHash} from 'node:crypto';
const legacyApp = Object.freeze({
  length: 9025,
  sha256: '2ae57bcefa70983152f5bf01b315955a202be29ed7e73fde3ff556982a8d9b6b'
});
export function removeLegacySimpleStudio(name, source) {
  if (name !== 'public/app.js' || !source.includes('/* RELIEF_SIMPLE_APP_V1 */')) return source;
  const footer = source.slice(-legacyApp.length);
  if (createHash('sha256').update(footer).digest('hex') !== legacyApp.sha256) {
    throw Error('Simple Studio: refusing to remove modified legacy UI layer in ' + name);
  }
  return source.slice(0, -legacyApp.length);
}
