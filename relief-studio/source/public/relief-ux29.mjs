/* Compose the original reversible UX29 patch with the smaller studio interface. */
import {applyUX29 as applyBase, unapplyUX29 as unapplyBase} from './relief-ux29-base.mjs';
import {applySimpleStudio, unapplySimpleStudio} from './studio-simple.mjs?v=28-preview-1';
export function applyUX29(files) {
  const updated = applySimpleStudio(applyBase({...files}));
  return Object.assign(files, updated);
}
export function unapplyUX29(name, source) {
  return unapplyBase(name, unapplySimpleStudio(name, source));
}
