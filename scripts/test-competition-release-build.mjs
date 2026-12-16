/** Exercises four runtime switch combinations against one built Next application.
 * Requires a disposable contest test database with the rankings schema.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
const require = createRequire(import.meta.url);
// Preserve platform runtime paths while keeping inherited database and feature settings out.
const systemEnv = {};
for (const name of ["PATH", "SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "USERPROFILE",
  "APPDATA", "LOCALAPPDATA", "HOME", "TEMP", "TMP", "TMPDIR"]) {
  if (process.env[name]) systemEnv[name] = process.env[name];
}
const db = new URL(process.env.ARENA_ELO_TEST_DATABASE_URL ?? "");
assert.ok(["postgres:", "postgresql:"].includes(db.protocol) && db.hostname === "127.0.0.1" && db.port === "55434" &&
  db.pathname === "/physcratic_authoring_test" && !db.search && !db.hash, "Use only the disposable native test database");
for (const mode of ["closed", "discovery", "rankings", "both"]) {
  const socket = createServer();
  socket.listen(0, "127.0.0.1"); await once(socket, "listening");
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const base = "http://127.0.0.1:" + port;
  const app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: {
      ...systemEnv,
      NODE_ENV:"production", NEXT_TELEMETRY_DISABLED:"1", DATABASE_URL:db.href, BETTER_AUTH_URL:base,
      BETTER_AUTH_SECRET:randomBytes(32).toString("hex"), PHYSCRATIC_PUBLIC_CONTESTS: ["discovery","both"].includes(mode) ? "1" : "0",
      PHYSCRATIC_CONTEST_PARTICIPATION:"0", PHYSCRATIC_PUBLIC_RANKINGS:["rankings","both"].includes(mode) ? "1" : "0",
      PHYSCRATIC_RATED_CONTESTS:"0", PHYSCRATIC_ELO_SCHEDULER:"0",
    },
  });
  let authError = false;
  for (const [stream, output] of [[app.stdout, process.stdout], [app.stderr, process.stderr]]) {
    createInterface({ input: stream }).on("line", line => {
      output.write(line + "\n");
      if (line.includes("ERROR") && line.includes("[Better Auth]")) authError = true;
    });
  }
  const exited = once(app,"close");
  try {
    let ready = false;
    for (let n=0;n<80;n++) {
      if (app.exitCode !== null) break;
      try { const response = await fetch(base+"/api/health",{signal:AbortSignal.timeout(1500)}); await response.body?.cancel(); if (response.ok) {ready=true;break;} } catch {}
      await sleep(250);
    }
    assert.ok(ready,"Next did not start");
    const session = await fetch(base + "/api/auth/get-session", { signal: AbortSignal.timeout(15000) });
    assert.equal(session.status, 200, "Anonymous auth is ready");
    assert.equal(await session.json(), null, "Fixture requests stay signed out");
    const check=spawn(process.execPath,["scripts/check-competition-release.mjs",base,mode],{stdio:"inherit",windowsHide:true});
    assert.equal((await once(check,"exit"))[0],0,mode);
    const registration=await fetch(base+"/api/contests/registration",{method:"POST"});
    assert.equal(registration.status,["discovery","both"].includes(mode)?503:404);
  } finally { if(app.exitCode===null) app.kill(); await exited; }
  assert.equal(authError, false, "Better Auth must initialize without errors in " + mode);
}
