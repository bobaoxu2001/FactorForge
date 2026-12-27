// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNIVERSE } from "@/data/watchlist";
import { getUniverseFundamentals } from "./fundamentals";

const count = UNIVERSE.filter(({ kind }) => kind === "stock").length;
const cookie = () => new Response("", { headers: { "set-cookie": "demo=stub; Path=/" } });
const quote = () => Response.json({ quoteSummary: { result: [{ summaryDetail: { trailingPE: { raw: 10 } } }] } });

describe("fundamentals request lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("FUNDAMENTALS_WAIT_MS", "500");
  });
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "__factorforgeFundamentalsCache");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("shares a request and recovers after the rate limit, respecting Retry-After", async () => {
    const fetch = vi.fn(async () => quote())
      .mockResolvedValueOnce(cookie())
      .mockResolvedValueOnce(new Response("Rate limited", { status: 429, headers: { "retry-after": "900" } }))
      .mockResolvedValueOnce(cookie())
      .mockResolvedValueOnce(new Response("demo"));
    vi.stubGlobal("fetch", fetch);
    const [first, same] = await Promise.all([getUniverseFundamentals(), getUniverseFundamentals()]);
    expect(same).toBe(first);
    expect(first.AAPL.source).toBe("snapshot");
    await vi.advanceTimersByTimeAsync(899_999);
    expect(await getUniverseFundamentals()).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    const live = await getUniverseFundamentals();
    expect(live.AAPL).toMatchObject({ source: "yahoo", trailingPE: 10 });
    expect(fetch).toHaveBeenCalledTimes(4 + count);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(await getUniverseFundamentals()).toBe(live);
    vi.stubEnv("FACTORFORGE_SNAPSHOT_ONLY", "1");
    expect((await getUniverseFundamentals()).AAPL.source).toBe("snapshot");
  });

  it("aborts a hanging handshake at the deadline and never requests a late crumb", async () => {
    let resolve!: (response: Response) => void;
    const hanging = new Promise<Response>((done) => { resolve = done; });
    const fetch = vi.fn((_url: string, _options: RequestInit) => hanging);
    vi.stubGlobal("fetch", fetch);
    const response = getUniverseFundamentals();
    await vi.advanceTimersByTimeAsync(500);
    expect((await response).AAPL.source).toBe("snapshot");
    const signal = fetch.mock.calls[0][1].signal;
    expect(signal?.aborted).toBe(true);
    resolve(cookie());
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels all remaining symbol workers on a terminal failure", async () => {
    const pending = new Promise<Response>(() => {});
    const fetch = vi.fn((_url: string, _options: RequestInit) => pending)
      .mockResolvedValueOnce(cookie()).mockResolvedValueOnce(new Response("demo"))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    expect((await getUniverseFundamentals()).AAPL.source).toBe("snapshot");
    const started = fetch.mock.calls.slice(2);
    expect(started.length).toBeGreaterThan(1);
    expect(started.every(([, args]) => args.signal?.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
