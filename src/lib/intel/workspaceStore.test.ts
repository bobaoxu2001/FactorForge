import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkspaceStore, SERVER_WORKSPACE_SNAPSHOT } from "./workspaceStore";
import { EMPTY_WORKSPACE, WORKSPACE_STORAGE_KEY } from "./workspace";

afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

const edit = (sectionId: string, text = sectionId) => ({ type: "memo/edit" as const, projectId: "freight", sectionId, text });

describe("browser workspace store", () => {
  it("returns validation errors synchronously and leaves the existing state intact", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    store.dispatch(edit("existing"));
    const before = store.getSnapshot();
    const error = store.dispatch({ type: "scenario/set", value: { ticker: "KNX", probabilities: { bull: 0.3, base: 0.5, bear: 0.2 }, justification: "", updatedAt: "2026-11-12T00:00:00Z" } });
    expect(error).toMatch(/justification/);
    expect(store.getSnapshot()).toBe(before);
    expect(JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!)).toMatchObject({ memoEdits: { freight: { existing: "existing" } } });
  });

  it("notifies every panel and preserves rapid consecutive edits", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = store.subscribe(first);
    const stopSecond = store.subscribe(second);
    store.dispatch(edit("a"));
    store.dispatch(edit("b"));
    expect(store.getSnapshot().state.memoEdits.freight).toEqual({ a: "a", b: "b" });
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    stopFirst(); stopSecond();
  });

  it("retains unsaved state across subscribers and retries persistence on the next save", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Quota exceeded", "QuotaExceededError"); });
    const stop = store.subscribe(vi.fn());
    expect(store.dispatch(edit("unsaved"))).toBeNull();
    expect(store.getSnapshot().persisted).toBe(false);
    stop();
    const stopNext = store.subscribe(vi.fn());
    window.dispatchEvent(new StorageEvent("storage", { key: WORKSPACE_STORAGE_KEY, newValue: null }));
    expect(store.getSnapshot().state.memoEdits.freight.unsaved).toBe("unsaved");
    set.mockRestore();
    store.dispatch(edit("next"));
    expect(store.getSnapshot().persisted).toBe(true);
    expect(JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).memoEdits.freight).toEqual({ unsaved: "unsaved", next: "next" });
    stopNext();
  });

  it("reads a preceding other-tab edit before saving, and ignores unrelated storage events", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    const update = vi.fn();
    const stop = store.subscribe(update);
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ ...EMPTY_WORKSPACE, evidenceNotes: { "EV-1": "Other tab" } }));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    expect(update).not.toHaveBeenCalled();
    store.dispatch(edit("local"));
    expect(store.getSnapshot().state.evidenceNotes).toEqual({ "EV-1": "Other tab" });
    stop();
  });

  it("replays offline edits and deletions over the other tab's latest records before retrying", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    store.dispatch(edit("delete", "old text"));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Storage full"); });
    store.dispatch({ type: "memo/reset", projectId: "freight", sectionId: "delete" });
    store.dispatch(edit("offline"));
    write.mockRestore();

    const otherTab = createWorkspaceStore(() => localStorage, window);
    otherTab.dispatch(edit("other-tab"));
    store.dispatch(edit("retry"));
    expect(JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).memoEdits.freight).toEqual({
      offline: "offline", "other-tab": "other-tab", retry: "retry",
    });
    expect(store.getSnapshot().persisted).toBe(true);
  });

  it.each([true, false])("restores a pending scenario after a competing update (record retained: %s)", (retained) => {
    const store = createWorkspaceStore(() => localStorage, window);
    const initial = { ticker: "KNX", probabilities: { bull: 0.2, base: 0.5, bear: 0.3 }, justification: "Confirmed seasonality in channel checks.", updatedAt: "2026-11-12T00:00:00Z" };
    store.dispatch({ type: "scenario/set", value: initial });
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Storage full"); });
    store.dispatch({ type: "scenario/edit", ticker: "KNX", probabilities: { bull: 0.25 }, updatedAt: "2026-11-12T01:00:00Z" });
    blocked.mockRestore();
    const competing = { ...initial, probabilities: { ...initial.probabilities, base: 0.45 } };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({
      ...EMPTY_WORKSPACE, evidenceNotes: { other: "Other tab" }, scenarioProbabilities: retained ? { KNX: competing } : {},
    }));
    store.dispatch(edit("retry"));
    expect(store.getSnapshot().persisted).toBe(true);
    const result = JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    expect(result.evidenceNotes).toEqual({ other: "Other tab" });
    expect(result.scenarioProbabilities.KNX).toMatchObject({
      probabilities: { bull: 0.25, base: retained ? 0.45 : 0.5, bear: 0.3 }, justification: initial.justification,
    });
  });

  it.each(["unreadable JSON", JSON.stringify({ version: 2, interviews: [], newCollection: ["keep"] })])(
    "retains unreadable or newer stored data while accepting edits in memory",
    (raw) => {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, raw);
      const store = createWorkspaceStore(() => localStorage, window);
      expect(store.dispatch(edit("offline"))).toBeNull();
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(raw);
      expect(store.getSnapshot()).toMatchObject({ persisted: false, state: { memoEdits: { freight: { offline: "offline" } } } });
    },
  );

  it.each([
    { interviews: [{ id: "missing-fields", notes: "Older unsupported notes" }] },
    { drafts: { damaged: "Not a list" } },
    { memoEdits: { freight: { valid: "readable", damaged: 123 } } },
  ])("protects partially readable browser data while allowing repair and retry (%j)", (damaged) => {
    const good = { ...EMPTY_WORKSPACE, evidenceNotes: { old: "keep" } };
    const raw = JSON.stringify({ ...good, ...damaged });
    localStorage.setItem(WORKSPACE_STORAGE_KEY, raw);
    const store = createWorkspaceStore(() => localStorage, window);
    expect(store.getSnapshot().state.evidenceNotes).toEqual(good.evidenceNotes);
    store.dispatch(edit("offline"));
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(raw);
    expect(store.getSnapshot().persisted).toBe(false);
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(good));
    store.dispatch(edit("retry"));
    expect(store.getSnapshot().persisted).toBe(true);
    expect(JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!)).toMatchObject({
      evidenceNotes: good.evidenceNotes, memoEdits: { freight: { offline: "offline", retry: "retry" } },
    });
  });

  it("includes older versionless notes once storage can be read again", () => {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ evidenceNotes: { earlier: "existing research" } }));
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Read blocked"); });
    const store = createWorkspaceStore(() => localStorage, window);
    store.dispatch(edit("offline"));
    read.mockRestore();
    store.dispatch(edit("retry"));
    expect(JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!)).toMatchObject({
      evidenceNotes: { earlier: "existing research" }, memoEdits: { freight: { offline: "offline", retry: "retry" } },
    });
  });

  it("synchronizes this workspace's storage events and clears", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    const stop = store.subscribe(vi.fn());
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ ...EMPTY_WORKSPACE, evidenceNotes: { "EV-1": "Changed" } }));
    window.dispatchEvent(new StorageEvent("storage", { key: WORKSPACE_STORAGE_KEY }));
    expect(store.getSnapshot().state.evidenceNotes["EV-1"]).toBe("Changed");
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(store.getSnapshot().state).toEqual(EMPTY_WORKSPACE);
    stop();
  });

  it("notifies panels of an external change even when the following save is invalid", () => {
    const store = createWorkspaceStore(() => localStorage, window);
    const update = vi.fn();
    const stop = store.subscribe(update);
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ ...EMPTY_WORKSPACE, evidenceNotes: { "EV-1": "Other tab" } }));
    const error = store.dispatch({ type: "scenario/set", value: { ticker: "KNX", probabilities: { bull: 0.3, base: 0.5, bear: 0.2 }, justification: "", updatedAt: "2026-11-12T00:00:00Z" } });
    expect(error).toMatch(/justification/);
    expect(store.getSnapshot().state.evidenceNotes["EV-1"]).toBe("Other tab");
    expect(update).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent("storage", { key: WORKSPACE_STORAGE_KEY }));
    expect(update).toHaveBeenCalledTimes(1);
    stop();
  });

  it("keeps blocked storage in memory and keeps private state out of the server snapshot", () => {
    const store = createWorkspaceStore(() => { throw new DOMException("Blocked", "SecurityError"); }, window);
    expect(store.getSnapshot().persisted).toBe(false);
    expect(store.dispatch(edit("private"))).toBeNull();
    expect(store.getSnapshot().state.memoEdits.freight.private).toBe("private");
    expect(SERVER_WORKSPACE_SNAPSHOT).toEqual({ state: EMPTY_WORKSPACE, ready: false, persisted: true });
  });
});
