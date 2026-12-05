import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Pool } from "pg";
import { authorMediaMaxBytes, authorMediaSizeMessage } from "./author-media";
import { createAuthorMediaApi, mediaRequestRetryText, mediaUploadRetryText } from "./author-media-api";

// Studio shows these server sentences word for word, so each is pinned here without a database or storage.
function api() {
  const pool = { query: async () => ({ rows: [{ requests: 1, total: 0 }] }) } as unknown as Pool;
  return createAuthorMediaApi({ pool, storage: {} as never, user: async () => ({ id: "bob", emailVerified: true }), origin: () => true });
}
const url = "https://physcratic.test/api/authored-problems/drafts/x/media";
async function said(response: Response) {
  return [response.status, ((await response.json()) as { error: string }).error];
}
function form(entries: [string, string | Blob, string?][]) {
  const body = new FormData();
  for (const [key, value, name] of entries) value instanceof Blob ? body.append(key, value, name) : body.append(key, value);
  return new Request(url, { method: "POST", body });
}

test("the media sentences are the fixed plain ones", () => {
  assert.equal(mediaUploadRetryText, "Reload the page and try the upload again.");
  assert.equal(mediaRequestRetryText, "Reload the page and try again.");
  assert.equal(authorMediaSizeMessage, "That file is empty or over 3 MB. Choose another.");
});

test("a malformed upload asks for a reload and a new upload", async () => {
  const notMultipart = new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.deepEqual(await said(await api()("upload", notMultipart, randomUUID())), [415, mediaUploadRetryText]);
  assert.deepEqual(await said(await api()("upload", form([["purpose", "statement-image"]]), randomUUID())), [400, mediaUploadRetryText]);
});

test("an empty file gets the same size sentence Studio shows before upload", async () => {
  const empty = form([["file", new Blob([], { type: "image/png" }), "empty.png"], ["purpose", "statement-image"]]);
  assert.deepEqual(await said(await api()("upload", empty, randomUUID())), [413, authorMediaSizeMessage]);
  assert.ok(authorMediaMaxBytes > 3_000_000, "over 3 MB stays true for every file the limit refuses");
});

test("any other malformed media request asks for a plain reload, not an upload", async () => {
  assert.deepEqual(await said(await api()("list", new Request(url), "not-a-uuid")), [400, mediaRequestRetryText]);
});
