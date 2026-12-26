import type { ArticleDraft } from "../types";

const bpho = "https://www.bpho.org.uk";

export const ukPhysicsSelection: ArticleDraft = {
  slug: "bpho-uk-ipho",
  title: "BPhO: How to qualify for the UK IPhO team",
  description: "Follow the British Physics Olympiad from Round 0 to the Oxford selection camp. Check 2026-27 entry rules, fees, dates and past papers.",
  updated: "2026-12-26",
  published: false,
  reviewedBy: null,
  sources: [
    { id: "round0", title: "BPhO Round 0 and sample questions", url: `${bpho}/bpho/round-0.html`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "round1", title: "BPhO Round 1", url: `${bpho}/bpho/round-1.html`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "round2", title: "BPhO Round 2 and training camp selection", url: `${bpho}/bpho/round-2.html`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "teachers", title: "Teacher registration and competition platform", url: `${bpho}/Teachers/`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "eligibility", title: "BPhO eligibility and entry FAQs", url: `${bpho}/FAQs/`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "dates", title: "Competition dates 2026-27", url: `${bpho}/Competitions/Competition_dates_2026_27.pdf`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "camp", title: "Oxford training camp and team selection", url: `${bpho}/bpho/round-3.html`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "statutes", title: "IPhO statutes, contestant eligibility", url: "https://www.ipho-new.org/statutes-syllabus/#statutes", publisher: "International Physics Olympiad", accessed: "2026-12-26" },
    { id: "papers1", title: "BPhO Round 1 papers and solutions", url: `${bpho}/Papers/R1/`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "syllabus", title: "BPhO Round 2 syllabus and recommended reading", url: `${bpho}/bpho/BPhO_Syllabus_Round_2_rev_Dec_2023.pdf`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
    { id: "papers2", title: "Round 2 past papers and some sample marking schemes", url: `${bpho}/Papers/R2/`, publisher: "British Physics Olympiad", accessed: "2026-12-26" },
  ],
  body: [
    { type: "heading", level: 2, text: "Enter through your school" },
    { type: "paragraph", text: "Start with British Physics Olympiad (BPhO) Round 0. For the 2026-27 cycle, it is the entry route to Round 1. Round 2 leads to the Oxford selection camp for the UK International Physics Olympiad (IPhO) team. The Senior Physics Challenge is a separate competition.", cite: ["round0", "round1", "round2"] },
    { type: "paragraph", text: "Ask your physics teacher whether your school is entering. A teacher manages entries and downloads the paper on the BPhO Competition Platform. Students sit under supervision at school. Home-educated students can ask a local school or college that already enters students to arrange a place. Ask before the paper is released so the teacher has time to arrange supervision and check entry details.", cite: ["teachers", "eligibility", "round0"] },
    { type: "heading", level: 2, text: "Eligibility to sit and to represent the UK" },
    { type: "paragraph", text: "Rounds 0 and 1 are for Year 13 and below. UK citizenship is not required for Round 1 under the BPhO FAQs. Round 2 is for students eligible for the UK team. You must attend a secondary school, sixth form or further education college in the UK and either be a UK citizen or have been educated in the UK since before the start of Year 9, meaning from Year 8 or earlier. Ask BPhO about unusual schooling histories before counting on a Round 2 invitation.", cite: ["round1", "round2", "eligibility", "dates"] },
    { type: "heading", level: 2, text: "Dates, fees and advancement in 2026-27" },
    { type: "list", items: [
      "Round 0 was on 1 October 2026 for UK schools. The fee was £14 for a whole-school entry. It had 25 multiple-choice questions in one hour, one mark per correct answer and no penalty for wrong answers. Calculators were barred. Students could use the formula booklet from their public exam. BPhO invited students to Round 1 based on these results.",
      "Round 1 was on 12 November 2026 for UK schools. It cost £18 per student, with four free papers for non-fee-paying UK schools. The two-hour paper had short answers in Section 1 and a choice of longer problems in Section 2. The 2026 format allowed roughly an hour per section and asked for two of the four long problems.",
      "Round 2 is listed for 21 January 2027. It is a free, invitation-only three-hour paper for eligible Top Gold and selected Gold candidates from Round 1. The paper contains three to five harder questions. BPhO uses results from Rounds 1 and 2 to select 14 students for the Oxford camp.",
    ], cite: ["round0", "round1", "round2", "dates"] },
    { type: "paragraph", text: "The 2027 calendar lists the Oxford camp provisionally from 5 or 6 April to 10 April. BPhO describes practical work and a further theory paper, followed by selection of five IPhO contestants and a reserve. These camp dates are provisional, so rely on your invitation for the exact arrangements. IPhO also requires contestants to be no older than 20 on 30 June of the competition year. Students finishing secondary school exams that year may compete before starting university.", cite: ["dates", "camp", "statutes"] },
    { type: "heading", level: 2, text: "Practise for the three papers" },
    { type: "paragraph", text: "For Round 0, start with the organizer's sample questions and the listed Year 12 topics. Practise without a calculator. In a photoelectric-effect question, work out how changing frequency shifts the stopping potential and how changing intensity affects the current. Use those distinct predictions to eliminate options before inserting numbers. Try two passes through a one-hour set, leaving time to check every answer has been entered.", cite: ["round0"] },
    { type: "paragraph", text: "For Round 1, use the official paper archive. Older papers can be longer than the 2026 format. Practise a block of short questions and a separate block of two long questions. When scanning the long section, check whether the first parts give you quantities you can derive reliably, even if the last part looks unfamiliar. When marking, note where a missing diagram or assumption made a later step hard to justify.", cite: ["round1", "papers1"] },
    { type: "paragraph", text: "For Round 2, match revision to the organizer's extended syllabus and its Upgrade Your Physics booklet. Our suggestion is Halliday, Resnick and Walker's Fundamentals of Physics for filling gaps. Try a Round 2 question after working through the matching extension topic. For an oscillating mass on a curved track near equilibrium, expand the potential about the minimum and use the quadratic term to infer the frequency. Check where that approximation breaks down. BPhO does not provide solutions to the Upgrade Your Physics booklet. It posts sample marking schemes for only some past Round 2 papers, from 2012, 2013, 2014, 2016, 2017, 2018, 2019 and 2023, so expect gaps when you check your work.", cite: ["round2", "syllabus", "papers2"] },
    { type: "paragraph", text: "For camp practicals, here is an illustration of the style from Physcratic, not what the camp will set. Stretch a string between two fixed endpoints and measure its vibrating length L. Keep the tension fixed as you measure several resonance frequencies. Plot frequency against harmonic number. The wave speed is twice L times the slope. Check whether the result agrees with the speed predicted from the tension and linear mass density within uncertainty. Record whether you observed the first harmonic." },
    { type: "guideLink", slug: "how-olympiad-solutions-are-marked", label: "How Olympiad solutions are marked" },
    { type: "siteLink", href: "/problems/archive", label: "Olympiad Archive" },
  ],
};
