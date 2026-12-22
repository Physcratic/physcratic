import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { GUIDES_CREDIT } from "@/lib/guides/credits";
import {
  GUIDES_NAME,
  availableEditions,
  guideEditions,
  guidesPath,
  nextEdition,
  volumeLabel,
  type GuideEdition,
} from "@/lib/guides/editions";

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

export const guidesLinkClass =
  "inline-flex min-h-11 w-fit items-center rounded-sm text-accent-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function count(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

/** "Volume 1 is out now." or "Volumes 1, 2 and 3 are out now." */
function outNow(available: readonly GuideEdition[]): string {
  if (available.length === 0) return "";
  if (available.length === 1) return `${volumeLabel(available[0])} is out now.`;
  const numbers = available.map((e) => String(e.number));
  return `Volumes ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)} are out now.`;
}

/**
 * The series panel that leads /learn and /guides. It says what the series is, what is out and what comes next, and has
 * the one main action of the page: reading the first available volume. Its cover sits beside the text from 640 px.
 * The panel is rounded-lg (12 px) with 24 px or more of padding, so the cover and the button inside are square.
 */
export function SeriesIntro({ level, credit = false, seeAll = false }: { level: 1 | 2; credit?: boolean; seeAll?: boolean }) {
  const editions = guideEditions();
  const available = availableEditions();
  const first = available[0];
  const next = nextEdition();
  const Heading = level === 1 ? "h1" : "h2";
  const status = [outNow(available), next ? `${volumeLabel(next)}, ${next.title}, comes next.` : ""].filter(Boolean).join(" ");
  return (
    <div
      data-series-intro=""
      className="grid gap-6 rounded-lg border bg-muted/40 p-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8 sm:p-8"
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Heading id="physcratic-physics-guides" className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {GUIDES_NAME}
          </Heading>
          <p className="max-w-prose text-lg">
            Free PDF handouts that take you from the basics to IPhO level, in {count(editions.length)} numbered volumes.
          </p>
          {credit && (
            <div className="flex flex-col">
              <p className="max-w-prose text-muted-foreground">Written by IPhO medallists of team Physcratic.</p>
              <Link href={GUIDES_CREDIT.link.href} className={guidesLinkClass}>
                {GUIDES_CREDIT.link.label}
              </Link>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4">
          {status && <p className="text-sm text-muted-foreground">{status}</p>}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {first ? (
              <Button asChild className="rounded-none" data-control="">
                <Link href={guidesPath(first.slug)}>
                  Read {volumeLabel(first)}
                  <span className="sr-only">, {first.title}</span>
                </Link>
              </Button>
            ) : null}
            {seeAll && (
              <Link href={guidesPath()} className={guidesLinkClass}>
                See all volumes
              </Link>
            )}
          </div>
        </div>
      </div>
      {first && (
        <Image
          src={first.cover.src}
          alt={first.cover.alt}
          width={first.cover.width}
          height={first.cover.height}
          priority
          className="hidden h-auto w-36 self-start border bg-white shadow-sm sm:block"
        />
      )}
    </div>
  );
}
