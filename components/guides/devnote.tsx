import { FeedbackLink } from "@/components/feedback-link";
import { inlineLink } from "@/components/guides/styles";
import { feedbackBase } from "@/lib/feedback";
import { cn } from "@/lib/utils";

/**
 * A short personal note from the team on /learn. Plain text with a thin rule on the left, no panel, so it reads as an
 * aside and never competes with the volumes. Always shown, never dismissed. There is no Feedback button above it on
 * this page, so "Feedback" links to the feedback form, the same one as the header Feedback link elsewhere. Without a
 * form configured the word stays plain text.
 */
export function Devnote({ className }: { className?: string }) {
  return (
    <aside aria-label="Team Physcratic devnotes" data-devnote="" className={cn("flex flex-col gap-2 border-l-2 border-border pl-4", className)}>
      <p className="text-sm font-semibold">Team Physcratic devnotes</p>
      <p className="max-w-prose text-sm">
        Hi guys, we hope you enjoy our notes. Each volume takes some time to release, because we&apos;re splitting the
        work of retyping the notes from our training camps and IPhO preparation into LaTeX. This is our first
        pre-release, so some wording may be a bit awkward and some parts may not be explained as well as they could be.
        We really appreciate any feedback, reports and suggestions through the{" "}
        {feedbackBase ? <FeedbackLink variant="text" label="Feedback" className={cn(inlineLink, "hover:text-accent-foreground")} /> : "Feedback"}{" "}
        link. Good luck grinding! A little note: we still highly recommend seeking out more problems beyond the ones in
        the PDF, as these are relatively simple.
      </p>
      <p className="text-sm text-muted-foreground">Team Physcratic</p>
    </aside>
  );
}
