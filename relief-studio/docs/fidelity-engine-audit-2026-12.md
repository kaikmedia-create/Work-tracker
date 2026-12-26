# Geometric fidelity: implementation audit

Audit date: 2026-12-26. Baseline: `afd8c3292533c6cb4f1ab9d15e44b9da2b5972b0`.

This document records verified starting conditions, not completed feature claims.

## Existing architecture

The existing source is under `relief-studio/source/` (package version 28.0.0). `official-geometry.mjs` already reads CityGML/CityJSON roof, wall and ground surfaces, triangulates them without inventing roof types, and rejects incomplete shells. `official-points.mjs` provides a constrained, evidence-gated classified-point fallback. `official-mesh.mjs` and `official-export.mjs` provide the print path. The release preparation and PIN gate apply verified source deltas; changes must work in both reconstructed local source and the actual GitHub Pages gate.

`official-sources.mjs` currently supplies only two prepared LGL-BW extracts, Windeck and Wachenburg, plus a live 3DBAG provider for the Netherlands. This is not complete coverage of Weinheim or Heidelberg. Its cached-pack coverage and network-failure semantics require particular scrutiny: a successfully downloaded extract is not proof of full area coverage, and a service outage is not proof that authoritative geometry does not exist.

Poster workflows, street-width settings, STL and 3MF must remain intact. Changes are confined to `relief-studio/`.

## Verified public source constraints

- LGL open-data portal: https://opengeodata.lgl-bw.de/ . Unless a dataset is marked otherwise, its stated licence is `dl-de/by-2-0`, with attribution `Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0`.
- Licence text: https://www.govdata.de/dl-de/by-2-0 . Commercial reuse and modification are permitted subject to the stated attribution, dataset-reference and modification-notice requirements. Each additional source still needs its own licence review; public availability alone does not establish reuse rights.
- LGL LoD2 product: https://www.lgl-bw.de/Produkte/3D-Produkte/3D-Gebaeudemodelle/LoD2/ . This is a generalised model, not full facade measurement. The product description excludes roof superstructures and facade textures and quotes approximately 1 m height accuracy. LGL also warns that the source product is not directly suitable for physical city models. A closed printable output therefore needs a separate, audited preparation step and is not evidence that omitted architectural details were measured.
- The portal also lists DGM, DOM and laser-scanning products. Their existence does not establish that a given acquisition is freely accessible, that the selected area is covered, or that its point density supports individual dormers/chimneys.

## Engineering priorities

1. Preserve existing source surfaces and their provenance before considering any reconstruction.
2. Separate spatial coverage, licence eligibility, acquisition availability, accepted geometry and printable resolution. Do not collapse these into a single success flag.
3. Bound downloads, parsing, memory and concurrency; propagate cancellation and distinguish incomplete results from confirmed absence.
4. Provide a server-capable ingestion path and a reproducible preparation command for static hosting. GitHub Pages itself does not run reconstruction jobs.
5. Keep visual-only textures/splats separate from printable geometry. Do not label reconstructed or generalised geometry as directly surveyed detail.
6. Validate both export formats and report scale/detail limits without silently exaggerating architecture.

## Acceptance evidence required

Fresh Weinheim (including Windeck and Wachenburg) and Heidelberg models; dense residential and complex-roof cases; source provenance and rejected buildings; manifold/connectedness checks; export downloads; browser regression for posters and street settings; elapsed time and payload size. A physical print and architectural comparison with suitably licensed reference imagery remain separate acceptance tasks. No test or deployment is deemed passed merely because this audit was committed.
