import type { ReactNode } from "react";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import { Notice } from "./notice";

export function CollectionState({ state, message, action }: {
  state: "loading" | "empty" | "error";
  message: string;
  action?: ReactNode;
}) {
  if (state === "loading") return <p role="status" className={typography.body}>{message}</p>;

  return <div className={ds.layout.related}>
    <Notice tone={state === "error" ? "error" : "neutral"}>{message}</Notice>
    {action && <div className={ds.layout.inline}>{action}</div>}
  </div>;
}
