import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/search/references/route";
import CasePage from "@/app/events/[slug]/page";
import EvidencePage from "@/app/events/[slug]/evidence/page";
import ImpactPage from "@/app/events/[slug]/impact/page";
import MarketPage from "@/app/events/[slug]/market/page";
import FreightEvidence from "@/app/research/[projectId]/evidence/page";
import { getResearchProject, listProjectIds } from "@/lib/intel/project";
import sitemap from "@/app/sitemap";
import ThesesPage from "@/app/theses/page";
import { RESEARCH_CASES } from "@/data/events";
import { searchItems, type SearchItem } from "./index";

const references: SearchItem[] = await GET().json();
const ai = "/events/ai-datacenter-shock";
const binance = "/events/binance-breach";

describe("research reference search", () => {
  it.each([
    ["[A-C18]", `${ai}/evidence#A-C18`],
    ["#b-c02", `${binance}/evidence#B-C02`],
    ["B-S1", `${binance}/evidence#B-S1`],
    ["FIG:VST-TX-SHARE-9M", `${ai}/impact#fig-VST-TX-SHARE-9M`],
    ["#fig-VST-TX-SHARE-9M", `${ai}/impact#fig-VST-TX-SHARE-9M`],
    ["H-VST-3", `${ai}/impact#H-VST-3`],
    ["[MKT:W-A-SELL:QCOM]", `${ai}/market#W-A-SELL`],
    ["T-AI-1", "/theses#T-AI-1"],
    ["EV-BINANCE-2026-10-29", `${binance}#EV-BINANCE-2026-10-29`],
    ["[EV-KPI-cass-linehaul]", "/research/freight/evidence?id=EV-KPI-cass-linehaul#evidence-record"],
    ["EV-KPI-TRUCK-TONNAGE-3M", "/research/freight/evidence?id=EV-KPI-truck-tonnage-3M#evidence-record"],
    ["AI updates", ai],
    ["AI case memo", ai + "/memo"],
    ["Binance market reaction", binance + "/market"],
    ["Binance scenarios", binance + "/scenarios"],
    ["NVDA", "/strategies?symbol=NVDA"],
    ["Binance evidence", `${binance}/evidence`],
    ["freight one-page brief", "/research/freight/sample"],
  ])("ranks %s first", (query, href) => {
    expect(searchItems(query, 8, references)[0]?.href).toBe(href);
  });

  it("projects public search fields and resolves every published ID", () => {
    expect(new Set(references.map((entry) => entry.href)).size).toBe(references.length);
    for (const entry of references) {
      expect(Object.keys(entry).sort()).toEqual(["category", "description", "href", "keywords", "title"]);
      expect(searchItems(entry.title, 1, references)[0]?.href, entry.title).toBe(entry.href);
    }
  });

  it("only indexes published project evidence and opens the requested record", async () => {
    const items = references.filter((item) => item.category === "Evidence");
    const ids: string[] = [];
    for (const projectId of listProjectIds()) {
      const published = getResearchProject(projectId)!.evidence.filter((e) => e.origin === "public-secondary");
      for (const e of published) {
        ids.push(e.id);
        expect(items.find((entry) => entry.title === e.id)?.href).toBe(`/research/${projectId}/evidence?id=${encodeURIComponent(e.id)}#evidence-record`);
      }
      const id = published.at(-1)!.id;
      const page = await FreightEvidence({ params: Promise.resolve({ projectId }), searchParams: Promise.resolve({ id }) });
      const doc = new DOMParser().parseFromString(renderToStaticMarkup(page), "text/html");
      expect(doc.querySelector("#evidence-record article")?.getAttribute("aria-label")).toBe(id);
    }
    expect(items.map((entry) => entry.title)).toEqual(ids);
    expect(items.length).toBeGreaterThan(0);
  });

  it("links to actual elements in the rendered pages and keeps sitemap entries at page level", async () => {
    const parser = new DOMParser();
    const parse = (page: React.ReactNode) => parser.parseFromString(renderToStaticMarkup(page), "text/html");
    const pages = new Map([["/theses", parse(ThesesPage())]]);
    for (const { slug } of RESEARCH_CASES) {
      const params = Promise.resolve({ slug });
      const base = `/events/${slug}`;
      for (const [path, render] of [["", CasePage], ["/evidence", EvidencePage], ["/impact", ImpactPage], ["/market", MarketPage]] as const) {
        pages.set(base + path, parse(await render({ params })));
      }
    }
    const urls = sitemap().map((entry) => new URL(entry.url));
    expect(urls.every((url) => !url.hash)).toBe(true);
    const indexedPaths = new Set(urls.map((url) => url.pathname));
    for (const { href } of references) {
      const { pathname: path, hash } = new URL(href, "https://test.invalid");
      const id = hash.slice(1);
      expect(indexedPaths.has(path), href).toBe(true);
      if (path.startsWith("/events/") || path === "/theses") expect(pages.get(path)?.getElementById(id), href).toBeTruthy();
    }
  });
});
