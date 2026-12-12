import { afterEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "./db";

afterEach(() => {
  closeDb();
  vi.unstubAllEnvs();
});

describe("test database isolation", () => {
  it.each(["test", "production"] as const)("uses only in-memory SQLite under Vitest with NODE_ENV=%s", (env) => {
    vi.stubEnv("NODE_ENV", env);
    const db = getDb()!;
    expect(db.memory).toBe(true);
    expect(db.pragma("database_list")).toEqual([{ seq: 0, name: "main", file: "" }]);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    db.prepare("INSERT INTO metadata (key, value) VALUES (?, ?)").run("test-only", "discard");
    expect(getDb()).toBe(db);
    closeDb();
    const next = getDb()!;
    expect(next.memory).toBe(true);
    expect(next.prepare("SELECT * FROM metadata WHERE key = ?").get("test-only")).toBeUndefined();
  });
});
