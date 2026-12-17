import { Play } from "lucide-react";
import { content, sampleClassLinks } from "@/lib/coaching/content";

const { sampleClass } = content;

/**
 * "See a real class": a poster drawn with CSS from the page tokens and plain links to the recording on Google Drive.
 * Nothing from Drive or any other host loads until a visitor clicks a link, and each link opens in a new tab.
 * The full session button is the secondary style, so it is never a second orange button next to the header or the bar.
 */
export function CoachingSampleClass() {
  const links = sampleClassLinks();
  return <section id="sample-class" aria-labelledby="sample-class-title" className="border-t border-border py-20">
    <div className="coaching-container mx-auto flex max-w-4xl flex-col gap-8">
      <div className="flex flex-col gap-4 text-center">
        <h2 id="sample-class-title" className="text-balance font-serif text-3xl leading-tight sm:text-4xl">{sampleClass.title}</h2>
        <p className="mx-auto max-w-2xl leading-relaxed text-muted-foreground">{sampleClass.text}</p>
      </div>
      <div className="mx-auto flex aspect-video w-full max-w-2xl flex-col items-center justify-center gap-4 rounded-xl border border-border bg-foreground/5 p-4 text-center sm:p-6">
        <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full border border-border bg-background"><Play className="ml-1 size-8" /></span>
        <span className="text-sm text-muted-foreground sm:text-base">{sampleClass.posterLabel}</span>
        <span className="font-serif text-3xl leading-none text-balance sm:text-5xl">{sampleClass.posterTitle}</span>
        <span className="text-sm text-muted-foreground sm:text-base">{sampleClass.posterLength}</span>
      </div>
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="flex w-full flex-col items-center gap-4 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
          {links.map((link) => link.key === "full"
            ? <a key={link.key} href={link.href} target={link.target} rel={link.rel} className="coaching-button coaching-button-secondary w-full sm:w-fit">{link.label}</a>
            : <a key={link.key} href={link.href} target={link.target} rel={link.rel} className="coaching-tap font-semibold text-foreground underline underline-offset-4">{link.label}</a>)}
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{sampleClass.note}</p>
      </div>
    </div>
  </section>;
}
