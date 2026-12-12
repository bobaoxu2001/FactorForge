import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const bundle = path.resolve(process.argv[2] ?? ".next/standalone");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const app = path.join(bundle, ".next/server/app");
const isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true;
assert.ok(!readdirSync(bundle).some((name) => /^\.env(?:\.|$)/.test(name)), "Standalone includes an environment file");
const cache = path.join(bundle, ".cache");
if (statSync(cache, { throwIfNoEntry: false })?.isDirectory()) {
  assert.ok(!readdirSync(cache).some((name) => name.startsWith("factorforge.db")), "Standalone includes a local SQLite database or journal");
}

// Check client-only chunks too: they need not have a script tag in a prerendered page.
let files = 0;
for (const dir of [".next/static", "public"]) {
  for (const name of readdirSync(dir, { recursive: true })) {
    const source = path.join(dir, name);
    if (!isFile(source)) continue;
    const packed = path.join(bundle, source);
    assert.ok(isFile(packed), `Missing from standalone: ${source}`);
    assert.ok(readFileSync(source).equals(readFileSync(packed)), `Stale standalone file: ${source}`);
    files++;
  }
}

const sample = readJson("src/data/research/sample-export.json");
const pdf = readFileSync(path.join(bundle, "public", sample.path));
assert.equal(createHash("sha256").update(pdf).digest("hex"), sample.pdfSha256, "Published sample PDF fingerprint");
assert.ok(isFile(path.join(bundle, "server.js")), "Missing standalone server.js");

const xml = readFileSync(path.join(app, "sitemap.xml.body"), "utf8");
assert.equal(xml, readFileSync(".next/server/app/sitemap.xml.body", "utf8"), "Standalone sitemap differs from this build");
const sitemap = new JSDOM(xml, { contentType: "application/xml" }).window.document;
const urls = [...sitemap.querySelectorAll("url > loc")].map((loc) => new URL(loc.textContent.trim()));
const homepage = urls.find((url) => url.pathname === "/");
assert.ok(homepage, "Missing homepage in the built sitemap");
const origin = process.env.SITE_URL?.trim() ? new URL(process.env.SITE_URL.trim()).origin : homepage.origin;
const manifest = readJson(".next/prerender-manifest.json");
let pages = 0;
for (const url of urls) {
  assert.equal(url.origin, origin, `Sitemap origin for ${url.pathname}`);
  const entry = manifest.routes[url.pathname];
  if (!entry || (entry.initialStatus >= 300 && entry.initialStatus < 400)) continue;
  const route = url.pathname;
  const file = path.join(app, `${route === "/" ? "index" : decodeURIComponent(route.slice(1))}.html`);
  assert.ok(isFile(file), `Missing prerendered page from standalone: ${route}`);
  const doc = JSDOM.fragment(readFileSync(file, "utf8"));
  for (const [selector, attr] of [['link[rel="canonical"]', "href"], ['meta[property="og:url"]', "content"]]) {
    const value = doc.querySelector(selector)?.getAttribute(attr);
    assert.ok(value === url.href || (route === "/" && value === origin), `${route}: ${selector} should point to ${url.href}, got ${value}`);
  }
  const title = doc.querySelector("title")?.textContent.trim();
  const description = doc.querySelector('meta[name="description"]')?.getAttribute("content");
  assert.ok(title && description, `${route}: missing page title or description`);
  for (const [selector, expected] of [
    ['meta[property="og:title"]', title], ['meta[name="twitter:title"]', title],
    ['meta[property="og:description"]', description], ['meta[name="twitter:description"]', description],
  ]) {
    assert.equal(doc.querySelector(selector)?.getAttribute("content"), expected, `${route}: ${selector} must match its page`);
  }
  for (const element of doc.querySelectorAll('script[src],link[href],img[src],a[download][href],meta[property="og:image"],meta[name="twitter:image"]')) {
    const target = new URL(element.getAttribute("src") ?? element.getAttribute("href") ?? element.getAttribute("content"), url);
    if (target.origin !== origin) continue;
    const pathname = decodeURIComponent(target.pathname);
    if (pathname.startsWith("/_next/static/")) {
      assert.ok(isFile(path.join(bundle, ".next", pathname.slice("/_next/".length))), `${route}: missing ${pathname}`);
    } else if (element.hasAttribute("download")) {
      assert.ok(isFile(path.join(bundle, "public", pathname)), `${route}: missing download ${pathname}`);
    } else if (element.matches('meta,link[rel~="icon"],link[rel="apple-touch-icon"]')) {
      // File-based Next metadata (favicon, sharing image) is served from a prerendered response body.
      assert.ok(isFile(path.join(app, `${pathname}.body`)) || isFile(path.join(bundle, "public", pathname)), `${route}: missing image ${pathname}`);
    }
  }
  pages++;
}
assert.ok(pages > 0, "No public prerendered pages checked");
console.log(`Standalone verified: ${pages} prerendered public pages, ${files} static and public files, sample PDF fingerprint matches.`);
