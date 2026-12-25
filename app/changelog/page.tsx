import type { Metadata } from "next";
import { MarkSeen } from "@/components/changelog/mark-seen";
import { ReleaseNotes } from "@/components/changelog/release-notes";
import { releases } from "@/lib/changelog";
import { isoDate } from "@/lib/changelog-text";
import { baseOpenGraph } from "@/lib/site";

const TITLE = "Changelog";
const DESCRIPTION = "Every Physcratic release, newest first.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/changelog" },
  openGraph: { ...baseOpenGraph, title: `${TITLE} | Physcratic`, description: DESCRIPTION, url: "/changelog" },
};

export default function ChangelogPage() {
  return (
    <>
      <MarkSeen />
      <h1 className="text-5xl font-bold leading-none tracking-[-0.055em] sm:text-7xl">Changelog</h1>
      <div className="mt-8 divide-y border-t sm:mt-12">
        {releases.map((release) => (
          <article key={release.id} id={release.id} aria-labelledby={`release-${release.id}`} className="scroll-mt-4 gap-x-8 py-8 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)]">
            <p className="text-lg font-bold leading-9 text-rose-ink"><time dateTime={isoDate(release.date)}>{release.date}</time></p>
            <div>
              <h2 id={`release-${release.id}`} className="mb-5 text-3xl font-bold leading-9 tracking-tight">{release.title}</h2>
              <ReleaseNotes release={release} />
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
