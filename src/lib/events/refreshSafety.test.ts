// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendRecord } from "./ledger";

const script = path.join(process.cwd(), "scripts/check-refresh-history.mjs");
const branch = "chore/scheduled-fixture-refresh";
const forecastPath = "src/data/events/forecast-ledger.json";
const thesisPath = "src/data/events/thesis-ledger.json";
const temporaryRoots: string[] = [];
type Record = { id: string; value: number; prevHash: string; hash: string };

afterEach(() => { for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "factorforge-refresh-safety-"));
  temporaryRoots.push(root);
  const remote = path.join(root, "remote.git");
  const checkout = path.join(root, "checkout");
  mkdirSync(checkout);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: checkout, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "--bare", remote);
  git("init", "-b", "main");
  git("config", "user.name", "Refresh safety test");
  git("config", "user.email", "refresh-test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("remote", "add", "origin", remote);
  const write = (file: string, records: Record[]) => {
    const output = path.join(checkout, file);
    mkdirSync(path.dirname(output), { recursive: true });
    writeFileSync(output, `${JSON.stringify(records)}\n`);
  };
  const forecast = [appendRecord([], { id: "F-1", value: 1 })];
  const thesis = [appendRecord([], { id: "T-1", value: 1 })];
  write(forecastPath, forecast);
  write(thesisPath, thesis);
  git("add", ".");
  git("commit", "-m", "Base ledgers");
  git("push", "origin", "main");
  const pending = (change: () => void) => {
    git("checkout", "-b", branch);
    change();
    git("add", ".");
    git("commit", "--allow-empty", "-m", "Pending refresh");
    git("push", "origin", branch);
    const sha = git("rev-parse", "HEAD");
    git("checkout", "main");
    return sha;
  };
  const output = path.join(root, "github-output");
  const check = () => spawnSync(process.execPath, [script], { cwd: checkout, env: { ...process.env, GITHUB_OUTPUT: output }, encoding: "utf8" });
  return { git, write, pending, output, check, checkout, forecast, thesis };
}

