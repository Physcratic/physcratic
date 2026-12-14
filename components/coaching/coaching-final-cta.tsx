import Link from "next/link";
import { content, practiceHref } from "@/lib/coaching/content";

const { finalCta } = content;

export function CoachingFinalCta() {
  return <section aria-labelledby="final-cta-title" className="py-20">
    <div className="coaching-container flex max-w-2xl flex-col items-center gap-6 text-center">
      <h2 id="final-cta-title" className="text-balance font-serif text-3xl leading-tight sm:text-4xl">{finalCta.title}</h2>
      <p className="leading-relaxed text-muted-foreground">{finalCta.text}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <a href="#hero-cta" className="coaching-button">{finalCta.primary}</a>
        <Link href={practiceHref} prefetch={false} className="coaching-button coaching-button-secondary">{finalCta.secondary}</Link>
      </div>
    </div>
  </section>;
}
