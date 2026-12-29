import type { ArticleDraft } from "../types";

const dir = "/learn/how-to-use-physcratic";

export const howToUsePhyscratic: ArticleDraft = {
  kind: "product",
  slug: "how-to-use-physcratic",
  title: "How to use Physcratic",
  description: "Find a physics problem, type your answer in the maths field, read what the checker says, open worked solutions, and replay the tour.",
  updated: "2026-12-29",
  reviewedBy: null,
  sources: [],
  published: true,
  body: [
    { type: "heading", level: 2, text: "Find a problem" },
    { type: "paragraph", text: "Choose Problems in the sidebar. The library opens Physcratic Arena, with the Olympiad archive and Guided exercises in the other tabs. Pick a topic with the Topic buttons, or type in Find a problem. Choose Open problem on a card to start." },
    { type: "paragraph", text: "The dashboard has a Random Arena problem card. It shows a random Arena problem without using your saved attempts or personal completion marks, and Another problem swaps it for a different one. Arena is the default practice collection." },
    { type: "siteLink", href: "/dashboard?view=problems", label: "Open the problem library" },
    { type: "image", src: `${dir}/library-topic.webp`, alt: "The problem library with the Waves topic button selected and two Physcratic Arena problem cards below the search boxes, Pulses on a Stretched Cord and The Unknown Pipe.", width: 1280, height: 1000, caption: "Pick a topic, then open a card." },

    { type: "heading", level: 2, text: "Type your answer" },
    { type: "paragraph", text: "Each part has its own answer card with its letter. A part that only sets up its sub-parts has no box of its own. Numbers go in a plain box, with the unit next to it. Units are not converted, and a number within 1 percent counts as right. Anything with letters goes in the maths field, where you type the way you write on paper." },
    { type: "list", items: [
      "Type / for a fraction and ^ for a power.",
      "Type _ for a subscript, sqrt for a root, and a Greek name such as theta for the letter.",
      "Use the symbols the problem gives you. The palette under the field has them first.",
    ] },
    { type: "paragraph", text: "The palette buttons put a symbol, a fraction, a power, a root, a Greek letter or a function such as sin where your cursor is. You can use them instead of typing at all." },
    { type: "image", src: `${dir}/maths-field.webp`, alt: "An Arena problem with the maths field for part a holding r_o, the palette under it open on the Problem tab with r0, k, z and theta0, and a message saying r_o isn't used here and asking if you meant r0.", width: 1280, height: 1000, caption: "The maths field, its palette and a message about a symbol." },
    { type: "siteLink", href: "/dashboard/problems/arena-a-grin-and-a-wiggle", label: "Try it on an Arena problem" },

    { type: "heading", level: 2, text: "Read what the checker says" },
    { type: "paragraph", text: "Choose Check answer. Each part gets a result in words: Correct, Not correct, Could not read this answer, Could not be decided or Not answered. Checks do not change your rating. With a verified account they are saved to your account. Correct confirms the final answer, not your working." },
    { type: "list", items: [
      "“X isn’t used here. Did you mean Y?” means you used a symbol the problem does not have. It names the closest one.",
      "“Add brackets: a/(bc) or (a/b)c.” The checker will not guess how you meant a divide followed by several letters, so it shows both readings.",
      "Could not be decided means the checker could not tell. It does not mean you are wrong. Compare with the worked solution.",
    ] },
    { type: "paragraph", text: "After a wrong answer, Try again keeps what you typed. Next in Arena follows catalogue order and is available after manual review or an inconclusive check too." },
    { type: "problemLink", problemId: "arena-mind-the-gap", label: "Try Mind the Gap in Arena" },
    { type: "image", src: `${dir}/practice-steps-feedback.webp`, alt: "An Arena answer workspace with a wrong lens-radius answer and feedback after checking.", width: 1280, height: 1000, caption: "A wrong answer and its result." },

    { type: "heading", level: 2, text: "Worked solutions" },
    { type: "paragraph", text: "Arena, archive and community problems have a Worked solution tab that you can open at any time, and it looks the same on all three. Arena and community problems also have a Hints card that opens one hint at a time. Both contain spoilers. Guided exercises keep their reading notes." },
    { type: "image", src: `${dir}/arena-parts.webp`, alt: "The Arena problem Mind the Gap with its rating, the Read, Answer, Check and Solution steps, the Problem statement and Worked solution tabs, and answer cards for parts a and b, each marked with its letter.", width: 1280, height: 1000, caption: "An Arena problem with an answer card for each part." },

    { type: "heading", level: 2, text: "How practice points work" },
    { type: "paragraph", text: "The Practice card on the dashboard shows your points and your streak." },
    { type: "list", items: [
      "Solve every checked part of an Arena or community problem to earn points.",
      "Harder problems pay more.",
      "Each hint you open lowers the points. Opening the worked solution before you solve a part gives that part 0.",
      "Only your first solve of a problem earns points.",
      "Your streak counts the days you solved at least one part. One missed day a week does not break it.",
      "Points are private to you and separate from your contest rating.",
    ] },

    { type: "heading", level: 2, text: "Other problems and your account" },
    { type: "paragraph", text: "Your previous work in the problem-page header opens your existing history. It lists available saved checks against current problem versions. Unsaved checks do not become account history." },
    { type: "paragraph", text: "The Olympiad archive has imported IPhO, APhO and EuPhO papers. Almost all check final answers automatically. Guided exercises split papers into parts with a Reading notes box. Community problems save every answer as a numbered attempt, and opening a permitted worked solution makes later attempts on that revision count as assisted. They have no library tab of their own. They sit in Physcratic Arena." },
    { type: "paragraph", text: "You can browse and run checks without an account. Sign up to save notes and attempts, and verify your email to answer community problems. Settings is at the bottom of the sidebar. Coaching in the top bar is about medallist coaches. Contests and Rankings in the sidebar show Coming soon for now." },
    { type: "siteLink", href: "/settings", label: "Open Settings" },
    { type: "siteLink", href: "/coaching", label: "Meet the coaches" },

    { type: "heading", level: 2, text: "Replay the tour" },
    { type: "paragraph", text: "The Help button, a question mark in the top bar, plays the Welcome to Physcratic tour again. Replay tours in Settings starts every tour from the beginning." },

    { type: "heading", level: 2, text: "Write your own" },
    { type: "paragraph", text: "Problem Studio, at the top of the sidebar, is where you write and publish problems." },
    { type: "guideLink", slug: "how-to-write-a-problem", label: "How to write a problem in Problem Studio" },
    { type: "guideLink", slug: "start-preparing-physics-olympiad", label: "Plan your study" },
  ],
};
