import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { authoredSeoEnabled } from "./authored-discovery";

// Discovery is on only for the literal pair VERCEL_ENV=production and AUTHORED_SEO_ENABLED=true.
describe("authoredSeoEnabled", () => {
  it("is off when both values are missing", () => {
    assert.equal(authoredSeoEnabled({}), false);
  });

  it("is off when the flag is missing in production", () => {
    assert.equal(authoredSeoEnabled({ VERCEL_ENV: "production" }), false);
  });

  it("is off when the flag is empty in production", () => {
    assert.equal(authoredSeoEnabled({ VERCEL_ENV: "production", AUTHORED_SEO_ENABLED: "" }), false);
  });

  for (const value of ["True", "TRUE", "1"]) {
    it(`is off for the flag value ${JSON.stringify(value)} in production`, () => {
      assert.equal(authoredSeoEnabled({ VERCEL_ENV: "production", AUTHORED_SEO_ENABLED: value }), false);
    });
  }

  for (const value of ["false", "yes", "on", " true", "true "]) {
    it(`is off for the wrong flag value ${JSON.stringify(value)} in production`, () => {
      assert.equal(authoredSeoEnabled({ VERCEL_ENV: "production", AUTHORED_SEO_ENABLED: value }), false);
    });
  }

  it("is off in development even with the flag set", () => {
    assert.equal(authoredSeoEnabled({ VERCEL_ENV: "development", AUTHORED_SEO_ENABLED: "true" }), false);
  });

  it("is off in preview even with the flag set", () => {
    assert.equal(authoredSeoEnabled({ VERCEL_ENV: "preview", AUTHORED_SEO_ENABLED: "true" }), false);
  });

  it("is off when VERCEL_ENV is missing even with the flag set", () => {
    assert.equal(authoredSeoEnabled({ AUTHORED_SEO_ENABLED: "true" }), false);
  });

  it("is off when VERCEL_ENV is cased differently", () => {
    assert.equal(authoredSeoEnabled({ VERCEL_ENV: "Production", AUTHORED_SEO_ENABLED: "true" }), false);
  });

  it("is on only for VERCEL_ENV=production with AUTHORED_SEO_ENABLED=true", () => {
    assert.equal(authoredSeoEnabled({ VERCEL_ENV: "production", AUTHORED_SEO_ENABLED: "true" }), true);
  });

  it("reads process.env by default", () => {
    const saved = { VERCEL_ENV: process.env.VERCEL_ENV, AUTHORED_SEO_ENABLED: process.env.AUTHORED_SEO_ENABLED };
    try {
      delete process.env.VERCEL_ENV;
      delete process.env.AUTHORED_SEO_ENABLED;
      assert.equal(authoredSeoEnabled(), false);
      process.env.VERCEL_ENV = "production";
      process.env.AUTHORED_SEO_ENABLED = "true";
      assert.equal(authoredSeoEnabled(), true);
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
