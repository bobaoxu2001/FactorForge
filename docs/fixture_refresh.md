# Fixture Refresh — Criteria and Review Steps

> **Also applies to the fundamentals fixture** (`src/__fixtures__/fundamentals-snapshot.json`, refreshed via `npm run fundamentals:refresh`): same provenance rule (script only, never hand-edited), same isolation rule (own commit), and its drift guard lives in `fundamentals.test.ts` (keys must match the universe's single-name stocks). It backs the value/quality tiers on `/picks` when the live Yahoo quoteSummary tier is unavailable, always labeled with its as-of date. The script honors `HTTPS_PROXY` since some networks geo-block Yahoo endpoints.

The committed market-data fixture (`src/__fixtures__/yahoo-snapshot.json`) is a real 3-year Yahoo OHLCV snapshot of the research universe. It powers three things:

1. The **pipeline snapshot test** (`src/lib/research.snapshot.test.ts`) — the full factors → backtests → radar → portfolio → concentration run in CI, network-free.
2. The **demo wait budget** in `src/lib/data/marketData.ts` — when live providers exceed `MARKET_LIVE_WAIT_MS`, pages serve the snapshot (labeled as snapshot data, never as synthetic fallback).
3. The **universe drift guard** (`src/data/watchlist.test.ts`) — asserts the fixture's keys match `DEFAULT_SYMBOLS` exactly.

## Scheduled refresh

The weekly GitHub Actions workflow (`.github/workflows/refresh-fixtures.yml`, Mondays 05:00 UTC, a change to the dated weekly close comparison or the three snapshot builders on main, or manual dispatch) starts from `main`. It refreshes the market, fundamentals and event snapshots and appends forecast and thesis records. A maintainer reviews the resulting `chore/scheduled-fixture-refresh` branch before merging. The workflow requests a pull request when permitted. If GitHub explicitly disallows pull request creation by Actions, the job posts a warning and links to the exact verified diff and the review form in its summary. Other errors still fail the job. The job never merges or changes repository permissions.

1. Before fetching data, `scripts/check-refresh-history.mjs` reads the existing refresh branch's two ledgers without checking out its code. A pending record must already be present in the same order on `main`. If the check fails, merge or reconcile the pending history before rerunning. Deleting the branch would discard that history.
2. The event builder requires prices for every root and referenced benchmark in `instruments.json`, including RSP. It skips unconfirmed same-day bars and rejects series with no usable closes, duplicate or reversed dates, or an earlier final date than the previous series. A benchmark failure stops the run before any of the three event files are replaced. Other failed symbols retain their previous rows and retrieval date when available. Review the manifest for `carried-over` and `failed` entries.
3. After generation, `node scripts/check-refresh-history.mjs --stage` verifies the base ledgers are still exact prefixes of their replacements. It permits only the Yahoo and fundamentals snapshots, the event prices, fundamentals and manifest, and the forecast and thesis ledgers. It rejects deletions, pre-staged files and unexpected changes, including changes to fixed research editions.
4. Lint, type checking, tests, a keyless production build and release verification run against that staged version. Before pushing, the workflow verifies the committed Git tree matches the staged tree and uses `--force-with-lease` against the inspected remote commit. An intervening change to the pending branch stops the push.

### Freshness and replay checks

The research universe must share one completed New York session across all symbols, with more than 500 valid adjusted OHLCV bars each. The builder accepts the current session only when the vendor confirms its closing time has passed. For research and event prices the last completed bar may be at most five calendar days old on the exchange clock. Crypto normally covers the previous UTC day. When the three-year response ends a day earlier, a second request checks the last five UTC days. Only a matching overlap permits appending a completed close. Before 06:00 UTC, if both responses still end one day early, the run is explicitly partial and preserves the earlier date with a publicationDelayed flag. Later or conflicting benchmark data aborts the refresh. These are upper bounds that allow for weekends and holidays. A newer retrieval timestamp alone cannot establish freshness. A refresh cannot roll the last price date or the retrieval clock backwards.

Equities and ETFs require adjusted closes. An empty quote summary with no numeric measurements counts as a failed request. The research builders stop before replacing their respective files on failure. The event builder records any non-benchmark carry-over in the manifest and preserves the original retrieval date.

Forecast replay checks both interval endpoints in log-return space. The tolerance is `1e-7 × sqrt(horizon)`, matching the model's square-root scaling. The event builder rounds prices to four decimal places. At NVDA's $181.60 close on November 5, 2026, a single $0.0001 step is about 5.5e-7 in relative price. The December 7 refresh changed the one-session lower bound by about 5.8e-8 in log returns. The one-session tolerance is 0.001 basis points and applies only to numeric replay. The cutoff, prediction status, direction and probability must match exactly. Ledger hashes and append-only history checks remain exact.

### Fixed research editions

Scheduled refreshes deliberately leave `src/__fixtures__/research/` and the freight writing sample unchanged, even when a SEC contact secret is configured. `revision.json` pins that edition's information cutoff, and the app rejects retrievals newer than it. Running `research:refresh` alone against the published edition would break the build and make its PDF inconsistent.

To publish a new edition, run `npm run research:refresh` explicitly with a valid `SEC_EDGAR_USER_AGENT`, review source definitions and changed conclusions, update the edition ID/date/cutoff in `src/data/research/revision.json`, review the separately maintained direct-source extracts, and regenerate the writing-sample data/PDF together. Run all normal checks and compare the rendered sample with the PDF before merging that dedicated edition change. A macro-only refresh also requires a new edition; it is not an exception to the cutoff rule.

## When to refresh

Refresh (`npm run fixture:refresh`) only when one of these is true:

- **The universe changed** — a symbol was added, removed, or renamed in `src/data/watchlist.ts`. This is mandatory: the drift guard fails CI until the fixture matches. Also update the symbol list copy in `scripts/build-fixture.mjs`.
- **The snapshot is stale enough to distort demos** — the wait-budget path shows coverage dates on `/data`; refresh when the gap between the fixture's last bar and today misrepresents what the platform demos.
- **The `MarketPrice` row shape changed** — the fixture stores only the fields the pipeline consumes (date/open/high/low/close/volume); a shape change requires a rebuild.

Do **not** refresh casually alongside unrelated changes — a fixture diff is large, unreviewable line-by-line, and changes what every snapshot-style invariant runs against. Isolate it in its own commit.

## Review steps for a fixture diff

- **Provenance** — confirm the diff came from `npm run fixture:refresh` (Yahoo, 3y, universe symbols), not manual edits. Hand-edited rows are never acceptable; if a test needs a crafted scenario, build a small dedicated fixture in the test instead.
- **Key set** — keys must equal `DEFAULT_SYMBOLS` exactly (the drift guard enforces this; check locally with `npm test`).
- **Coverage sanity** — spot-check a few symbols: `quality.rows` in a plausible range for 3y of trading days (~700+), `firstDate`/`lastDate` consistent across symbols, no symbol with a drastically shorter history than its peers unless the listing is genuinely young.
- **No synthetic leakage** — every entry must have `isFallback: false` and `quality.source: "yahoo"`. A fallback row in the committed fixture would silently turn "real-data" claims in the UI and README into fiction.
- **Snapshot-test drift** — run `npm test`. The pipeline test asserts shape and ranges, not exact numbers, so a refresh alone should pass. If a refresh breaks tests, the engine's behavior changed with the data — treat that as a finding to explain in the PR, not a test to loosen.
- **Commit message** — state why the refresh was run (universe change / staleness / shape change) and the new coverage window, per the [release checklist](release_checklist.md).
