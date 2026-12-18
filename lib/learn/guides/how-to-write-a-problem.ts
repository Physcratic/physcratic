import type { ArticleDraft } from "../types";

const dir = "/learn/how-to-write-a-problem";

export const howToWriteAProblem: ArticleDraft = {
  kind: "product",
  slug: "how-to-write-a-problem",
  title: "How to write a problem in Problem Studio",
  description: "Write a physics problem in Problem Studio step by step: the question, parts, final answers, worked solution, hints, details and publishing.",
  updated: "2026-12-18",
  reviewedBy: null,
  sources: [],
  published: true,
  body: [
    { type: "heading", level: 2, text: "Open Problem Studio" },
    { type: "paragraph", text: "Sign in with an email-verified account and choose Problem Studio in the sidebar. There is no separate staff invitation requirement. You can edit only your own problems. Studio opens on My drafts. Press New problem to start a blank one. The Back to drafts arrow takes you back to the list." },
    { type: "paragraph", text: "The editor has five steps: Question, Answer, Worked solution, Details and Review. The list of steps shows how many things are left on each one, and the bar at the bottom has Back and Next. The Help button, a question mark at the top, plays the Write your first problem tour." },
    { type: "siteLink", href: "/dashboard/author", label: "Open Problem Studio", note: "You need to be signed in with a verified email." },
    { type: "image", src: `${dir}/studio-simple.webp`, alt: "Problem Studio on the Question step. The list of steps on the left shows what is left on Answer and Details, the question about a ball thrown straight up has an equation inside the sentence with an Equation button under it, and a drawing of the ball’s path is added as an image with its description filled in.", width: 1280, height: 1000, caption: "Problem Studio on the Question step." },

    { type: "heading", level: 2, text: "Write the question" },
    { type: "paragraph", text: "If every part shares a setup, write it under Main question (optional). Otherwise leave it empty. Type the question under What’s the question?" },
    { type: "paragraph", text: "To type an equation, press the Equation button, or type $ or Alt+=. A box opens where your cursor is. Type the maths, then press Esc or Done. The equation shows as maths inside your text, and you can click it to change it. An equation on a line of its own shows centred and large, unless you click it and choose Keep with the text. Backspace in a new empty equation gives you back a plain $." },
    { type: "image", src: `${dir}/studio-equation.webp`, alt: "The question box with an equation inside the sentence and the Type your equation panel open under it, with the maths field, a palette of symbols in tabs, and the Done and Remove equation buttons.", width: 1280, height: 1000, caption: "Click an equation to change it." },
    { type: "paragraph", text: "An image is optional. Choose an image, or paste or drop one in. Then fill in Describe the image, so readers who cannot see it can still follow. You cannot publish until every image has a description." },

    { type: "heading", level: 2, text: "Parts, sub-parts and lead-ins" },
    { type: "paragraph", text: "Add part b adds the next part, and the button names the next letter. Under part a, Add sub-part a(i) adds a smaller part, and the next one is a(ii). Removing part a removes its sub-parts too, after Studio asks you first. To rename a part or move it, open More options under the part and edit Part label shown to students. Sub-parts belong to a part by label, so rename a(i) and a(ii) too if you rename part a." },
    { type: "paragraph", text: "A lead-in is a part that only sets up its sub-parts. Use one when part a describes a situation and a(i) and a(ii) ask the questions. Add a sub-part under part a and leave the final answer of part a empty, and part a becomes a lead-in. Studio then says No answer needed here, and its worked solution is optional. Students answer only the sub-parts. If you type an answer for part a, it keeps its own answer box." },

    { type: "heading", level: 2, text: "Add the final answer" },
    { type: "paragraph", text: "On the Answer step, type each part’s answer under Final answer (solution). Students are checked against it, and it is never shown to them." },
    { type: "list", items: [
      "A number. Type only the number, then choose its unit in the Unit box. A number within 1 percent counts as right, so 10.08 N is accepted for an answer of 10 N. Units are not converted, so students must use the unit you chose.",
      "An expression. Type it in the maths field. Studio lists the symbols it found under the box. Write ln for the natural log or log₁₀ for base 10, because a bare log is not accepted.",
      "An answer students explain in their own words. Open More options on the Answer step and choose Students explain, no automatic check. Nothing is checked automatically.",
    ] },
    { type: "paragraph", text: "More options on the Answer step also holds the tolerance for a number, the angle unit, conditions on symbols such as positive, and Values to leave out, such as x != 0." },
    { type: "paragraph", text: "Answer preview sits under the answer and is marked Only you see this. Type what a student might write. It shows Correct, Not correct or Could not be decided, the same as a student would see. Nothing you try there is saved." },

    { type: "heading", level: 2, text: "Write the worked solution and hints" },
    { type: "paragraph", text: "On the Worked solution step, write the steps that lead to each answer. It uses the same equation box. A new problem needs a worked solution for every part except a lead-in. If you have the solution as a PDF, upload it under Solution PDF instead. One PDF covers the whole problem, so typing a solution for each part becomes optional." },
    { type: "paragraph", text: "Hints are in More options under each part on this step. Add text to hints starts a new hint, and Add equation to hints adds an equation to the hint above it. A part can have several hints, or none. Students can open the worked solution and your hints once the problem is published. They see a Hints card with the answer panel and open one hint at a time." },

    { type: "heading", level: 2, text: "Fill in the details" },
    { type: "paragraph", text: "The Details step asks for the title. Studio fills it from the first words of your question until you change it. Say where the problem is from: I wrote it, or Adapted from with the source." },
    { type: "paragraph", text: "Give it a difficulty rating, a whole number from 0 to 4,000. Its band appears beside the number. Pick a topic such as Mechanics so people can find it. More options here holds the card picture, which shows on your problem card and at the top of the problem. If you skip it, the first picture is used. You can also add a picture for the card only, which shows on your card instead and never in the problem or its PDF. Last, tick the box that says you wrote the problem, or that you have permission to share it." },

    { type: "heading", level: 2, text: "Review and publish" },
    { type: "paragraph", text: "Studio saves as you type. Wait for All changes saved before you leave. The Review step lists anything still missing. Student preview shows the problem as a student will see it. When nothing is left, press Publish. The server checks everything again." },
    { type: "paragraph", text: "Your problem appears in the library under Physcratic Arena, on a card marked Community. On the problem page each part has its own card with its letter. Students choose a part in the answer panel, type their answer and press Check answer." },
    { type: "siteLink", href: "/dashboard?view=problems&collection=authored", label: "Browse published community problems" },

    { type: "heading", level: 2, text: "After you publish" },
    { type: "paragraph", text: "Open the problem from My drafts to change it. Your edits save as a draft and students keep seeing the published version until you press Publish new version. Every answer a student saved stays tied to the version they answered, so it is not marked again when you change the question or the answer. Remove from public in My drafts takes the problem out of the library and keeps earlier versions." },

    { type: "heading", level: 2, text: "More options" },
    { type: "paragraph", text: "More options holds what most problems do not need: shared setup, sections, method tags such as Newton’s laws, Upload PDFs instead for a problem you already have as a PDF, and extra text, equations and pictures in the question or the worked solution. Everything you add to the question, hints and worked solution is published. Your answer settings stay private." },
  ],
};
