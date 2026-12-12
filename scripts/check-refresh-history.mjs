#!/usr/bin/env node
/**
 * Protect published-but-unmerged forecast/thesis records before replacing the
 * bot's refresh branch. Read its ledgers only; never check out or merge its code.
 * A pending ledger must be an identical prefix of the checked-out base ledger.
 * If it contains additional or conflicting history, a maintainer must merge or
 * reconcile that PR first. The captured SHA also guards the eventual push.
 * With --stage, check generated ledgers against HEAD and stage only the
 * scheduled snapshot paths. Pin that tree before running verification.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, lstatSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const branch = "chore/scheduled-fixture-refresh";
const remoteRef = `refs/heads/${branch}`;
const ledgerPaths = ["src/data/events/forecast-ledger.json", "src/data/events/thesis-ledger.json"];

function git(args) {
  try {
    // Weekly ledger history can outgrow the default 1 MiB child-process buffer.
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024 }).trimEnd();
  } catch {
    throw new Error(`Cannot inspect refresh history (git ${args[0]} failed). Check origin access and retry; the refresh branch has not been changed.`);
  }
}

function ledger(text, label) {
  let value;
  try { value = JSON.parse(text); } catch { throw new Error(`${label} is not valid JSON. Reconcile the existing refresh PR before rerunning.`); }
  if (!Array.isArray(value)) throw new Error(`${label} is not a ledger array. Reconcile the existing refresh PR before rerunning.`);
  return value;
}

function preservesHistory(ref, file) {
  const previous = ledger(git(["show", `${ref}:${file}`]), `${ref} ${file}`);
  const current = ledger(readFileSync(file, "utf8"), `Current ${file}`);
  return previous.length <= current.length && previous.every((record, i) => isDeepStrictEqual(record, current[i]));
}

function stageCandidate() {
  const allowed = new Set([
    "src/__fixtures__/yahoo-snapshot.json", "src/__fixtures__/fundamentals-snapshot.json",
    "src/__fixtures__/events/prices.json", "src/__fixtures__/events/fundamentals.json",
    "src/__fixtures__/events/manifest.json", ...ledgerPaths,
  ]);
  // The scheduled job starts with a clean checkout. Refuse deletions, staged
  // changes, stray downloads and changes to fixed research editions.
  const changes = git(["status", "--porcelain=v1", "--no-renames", "--untracked-files=all", "-z"]).split("\0").filter(Boolean);
  const files = changes.map((entry) => {
    const file = entry.slice(3);
    if (![" M", "??"].includes(entry.slice(0, 2)) || !allowed.has(file) || !lstatSync(file).isFile()) {
      throw new Error(`Unexpected refresh change: ${JSON.stringify(entry)}. Nothing staged.`);
    }
    return file;
  });
  for (const file of ledgerPaths) {
    if (!preservesHistory("HEAD", file)) throw new Error(`Refresh removed or rewrote existing records in ${file}. Nothing staged.`);
  }
  if (files.length) git(["add", "--", ...files]);
  const tree = git(["write-tree"]);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${!!files.length}\ntree=${tree}\n`);
  console.log(files.length ? git(["diff", "--cached", "--stat"]) : "Fixtures unchanged.");
}

function checkRemote() {
  const head = git(["ls-remote", "--heads", "origin", remoteRef]);
  const remoteSha = head.split(/\s+/)[0] ?? "";
  if (remoteSha) {
    if (!/^[a-f0-9]{40,64}$/.test(remoteSha)) throw new Error("Unexpected refresh branch reference; refresh stopped without changing it.");
    // Fetch exactly the inspected commit, so a concurrent branch update cannot
    // change which records are compared. No branch code enters this checkout.
    git(["fetch", "--no-tags", "origin", remoteSha]);
    for (const file of ledgerPaths) {
      if (!preservesHistory(remoteSha, file)) {
        throw new Error(`${branch} contains unmerged or conflicting records in ${file}. Merge or reconcile the existing refresh PR first, preserving its ledger records, then rerun. No forecasts were regenerated and the remote branch is unchanged.`);
      }
    }
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `expected_remote_sha=${remoteSha}\n`);
  console.log(remoteSha ? "Refresh history is already preserved in the base checkout; replacement is safe with the captured lease." : "No existing refresh branch; publication will require that it remains absent.");
}

try {
  if (process.argv[2] === "--stage") stageCandidate();
  else checkRemote();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Refresh history check failed.");
  process.exitCode = 1;
}