describe("scheduled refresh history protection", () => {
  it("allows a first refresh with an explicit absent-branch lease", () => {
    const f = fixture();
    expect(f.check().status).toBe(0);
    expect(readFileSync(f.output, "utf8")).toBe("expected_remote_sha=\n");
  });

  it("allows replacing a fixture-only PR and captures its exact remote commit", () => {
    const f = fixture();
    const sha = f.pending(() => writeFileSync(path.join(f.checkout, "pending-fixture.txt"), "new snapshot"));
    expect(f.check().status).toBe(0);
    expect(readFileSync(f.output, "utf8")).toBe(`expected_remote_sha=${sha}\n`);
    expect(f.git("status", "--porcelain")).toBe("");
  });

  it.each([forecastPath, thesisPath])("blocks unmerged records in %s without changing either branch", (file) => {
    const f = fixture();
    const records = file === forecastPath ? f.forecast : f.thesis;
    const sha = f.pending(() => f.write(file, [...records, appendRecord(records, { id: "NEW", value: 2 })]));
    const head = f.git("rev-parse", "HEAD");
    const result = f.check();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`unmerged or conflicting records in ${file}`);
    expect(result.stderr).toContain("Merge or reconcile the existing refresh PR first");
    expect(f.git("rev-parse", "HEAD")).toBe(head);
    expect(f.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toContain(sha);
    expect(f.git("status", "--porcelain")).toBe("");
  });

  it("blocks a conflicting chain even when its length matches main", () => {
    const f = fixture();
    f.pending(() => f.write(forecastPath, [appendRecord([], { id: "F-1", value: 999 })]));
    expect(f.check().status).toBe(1);
    expect(f.git("status", "--porcelain")).toBe("");
  });

  it("allows an older remote prefix when its records are already preserved in main", () => {
    const f = fixture();
    f.pending(() => {});
    f.write(forecastPath, [...f.forecast, appendRecord(f.forecast, { id: "F-2", value: 2 })]);
    f.git("add", ".");
    f.git("commit", "-m", "Later main ledger");
    expect(f.check().status).toBe(0);
  });

  it("rejects a publication lease after another process advances the remote branch", () => {
    const f = fixture();
    const before = f.pending(() => {});
    expect(f.check().status).toBe(0);
    f.git("checkout", branch);
    f.git("commit", "--allow-empty", "-m", "Concurrent remote update");
    f.git("push", "origin", branch);
    const concurrent = f.git("rev-parse", "HEAD");
    f.git("checkout", "main");
    f.git("commit", "--allow-empty", "-m", "Prepared next refresh");
    expect(() => f.git("push", `--force-with-lease=refs/heads/${branch}:${before}`, "origin", `HEAD:refs/heads/${branch}`)).toThrow();
    expect(f.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toContain(concurrent);
  });
});

describe("refresh candidate before CI", () => {
  const stage = (f: ReturnType<typeof fixture>) => spawnSync(process.execPath, [script, "--stage"], {
    cwd: f.checkout, env: { ...process.env, GITHUB_OUTPUT: f.output }, encoding: "utf8",
  });

  it("reports a no-op when the checkout has no changes", () => {
    const f = fixture();
    expect(stage(f).status).toBe(0);
    expect(readFileSync(f.output, "utf8")).toContain("changed=false");
  });

  it("stages exactly the new snapshot and appended records, pinning the candidate tree", () => {
    const f = fixture();
    const target = "src/__fixtures__/events/manifest.json";
    f.write(target, []);
    f.write(thesisPath, [...f.thesis, appendRecord(f.thesis, { id: "T-2", value: 2 })]);
    expect(stage(f).status).toBe(0);
    expect(f.git("diff", "--cached", "--name-only").split("\n")).toEqual([target, thesisPath]);
    const tree = f.git("write-tree");
    expect(readFileSync(f.output, "utf8")).toContain(`changed=true\ntree=${tree}`);
    f.git("checkout", "-B", branch);
    f.git("commit", "-m", "Verified refresh");
    expect(f.git("rev-parse", "HEAD^{tree}")).toBe(tree);
  });

  it("rejects a replacement history even if the new chain is internally valid", () => {
    const f = fixture();
    f.write(forecastPath, [appendRecord([], { id: "F-1", value: 2 })]);
    expect(stage(f).status).toBe(1);
    expect(f.git("diff", "--cached", "--name-only")).toBe("");
  });

  it("rejects accidental changes to the fixed research edition", () => {
    const f = fixture();
    f.write("src/__fixtures__/research/extra.json", []);
    expect(stage(f).status).toBe(1);
    expect(f.git("diff", "--cached", "--name-only")).toBe("");
  });
});

function workspace() {
  const root = mkdtempSync(path.join(tmpdir(), "factorforge-publish-"));
  temporaryRoots.push(root);
  const write = (file: string, data: unknown) => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(data));
  };
  const read = (file: string) => JSON.parse(readFileSync(path.join(root, file), "utf8"));
  const run = (name: string, flags: string[] = []) => spawnSync(
    process.execPath, [...flags, path.resolve("scripts", name)], {
      cwd: root, encoding: "utf8", env: { ...process.env, HTTPS_PROXY: "", https_proxy: "" },
    },
  );
  return { write, read, run };
}

