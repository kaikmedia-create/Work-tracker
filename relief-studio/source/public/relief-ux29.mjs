/* Compose the existing reversible UI, fidelity and read-only diagnostics layers. */
import {applyUX29 as applyBase, unapplyUX29 as unapplyBase} from './relief-ux29-base.mjs';
import {applySimpleStudio, unapplySimpleStudio} from './studio-simple.mjs?v=28-preview-1';
import {applyFidelity,unapplyFidelity} from './fidelity-layer.mjs?v=28-fidelity-1';
import {applyLaunch,unapplyLaunch} from './launch-layer.mjs?v=28-fidelity-2';
export function applyUX29(files) {
 // Strip our outer layer before asking older suffix-based layers to reapply.
 const base=Object.fromEntries(Object.entries(files).map(([name,source])=>[name,unapplyLaunch(name,source)]));
 const updated=applyLaunch(applyFidelity(applySimpleStudio(applyBase(base))));
 return Object.assign(files,updated);
}
export function unapplyUX29(name,source) {
 return unapplyBase(name,unapplySimpleStudio(name,unapplyFidelity(name,unapplyLaunch(name,source))));
}
