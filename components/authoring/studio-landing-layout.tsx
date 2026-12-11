import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";

/** Keep creation first in reading and focus order at every viewport width. */
export function StudioLandingColumns({ creation, children }: { creation: ReactNode; children: ReactNode }) {
  return <div className={ds.layout.asideAndMain}>
    <div className={ds.layout.sections}>
    <section aria-labelledby="studio-create" className={ds.layout.section}>
      <h2 id="studio-create" className={typography.sectionTitle}>Start a problem</h2>
      {creation}
      <div><Button asChild variant="outline"><Link href="/dashboard/author?new=parts">Start a three-part problem</Link></Button></div>
    </section>
    <section aria-labelledby="studio-contests" className={ds.layout.section}>
      <h2 id="studio-contests" className={typography.sectionTitle}>Contests</h2>
      <p className={typography.body}>Make a contest sheet to share, or host an online contest with organizer access.</p>
      <div><Button asChild variant="outline"><Link href="/dashboard/author?tool=contest">Create a contest</Link></Button></div>
    </section>
    </div>
    <section aria-label="Your problem library" className={ds.layout.sections}>
      {children}
    </section>
  </div>;
}
