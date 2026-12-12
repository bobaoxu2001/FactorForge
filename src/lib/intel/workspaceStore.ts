import { EMPTY_WORKSPACE, parseWorkspaceImport, WORKSPACE_STORAGE_KEY, WorkspaceValidationError, workspaceReducer, type ScenarioProbability, type WorkspaceAction, type WorkspaceState } from "./workspace";

export interface WorkspaceSnapshot {
  state: WorkspaceState;
  ready: boolean;
  persisted: boolean;
}

/** Stable server snapshot: private browser data is never read during SSR. */
export const SERVER_WORKSPACE_SNAPSHOT: WorkspaceSnapshot = { state: EMPTY_WORKSPACE, ready: false, persisted: true };

/**
 * One synchronous store per browser document. All mounted consumers share
 * the same memory state, including when localStorage is unavailable or full.
 * Reducer validation finishes before dispatch returns, so forms can retain
 * invalid input and show the actual error instead of claiming it was saved.
 */
export function createWorkspaceStore(getStorage: () => Storage, events: Pick<Window, "addEventListener" | "removeEventListener">) {
  let snapshot: WorkspaceSnapshot = { state: EMPTY_WORKSPACE, ready: true, persisted: true };
  let storedRaw: string | null | undefined;
  let canOverwrite = true;
  const pending: { action: WorkspaceAction; acceptedScenario?: ScenarioProbability }[] = [];
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  function refresh(): Storage | null {
    try {
      const storage = getStorage();
      const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
      if (raw !== storedRaw) {
        // Early browser saves had no version field. A newer schema or
        // unreadable record must survive an edit by this version of the app.
        const parsed = raw === null ? null : JSON.parse(raw);
        const base = raw === null ? EMPTY_WORKSPACE : parseWorkspaceImport({ version: 0, ...parsed });
        // File imports can salvage valid records. Browser storage is the only
        // copy for many users, so never replace it after a lossy migration.
        const lossless = raw === null || Object.entries(parsed).every(([key, value]) =>
          key === "version" || key === "exportedAt" || key === "note"
          || (Object.hasOwn(base, key) && JSON.stringify(base[key as keyof WorkspaceState]) === JSON.stringify(value)),
        );
        const state = pending.reduce((latest, { action, acceptedScenario }) => {
          try {
            return workspaceReducer(latest, action);
          } catch (error) {
            // A different tab can clear the rationale a previously accepted
            // partial edit relied on. Restore that ticker's validated record.
            if (!(error instanceof WorkspaceValidationError) || !acceptedScenario) throw error;
            return workspaceReducer(latest, { type: "scenario/set", value: acceptedScenario });
          }
        }, base);
        storedRaw = raw;
        canOverwrite = lossless;
        snapshot = { state, ready: true, persisted: canOverwrite && pending.length === 0 };
      } else if (canOverwrite && pending.length === 0 && !snapshot.persisted) {
        snapshot = { ...snapshot, persisted: true };
      }
      return canOverwrite ? storage : null;
    } catch {
      if (snapshot.persisted) snapshot = { ...snapshot, persisted: false };
      return null;
    }
  }

  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== WORKSPACE_STORAGE_KEY) return;
    try {
      if (event.storageArea && event.storageArea !== getStorage()) return;
    } catch { return; }
    const previous = snapshot;
    refresh();
    if (snapshot !== previous) notify();
  }

  refresh();

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      if (listeners.size === 0) {
        refresh();
        events.addEventListener("storage", onStorage as EventListener);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) events.removeEventListener("storage", onStorage as EventListener);
      };
    },
    dispatch(action: WorkspaceAction): string | null {
      // Rebase pending edits, including deletions, on the most recent
      // readable state before saving. A failed read must never imply empty storage.
      const previous = snapshot;
      const storage = refresh();
      let next: WorkspaceState;
      try {
        next = workspaceReducer(snapshot.state, action);
      } catch (error) {
        if (snapshot !== previous) notify();
        return error instanceof Error ? error.message : String(error);
      }
      pending.push({ action, acceptedScenario: action.type === "scenario/edit" ? next.scenarioProbabilities[action.ticker] : undefined });
      if (storage) {
        try {
          const raw = JSON.stringify(next);
          storage.setItem(WORKSPACE_STORAGE_KEY, raw);
          storedRaw = raw;
          pending.length = 0;
        } catch {
          // Keep the action for the next save, even if another tab writes first.
        }
      }
      snapshot = { state: next, ready: true, persisted: pending.length === 0 };
      notify();
      return null;
    },
  };
}