describe("event snapshot publication", () => {
  const dir = "src/__fixtures__/events";
  const previous = { retrievedAt: "2025-01-01", rows: [["2024-12-31", 3, 3, 1]] };
  function refresh(badSymbol: string, close: (number | null)[], days = [1, 2], hour = 18, tail?: number[]) {
    const f = workspace();
    const instruments = ["SPY", "QQQ", "^IXIC", "RSP", "BTC-USD", "SMH"].map((symbol) => ({
      symbol, benchmark: symbol === "SMH" ? "SPY" : null, kind: symbol === "BTC-USD" ? "crypto" : "etf",
    }));
    f.write("src/data/events/instruments.json", { instruments });
    f.write(`${dir}/manifest.json`, { status: "old" });
    f.write(`${dir}/prices.json`, { prices: { [badSymbol]: previous } });
    f.write(`${dir}/fundamentals.json`, { fundamentals: { old: true } });
    // Run the actual CLI against an isolated fixture and a fixed clock. No
    // request leaves the process and the real snapshot is never opened.
    const mock = `
      globalThis.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : ["2025-01-03T${String(hour).padStart(2, "0")}:00:00Z"])); }
      };
      globalThis.setTimeout = (fn) => fn();
      globalThis.fetch = async (url) => {
        if (!url.includes('/chart/')) throw Error('offline');
        const symbol = decodeURIComponent(new URL(url).pathname.split('/').at(-1));
        const bad = symbol === ${JSON.stringify(badSymbol)};
        const recent = bad && new URL(url).searchParams.has("period2") && ${JSON.stringify(tail ?? null)};
        const timestamp = (recent ? recent.map((_, i) => i + 1) : bad ? ${JSON.stringify(days)} : [1,2]).map(d => Date.UTC(2025,0,d, symbol === "BTC-USD" ? 0 : 12)/1000);
        const quote = [{ close: recent || (bad ? ${JSON.stringify(close)} : [1,2]) }];
        return Response.json({chart:{result:[{timestamp, indicators:{quote, adjclose:[{adjclose:quote[0].close}]}}]}});
      };
    `;
    const result = f.run("build-event-snapshot.mjs", ["--import", `data:text/javascript,${encodeURIComponent(mock)}`]);
    return { ...f, result };
  }

  it.each([
    ["RSP", [null, null], [1, 2]],
    ["QQQ", [0, -1], [1, 2]],
    ["SPY", [1, 2], [2, 2]],
    ["BTC-USD", [1, 2], [-3, -2]],
    ["BTC-USD", [1], [3]],
    ["SPY", [1], [3]],
  ] as const)("leaves all three files untouched when %s has no valid benchmark history", (symbol, close, days) => {
    const f = refresh(symbol, [...close], [...days]);
    expect(f.result.status).toBe(1);
    expect(f.result.stderr).toContain(symbol);
    expect(f.read(`${dir}/manifest.json`)).toEqual({ status: "old" });
    expect(f.read(`${dir}/prices.json`)).toEqual({ prices: { [symbol]: previous } });
    expect(f.read(`${dir}/fundamentals.json`)).toEqual({ fundamentals: { old: true } });
  });

  it("fills a lagging crypto history from a matching UTC window and drops the still-open day", () => {
    const f = refresh("BTC-USD", [1], [1], 4, [1, 2, 999]);
    expect(f.result.status, f.result.stderr).toBe(0);
    expect(f.read(`${dir}/prices.json`).prices["BTC-USD"].rows).toEqual([["2025-01-01", 1, 1, 0], ["2025-01-02", 2, 2, 0]]);
    expect(f.read(`${dir}/manifest.json`).status).toBe("ok");
  });

  it("marks the published cutoff as delayed when both queries lag before 06:00 UTC", () => {
    const f = refresh("BTC-USD", [1], [1], 4, [1]);
    expect(f.result.status, f.result.stderr).toBe(0);
    expect(f.read(`${dir}/manifest.json`).status).toBe("partial");
    expect(f.read(`${dir}/prices.json`).prices["BTC-USD"]).toMatchObject({ publicationDelayed: true, rows: [["2025-01-01", 1, 1, 0]] });
    const late = refresh("BTC-USD", [1], [1], 6, [1]);
    expect(late.result.status).toBe(1);
  });

  it("cannot splice incompatible vendor histories at rollover", () => {
    const f = refresh("BTC-USD", [1], [1], 4, [3, 2]);
    expect(f.result.status).toBe(1);
    expect(f.result.stderr).toContain("disagree at the overlap");
    expect(f.read(`${dir}/manifest.json`)).toEqual({ status: "old" });
  });

  it("rejects stale crypto bars even when the last date has advanced", () => {
    const f = refresh("BTC-USD", [1], [1]);
    expect(f.result.status).toBe(1);
    expect(f.result.stderr).toContain("stale last completed bar 2025-01-01");
    expect(f.read(`${dir}/prices.json`).prices["BTC-USD"]).toEqual(previous);
  });

  it("preserves the previous retrieval date when a non-benchmark has no usable closes", () => {
    const f = refresh("SMH", [null, null]);
    expect(f.result.status, f.result.stderr).toBe(0);
    expect(f.read(`${dir}/prices.json`).prices.SMH).toEqual(previous);
    const manifest = f.read(`${dir}/manifest.json`);
    expect(manifest.status).toBe("partial");
    expect(manifest.runLog).toContainEqual(expect.objectContaining({ symbol: "SMH", status: "carried-over" }));
  });
});

