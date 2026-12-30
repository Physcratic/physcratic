import type { ArticleDraft } from "../types";

const dir = "/learn/how-to-write-a-problem";

export const howToWriteAProblem: ArticleDraft = {
  kind: "product",
  slug: "how-to-write-a-problem",
  title: "How to write a problem in Problem Studio",
  description: "Write a physics problem in Problem Studio step by step: the question, parts, final answers, worked solution, hints, details and publishing.",
  updated: "2026-12-29",
  reviewedBy: null,
  sources: [],
  published: true,
  body: [
    { type: "heading", level: 2, text: "Open Problem Studio" },
    { type: "paragraph", text: "Sign in with an email-verified account and choose Problem Studio in the sidebar. There is no separate staff invitation requirement." },
    { type: "terms", items: [
      { term: "My drafts", text: "Where Studio opens. Open a draft to carry on, or press New problem to start a blank one." },
    ] },
    { type: "siteLink", href: "/dashboard/author", label: "Open Problem Studio", note: "You need to be signed in with a verified email." },
    { type: "paragraph", text: "The editor has five steps: Question, Answer, Worked solution, Details and Review." },
    { type: "image", src: `${dir}/studio-steps.webp`, alt: "Problem Studio on the Question step, with the list of five steps on the left, each marked Done, and the bar at the bottom showing Ready to publish with Back and Next.", width: 1280, height: 800, caption: "The step list and the bar at the bottom." },
    { type: "terms", items: [
      { term: "Step list", text: "Shows what is left on each step. Click a step to jump to it." },
      { term: "Bottom bar", text: "Shows what is left in the whole problem, with Back and Next. On Review, Next becomes Publish." },
      { term: "All changes saved", text: "Studio saves as you type. Wait for it before you leave." },
    ] },

    { type: "heading", level: 2, text: "Question" },
    { type: "terms", items: [
      { term: "Main question (optional)", text: "The setup every part shares. Leave it empty if each part stands alone." },
      { term: "What’s the question?", text: "The question for one part. Each part has its own box." },
      { term: "Equation", text: "Adds maths where your cursor is, as does typing $ or Alt+=. Press Esc or Done when you finish, and click it later to change it. Backspace in a new empty equation gives you back a plain $." },
      { term: "Brackets", text: "In an equation, typing (, [ or { adds the closing bracket for you. Typing the closing bracket steps over it." },
      { term: "Powers", text: "After ^, keep typing the power, then press the right arrow to leave it." },
    ] },
    { type: "paragraph", text: "An equation on a line of its own shows centred and large, unless you click it and choose Keep with the text." },
    { type: "image", src: `${dir}/studio-equation.webp`, alt: "The main question about Bob throwing a ball, with the equation on its own line selected and the Type your equation panel open under it, showing the maths field, the symbol tabs, Centre this equation ticked, Keep with the text, Done and Remove equation.", width: 1280, height: 1340, caption: "Choose where an equation sits." },
    { type: "terms", items: [
      { term: "Add an image (optional)", text: "Choose an image, or paste or drop one in. It can then go anywhere in the question, between any two lines." },
      { term: "Describe the image", text: "For readers who cannot see the image. You cannot publish until every image has one." },
    ] },
    { type: "image", src: `${dir}/studio-image.webp`, alt: "The image box with a drawing of Bob on a cliff throwing a ball straight up, the Describe the image field filled in, an empty Caption field, and the Choose a different image and Remove image buttons.", width: 1280, height: 1204, caption: "Every image needs a description." },
    { type: "terms", items: [
      { term: "Bold and italic", text: "Select words and press Ctrl+B or Ctrl+I." },
      { term: "Move a block", text: "Under Order of the question, press and hold a block, a picture included, and drop it where the line shows. Between two lines of text, it splits the text." },
      { term: "Move an equation", text: "Press and hold an equation inside a line and drop it anywhere to give it its own line." },
      { term: "Copy an equation", text: "Select it and press Ctrl+C, or choose Copy in its menu, then press Ctrl+V in any text box, in this problem or another." },
      { term: "Handle", text: "Tap a block’s handle, or Tab to it, for Move up, Move down, Copy and Delete." },
    ] },

    { type: "heading", level: 2, text: "Parts, sub-parts and lead-ins" },
    { type: "terms", items: [
      { term: "Add part b", text: "Adds the next part. The button names the next letter." },
      { term: "Add sub-part a(i)", text: "Adds a smaller part under part a. The next one is a(ii)." },
      { term: "Part label shown to students", text: "In More options under a part, to rename or move it. Rename a(i) and a(ii) too if you rename part a." },
    ] },
    { type: "paragraph", text: "A lead-in is a part that only sets up its sub-parts. Use one when part b sets the scene and b(i) and b(ii) ask the questions. Leave the final answer of part b empty and Studio says No answer needed here." },
    { type: "image", src: `${dir}/studio-parts.webp`, alt: "The Answer step with part b as a lead-in that says No answer needed here, each sub-part below has its own answer, and sub-part b(i) indented under it with its own final answer.", width: 1280, height: 769, caption: "Part b is a lead-in for b(i) and b(ii)." },

    { type: "heading", level: 2, text: "Answer" },
    { type: "paragraph", text: "Type each part’s answer under Final answer (solution). Students are checked against it, and it is never shown to them." },
    { type: "terms", items: [
      { term: "Number with a unit", text: "Type only the number, then the unit under Unit (optional). A number within 1 percent counts as right, so 10.08 N is accepted for an answer of 10 N. Units are not converted, so students must type your unit with the same capitals. Spacing and how powers are written can differ, so m/s^2 and m s^-2 both count. Any unit works, such as deg." },
      { term: "Expression", text: "For an answer in symbols. Studio lists the symbols it found under the box. Write ln for the natural log or log₁₀ for base 10, because a bare log is not accepted." },
      { term: "Students explain, no automatic check", text: "For an answer in the student’s own words. Choose it under Answer type in More options." },
      { term: "Answer preview", text: "Type what a student might write to see Correct, Not correct or Could not be decided, as they would. Only you see it, and nothing is saved." },
    ] },
    { type: "image", src: `${dir}/studio-number-answer.webp`, alt: "Part a on the Answer step with 7.35 as the final answer and m as the unit, and the Answer preview below it where 7.4 m was typed and shows Correct.", width: 1280, height: 956, caption: "Try an answer before you publish." },
    { type: "paragraph", text: "More options on the Answer step also holds the tolerance for a number, the angle unit, conditions on symbols such as positive, and Values to leave out, such as x != 0." },
    { type: "image", src: `${dir}/studio-answer-options.webp`, alt: "More options for part b(ii) with Answer type set to Expression, Angle convention set to Radians, the symbol v_0 marked positive, and an empty Values to leave out box.", width: 1280, height: 1296, caption: "More options on the Answer step." },

    { type: "heading", level: 2, text: "Worked solution and hints" },
    { type: "terms", items: [
      { term: "Worked solution (required)", text: "The steps that lead to the answer. A new problem needs one for every part except a lead-in." },
      { term: "Upload a solution PDF", text: "One PDF for the whole problem. Typing a solution for each part then becomes optional." },
      { term: "Hints", text: "Hints are in More options under each part on this step. Add text to hints starts a new hint, and Add equation to hints adds an equation to the hint above it." },
    ] },
    { type: "image", src: `${dir}/studio-hints.webp`, alt: "Part a on the Worked solution step with the working for the height typed with equations, and More options open on Hints with one hint that says At the top the speed is zero.", width: 1280, height: 1904, caption: "Hints sit in More options under each part." },
    { type: "paragraph", text: "Students can open the worked solution and your hints once the problem is published. They see a Hints card with the answer panel and open one hint at a time." },

    { type: "heading", level: 2, text: "Details" },
    { type: "terms", items: [
      { term: "Title", text: "Studio fills it from the first words of your question until you change it." },
      { term: "Where’s it from?", text: "I wrote it, or Adapted from with the source." },
      { term: "Difficulty rating", text: "A whole number from 0 to 4,000. Its band shows beside the number." },
      { term: "Topic", text: "Pick one such as Mechanics so people can find the problem." },
    ] },
    { type: "image", src: `${dir}/studio-details.webp`, alt: "The top of the Details step with the title Bob throws a ball off a cliff, I wrote it chosen as the source, and a difficulty rating of 1100 with its Intermediate band.", width: 1280, height: 769, caption: "The top of the Details step." },
    { type: "paragraph", text: "More options on this step holds the rest." },
    { type: "terms", items: [
      { term: "Card picture", text: "Shows on your problem card and at the top of the problem. If you skip it, the first picture is used." },
      { term: "Picture for the card only", text: "Use it when you want a picture for the card only, which shows on your card instead and never in the problem or its PDF." },
      { term: "Method tags", text: "Say how the problem is solved, such as Newton’s laws." },
      { term: "Sections", text: "Groups parts under a title. Most problems need only one." },
    ] },
    { type: "image", src: `${dir}/studio-card-picture.webp`, alt: "More options on the Details step with the Card picture set to the drawing of Bob and the ball, and the Picture for the card only section with its upload button.", width: 1280, height: 1325, caption: "Card picture and picture for the card only." },
    { type: "terms", items: [
      { term: "Rights box", text: "The last thing on the step. Tick it to say you wrote the problem, or that you have permission to share it. You cannot publish without it." },
    ] },

    { type: "heading", level: 2, text: "Review and publish" },
    { type: "terms", items: [
      { term: "Things left", text: "The bar at the bottom says how many things are missing. Press it for the list, and press an item to go to its field. Publish stays off until it says Ready to publish." },
      { term: "Student preview", text: "Shows the problem as a student will see it." },
      { term: "Publish", text: "The server checks everything again when you press it." },
    ] },
    { type: "image", src: `${dir}/studio-review.webp`, alt: "The Review step with Question, Answer, Worked solution and Details all marked Done, the Student preview button, and the bottom bar showing Ready to publish with Back and Publish.", width: 1280, height: 894, caption: "Ready to publish." },
    { type: "paragraph", text: "Your problem appears in the library under Physcratic Arena, on a card marked Community." },
    { type: "siteLink", href: "/dashboard?view=problems&collection=authored", label: "Browse published community problems" },

    { type: "heading", level: 2, text: "After you publish" },
    { type: "paragraph", text: "Open the problem from My drafts to change it. Your edits save as a draft." },
    { type: "terms", items: [
      { term: "Publish your changes", text: "Students see the old version until you press it. Answers they already saved are not marked again." },
      { term: "Remove from public", text: "In My drafts. Takes the problem out of the library and keeps earlier versions." },
    ] },

    { type: "heading", level: 2, text: "PDF mode" },
    { type: "terms", items: [
      { term: "Upload PDFs instead", text: "In More options on the Details step. Use it for a problem you already have as a PDF." },
      { term: "Choose PDFs", text: "Adds your PDFs, at most 3 MB each." },
    ] },
    { type: "image", src: `${dir}/studio-pdf-mode.webp`, alt: "Problem Studio in PDF mode with the Title field, a dashed drop zone for a statement PDF or two PDFs for the statement and the solution, Choose PDFs, and upload buttons for the problem PDF and the solution PDF.", width: 1280, height: 773, caption: "PDF mode." },

    { type: "heading", level: 2, text: "Help tour" },
    { type: "terms", items: [
      { term: "Help", text: "The question mark at the top. It plays the Write your first problem tour. Use it the first time you write a problem." },
    ] },
    { type: "image", src: `${dir}/studio-help-tour.webp`, alt: "The Write your first problem tour open on its first card, The main question, beside the main question box, with Next, Skip tour and 1 of 12.", width: 1280, height: 800, caption: "The tour starts at the main question." },
  ],
};
