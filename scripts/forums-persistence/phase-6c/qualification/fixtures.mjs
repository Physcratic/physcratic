import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { hashPassword } from "better-auth/crypto";

const destination = process.argv[2];
assert.ok(destination && process.argv.length === 3, "Choose a new protected fixture file.");
const accounts = [];
for (const suffix of ["a","b","unverified","reviewer-a","reviewer-b",
  ...Array.from({ length: 60 }, (_, i) => `load-${String(i+1).padStart(2,"0")}`)]) {
  const id = `forum-qa-${suffix}`;
  const password = randomBytes(24).toString("base64url");
  accounts.push({ id, email: `${id}@example.invalid`, password, passwordHash: await hashPassword(password),
    verified: suffix !== "unverified", reviewer: suffix.startsWith("reviewer-") });
}
await writeFile(destination, JSON.stringify({ accounts }), { mode: 0o600, flag: "wx" });
process.stdout.write("FORUMS_SYNTHETIC_FIXTURE_FILE_READY\n");
