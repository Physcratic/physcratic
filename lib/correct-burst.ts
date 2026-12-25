/**
 * When to celebrate a correct answer: a check the person just asked for came back with at least one part correct that was not correct before.
 * Results that load by themselves, for example a saved attempt, never count, and neither does checking the same correct answer again.
 */
export class CorrectBurst {
  private asked = false;
  private before = new Set<string>();
  /** The person pressed Check. `correct` is every part that is correct already. */
  ask(correct: Iterable<string>) {
    this.asked = true;
    this.before = new Set(correct);
  }
  /** The check failed or was refused, so whatever loads later is not its answer. */
  cancel() {
    this.asked = false;
  }
  /** Results arrived. True when this is the moment to celebrate. */
  settle(results: readonly { partId: string; status: string }[]): boolean {
    if (!this.asked) return false;
    this.asked = false;
    return results.some((item) => item.status === "correct" && !this.before.has(item.partId));
  }
}
