// Axe reads colours from the page as it is at that moment. A badge or button with a colour transition can be read
// half way through it, which once gave 4.19:1 on a badge and 4.35:1 on a toggle that are fine at rest. Before each
// axe run this waits for the page's finite animations and transitions to finish, with a short limit. Endless
// animations, such as a loading spinner, are not waited for. Thresholds, rules and exclusions are unchanged.

/** Waits until every finite animation and transition on the page has finished, or `timeout` milliseconds have passed. */
export async function settleAnimations(page, timeout = 2000) {
  await page.evaluate(async (limit) => {
    const finite = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    if (!finite.length) return;
    // A cancelled animation rejects its promise. That counts as finished too.
    await Promise.race([Promise.allSettled(finite.map((a) => a.finished)), new Promise((resolve) => setTimeout(resolve, limit))]);
  }, timeout);
}

/** Makes every `analyze()` of this AxeBuilder class wait for the page to settle first. Calling it twice changes nothing. */
export function settleAxe(AxeBuilder) {
  const analyze = AxeBuilder.prototype.analyze;
  if (analyze.settles) return AxeBuilder;
  async function settled(...args) {
    await settleAnimations(this.page);
    return analyze.apply(this, args);
  }
  settled.settles = true;
  AxeBuilder.prototype.analyze = settled;
  return AxeBuilder;
}
