import type { TestContext } from "node:test";

/** Open the real publication gates for this isolated test only. */
export function enableContestParticipation(t: TestContext) {
  for (const name of ["PHYSCRATIC_PUBLIC_CONTESTS", "PHYSCRATIC_CONTEST_PARTICIPATION"]) {
    const previous = process.env[name];
    process.env[name] = "1";
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}
