import type { ArticleDraft } from "../types";

const posn = "https://www.posn.or.th";
const ipst = "https://www.ipst.ac.th";

export const thailandPhysicsSelection: ArticleDraft = {
  slug: "posn-thailand-physics-olympiad-ipho",
  title: "POSN and TPhO: How to qualify for IPhO from Thailand",
  description: "Apply through a Thai POSN centre, prepare for the Camp 1 exam and TPhO, and learn how IPST selects Thailand's IPhO team.",
  updated: "2026-12-26",
  published: false,
  reviewedBy: null,
  sources: [
    { id: "path", title: "POSN physics pathway and camp information", url: `${posn}/projects/academic-olympiad/pho/about/`, publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "eligibility", title: "POSN notice 055/2569, Camp 1 eligibility", url: `${posn}/wp-content/uploads/2026/06/prakad55-posn-69.pdf`, publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "centre", title: "Silpakorn POSN centre, 2569 application notice", url: "https://olympic.sc.su.ac.th/doc/announcement.pdf", publisher: "Silpakorn University", accessed: "2026-12-26" },
    { id: "screening", title: "POSN 2569 physics screening syllabus and paper format", url: `${posn}/wp-content/uploads/2026/06/physics-posn.pdf`, publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "exam-day", title: "POSN 2569 Camp 1 examination instructions", url: `${posn}/news/30163/`, publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "statute", title: "Thailand Physics Olympiad rules, revision 2568", url: "https://www.posn.or.th/wp-content/uploads/2026/05/%E0%B8%98%E0%B8%A3%E0%B8%A3%E0%B8%A1%E0%B8%99%E0%B8%B9%E0%B8%8D%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81%E0%B8%82%E0%B9%88%E0%B8%87%E0%B8%82%E0%B8%B1%E0%B8%99%E0%B8%9F%E0%B8%B4%E0%B8%AA%E0%B8%B4%E0%B8%81%E0%B8%AA%E0%B9%8C-update-2568.pdf", publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "calendar", title: "POSN notice 82/2569, national competition dates for 2570", url: `${posn}/wp-content/uploads/2026/10/prakad82-posn-69.pdf`, publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "return", title: "POSN notice 96/2569, confirmed 2570 national return places", url: `${posn}/wp-content/uploads/2026/11/prakad96-ipst69.pdf`, publisher: "POSN Foundation", accessed: "2026-12-26" },
    { id: "training", title: "IPST explanation of international selection", url: `${ipst}/news/104859/imso-2.html`, publisher: "IPST", accessed: "2026-12-26" },
    { id: "apho", title: "IPST announcement of Thailand's APhO 2026 team", url: `${ipst}/news/118856/physics-olympia.html`, publisher: "IPST", accessed: "2026-12-26" },
    { id: "team", title: "IPST report on Thailand's IPhO 2026 team", url: `${ipst}/news/121400/ipho69.html`, publisher: "IPST", accessed: "2026-12-26" },
    { id: "papers", title: "POSN physics paper archive (คลังข้อสอบฟิสิกส์โอลิมปิก)", url: `${posn}/projects/academic-olympiad/pho/examination/`, publisher: "POSN Foundation", accessed: "2026-12-26" },
  ],
  body: [
    { type: "heading", level: 2, text: "Find your POSN centre" },
    { type: "paragraph", text: "Enter through the physics screening exam for POSN Camp 1. The POSN Foundation (สอวน.) works through Bangkok and regional centres (ศูนย์ สอวน.). Students advance from the two POSN camps to the Thailand Physics Olympiad (TPhO). The Institute for the Promotion of Teaching Science and Technology, or IPST (สสวท.), runs the subsequent selection for Thailand's International Physics Olympiad (IPhO) team.", cite: ["path"] },
    { type: "paragraph", text: "For academic year 2569 (2026), physics applicants had to be Thai nationals, study at an institution in Thailand, be in Mathayom 3 to 6 (ม.3 ถึง ม.6) or equivalent when applying, and be no older than 19 on 30 June of the application year. Check the next eligibility notice before applying in a later year.", cite: ["eligibility"] },
    { type: "paragraph", text: "Ask your school which centre covers its location, then use that centre's application notice. At Silpakorn University in 2569, registration and payment ran from 1 to 31 July. The fee was 100 baht per subject, and the written test location was assigned by the school's province. Use your own centre's portal for deadlines, documents, fees and admission card instructions.", cite: ["centre"] },
    { type: "heading", level: 2, text: "Camp 1 screening and Camp 2" },
    { type: "paragraph", text: "The 2569 Camp 1 physics screening was on 30 August 2026. POSN's published format was about 30 questions in three hours, with ten eight-option multiple-choice questions and twenty short answers. The syllabus covered mechanics, electric and magnetic fields, circuits, heat transfer, optics and sound. Use the notice for the year you enter before relying on that format or its exam day rules.", cite: ["screening", "exam-day"] },
    { type: "paragraph", text: "Camp 1 (ค่าย 1) takes students who pass the screening. Students who pass the next selection progress to Camp 2 (ค่าย 2). The regular route to TPhO is to clear both camps and be selected to represent a centre. Ask your coordinator for the camp dates and how your centre chooses its national representatives.", cite: ["path", "statute"] },
    { type: "heading", level: 2, text: "National competition and IPST selection" },
    { type: "paragraph", text: "POSN lists the 26th TPhO (การแข่งขันฟิสิกส์โอลิมปิกระดับชาติ) for 28 March to 2 April 2570 (2027) at King Mongkut's University of Technology North Bangkok. The published national rules call for a four-hour theory paper with three problems and a separate four-hour practical with one or two tasks. Theory and practical marks are weighted 30 to 20.", cite: ["calendar", "statute"] },
    { type: "paragraph", text: "The revised TPhO charter allows former IPST trainees who missed the next selection round of 15 and are still in Mathayom 6 or below to seek entry to the next national contest through IPST. It also allows centres to decide whether eligible previous representatives and reserves may return to POSN Camp 2 or sit its final exam. A separate POSN notice confirms 2027 national places for the named former IPST Camp 1 trainees who missed IPST Camp 2.", cite: ["statute", "return"] },
    { type: "paragraph", text: "Under the published TPhO rules, the national top 25 move into IPST's international selection programme. The number IPST takes varies. Its account of the 2025 cycle describes about 30 students in the first training and selection round (การอบรมคัดเลือก) and about 15 in the second, with advanced theory and laboratory work. It describes choosing eight students for the Asian Physics Olympiad (APhO, ฟิสิกส์โอลิมปิกระดับทวีปเอเชีย), then narrowing the group to five for IPhO after APhO. The 2026 delegation reports confirm eight at APhO and five at IPhO. IPST lists its two physics rounds in October and January. On that timetable, the March 2027 contest would feed training from October 2027 and the 2028 team. Check IPST's invitation for the applicable cycle.", cite: ["statute", "training", "apho", "team"] },
    { type: "heading", level: 2, text: "Prepare for screening, theory and the lab" },
    { type: "paragraph", text: "Use a school physics text and work the POSN syllabus topic by topic before sitting a full three-hour screening paper. Vectors and trigonometry matter for flight and circular motion. For a sound echo question, draw the outgoing and returning paths and identify where the factor of two enters before using the time delay. For short answers, practise reporting a value with its unit. The POSN archive separates Camp 1 screening papers (ข้อสอบคัดเลือกค่าย 1 สอวน.) from national papers.", cite: ["screening", "papers"] },
    { type: "paragraph", text: "For national theory, our suggestion is selected chapters of Young and Freedman's University Physics to bridge from school exercises to the longer POSN papers. Practise building a model across several parts. One example is a floating block with a load attached. Write the buoyancy condition before and after the load is submerged and identify which displaced volumes change. When marking a past paper, list your assumptions and check each one." },
    { type: "paragraph", text: "For the practical, one example from Physcratic is to measure refraction with a transparent block. Measure angles from the normal, vary the incidence angle and plot the sine of incidence against the sine of refraction. Estimate the refractive index from the slope. Repeat measurements, then check whether a shifted normal or thick pencil marks could account for the scatter or a nonzero intercept. Practise timing the setup, data collection and write-up as one session before trying an international experimental paper." },
    { type: "guideLink", slug: "physics-olympiad-books-and-resources", label: "Physics Olympiad textbooks" },
    { type: "siteLink", href: "/problems/archive", label: "Olympiad Archive" },
  ],
};
