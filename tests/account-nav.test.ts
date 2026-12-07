import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AccountNav } from "../components/account-nav";

(globalThis as { React?: unknown }).React = React;
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

test("the account status region is in the first render, empty, before any session error", () => {
  const html = renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, createElement(AccountNav)));
  // Loading still shows its own words, so nothing flashes.
  assert.match(html, /Account…/);
  // The live region exists and holds no text yet, so the error text is announced when it fills in later.
  assert.match(html, /<span role="status" class="sr-only"><\/span>/);
  assert.doesNotMatch(html, /Account didn’t load\./);
});
