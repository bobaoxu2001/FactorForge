export const MIN_SESSION_PASSWORD_LENGTH = 32;
export const DEVELOPMENT_SESSION_PASSWORD = "factorforge-dev-secret-do-not-use-in-production-_______";

/** Ignore surrounding whitespace for validation only. Keep existing key bytes intact. */
export function configuredSessionPassword(value: string | undefined): value is string {
  const trimmed = value?.trim();
  return !!trimmed && trimmed.length >= MIN_SESSION_PASSWORD_LENGTH && trimmed !== DEVELOPMENT_SESSION_PASSWORD;
}
