// Run after npm run build. Test the packaged server, never a developer's running app.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const host = "127.0.0.1";
const dir = mkdtempSync(path.join(tmpdir(), "factorforge-browser-"));
const ai = "/events/ai-datacenter-shock";
let server, browser;

async function startServer() {
  cpSync(".next/standalone", dir, {
    recursive: true,
    filter: (file) => !/^(?:\.env(?:\.|$)|\.cache$)|\.(?:sqlite3?|db)(?:-|$)/.test(path.basename(file)),
  });
  const probe = createServer().listen(0, host);
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");

  // Force the same provider fallback as the offline standalone smoke test.
  // No inherited credentials, developer cache, or persistent SQLite database.
  server = spawn(process.execPath, ["-e", `
    globalThis.fetch = async () => { throw new Error("Offline browser smoke test"); };
    require("./server.js");
  `], {
    cwd: dir, stdio: ["ignore", "inherit", "inherit"],
    env: {
      PATH: process.env.PATH, HOME: dir, TMPDIR: dir, HOSTNAME: host, PORT: String(port),
      NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", LOG_LEVEL: "error",
      SESSION_PASSWORD: randomBytes(32).toString("hex"),
    },
  });
  await once(server, "spawn");
  const base = "http://" + host + ":" + port;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    assert.ok(server.exitCode === null && !server.signalCode, "Standalone server stopped during startup");
    const res = await fetch(base + "/api/health", { signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (res) {
      const { status, features } = await res.json();
      assert.equal(status, "ok", "Temporary session and SQLite must be healthy");
      assert.equal(features.llm, false);
      return base;
    }
    await delay(150);
  }
  throw new Error("Standalone server failed to become ready within 30 seconds");
}

async function checkViewport(base, viewport) {
  const mobile = viewport.width < 768;
  const context = await browser.newContext({
    baseURL: base, viewport, isMobile: mobile, hasTouch: mobile,
    locale: "en-US", timezoneId: "UTC", serviceWorkers: "block",
  });
  // Third-party scripts and remote assets must never be required in CI.
  await context.route("**/*", (route) => new URL(route.request().url()).origin === base
    ? route.continue() : route.fulfill({ status: 204 }));
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const failures = [];
  page.on("pageerror", (error) => failures.push(page.url() + " " + error.stack));
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(page.url() + " " + message.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().startsWith(base + "/")) failures.push(res.status() + " " + res.url());
  });

  async function checkLayout() {
    const { width, documentWidth } = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { width: innerWidth, documentWidth: document.documentElement.scrollWidth };
    });
    assert.equal(width, viewport.width, "Unexpected viewport width");
    assert.ok(documentWidth <= width, "Horizontal overflow: " + documentWidth + "px exceeds " + width + "px");
    assert.deepEqual(failures, [], "Browser errors: " + failures.join("\n"));
  }

  async function visit(href, link) {
    if (link) {
      await link.click();
    } else {
      const res = await page.goto(href);
      if (res) assert.equal(res.status(), 200, href);
    }
    await page.waitForURL(base + href);
    // The one-page brief hides the shared project heading and shows its own.
    // Only a heading exposed to the reader should satisfy this assertion.
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    // Navigation supplies the local date in its first client effect. On small
    // screens this element stays hidden, so check attachment, not visibility.
    await page.locator("header.app-navigation .num").filter({ hasText: /\d{4}/ }).waitFor({ state: "attached" });
    const hash = new URL(href, base).hash;
    if (hash) await page.locator(hash).waitFor();
    await checkLayout();
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  try {
    await visit("/");
    await visit("/updates/nvidia", page.locator("main a[href='/updates/nvidia']:visible").first());
    await page.getByRole("table", { name: /NVDA and QQQ close-to-close/ }).waitFor();

    await visit("/updates", page.locator("main header a[href='/updates']").first());
    await visit("/updates/anthropic", page.locator("main a[href='/updates/anthropic']").first());
    const exposure = page.getByRole("region", { name: "Anthropic stake sensitivity" });
    await button("ANT down $10").click();
    await button("Pro forma stakes").click();
    await exposure.getByRole("status").filter({ hasText: "−$37.11B" }).waitFor();
    await checkLayout();
    await button("Placement only").click();
    await exposure.getByRole("status").filter({ hasText: "−$3.13B" }).waitFor();
    assert.equal(await exposure.getByRole("rowheader").count(), 7);
    await checkLayout();

    await visit("/updates#weekly-closes", page.locator("main header a[href='/updates#weekly-closes']").first());
    const weekly = page.locator("#weekly-closes");
    await weekly.getByRole("searchbox").fill("Anthropic");
    await weekly.getByRole("status").filter({ hasText: "Showing 1 of 1" }).waitFor();
    await button("ANT daily closes").click();
    await weekly.locator("dd").last().waitFor();
    assert.equal(await weekly.locator("dd").count(), 6);
    await checkLayout();
    await button("Reset view").click();
    await button("Sort by five-session change").click();
    await weekly.locator('th[aria-sort="descending"]').waitFor();
    await checkLayout();

    const menu = page.getByRole("dialog", { name: "Site navigation" });
    if (mobile) {
      await button("Open navigation").click();
      await menu.waitFor();
      await checkLayout();
    }
    const nav = mobile ? menu : page.locator("aside.app-navigation");
    await visit("/theses", nav.locator('a[href="/theses"]'));
    await menu.waitFor({ state: "hidden" });
    await page.locator("#T-AI-1").waitFor();

    await button("Search FactorForge").click();
    const search = page.getByRole("dialog", { name: "Search FactorForge" });
    await search.getByRole("textbox").fill("A-C18");
    const evidence = ai + "/evidence#A-C18";
    const result = search.locator('a[href="' + evidence + '"]');
    await result.waitFor();
    await checkLayout();
    await visit(evidence, result);
    await search.waitFor({ state: "hidden" });

    for (const href of [
      ai + "/brief", ai + "/impact#fig-VST-TX-SHARE-9M", ai + "/impact#H-VST-3",
      ai + "/market#W-A-SELL", ai + "/memo", "/events/binance-breach/brief",
      "/forecasts", "/research/freight", "/research/freight/sample", "/quant",
    ]) await visit(href);
    console.log("Browser smoke passed at " + viewport.width + "×" + viewport.height);
  } catch (error) {
    console.error("Browser smoke failed at", viewport, page.url(), ...failures);
    throw error;
  } finally {
    await context.close();
  }
}

async function cleanup() {
  if (server?.pid && server.exitCode === null && !server.signalCode) {
    const stopped = once(server, "exit");
    server.kill("SIGTERM");
    const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
    try {
      await stopped;
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    await browser?.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await cleanup();
    process.exit(1);
  });
}

try {
  const base = await startServer();
  browser = await chromium.launch({
    env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir },
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" }),
  });
  await checkViewport(base, { width: 1440, height: 900 });
  await checkViewport(base, { width: 375, height: 812 });
} finally {
  await cleanup();
}
