import "server-only";
import { configuredSessionPassword, DEVELOPMENT_SESSION_PASSWORD, MIN_SESSION_PASSWORD_LENGTH } from "@/lib/config/sessionPassword";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";

export interface SessionData {
  userId?: string;
  username?: string;
}

const COOKIE_NAME = "factorforge_session";

// Sessions expire after 7 days. iron-session re-derives the cookie maxAge from
// this, so an idle cookie stops being accepted instead of living forever.
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function password(): string {
  const value = process.env.SESSION_PASSWORD;
  if (configuredSessionPassword(value)) return value;

  // Iron-session refuses passwords shorter than 32 chars. Production must set
  // a long random SESSION_PASSWORD — booting with a publicly-known default
  // would mean any attacker could forge session cookies.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `SESSION_PASSWORD must be set to a random string of at least ${MIN_SESSION_PASSWORD_LENGTH} characters in production`,
    );
  }
  return DEVELOPMENT_SESSION_PASSWORD;
}

export function sessionOptions(): SessionOptions {
  return {
    password: password(),
    cookieName: COOKIE_NAME,
    ttl: SESSION_TTL_SECONDS,
    cookieOptions: {
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    },
  };
}

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions());
}
