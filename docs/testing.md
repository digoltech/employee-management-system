# Verification

- Before pushing run `bun run check:push` for Bun tests in both packages.
- Run `bun run verify` for lint and the project checks below. Check every failed command, including earlier failures if later checks passed.
- On a PR, CI checks changed application sources with ESLint and Prettier. To reproduce after fetching upstream, run `node scripts/check-files.cjs --diff <full-upstream-main-sha>` using the output of `git rev-parse upstream/main`.
- Run both Bun suites and the Vite production build with its bundle budget. For attendance changes test month rollover, camera permission denial and duplicate submission with synthetic fixtures.

## Evidence for review

Reproduce the defect before changing code. Add a deterministic test with isolated fixtures. Check allowed, invalid and denied cases. Include commands and actual results in the PR. Report unavailable services separately from failures. Do not suppress warnings, lower assertions or regenerate unrelated snapshots.



The required verify job runs the complete project suite. Both lint failures and build failures block verification. Run all checks before requesting review.
