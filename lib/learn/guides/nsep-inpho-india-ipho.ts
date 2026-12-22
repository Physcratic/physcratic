import type { ArticleDraft } from "../types";

const hbcse = "https://olympiads.hbcse.tifr.res.in";
const iapt = "https://iapt.org.in";

export const indiaPhysicsSelection: ArticleDraft = {
  slug: "nsep-inpho-india-ipho",
  title: "NSEP and INPhO: How to qualify for IPhO from India",
  description: "Check India's 2026-27 NSEP and INPhO eligibility, enrolment and camp selection. Prepare for the multiple-choice, written and experimental stages.",
  updated: "2026-12-20",
  published: false,
  reviewedBy: null,
  sources: [
    { id: "cycle", title: "Science Olympiad 2026-2027", url: `${hbcse}/science-olympiad-2026-2027/`, publisher: "HBCSE", accessed: "2026-12-20" },
    { id: "brochure", title: "National Olympiad Programme 2026-27 brochure", url: `${hbcse}/wp-content/uploads/2026/10/Brochure-2026-27-English-1.pdf`, publisher: "HBCSE", accessed: "2026-12-20" },
    { id: "enrol", title: "National Standard Examination 2026 booklet", url: `${iapt}/wp-content/uploads/NSE-2026-Booklet.pdf`, publisher: "IAPT", accessed: "2026-12-20" },
    { id: "nsep", title: "2026 NSEP paper and instructions", url: `${iapt}/wp-content/uploads/NSEP-2026-Set-61.pdf`, publisher: "IAPT", accessed: "2026-12-20" },
    { id: "syllabus", title: "NSEP and INPhO syllabus", url: `${hbcse}/syllabus/`, publisher: "HBCSE", accessed: "2026-12-20" },
    { id: "inpho-archive", title: "HBCSE past papers and sample questions", url: `${hbcse}/past-papers-sample-questions/`, publisher: "HBCSE", accessed: "2026-12-20" },
    { id: "inpho-2026", title: "Science Olympiad 2025-2026 page, with the 2026 INPhO papers", url: `${hbcse}/science-olympiad-2025-2026/`, publisher: "HBCSE", accessed: "2026-12-20" },
  ],
  body: [
    { type: "heading", level: 2, text: "India's 2026-27 selection route" },
    { type: "paragraph", text: "The Indian Association of Physics Teachers (IAPT) runs the National Standard Examination in Physics (NSEP). The Homi Bhabha Centre for Science Education (HBCSE) runs the Indian National Physics Olympiad (INPhO) and the Orientation-Cum-Selection Camp (OCSC). The camp selects India's five International Physics Olympiad (IPhO) contestants. The selected team trains at HBCSE before travelling.", cite: ["cycle", "brochure"] },
    { type: "heading", level: 2, text: "Eligibility and enrolment" },
    { type: "paragraph", text: "For NSEP 2026, the HBCSE brochure required students to be in Class X, XI or XII at enrolment and born between 1 July 2007 and 30 June 2012 inclusive. They had to have lived and studied in India, or studied in an Indian school system, since 30 November 2024 or earlier. Students who completed or were due to complete Class XII boards before 30 November 2026, planned to start university or equivalent studies by 1 June 2027, or were taking NSEJS 2026 were ineligible.", cite: ["brochure"] },
    { type: "paragraph", text: "The brochure requires eligibility to hold an Indian passport. It separately permits Overseas Citizen of India (OCI) students provisionally through OCSC, including its selection tests, if they meet the other criteria. The published policy excludes OCI students from the international team and can change if a competent authority revises it. For team selection the brochure requires an Indian passport by the start of camp, valid for at least six months beyond the international Olympiad.", cite: ["brochure"] },
    { type: "paragraph", text: "NSEP enrolment ran from 21 August to 14 September 2026 and cost ₹300 per student per subject. Students could enrol through their school if it was a registered NSE centre, through another registered centre or directly with IAPT online. For a later cycle, check whether your school is already a centre before making your own entry.", cite: ["cycle", "enrol"] },
    { type: "heading", level: 2, text: "2026-27 season calendar" },
    { type: "list", items: [
      "NSEP: 22 November 2026.",
      "INO qualifier list and camp dates: by 15 January 2027.",
      "INPhO: 31 January 2027.",
    ], cite: ["cycle", "brochure"] },
    { type: "heading", level: 2, text: "From NSEP to INPhO and camp" },
    { type: "paragraph", text: "NSEP was held on 22 November 2026 from 08:30 to 10:30. The paper had 48 single-answer questions worth three marks each, with one mark deducted for a wrong answer. The other 12 questions allowed multiple correct choices. Each was worth six marks for marking all the correct choices and no others, with no negative marks in that section.", cite: ["cycle", "nsep"] },
    { type: "paragraph", text: "For 2027 INPhO selection, Group A is Class XII and Group B is Classes X and XI, as of 30 November 2026. HBCSE sets a target of at least 200 qualifiers per group, with the same paper for both. Within each group, the Minimum Admissible Score (MAS) is 50% of the average of the top ten scores, rounded down. Meeting MAS makes you eligible for consideration. Qualification still depends on the selection rules. The Merit Index is 80% of that average, rounded down, and reaching it qualifies you automatically. The full scheme also covers state and union territory representation, minimum totals and additional places for female students.", cite: ["brochure"] },
    { type: "paragraph", text: "IAPT is due to list INO qualifiers by 15 January 2027. If you qualify, register separately on the HBCSE site to get your INPhO admit card. INPhO is listed for 31 January 2027, 09:00 to 12:00, at designated centres. The brochure offers English and Hindi. HBCSE says it will announce camp dates by 15 January.", cite: ["cycle", "brochure"] },
    { type: "paragraph", text: "HBCSE targets 20 camp places per group by INPhO merit, with ties at the last place admitted. OCSC includes theory and practical training and tests. The five IPhO places are decided from one combined camp merit list. For students who qualify in more than one subject, the brochure sets out how their preferences determine which camp they attend.", cite: ["brochure"] },
    { type: "heading", level: 2, text: "Prepare for the change in exam format" },
    { type: "paragraph", text: "NSEP and INPhO broadly cover CBSE Physics through Class XII and expect mathematics to the same level. Use the official syllabus as your checklist. Our suggestion is NCERT Physics for school topics, then selected exercises from H. C. Verma's Concepts of Physics to test whether you can set up unfamiliar problems. Keep optics, thermal physics and fields in the rotation alongside mechanics.", cite: ["syllabus"] },
    { type: "paragraph", text: "One option is to start past NSEP papers once you can solve a mixed textbook set without checking examples. In a two-hour mock, leave a separate block for the multiple-answer section. For each option, write a short reason to accept or reject it. You receive zero credit for the question if you miss a correct choice or select an incorrect one. Log the two error types separately and review why you accepted or rejected each option. Practise with the official 2026 NSEP paper and with past INPhO papers from HBCSE.", cite: ["nsep", "inpho-archive"] },
    { type: "paragraph", text: "For INPhO, our suggestion is to practise deriving a result before substituting numbers. For gas compressed by a piston, compare slow compression at constant temperature with compression in an insulated cylinder. Sketch the pressure-volume curves, relate their areas to the work and use the first law to check the temperature change. The 2026 INPhO paper had six questions with a separate answer booklet. Use that paper or one from the HBCSE archive for a three-hour mock once you can finish individual derivations.", cite: ["inpho-archive", "inpho-2026"] },
    { type: "paragraph", text: "For camp preparation, one option is to plan measurements before opening a solution. Compare two insulation materials by recording cooling curves for equal masses of water. Keep the cup geometry, starting temperature and probe position fixed. Estimate the uncertainty in the initial cooling slopes from repeated runs and check for a consistent difference. Write down which sources of heat loss your comparison leaves unresolved." },
    { type: "guideLink", slug: "physics-olympiad-books-and-resources", label: "Physics Olympiad books and resources" },
    { type: "siteLink", href: "/problems/archive", label: "Olympiad Archive" },
  ],
};
