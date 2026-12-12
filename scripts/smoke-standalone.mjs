/**
 * Exercise the packaged Next server in-process, including dynamic pages.
 * Keep DB writes, mock credentials and offline provider failures in a disposable
 * copy. The two Next-internal helpers below are tied to the pinned Next version.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { JSDOM } from "jsdom";

const root = process.cwd();
const source = path.resolve(".next/standalone");
const dir = mkdtempSync(path.join(tmpdir(), "factorforge-smoke-"));

async function check() {
  cpSync(source, dir, { recursive: true, filter: (file) => {
    const name = path.relative(source, file);
    return name !== ".cache" && !/^\.env($|\.)/.test(name);
  } });
  const requireBundle = createRequire(path.join(dir, "server.js"));
  process.chdir(dir);
  for (const key of Object.keys(process.env)) {
    if (/^(DEEPSEEK_|ALPHA_VANTAGE_|POLYGON_|UPSTASH_|KV_|ALPACA_)/.test(key)) delete process.env[key];
  }
  const config = JSON.parse(readFileSync(".next/required-server-files.json", "utf8")).config;
  process.env.NODE_ENV = "production";
  process.env.LOG_LEVEL = "error";
  process.env.SESSION_PASSWORD = randomBytes(32).toString("hex");
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
  globalThis.fetch = async () => { throw new Error("Offline release test"); };

  const { getRequestHandlers } = requireBundle("next/dist/server/lib/start-server");
  const { createRequestResponseMocks } = requireBundle("next/dist/server/lib/mock-request");
  const { requestHandler } = await getRequestHandlers({ dir, port: 3000, hostname: "localhost", isDev: false, quiet: true });
  async function read(url) {
    const { req, res } = createRequestResponseMocks({
      url, socket: new Socket(), headers: { host: "localhost:3000", accept: "*/*", "user-agent": "FactorForge release check" },
    });
    const timeout = setTimeout(() => { throw new Error(`No response for ${url}`); }, 30000);
    try {
      await requestHandler(req, res);
      await res.hasStreamed;
      const body = Buffer.concat(res.buffers);
      assert.equal(res.statusCode, 200, `${url} returned ${res.statusCode}`);
      assert.ok(body.length, `Empty response for ${url}`);
      return body;
    } finally {
      clearTimeout(timeout);
    }
  }
  const health = JSON.parse(await read("/api/health"));
  assert.equal(health.status, "ok", "Expected SQLite and a configured session in the test package");
  assert.equal(health.checks.database, "up");
  assert.equal(health.features.llm, false);
  const sitemap = new JSDOM(await read("/sitemap.xml"), { contentType: "application/xml" }).window.document;
  const urls = [...sitemap.querySelectorAll("url > loc")].map((loc) => new URL(loc.textContent.trim()));
  const routes = new Set(urls.map((url) => url.pathname));
  assert.equal(routes.size, urls.length, "Duplicate routes");
  for (const route of ["/", "/updates", "/updates/nvidia", "/updates/anthropic", "/events", "/research/freight/evidence", "/quant", "/forecasts", "/theses", "/simulator"]) {
    assert.ok(routes.has(route), `Missing from sitemap: ${route}`);
  }
  const origin = urls[0].origin;
  const symbols = new Set();
  const ids = new Map();
  const links = new Set();
  const evidenceIds = new Set();
  for (const url of urls) {
    const route = url.pathname;
    const doc = JSDOM.fragment((await read(route)).toString());
    assert.ok(doc.querySelector("h1"), `Missing heading on ${route}`);
    for (const [selector, attr] of [['link[rel="canonical"]', "href"], ['meta[property="og:url"]', "content"]]) {
      const value = doc.querySelector(selector)?.getAttribute(attr);
      assert.ok(value && new URL(value).href === url.href, `${route} has the wrong ${selector}`);
    }
    const title = doc.querySelector("title")?.textContent.trim();
    const description = doc.querySelector('meta[name="description"]')?.content;
    assert.ok(title && description, `No title or description for ${route}`);
    for (const field of ["title", "description"]) {
      for (const selector of [`meta[property="og:${field}"]`, `meta[name="twitter:${field}"]`]) {
        assert.equal(doc.querySelector(selector)?.content, field === "title" ? title : description, `${route} ${selector}`);
      }
    }
    ids.set(route, new Set([...doc.querySelectorAll("[id]")].map((node) => node.id)));
    for (const link of doc.querySelectorAll("a[href]")) {
      const target = new URL(link.getAttribute("href"), url);
      if (target.origin !== origin) continue;
      if (target.hash) links.add(target.pathname + target.hash);
      const id = target.searchParams.get("id");
      if (id && target.pathname.endsWith("/evidence")) evidenceIds.add(target.pathname + "?" + new URLSearchParams({ id }));
    }
    if (route === "/") {
      const featured = doc.querySelector('section[aria-labelledby="home-title"]');
      const buttons = featured.querySelectorAll('a[href="/events/ai-datacenter-shock/brief"]');
      assert.ok([...buttons].some((link) => link.textContent.includes("Read research brief")), "Missing featured brief button");
      for (const summary of doc.querySelectorAll("details > summary")) {
        if (summary.textContent.includes("Passed dates")) {
          assert.match(summary.parentElement.textContent, /Scheduled date passed — outcome not checked/);
        }
      }
    }
    if (route === "/" || route === "/events" || route === "/updates") {
      for (const item of ["nvidia", "anthropic"]) {
        assert.ok(doc.querySelector('a[href="/updates/' + item + '"]'), "Missing update link on " + route);
      }
    }
    if (route === "/updates") {
      assert.ok(doc.querySelector("#weekly-closes table"), "Missing close comparison");
      assert.equal(doc.querySelectorAll("#calendar time").length, 4);
    }
    if (route === "/updates/anthropic") {
      assert.ok(doc.querySelector('[aria-label="Anthropic stake sensitivity"]'));
      assert.ok(doc.querySelector('a[href*="anthropicpbc-424b4.htm"]'));
    }
    if (route === "/updates/nvidia") {
      assert.equal(doc.querySelectorAll("#timeline li").length, 4);
      assert.ok(doc.querySelector('a[href*="nvda-20261025.htm"]'));
    }
    if (route === "/strategies") {
      for (const node of doc.querySelectorAll('select[name="symbol"] option')) {
        if (node.value) symbols.add(node.value);
      }
    }
  }
  for (const href of links) {
    const [route, fragment] = href.split("#");
    assert.ok(ids.get(route)?.has(decodeURIComponent(fragment)), `Broken internal anchor: ${href}`);
  }

  const strategies = [...routes].filter((route) => route.startsWith("/strategies/"));
  assert.ok(symbols.size && strategies.length, "Missing ticker selector or strategy pages");
  for (const symbol of symbols) {
    // Repeated parameters must never switch the active ticker or hide non-showcase runs.
    const query = new URLSearchParams([["symbol", "$" + symbol.toLowerCase()], ["symbol", "unknown"], ["q", "zzz"], ["q", ""]]);
    const doc = JSDOM.fragment((await read("/strategies?" + query)).toString());
    const table = doc.querySelector('section[aria-label="Compare strategies by ticker"] table');
    assert.equal(table?.querySelector("caption")?.textContent, symbol + " historical strategy comparison");
    const targets = [...table.querySelectorAll("tbody a")].map((link) => link.getAttribute("href"));
    assert.deepEqual(targets.sort(), strategies.map((route) => route + "?symbol=" + symbol).sort(), "Missing runs for " + symbol);
  }
  const firstSymbol = [...symbols][0];
  for (const route of strategies) {
    const href = route + "?symbol=" + firstSymbol;
    const doc = JSDOM.fragment((await read(href)).toString());
    const selected = [...doc.querySelectorAll('a[aria-current="true"]')].map((a) => a.getAttribute("href"));
    assert.ok(selected.includes(href), "Strategy detail lost its ticker for " + href);
  }
  const refs = JSON.parse(await read("/api/search/references"));
  assert.equal(new Set(refs.map((r) => r.href)).size, refs.length, "Duplicate reference links");
  const publicEvidence = new Set();
  for (const { href, title, category } of refs) {
    const url = new URL(href, origin);
    assert.equal(url.origin, origin);
    assert.ok(ids.get(url.pathname)?.has(decodeURIComponent(url.hash.slice(1))), `Missing target for ${href}`);
    if (category !== "Evidence") continue;
    assert.equal(url.searchParams.get("id"), title);
    const request = url.pathname + url.search;
    publicEvidence.add(request);
    const page = (await read(request)).toString();
    assert.ok(page.match(/<article\b[^>]*\baria-label="([^"]+)"/)?.[1] === title, `Incorrect evidence detail for ${request}`);
  }
  assert.ok(publicEvidence.size && refs.length > publicEvidence.size, "Expected both research and event references");
  for (const request of evidenceIds) assert.ok(publicEvidence.has(request), `Unresolved citation: ${request}`);
  const unknown = JSDOM.fragment((await read("/research/freight/evidence?id=EV-MISSING")).toString());
  assert.match(unknown.querySelector("#evidence-record")?.textContent ?? "", /citation is unavailable/);
  assert.ok(!unknown.querySelector("#evidence-record textarea"), "Unknown citation must not open another note");
  const pdf = await read("/research-samples/freight-research-sample.pdf");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(Object.keys(JSON.parse(await read("/research/freight/sample/data"))).length > 1);
  const fonts = readdirSync(".next/static/media").filter((file) => file.endsWith(".woff2"));
  assert.ok(fonts.length > 0);
  for (const file of fonts) assert.equal((await read("/_next/static/media/" + file)).subarray(0, 4).toString(), "wOF2");

  console.log(`Passed ${routes.size} public routes with metadata, ${symbols.size * strategies.length} ticker/strategy links, ${links.size} anchor targets, ${refs.length} references including ${publicEvidence.size} project records, SQLite, sample PDF/JSON and ${fonts.length} fonts.`);
}

let status = 0;
try {
  await check();
} catch (error) {
  console.error(error);
  status = 1;
} finally {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
}
// Next owns long-lived timers even though this test never binds a socket.
process.exit(status);
