import Link from "next/link";
import { ClassRecordingPlayer } from "@/components/home/class-recording-player";
import Dashboard from "@/components/kokonutui/dashboard";
import { Card } from "@/components/ui/card";
import { homeClassRecording, homeClassRecordingReleaseApproved } from "@/lib/home-class-recording";
import { topicsWithProblems } from "@/lib/seo/problem-pages";

const linkClass =
  "inline-flex min-h-11 items-center rounded-md underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The existing Lobby, with a small server-rendered public discovery header. */
export function HomeLanding() {
  return (
    <Dashboard view="overview" discovery={
      <div data-public-home>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground" data-home-sentence>
          Physcratic offers free physics Olympiad practice with Arena, IPhO, APhO and EuPhO problems.
        </p>
        <nav aria-label="Practice and guides" className="mt-2 flex flex-wrap gap-x-5 text-sm text-muted-foreground">
          <Link href="/dashboard?view=problems&collection=arena" className={linkClass}>Practise in Arena</Link>
          <Link href="/problems" className={linkClass}>Problem library</Link>
          <Link href="/problems/archive" className={linkClass}>Olympiad archive</Link>
          <Link href="/learn" className={linkClass}>Guides</Link>
        </nav>
      </div>
    }>
      <nav aria-label="Problems by topic" className="mt-7 flex flex-wrap gap-x-5 text-sm text-muted-foreground">
        {topicsWithProblems().map((topic) => (
          <Link key={topic.slug} href={`/problems/topics/${topic.slug}`} className={linkClass}>{topic.name}</Link>
        ))}
      </nav>
      {homeClassRecordingReleaseApproved && (
        <section aria-labelledby="home-coaching-title" className="mt-8">
          <Card className="grid min-w-0 gap-4 p-4 sm:gap-6 sm:p-6 md:grid-cols-2 md:items-center">
            <div className="min-w-0">
              <h2 id="home-coaching-title" className="text-xl font-semibold tracking-tight">
                Physics Olympiad coaching
              </h2>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                Practise solving Physics Olympiad problems in live, small-group classes.
              </p>
              <Link href="/coaching" className={`${linkClass} mt-1 text-sm`}>
                View coaching
              </Link>
            </div>
            <figure className="min-w-0">
              <figcaption className="mb-2 text-sm font-medium">{homeClassRecording.title}</figcaption>
              <ClassRecordingPlayer previewUrl={homeClassRecording.previewUrl} title={homeClassRecording.title} />
              <a
                href={homeClassRecording.viewUrl}
                target="_blank"
                rel="noreferrer"
                className={`${linkClass} text-sm text-muted-foreground`}
              >
                Open recording in Google Drive
              </a>
            </figure>
          </Card>
        </section>
      )}
    </Dashboard>
  );
}
