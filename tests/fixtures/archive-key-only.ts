import { expression, numeric, review, type OlympiadKeyEntry } from "../../lib/archive-grading/definitions";

// A made up key for tests only. It is not the official answer to this problem and never goes in lib/olympiad.
export const keyOnlyFixtureId = "apho-2018-t1";
export const keyOnlyFixture: Record<string, OlympiadKeyEntry> = {
  [keyOnlyFixtureId]: {
    referenceNotation: "The boxes use m for the mass, g for gravity and k for the drag constant.",
    parts: [
      { ...numeric("a", "Fixture number", 42, "m/s", { relTol: 0.01 }), sourcePart: "A" },
      { ...expression("b", "Fixture speed", "m*g/k", "m g k", "Use m, g and k.", { positive: ["m", "g", "k"] }), sourcePart: "B" },
      { ...review("c", "Fixture sketch", "Compare your sketch with the worked solution."), sourcePart: "C" },
    ],
  },
};
