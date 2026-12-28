import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
const file = ".dev.vars";
const local = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
if (!local.SESSION_SECRET || local.SESSION_SECRET.startsWith("change-me")) {
  appendFileSync(
    file,
    "\nSESSION_SECRET=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600 },
  );
}
await import("./seed-local.mjs");
