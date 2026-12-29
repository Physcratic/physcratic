import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import nextConfig from "../next.config";
import { hasSessionCookie, resolveHomeAudience } from "./seo/home-audience";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("home page audience", () => {
  it("looks nobody up when there is no session cookie, so a crawler never reaches the database", async () => {
    let calls = 0;
    const lookup = async () => { calls += 1; return { user: { id: "u" } }; };
    for (const cookie of [null, undefined, "", "theme=dark", "better-auth.session_data=abc", "x_better-auth.session_token=abc"]) {
      assert.equal(await resolveHomeAudience(cookie, lookup), "visitor", String(cookie));
    }
    assert.equal(calls, 0);
  });
  it("gives the Lobby only to a verified session", async () => {
    assert.equal(await resolveHomeAudience("better-auth.session_token=abc.def", async () => ({ user: { id: "u" } })), "member");
    assert.equal(await resolveHomeAudience("theme=dark; __Secure-better-auth.session_token=abc.def", async () => ({ user: { id: "u" } })), "member");
    assert.equal(await resolveHomeAudience("better-auth.session_token=expired", async () => null), "visitor");
    assert.equal(await resolveHomeAudience("better-auth.session_token=expired", async () => ({})), "visitor");
  });
  it("shows the landing page when the session lookup fails", async () => {
    assert.equal(await resolveHomeAudience("better-auth.session_token=abc", async () => { throw new Error("database down"); }), "visitor");
  });
  it("reads the cookie name Better Auth sets", () => {
    assert.equal(hasSessionCookie("better-auth.session_token=x"), true);
    assert.equal(hasSessionCookie("better-auth.session_token="), false);
  });
  it("prerenders the guest home, renders the member home on every request, and sends every session cookie there", async () => {
    const guest = read("app/page.tsx");
    assert.match(guest, /export const dynamic = "force-static"/);
    assert.doesNotMatch(guest, /next\/headers|cookies\(|getSession|@\/lib\/auth|kokonutui\/dashboard/);
    const member = read("app/member-home/page.tsx");
    assert.match(member, /export const dynamic = "force-dynamic"/);
    assert.doesNotMatch(member, /export const (revalidate|fetchCache)|unstable_cache|generateStaticParams/);
    const rewrites = await nextConfig.rewrites!();
    assert.ok(!Array.isArray(rewrites));
    const toMember = (rewrites.beforeFiles ?? []).filter((r) => r.source === "/" && r.destination === "/member-home");
    assert.deepEqual(toMember.map((r) => r.has?.map((h) => [h.type, h.key])), [
      [["cookie", "better-auth.session_token"]],
      [["cookie", "__Secure-better-auth.session_token"]],
    ]);
    for (const cookie of toMember.map((r) => `${r.has![0].key}=x`)) assert.equal(hasSessionCookie(cookie), true, cookie);
    const redirects = await nextConfig.redirects!();
    assert.ok(redirects.some((r) => r.source === "/member-home" && r.destination === "/" && !r.permanent));
    const rules = await nextConfig.headers!();
    for (const rule of rules.filter((r) => r.source === "/" || r.source === "/:path*")) {
      const cache = rule.headers.find((h) => h.key.toLowerCase() === "cache-control");
      assert.equal(cache, undefined, `no Cache-Control override for ${rule.source}`);
    }
  });
  it("renders the guest landing only for guests and keeps the member Lobby props", () => {
    execFileSync(process.execPath, ["--require", "./tests/server-only-register.cjs", "--import", "tsx", "-e", `
      const assert = require("node:assert/strict");
      const { Module, registerHooks } = require("node:module");
      globalThis.React = require("react");
      const Dashboard = () => null;
      const HomeLanding = () => null;
      let cookie = "";
      const original = Module._load;
      Module._load = function (id, ...args) {
        if (id === "next/headers") return { headers: () => new Headers({ cookie }) };
        if (id === "@/components/kokonutui/dashboard") return { __esModule: true, default: Dashboard };
        if (id === "@/components/home/landing") return { HomeLanding };
        return original.call(this, id, ...args);
      };
      globalThis.sessionFixture = async ({ headers }) => {
        assert.equal(headers.get("cookie"), "better-auth.session_token=fixture");
        return { user: { id: "fixture" } };
      };
      registerHooks({
        resolve(id, context, next) {
          if (id === "@/lib/auth") return {
            url: "data:text/javascript,export const auth = { api: { getSession: globalThis.sessionFixture } };",
            shortCircuit: true,
          };
          return next(id, context);
        },
      });
      const { default: Home } = require("./app/member-home/page.tsx");
      const { default: GuestHome } = require("./app/page.tsx");
      (async () => {
        assert.equal(GuestHome().props.children[1].type, HomeLanding);
        const guest = await Home();
        assert.equal(guest.type, GuestHome);
        cookie = "better-auth.session_token=fixture";
        const member = await Home();
        assert.equal(member.type, Dashboard);
        assert.deepEqual(member.props, { view: "overview" });
      })().catch(error => { console.error(error); process.exitCode = 1; });
    `], { encoding: "utf8", timeout: 10000 });
  });
});
