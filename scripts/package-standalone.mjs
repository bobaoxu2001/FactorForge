import { accessSync, cpSync, rmSync } from "node:fs";

// Next traces server dependencies but leaves browser assets and public downloads outside the bundle.
accessSync(".next/standalone/server.js");
// Next copies these two build-time files into standalone when present. The
// server must receive private configuration from the runtime environment.
for (const file of [".env", ".env.production"]) {
  rmSync(`.next/standalone/${file}`, { force: true });
}
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
cpSync("public", ".next/standalone/public", { recursive: true });
