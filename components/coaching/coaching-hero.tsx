"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CoachingTutorSlideshow } from "./coaching-tutors";
import { trackConsultationClick } from "@/lib/coaching/analytics";
import { coachingPathways, consultationHref, consultationSource } from "@/lib/coaching/consultation";
import { content, practiceHref } from "@/lib/coaching/content";
import { Highlighted } from "./coaching-highlight";
import { BookingButton } from "./booking-button";
import { useCoachingGoal } from "./coaching-goal";

const { hero, ui } = content;

export function CoachingHero() {
  const goal = useCoachingGoal();
  const [pathway, setPathway] = useState<string>("");
  const [appliedGoal, setAppliedGoal] = useState("");
  const [source, setSource] = useState("");
  // A new ?goal= picks its program, as a fresh hero would. Set during render so it lands with the goal.
  if (goal !== appliedGoal) {
    setAppliedGoal(goal);
    setPathway(coachingPathways.find((option) => option === goal) ?? "");
  }

  useEffect(() => {
    setSource(consultationSource(window.location.search, document.referrer));
    // "Ask about this program" links change ?goal= without a router scroll, so glide to the picker here.
    // On a first load the browser has already jumped, so this is a no-op.
    if (window.location.hash === "#hero-cta") {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("hero-cta")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }, [goal]);

  // The button always works. Choosing where you are is optional and is passed on when it is chosen.
  const href = consultationHref({ pathway, source });

  return <section className="overflow-hidden">
    <div className="coaching-container coaching-hero">
      <div className="coaching-rise flex flex-col gap-6 pb-6">
        <Link href={practiceHref} prefetch={false} className="coaching-link coaching-tap -mb-3 inline-flex w-fit items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden="true" />{ui.backToPractice}</Link>
        <h1 className="flex flex-col gap-3">
          <span className="font-serif text-balance text-4xl leading-[1.1] sm:text-5xl lg:text-[3.6rem]">{hero.titleMain}</span>
          <span className="max-w-md text-balance text-lg font-normal leading-snug text-foreground/85 sm:text-xl"><Highlighted text={hero.titleSub} phrase={hero.highlight} /></span>
        </h1>
        <p className="max-w-md text-base font-semibold leading-relaxed text-foreground/85">{hero.intro}</p>
        <div id="hero-cta" className="flex max-w-md flex-col gap-2">
          <BookingButton href={href} label={ui.consultationCta} className="coaching-button w-full sm:w-fit" onOpen={() => trackConsultationClick(pathway || "none")} describedBy="consultation-note" />
          <p id="consultation-note" className="text-sm leading-relaxed text-muted-foreground">{hero.note}</p>
        </div>
        <ul aria-label={hero.factsLabel} className="flex max-w-md flex-wrap gap-2 text-sm font-semibold">{hero.facts.map((fact) => <li key={fact.label} className="rounded-full border border-border px-3 py-1"><span className="font-bold text-accent">{fact.value}</span> <span className="font-medium text-muted-foreground">{fact.label}</span></li>)}</ul>
        <fieldset className="flex max-w-md flex-col gap-4">
          <legend className="mb-4 text-lg font-bold">{hero.legend}</legend>
          <div className="flex flex-col gap-2.5">
            {coachingPathways.map((option) => <label key={option} className="flex cursor-pointer items-start gap-4 rounded-lg border border-transparent bg-foreground/5 px-4 py-3.5 text-base font-medium transition-colors hover:bg-foreground/10 has-[:checked]:border-accent has-[:checked]:bg-foreground/10">
              <input type="radio" name="coaching-goal" value={option} checked={pathway === option} onChange={() => setPathway(option)} className="mt-1 size-4 shrink-0 accent-[hsl(var(--accent))]" />
              <span className="flex flex-col"><span>{option}</span><span className="text-sm font-normal text-muted-foreground">{hero.pathwayHelp[option]}</span></span>
            </label>)}
          </div>
        </fieldset>
      </div>
      <CoachingTutorSlideshow />
    </div>
  </section>;
}
