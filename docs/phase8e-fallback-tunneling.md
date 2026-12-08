# Phase 8E — fallback pitch tunneling (local review)

This source-only branch adds the seven canonical pitch tunneling cards to frozen-season fallback pitcher profiles. The existing full dashboard cohort, archived separation data, and ordinary public build remain unchanged.

## Data contract

- Source: exact Phase 8B all-pitcher sanitized summary and manifest, pinned by SHA-256 in scripts/tunneling-review.mjs.
- Validate all 1,741 board/shard pitcher-season identities and pitch counts; require all 1,740 canonical summary rows. A pitcher-season with no consecutive pair is an explicit no-pairs state, not a zero.
- Use original seven means and metric-specific counts, and four original similarity percentiles and peer counts. Recompute only neutral league medians, with the identical full-season pitcher-weighted population and qualification rules as the full dashboard.
- Preserve original fallback supplement fields. No raw pitch or research metadata enters the generated fallback profile.
- 2025 and 2026 are separate. No filtered percentile or visualizer is implied in a fallback profile.
- Audit re-parses the generated JSON and compares every included value, denominator, percentile, and peer count to the pinned source.

## Local validation

From frontend, with the existing public-release/snapshot.json.gz and pitcher-supplement.json.gz archives:

```powershell
node --test tests/tunnelingReview.test.mjs tests/pitcherSupplement.test.mjs
node scripts/public-release.mjs prepare-tunneling-review "$HOME\Downloads\mlb_pitch_tunneling_phase5\data\phase8\site_candidate"
npx tsc -b
npx vite --mode public-tunneling-review --host 127.0.0.1
```

Audit: frontend/.tunneling-review/audit.json. Open http://127.0.0.1:5176, select an uncovered pitcher season and compare the seven values to the full local pitcher dashboard. Test one qualified and one unqualified season. This mode forbids Vite build, and normal public-full preparation neither reads nor writes the tunneling review bundle. The directory is gitignored. Never commit or deploy the review directory or data.

## Release and refresh gate

This branch does not authorize publication or modify the live public release. Public redistribution clearance remains unverified. Phase 8F must resolve the release gate and implement explicitly approved public/private packaging. Future source refresh should provide a new validated manifest+summary pair, update pins only after independent parity and population checks, then rebuild this projection automatically. No recurring player-by-player API calls or trajectory recalculation are needed for this projection.

Phase 8D verified locally: 12/12 dashboard regression tests, 4/4 fullscreen source tests, six live API requests, user-approved UI. Independent full-source audit of the uploaded research/summary: 12,180 seven-metric value/count checks and 6,960 percentile/peer-count checks; all pass. Actual local Hub archive join, TypeScript build check and browser review remain pending.