describe("research snapshot publication", () => {
  const target = "src/__fixtures__/yahoo-snapshot.json";
  function refresh(offset = 0, previousDate = "2024-12-31") {
    const f = workspace();
    const previous = { AAPL: { prices: [{ date: previousDate }] } };
    f.write(target, previous);
    const mock = `
      globalThis.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : ["2025-01-03T18:00:00Z"])); }
      };
      globalThis.fetch = async (url) => {
        const symbol = new URL(url).pathname.split('/').at(-1);
        const last = 3 + (symbol === "AAPL" ? ${offset} : 0);
        const timestamp = Array.from({length:505}, (_,i) => Date.UTC(2025,0,last+i-504,15)/1000);
        const close = timestamp.map(() => 100);
        const quote = [{ open:close, high:close, low:close, close, volume:close }];
        const adjclose = [{ adjclose: timestamp.map(() => 95) }];
        return Response.json({chart:{result:[{meta:{symbol},timestamp,indicators:{quote,adjclose}}]}});
      };
    `;
    const result = f.run("build-fixture.mjs", ["--import", `data:text/javascript,${encodeURIComponent(mock)}`]);
    return { result, saved: f.read(target), previous };
  }

  it("drops the open session for every symbol and uses adjusted prices", () => {
    const f = refresh();
    expect(f.result.status, f.result.stderr).toBe(0);
    expect(f.saved.AAPL.prices.at(-1)).toMatchObject({ date: "2025-01-02", open: 95, close: 95 });
    expect(f.saved.SPY.quality).toMatchObject({ lastDate: "2025-01-02", rows: 504, adjusted: true });
  });

  it.each([
    [-7, "2024-12-01", "stale last bar"],
    [-2, "2024-12-31", "Inconsistent completed sessions"],
    [0, "2025-01-03", "precedes the previous snapshot"],
  ] as const)("preserves the old snapshot on an unsafe refresh (%s, %s)", (offset, previousDate, message) => {
    const f = refresh(offset, previousDate);
    expect(f.result.status).toBe(1);
    expect(f.result.stdout + f.result.stderr).toContain(message);
    expect(f.saved).toEqual(f.previous);
  });

  it("does not label an empty quoteSummary as fresh fundamentals", () => {
    const f = workspace();
    const file = "src/__fixtures__/fundamentals-snapshot.json";
    const previous = { AAPL: { asOf: "2024-12-31", marketCap: 100 } };
    f.write(file, previous);
    const mock = `
      globalThis.fetch = async (url) => {
        if (url.includes("fc.yahoo")) return new Response("", {headers:{"set-cookie":"cookie=sample;"}});
        if (url.includes("getcrumb")) return new Response("test");
        return Response.json({quoteSummary:{result:[{}]}});
      };
    `;
    const result = f.run("build-fundamentals-fixture.mjs", ["--import", `data:text/javascript,${encodeURIComponent(mock)}`]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("quoteSummary contains no numeric fields");
    expect(f.read(file)).toEqual(previous);
  });
});

describe("standalone release", () => {
  it("strips Next's copied environment files without touching the originals", () => {
    const f = workspace();
    f.write(".next/standalone/server.js", "server");
    f.write(".next/static/client.js", "chunk");
    f.write("public/sample.pdf", "pdf");
    for (const file of [".env", ".env.production"]) {
      f.write(file, "local-only");
      f.write(`.next/standalone/${file}`, "local-only");
    }
    expect(f.run("package-standalone.mjs").status).toBe(0);
    for (const file of [".env", ".env.production"]) {
      expect(f.read(file)).toBe("local-only");
      expect(() => f.read(`.next/standalone/${file}`)).toThrow(/ENOENT/);
    }
    expect(f.read(".next/standalone/.next/static/client.js")).toBe("chunk");
    expect(f.read(".next/standalone/public/sample.pdf")).toBe("pdf");
  });

  it("rejects a staged bundle contaminated after packaging", () => {
    const f = workspace();
    f.write(".next/standalone/.env.local", "local-only");
    const result = f.run("check-release.mjs");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("environment file");
    expect(result.stderr).not.toContain("local-only");
  });
});

describe("verified refresh review", () => {
  function review(mode: string) {
    const root = mkdtempSync(path.join(tmpdir(), "factorforge-review-"));
    temporaryRoots.push(root);
    const summary = path.join(root, "summary");
    writeFileSync(summary, "");
    // Mock only in this child shell. Avoid spawning fresh executables for
    // each command, and never fall through to the developer's gh or git.
    const commands = path.join(root, "commands.bash");
    writeFileSync(commands, `
gh() {
  case "$2" in
    list)
      if [ "$MODE" = error ]; then return 2; fi
      if [ "$MODE" = existing ]; then echo 44; fi ;;
    edit) echo "edited $3" ;;
    create)
      case "$MODE" in
        allowed) echo "created" ;;
        blocked) echo "pull request create failed: GraphQL: GitHub Actions is not permitted to create or approve pull requests (createPullRequest)" >&2; return 1 ;;
        *) echo "unrelated error" >&2; return 1 ;;
      esac ;;
    *) return 3 ;;
  esac
}
git() {
  case "$*" in
    "rev-parse HEAD^") echo base-sha ;;
    "rev-parse HEAD") echo verified-sha ;;
    *) return 1 ;;
  esac
}
`);
    const result = spawnSync("/bin/bash", ["scripts/review-refresh.sh", branch, "Refresh", "Checks passed"], {
      encoding: "utf8",
      env: {
        BASH_ENV: commands, PATH: root, MODE: mode, NODE_ENV: "test",
        GITHUB_SERVER_URL: "https://example.org", GITHUB_REPOSITORY: "owner/repo", GITHUB_STEP_SUMMARY: summary,
      },
    });
    return { ...result, summary: readFileSync(summary, "utf8") };
  }

  it("opens a new PR or updates the existing one", () => {
    expect(review("allowed")).toMatchObject({ status: 0, stdout: "created\n", summary: "" });
    expect(review("existing")).toMatchObject({ status: 0, stdout: "edited 44\n", summary: "" });
  });

  it("reports the exact verified diff for manual review when PR creation is disabled", () => {
    const result = review("blocked");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("::warning::");
    expect(result.summary).toContain("https://example.org/owner/repo/compare/base-sha...verified-sha");
    expect(result.summary).toContain("compare/main..." + branch + "?expand=1");
    expect(result.summary).toContain("Checks passed");
  });

  it("propagates lookup failures and unrelated creation errors", () => {
    expect(review("error")).toMatchObject({ status: 2, summary: "" });
    expect(review("unexpected")).toMatchObject({ status: 1, summary: "", stderr: "unrelated error\n" });
  });
});
