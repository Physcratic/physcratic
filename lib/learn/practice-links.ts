/**
 * The specific problems each guide sends readers to at its end, by problem id. These are real problem pages, so the
 * guide links to the problems it is about and not only to the library. A test checks that every id is an indexable
 * problem page and that every guide has at least two.
 */
export const practiceProblemIds: Readonly<Record<string, readonly string[]>> = {
  "osn-physics-indonesia-ipho": ["arena-the-invisible-brake", "arena-the-phantom-charge", "ipho-2025-t1"],
  "f-ma-usapho-us-ipho": ["arena-cat-on-a-plank", "arena-hosing-the-wall", "ipho-2016-t1"],
  "nsep-inpho-india-ipho": ["arena-insulating-a-shed-wall", "arena-the-gas-with-elbows", "eupho-2022-t2"],
  "bpho-uk-ipho": ["arena-electron-and-photon-wavelengths", "arena-light-and-heavy-strings-joined", "ipho-2019-t1"],
  "posn-thailand-physics-olympiad-ipho": ["arena-buoy-in-still-water", "arena-mind-the-gap", "ipho-2023-t3"],
  "asi-physics-australia-ipho": ["arena-the-invisible-brake", "arena-the-phantom-charge", "ipho-2025-t1"],
  "bdpho-bangladesh-ipho": ["arena-mind-the-gap", "arena-the-gas-with-elbows", "ipho-2016-t1"],
  "cap-prize-exam-canada-ipho": ["arena-cat-on-a-plank", "arena-hosing-the-wall", "ipho-2009-t1"],
  "ofm-malaysia-ipho": ["arena-the-phantom-charge", "arena-buoy-in-still-water", "ipho-2024-t1"],
  "sjpo-spho-singapore-ipho": ["arena-electron-and-photon-wavelengths", "arena-light-and-heavy-strings-joined", "ipho-2023-t3"],
  "mechanics-olympiad-problem-solving": ["ipho-2016-t1", "ipho-2009-t1", "arena-the-invisible-brake"],
  "start-preparing-physics-olympiad": ["arena-the-invisible-brake", "arena-the-phantom-charge", "ipho-2025-t1"],
  "ipho-apho-eupho-differences": ["ipho-2025-t1", "apho-2025-t1", "eupho-2025-t1"],
  "how-olympiad-solutions-are-marked": ["arena-the-invisible-brake", "arena-the-gas-with-elbows", "ipho-2025-t3"],
  "physics-olympiad-books-and-resources": ["arena-the-string-that-answered-back", "arena-the-bubble-treaty", "ipho-2024-t1"],
  "how-to-use-physcratic": ["arena-the-invisible-brake", "arena-the-infinite-v", "arena-mind-the-gap"],
  "how-to-write-a-problem": ["arena-mind-the-gap", "arena-the-phantom-charge"],
};
