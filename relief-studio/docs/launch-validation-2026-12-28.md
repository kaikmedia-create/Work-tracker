# Launch follow-up: fresh WFS geometry and export acceptance

Date: 28 December 2026. Baseline: `d10aff16d1a07b50edfd675ee1ed417d65eb0eb1`.

## Why a further fix was required

The earlier repair isolated invalid source bodies before footprint subtraction, repaired bounded Float32 print contacts and removed the diagnostic canvas from mobile tests. Those changes are retained. The earlier WFS timeout was an observed outage, not successful acquisition.

The repeated launch job `52192976625`, attempt 2, fetched all five WFS crops at 08:42 UTC. Its old capture step downloaded and parsed the responses but did not build them. Replaying those exact captures exposed one remaining `PRINT_TOPOLOGY` failure in the Weinheim residential crop, even though its separate native archive case passed.

The finalizer's decade-wide jump from 0.00001 to 0.0001 mm skipped a usable candidate. It now also tries the geometric midpoint, approximately 0.000031623 mm. The independent topology audit and all existing volume, surface-area and bounding-box acceptance caps are unchanged. The maximum simplification tolerance remains 0.005 mm; contact separation remains at most 0.00015 mm. No source geometry is changed, no building is deleted to satisfy the check, and this is not a wall-thickness or Hausdorff-distance certificate.

## Captured WFS results after the fix

These are actual responses saved by the GitHub runner, not synthetic buildings and not replacements with native archives. Castle cases can additionally contain the existing prepared source extracts; their contribution remains separate in provider reports.

| Crop | Source bodies placed | Parser rejections | Export triangles | STL / 3MF read-back |
| --- | ---: | ---: | ---: | --- |
| Windeck | 6 | 3 | 15,538 | Passed / passed |
| Wachenburg | 12 | 5 | 812 | Passed / passed |
| Heidelberg Schloss | 34 | 48 | 2,852 | Passed / passed |
| Heidelberg Altstadt | 431 | 161 | 15,506 | Passed / passed |
| Weinheim residential | 225 | 59 | 6,204 | Passed / passed |

All accepted bodies in these captures were placed; none was rejected by the later kernel preflight. Existing tests separately cover invalid individual shells, retained mapped fallback roofs and cancellation. Source packages are asserted byte-identical across model construction. Rejected parser bodies remain explicit data gaps; a complete WFS query is not complete architectural coverage.

Terrain in these cases is an explicitly analytic slope for reproducible intersection testing, not surveyed DGM. Passing checks establish exact edge closure, vertex-fan manifoldness, orientation, nondegenerate triangles and one connected positive material in the actual exported bytes. Local wall thickness, independent self-intersection checking, reference-image accuracy and physical printing are not certified.

## Stronger launch gate

`tools/capture_launch_fixtures.mjs` now invokes `verifyFidelityCapture` after every complete WFS response. It builds the same captured pack, checks source immutability and source-body accounting, then serializes and reads back both STL and 3MF. Geometry/export failures terminate the job; they are not downgraded to provider warnings. Reports contain a capture SHA-256, provider reports, source rejection counts, actual topology audits and print-only adjustments. Both exported files are retained in the QA artifact.

Provider unavailability remains separately reported. The strict network command is still required to demand live-provider availability. A source outage never becomes a claimed successful WFS test. The browser test still uses normal clicks on desktop/mobile and validates the real Pages deployment on main.

Eight additional finalizer tests exercise the intermediate candidate, unchanged safety caps, cancellation, ownership cleanup and the already-valid no-op path. A separate captured-WFS suite replays the five saved responses and rejects unavailable/partial inputs before model construction.

## Reproduction

```sh
cd relief-studio/source
RELIEF_MANIFOLD_DIR=/path/to/verified/manifold-3d \
RELIEF_ARCHIVE_DIR=/path/to/official-archives \
RELIEF_WFS_CAPTURE_DIR=/path/to/wfs-captures \
npm test

# Fresh network acceptance, with strict provider-health failure semantics:
RELIEF_NETWORK_TESTS=1 node tools/capture_launch_fixtures.mjs
```

A local browser navigation was blocked by the execution environment's administrative policy; it is not counted as passed. Real browser and Pages acceptance must be established by the corresponding GitHub Actions run. Publishing this report alone does not establish a successful deployment.

Data attribution: Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0. Prepared sources and derived print changes retain their individual provenance and licence metadata.
