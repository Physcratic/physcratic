import React from "react";
import Link from "next/link";
import localFont from "next/font/local";
import { TreePine } from "lucide-react";
import type { Release } from "@/lib/changelog";
import { parseNote } from "@/lib/changelog-text";
import { cn } from "@/lib/utils";

// The real IBM Plex Sans italic, for the odd shout in a release note. It loads only where a note uses it.
const italic = localFont({
  src: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-italic.woff2",
  weight: "700",
  style: "italic",
  display: "swap",
  preload: false,
});

/** Bold words that open a note are its headline, so they take the larger size in `lead`. */
function Note({ text, lead, onFollow }: { text: string; lead: string; onFollow?: () => void }) {
  return parseNote(text).map((part, index, parts) => {
    if (part.kind === "tree") return <TreePine key={index} aria-hidden="true" className="mr-1.5 inline size-5 -translate-y-0.5 text-teal-ink" />;
    if (part.kind === "link")
      return (
        <Link
          key={index}
          href={part.href}
          onClick={onFollow}
          className="rounded-sm font-semibold underline decoration-rose decoration-2 underline-offset-4 hover:decoration-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {part.text}
        </Link>
      );
    if (part.kind === "strong") return <strong key={index} className={index === 0 || parts[index - 1].kind === "tree" ? lead : "font-bold"}>{part.text}</strong>;
    if (part.kind === "em") return <em key={index} className={cn(italic.className, "text-[1.35em] leading-none text-rose-ink")}>{part.text}</em>;
    return <React.Fragment key={index}>{part.text}</React.Fragment>;
  });
}

/** The words of one release, the same in the pop up and on /changelog. */
export function ReleaseNotes({ release, onFollow }: { release: Release; onFollow?: () => void }) {
  return (
    <div className="space-y-5 text-[15px] leading-relaxed text-foreground">
      <p><Note text={release.intro} lead="mb-1 block text-2xl font-bold leading-tight tracking-tight" onFollow={onFollow} /></p>
      <ol className="space-y-4">
        {release.items.map((item, index) => (
          <li key={item} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2">
            <span className="text-[28px] font-bold leading-7 tracking-tighter text-rose-ink">{index + 1}</span>
            <p className="text-pretty"><Note text={item} lead="text-lg font-bold leading-snug tracking-tight" onFollow={onFollow} /></p>
          </li>
        ))}
      </ol>
      <p><Note text={release.outro} lead="font-bold" onFollow={onFollow} /></p>
    </div>
  );
}
