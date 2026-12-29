import Link from "next/link";
import type { Metadata } from "next";
import { GuidesCredit } from "@/components/guides/guides-credit";
import { MobileAction } from "@/components/guides/mobile-action";
import { SeriesProgress } from "@/components/guides/series-progress";
import { VolumeLedger } from "@/components/guides/volume-ledger";
import { asideArea, columns, mainArea, quietLink, railArea, railSticky } from "@/components/guides/styles";
import { GUIDES_DESCRIPTION, GUIDES_NAME, GUIDES_TITLE, firstAvailableEdition, guideEditions, guidesPath, volumeLabel } from "@/lib/guides/editions";
import { baseOpenGraph } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: GUIDES_TITLE,
  description: GUIDES_DESCRIPTION,
  alternates: { canonical: guidesPath() },
  openGraph: {
    ...baseOpenGraph,
    title: GUIDES_TITLE,
    description: GUIDES_DESCRIPTION,
    url: guidesPath(),
    // The Learn preview already reads "Physcratic Physics Guides", so this page shares it instead of adding a route.
    images: [{ url: "/learn/opengraph-image", width: 1200, height: 630, type: "image/png", alt: "Physcratic Physics Guides and olympiad articles" }],
  },
};

/** The same frame as /learn: series progress, every volume with its download, then the credit and the way on. */
export default function GuidesPage() {
  const first = firstAvailableEdition();
  return (
    <div data-wide="" className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{GUIDES_NAME}</h1>
        <p className="max-w-prose text-lg text-muted-foreground">
          Free PDF handouts written in LaTeX, from the basics to IPhO level.
        </p>
      </div>
      <div className={columns}>
        <div data-area="rail" className={railArea}>
          <div className={railSticky}>
            <SeriesProgress />
          </div>
        </div>
        <div data-area="main" className={mainArea}>
          <VolumeLedger editions={guideEditions()} heading="h2" download />
        </div>
        <div data-area="aside" className={cn(asideArea, "flex flex-col gap-8")}>
          <GuidesCredit />
          <section aria-labelledby="more" className="flex flex-col gap-2">
            <h2 id="more" className="text-lg font-semibold tracking-tight">More on Physcratic</h2>
            <ul className="flex flex-col">
              <li><Link href="/problems" className={quietLink}>Practise on Physcratic</Link></li>
              <li><Link href="/learn" className={quietLink}>Olympiad preparation articles</Link></li>
            </ul>
          </section>
        </div>
      </div>
      {first && (
        <MobileAction href={guidesPath(first.slug)}>
          Read {volumeLabel(first)}
          <span className="sr-only">, {first.title}</span>
        </MobileAction>
      )}
    </div>
  );
}
