import type { ReactNode } from "react";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";

/** Keep creation first in reading and focus order at every viewport width. */
export function StudioLandingColumns({ creation, children }: { creation: ReactNode; children: ReactNode }) {
  return <div className={ds.layout.asideAndMain}>
    <section aria-labelledby="studio-create" className={ds.layout.section}>
      <h2 id="studio-create" className={typography.sectionTitle}>Start a problem</h2>
      {creation}
    </section>
    <section aria-label="Your problem library" className={ds.layout.sections}>
      {children}
    </section>
  </div>;
}
