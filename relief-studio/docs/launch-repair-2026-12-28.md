# Launch repair: geometry, exports and mobile controls

Date: 28 December 2026. Repair implementation: `ea1fa876a3d3be30a0830a815dfb164da31dff8b`.

## Fixed failure modes

1. Windeck/Wachenburg Boolean intersections can produce coincident but topologically different Float32 vertices and exactly zero-area triangles. Kernel merge identities are retained; only exact zero-length edges are collapsed and collinear faces retriangulated. Opposing identical zero-thickness face pairs may be cancelled. No missing source surface is invented. A bounded inward separation is available for distinct contact sheets. The final position-based edge, vertex-fan, orientation, connected-material and volume audit remains mandatory.
2. A bad individual Heidelberg source shell previously aborted the whole scene after mapped footprints had already been removed. The actual millimetre conversion and its foundation are now preflighted before any footprint subtraction. Known source-topology failures are isolated and listed by ID; valid neighbours and mapped fallback roofs survive. Source files remain unmodified. Missing fallback geometry is a documented gap, not a fictional replacement. Cancellation, kernel failures and programming errors still propagate.
3. The browser test no longer inserts a diagnostic canvas over the application. It reads the actual viewer's diagnostics. Desktop and mobile tests use normal, unforced button clicks and read back both downloaded export formats.

## Print-only repair bounds

The Boolean kernel tries local tolerances from 0.00001 to at most 0.005 mm. Candidate output must pass the independent exact-coordinate topology audit, a volume-change cap of 0.05%, a surface-area-based error cap and a bounding-box displacement cap. Contact separation is at most 0.00015 mm, inward relative to every incident original facet, and must preserve triangle orientation. Exact-degeneracy repair moves no coordinate. These are numerical safeguards, not a Hausdorff-distance or wall-thickness certificate.

Every source remains byte-identical in the regression tests. Print-only simplifications, supports and subresolution fragment removal are separately recorded in the source/export audit. Negative-volume cavity shells are preserved.

## Reproduced official archive cases

The following native LGL CityGML archives were downloaded during QA, parsed with source SHA-256 provenance, and tested through model building plus serialized STL and 3MF read-back. The local repeated run used those exact downloaded archives, not invented buildings.

| Crop | Accepted source bodies placed | Source bodies rejected by parser | Export triangles |
| --- | ---: | ---: | ---: |
| Windeck | 6 | 0 | 15,536 |
| Wachenburg | 11 | 2 | 764 |
| Heidelberg Schloss | 173 | 4 | 10,110 |
| Heidelberg Altstadt | 905 | 48 | 26,584 |
| Weinheim residential | 303 | 2 | 12,884 |

All five serialized STL/3MF pairs passed exact edge closure, vertex-fan manifoldness, orientation, nondegenerate faces and one connected positive material. Valid internal cavities are allowed. The small Wachenburg triangle count includes simplification of coplanar analytic terrain; all eleven accepted building bodies remain accounted for. These tests use explicitly analytic test terrain to isolate building/intersection defects, not an actual DGM acceptance claim.

The full local suite recorded 517 tests: 510 passed, zero failed, seven skipped (browser and live-provider cases not executed locally). This is a local result, not a claim that the external WFS or deployment passed. GitHub CI additionally runs the real browser and fresh native-archive integrations.

## Release validation versus external service health

The LGL WFS timed out during the current five-crop acquisition attempt. Prepared castle extracts are not counted as successful live WFS requests. Native archive downloads succeeded independently. The native ZIP host's observed CORS policy does not allow arbitrary browser origins; no unsafe CORS proxy or unimplemented automatic browser ZIP fallback is claimed.

`npm test` remains the release regression gate. On CI it must download and build the five official native-archive cases, verify real serialized exports, and run desktop/mobile Chromium controls. An explicit HTTP 503 browser scenario checks that prepared real geometry survives and incomplete coverage stays disclosed. A source outage must not prevent the mobile controls from being tested.

`npm run test:network` now explicitly includes the strict five-crop WFS suite and the live browser CORS probe. Its existing assertions still fail on timeouts, missing pages, incomplete queries, invalid export geometry or bad CORS. These five upstream-health tests are skipped in the normal release suite, not reported as passed. The separate QA capture probes the provider, reports an unavailable result as a visible warning, and avoids repeatedly querying an unresponsive provider; strict mode retains a failing exit code. Native archive acquisition remains mandatory and failing in QA.

A green release regression therefore means tested application geometry/UI and tested degraded-source behaviour, not guaranteed external-service availability. Current dependency health must be reported separately. Production retains labelled mapped fallback outside available official data, and preserves source errors in diagnostics.

## Verification commands

```sh
cd relief-studio/source
npm test
npm run test:network
RELIEF_SAVE_EXPORTS=1 node --test tests/archive-geometry.test.mjs
```

For deterministic reruns, set `RELIEF_MANIFOLD_DIR` to the verified Manifold 3.5.4 package and `RELIEF_ARCHIVE_DIR` to the downloaded archive directory. Set `RELIEF_BROWSER=1` to require browser execution outside CI. No fabricated browser or export success is permitted when the runtime cannot launch a browser.

The main-branch browser acceptance also checks that GitHub Pages serves the repaired finalizer bytes, unlocks the real PIN preview and downloads/revalidates STL and 3MF at desktop and mobile viewport sizes. Publication and live success are only established by that run and the Pages deployment, not by this document.

## Remaining quality limits

This release does not provide new LoD3, multi-view photogrammetry, Gaussian splats or complete facade reconstruction. LGL LoD2 is generalized; missing measured detail is not fabricated. Local wall thickness, self-intersection validation independent of the Boolean kernel, slicer acceptance, physical test printing and complete real-DGM/architectural-reference comparison remain separate quality tasks. Existing poster and road-width functionality is retained.

Data attribution: Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0. Numerical print preparation is an explicitly reported modification; source provenance and licence references remain in exported metadata.
