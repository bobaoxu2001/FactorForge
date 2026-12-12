#!/usr/bin/env node
/**
 * Build the market snapshot used by the event-intelligence engine.
 *
 * Writes three files under src/__fixtures__/events/:
 *   prices.json        daily close, adjusted close and volume (3 years)
 *   fundamentals.json  vendor valuation/balance-sheet fields for equities
 *   manifest.json      run log: when, which symbols succeeded, failed or were
 *                      carried over from the previous run, and why
 *
 * Sources: Yahoo Finance chart API (prices) and quoteSummary (fundamentals),
 * both keyless. The instrument list is src/data/events/instruments.json, the
 * same file the app reads, so the two cannot drift.
 *
 * Failure handling: a symbol that fails keeps its previous rows, is marked
 * "carried-over" in the manifest, and the app labels it stale. The run exits
 * non-zero before replacing any file if a benchmark (including equal-weight
 * RSP) cannot be priced, because the event comparisons depend on them.
 *
 * Incomplete bars are dropped: crypto rows dated today (UTC) and equity rows
 * dated today in the exchange time zone before that session has closed.
 *
 * Run:
 *   npm run events:refresh
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Honour the shell proxy the way curl does (see build-fundamentals-fixture.mjs).
const proxyUrl = process.env.https_proxy ?? process.env.HTTPS_PROXY ?? null;
const dispatcher = proxyUrl ? new (await import("undici")).ProxyAgent(proxyUrl) : undefined;

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "src", "__fixtures__", "events");
const CONFIG = path.join(ROOT, "src", "data", "events", "instruments.json");
const RANGE = "3y";
const UA = { "user-agent": "Mozilla/5.0 (factorforge event snapshot)" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (value) => Number(value.toFixed(4));

function localDate(epochSeconds, timeZone) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(epochSeconds * 1000));
}

async function fetchChart({ symbol, kind }, now, tail = false) {
  // A cached 3y response can lag the daily history at the UTC rollover.
  const utcMidnight = Date.parse(now.toISOString().slice(0, 10)) / 1000;
  const window = tail
    ? `period1=${utcMidnight - 5 * 86400}&period2=${utcMidnight}`
    : `range=${RANGE}`;
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?${window}&interval=1d&events=div%2Csplits&includeAdjustedClose=true`;
  const response = await fetch(url, { headers: UA, dispatcher });
  if (!response.ok) throw new Error(`chart HTTP ${response.status}`);
  const payload = await response.json();
  const result = payload?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  const adj = result?.indicators?.adjclose?.[0]?.adjclose ?? [];
  const ts = result?.timestamp ?? [];
  if (!result || !quote || ts.length === 0) throw new Error("empty chart");
  if (result.meta?.symbol && result.meta.symbol !== symbol) throw new Error("wrong chart symbol");
  const isCrypto = kind === "crypto" || result.meta?.instrumentType === "CRYPTOCURRENCY";
  if (!adj.length && !isCrypto && kind !== "index") throw new Error("missing adjusted closes");
  const timeZone = isCrypto ? "UTC" : (result.meta?.exchangeTimezoneName ?? "America/New_York");
  const sessionEnd = result.meta?.currentTradingPeriod?.regular?.end;
  const today = localDate(Math.floor(now.getTime() / 1000), timeZone);
  const sessionComplete = !isCrypto && Number.isFinite(sessionEnd) &&
    now.getTime() / 1000 >= sessionEnd && localDate(sessionEnd, timeZone) === today;

  const rows = [];
  let missing = 0;
  ts.forEach((t, i) => {
    if (!Number.isFinite(t) || t > now.getTime() / 1000) throw new Error("invalid or future chart timestamp");
    const date = localDate(t, timeZone);
    if (date === today && !sessionComplete) return;
    const close = quote.close?.[i];
    const adjclose = adj.length ? adj[i] : close;
    const volume = quote.volume?.[i] ?? 0;
    if (!Number.isFinite(close) || !Number.isFinite(adjclose) || round(close) <= 0 || round(adjclose) <= 0) {
      missing += 1;
      return;
    }
    if (!Number.isFinite(volume) || volume < 0) throw new Error("invalid chart volume");
    if (rows.length && date <= rows.at(-1)[0]) throw new Error("duplicate or unordered chart dates");
    rows.push([date, round(close), round(adjclose), volume]);
  });
  if (!rows.length) throw new Error("no usable completed bars");
  const ageDays = () => (Date.parse(today) - Date.parse(rows.at(-1)[0])) / 86_400_000;
  if (!tail && isCrypto && ageDays() === 2) {
    // Append only an observed, completed, adjacent session. An inconsistent
    // overlapping close is a vendor conflict and must block publication.
    const recent = await fetchChart({ symbol, kind }, now, true);
    const previous = rows.at(-1);
    const overlap = recent.rows.findIndex(([day]) => day === previous[0]);
    if (overlap < 0 || recent.rows[overlap][1] !== previous[1] || recent.rows[overlap][2] !== previous[2]) {
      throw new Error("crypto histories disagree at the overlap");
    }
    const next = recent.rows[overlap + 1];
    if (next && Date.parse(next[0]) - Date.parse(previous[0]) === 86_400_000) rows.push(next);
  }
  const age = ageDays();
  // Before 06:00 UTC a just-ended crypto session can still be unpublished.
  // Keep the real cutoff and flag the run as partial if both requests agree.
  const delayed = isCrypto && age === 2 && now.getUTCHours() < 6;
  if (!delayed && age > (isCrypto ? 1 : 5)) throw new Error(`stale last completed bar ${rows.at(-1)[0]}`);
  return {
    symbol,
    provider: "Yahoo Finance chart API",
    url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/history`,
    timeZone,
    instrumentType: result.meta?.instrumentType ?? null,
    currency: result.meta?.currency ?? null,
    columns: ["date", "close", "adjclose", "volume"],
    missingCloses: missing,
    ...(delayed ? { publicationDelayed: true } : {}),
    rows,
  };
}

async function getCrumb() {
  const cookieResponse = await fetch("https://fc.yahoo.com", { headers: UA, redirect: "manual", dispatcher });
  const cookie = (cookieResponse.headers.getSetCookie?.()[0] ?? cookieResponse.headers.get("set-cookie"))?.split(";")[0];
  if (!cookie) throw new Error("Yahoo did not set a session cookie");
  const crumbResponse = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { ...UA, cookie }, dispatcher });
  const crumb = (await crumbResponse.text()).trim();
  if (!crumb || crumb.includes("{")) throw new Error("Yahoo crumb handshake failed");
  return { cookie, crumb };
}

const raw = (field) => (typeof field?.raw === "number" && Number.isFinite(field.raw) ? field.raw : null);

async function fetchFundamentals(symbol, { cookie, crumb }, asOf) {
  const url =
    `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}` +
    `?modules=summaryDetail,defaultKeyStatistics,financialData&crumb=${encodeURIComponent(crumb)}`;
  const response = await fetch(url, { headers: { ...UA, cookie }, dispatcher });
  if (!response.ok) throw new Error(`quoteSummary HTTP ${response.status}`);
  const result = (await response.json())?.quoteSummary?.result?.[0];
  if (!result) throw new Error("quoteSummary empty");
  const summary = result.summaryDetail ?? {};
  const stats = result.defaultKeyStatistics ?? {};
  const fin = result.financialData ?? {};
  return {
    symbol,
    asOf,
    trailingPE: raw(summary.trailingPE),
    forwardPE: raw(summary.forwardPE) ?? raw(stats.forwardPE),
    evToRevenue: raw(stats.enterpriseToRevenue),
    evToEbitda: raw(stats.enterpriseToEbitda),
    revenueGrowthYoY: raw(fin.revenueGrowth),
    operatingMargin: raw(fin.operatingMargins),
    totalDebt: raw(fin.totalDebt),
    totalCash: raw(fin.totalCash),
    marketCap: raw(summary.marketCap),
  };
}

async function readPrevious(file) {
  try {
    return JSON.parse(await readFile(path.join(OUT_DIR, file), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function main() {
  const now = new Date();
  const builtAt = now.toISOString();
  const { instruments } = JSON.parse(await readFile(CONFIG, "utf8"));
  const prior = await readPrevious("prices.json");
  if (prior?.retrievedAt && Date.parse(prior.retrievedAt) > now.getTime()) throw new Error("retrieval clock moved backwards");
  const previousPrices = prior?.prices ?? {};
  const previousFundamentals = (await readPrevious("fundamentals.json"))?.fundamentals ?? {};
  await mkdir(OUT_DIR, { recursive: true });

  if (!instruments.length || new Set(instruments.map((row) => row.symbol)).size !== instruments.length) {
    throw new Error("empty or duplicate event instrument list");
  }
  const prices = {};
  const runLog = [];
  for (const instrument of instruments) {
    const { symbol } = instrument;
    try {
      const series = await fetchChart(instrument, now);
      const previousLast = previousPrices[symbol]?.rows.at(-1)?.[0];
      if (previousLast && series.rows.at(-1)[0] < previousLast) {
        throw new Error(`latest completed bar precedes the previous snapshot (${previousLast})`);
      }
      prices[symbol] = { ...series, retrievedAt: builtAt };
      runLog.push({ symbol, step: "prices", status: "ok", rows: series.rows.length, first: series.rows[0]?.[0] ?? null, last: series.rows.at(-1)?.[0] ?? null, missingCloses: series.missingCloses, ...(series.publicationDelayed ? { publicationDelayed: true } : {}) });
      console.log(`  ${symbol.padEnd(8)} ${series.rows.length} rows → ${series.rows.at(-1)?.[0]}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (previousPrices[symbol]) {
        prices[symbol] = previousPrices[symbol];
        runLog.push({ symbol, step: "prices", status: "carried-over", error: message, last: previousPrices[symbol].rows.at(-1)?.[0] ?? null });
      } else {
        runLog.push({ symbol, step: "prices", status: "failed", error: message });
      }
      console.warn(`  ${symbol.padEnd(8)} FAILED: ${message}`);
    }
    await sleep(200);
  }

  // Root instruments are benchmarks themselves. Include referenced benchmarks
  // too, so a missing instrument definition cannot silently disable a check.
  const required = new Set(instruments.map(({ symbol, benchmark }) => benchmark ?? symbol));
  const missingRequired = [...required].filter((s) => !runLog.some((r) => r.symbol === s && r.status === "ok"));
  if (missingRequired.length) {
    throw new Error(`[events] benchmark(s) unavailable: ${missingRequired.join(", ")}. Previous snapshot preserved.`);
  }

  const fundamentals = {};
  const equities = instruments.filter((i) => i.kind === "equity").map((i) => i.symbol);
  try {
    const session = await getCrumb();
    for (const symbol of equities) {
      try {
        const fields = await fetchFundamentals(symbol, session, builtAt.slice(0, 10));
        if (!Object.values(fields).some(Number.isFinite)) throw new Error("quoteSummary contains no numeric fields");
        if (fields.asOf < previousFundamentals[symbol]?.asOf) throw new Error("fundamentals date moved backwards");
        fundamentals[symbol] = fields;
        runLog.push({ symbol, step: "fundamentals", status: "ok" });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (previousFundamentals[symbol]) fundamentals[symbol] = previousFundamentals[symbol];
        runLog.push({ symbol, step: "fundamentals", status: previousFundamentals[symbol] ? "carried-over" : "failed", error: message });
      }
      await sleep(200);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    for (const symbol of equities) {
      if (previousFundamentals[symbol]) fundamentals[symbol] = previousFundamentals[symbol];
      runLog.push({ symbol, step: "fundamentals", status: previousFundamentals[symbol] ? "carried-over" : "failed", error: `handshake: ${message}` });
    }
  }

  const manifest = {
    builtAt,
    builder: "scripts/build-event-snapshot.mjs",
    range: RANGE,
    providers: {
      prices: "Yahoo Finance chart API (keyless; close is split-adjusted, adjclose is split- and dividend-adjusted)",
      fundamentals: "Yahoo Finance quoteSummary (vendor-computed fields; not audited figures)",
    },
    counts: {
      instruments: instruments.length,
      pricesOk: runLog.filter((r) => r.step === "prices" && r.status === "ok").length,
      pricesCarriedOver: runLog.filter((r) => r.step === "prices" && r.status === "carried-over").length,
      pricesFailed: runLog.filter((r) => r.step === "prices" && r.status === "failed").length,
      fundamentalsOk: runLog.filter((r) => r.step === "fundamentals" && r.status === "ok").length,
    },
    status: runLog.some((r) => r.status !== "ok" || r.publicationDelayed) ? "partial" : "ok",
    missingRequired,
    runLog,
  };

  await writeFile(path.join(OUT_DIR, "prices.json"), JSON.stringify({ retrievedAt: builtAt, prices }) + "\n");
  await writeFile(path.join(OUT_DIR, "fundamentals.json"), JSON.stringify({ retrievedAt: builtAt, fundamentals }, null, 1) + "\n");
  await writeFile(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  console.log(`[events] ${manifest.status}: ${manifest.counts.pricesOk}/${instruments.length} priced, ${manifest.counts.fundamentalsOk}/${equities.length} fundamentals`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
