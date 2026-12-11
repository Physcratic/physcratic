import type { ReactNode } from "react";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import { cn } from "@/lib/utils";

/** Shared anatomy: section identity, body, then optional actions or system status. */
export function Panel({ title, description, children, footer, level = 2 }: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return <Card className={cn(ds.layout.panel, ds.surface.flat)}>
    <CardHeader className={ds.layout.panelHeader}>
      <Heading className={typography.sectionTitle}>{title}</Heading>
      {description && <p className={cn(typography.body, ds.text.secondary)}>{description}</p>}
    </CardHeader>
    <CardContent className={ds.layout.panelBody}>{children}</CardContent>
    {footer && <CardFooter className={ds.layout.panelFooter}>{footer}</CardFooter>}
  </Card>;
}
