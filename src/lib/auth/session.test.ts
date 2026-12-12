import { afterEach, describe, expect, it, vi } from "vitest";
import { validateEnv } from "@/lib/config/env";
import { DEVELOPMENT_SESSION_PASSWORD } from "@/lib/config/sessionPassword";
import { sessionOptions } from "./session";

afterEach(() => vi.unstubAllEnvs());

describe("production session configuration", () => {
  it.each([" ".repeat(48), " ".repeat(40) + "short", DEVELOPMENT_SESSION_PASSWORD, " " + DEVELOPMENT_SESSION_PASSWORD + "\n"])(
    "rejects unusable or public values in both the health check and cookie settings (case %#)",
    (value) => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("SESSION_PASSWORD", value);
      expect(validateEnv()).toMatchObject({ ok: false, features: { sessionConfigured: false } });
      expect(() => sessionOptions()).toThrow(/SESSION_PASSWORD/);
    },
  );
  it("preserves the exact bytes of a configured key", () => {
    const value = "  " + "long_test_value_".repeat(3) + " ";
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_PASSWORD", value);
    expect(validateEnv().features.sessionConfigured).toBe(true);
    expect(sessionOptions()).toMatchObject({ password: value, cookieOptions: { secure: true, httpOnly: true } });
  });
  it("keeps a fallback for local development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SESSION_PASSWORD", undefined);
    expect(sessionOptions().password).toBe(DEVELOPMENT_SESSION_PASSWORD);
  });
});
