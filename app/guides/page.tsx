import type { Metadata } from "next";
import { GuidesCredit } from "@/components/guides/guides-credit";
import { SeriesIntro } from "@/components/guides/series-intro";
import { VolumeList } from "@/components/guides/volume-list";
import { GUIDES_DESCRIPTION, GUIDES_TITLE, guideEditions, guidesPath } from "@/lib/guides/editions";
import { baseOpenGraph } from "@/lib/site";

export const metadata: Metadata = {
  title: GUIDES_TITLE,
  description: GUIDES_DESCRIPTION,
  alternates: { canonical: guidesPath() },
  openGraph: {
    ...baseOpenGraph,
    title: GUIDES_TITLE,
    description: GUIDES_DESCRIPTION,
    url: guidesPath(),
  },
};

/** The full series: the series panel, every volume in order with its download, then the credit. */
export default function GuidesPage() {
  return (
    <div className="flex flex-col gap-8">
      <SeriesIntro level={1} />
      <VolumeList editions={guideEditions()} heading="h2" download />
      <GuidesCredit />
    </div>
  );
}
