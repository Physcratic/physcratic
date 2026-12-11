import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import { cn } from "@/lib/utils";

export function Notice({ tone = "info", children }: {
  tone?: keyof typeof ds.notice;
  children: ReactNode;
}) {
  const Icon = tone === "error" ? CircleAlert : tone === "success" ? CircleCheck : Info;
  return <div role={tone === "error" ? "alert" : "status"} className={cn(ds.layout.notice, ds.notice[tone])}>
    <Icon aria-hidden="true" className={ds.icon.section} />
    <div className={typography.body}>{children}</div>
  </div>;
}
