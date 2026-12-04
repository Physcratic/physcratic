import "server-only";
import { createHash } from "node:crypto";
import { evaluateComment } from "./community/content-policy";

export function forumContentReview(title: string | null, body: string) {
  const fields = title === null ? [body] : [title, body];
  const decisions = fields.map(value => evaluateComment(value));
  const state = decisions.some(item => item.state === "blocked") ? "blocked"
    : decisions.some(item => item.state === "held") ? "held" : "visible";
  return {
    state,
    policyVersion: decisions[0].policyVersion,
    codes: [...new Set(decisions.flatMap(item => item.codes))].slice(0, 10),
    digest: fields.map(value => createHash("sha256").update(value).digest("hex")).join(""),
  };
}
