# Contest Elo calibration

12 December 2026. Offline experiment for [the contest plan](CONTEST_RANKINGS_PLAN.md). The application still uses v1.

**Recommendation. Keep v1 during the invited pilot and score the marks-weighted candidate privately on the same results.** Neither formula consistently predicted the next round more accurately. The practical difference is how a tie is treated. If total contest marks are to determine Elo for equally rated players on the same paper, the candidate implements that rule directly.

## One real fixture, two interpretations

Both synthetic players in [the original sample](../../lib/design/contest-elo-sample.json) started at 1,200 and scored 7 of 14. Their frozen problems were worth 3, 5 and 6 marks, with difficulties of 900, 1,200 and 1,500.

| Player | Earned marks by problem | Current Elo change | Marks-weighted change |
| --- | --- | ---: | ---: |
| Sample-09 | 2, 5, 0 | +4 | +5 |
| Sample-04 | 1, 2, 4 | −2 | +5 |
| All answers incorrect | 0, 0, 0 | −32 | −27 |
| Perfect result | 3, 5, 6 | +32 | +37 |

The candidate computes actual total marks minus expected total marks, divides by available total marks, then applies the same 64 multiplier, rounding and limits. Expected total marks here were about 5.95, so 7 marks beats expectation under that rule. A registration with no graded submission changes neither model. A one-person field has the same update as a larger field for the same performance.

## Held-out predictions

Each model saw identical contestants, questions and marks within each run. Eight fixed seeds generated 100 rounds each under two rubric assumptions. Rounds 1–70 initialized ratings. On rounds 71–100, predictions were recorded **before** applying that round's result. Updating after each observation models continued play. No parameters were fitted to those rounds. Errors below are root mean square errors in percentage points, averaged across seeds. Each problem counts equally in the problem column. The contest column predicts the fraction of total marks earned.

| Rubric assumption | Held-out player-rounds | Problem error, v1 / candidate | Contest error, v1 / candidate | Seeds favoring candidate on problem error |
| --- | ---: | ---: | ---: | ---: |
| Each mark is an independent check | 4,409 | 25.13 / 25.06 | 18.75 / 18.69 | 5 of 8 |
| Each problem has two checks regardless of its marks | 4,370 | 30.37 / 30.41 | 23.75 / 23.81 | 4 of 8 |

The assumed rubric reverses the average ordering. The largest difference in either aggregate error is 0.07 percentage points. These results do not establish a material predictive advantage or a trustworthy threshold for real players.

## What deserves more attention

- Both models underpredicted earned marks on the 1,800-difficulty problems by about 16–17 percentage points. They overpredicted the 900-difficulty band by about 2 points. Many players started below their simulated skill. The two formulas share this calibration issue.
- Across small fields of up to six active players, average absolute held-out moves were 9.33 versus 8.57 Elo under independent checks and 10.51 versus 10.81 under scaled marks. Constant-skill participants still gained roughly 4.6–4.8 Elo per held-out appearance on average. Starting below skill can produce sustained upward movement.
- Newcomers' mean absolute distance from simulated skill was roughly 347–349 Elo after one rated appearance. Among those reaching ten appearances it was 223–244. This is a diagnostic, and each checkpoint can contain a different set of newcomers.
- Across these seasons the highest observed ratings were 1,899 for v1 and 1,881 for the candidate. Neither reached 2,000 or 2,300 within this schedule. One player started with simulated skill of 2,350, but contestants played only a subset of rounds. This cannot determine a ceiling for a real leaderboard.

## Reproduce and interpret

Run `node --import tsx scripts/report-elo-calibration.ts` for the summary, append `--json` for seed-level metrics, and run `node --import tsx --test tests/elo-calibration.test.ts` for regression checks. No database, accounts, network access or credentials are used.

Each season has 72 players. Eighteen join in round 66, about one sixth improve by two skill points per round, and other skill levels stay fixed. Registered fields cycle through 1, 6, 24 and 48. Each registrant independently has a 12% chance to sit out. Every participant sees three fresh questions worth 2, 6 and 12 marks. Assigned difficulties are sampled from 900, 1,300 and 1,800. Actual difficulty differs by up to 80 points in either direction. Outcomes follow a logistic curve with a 400-point scale. Within each rubric, checks are conditionally independent given player skill and actual difficulty.

These are invented populations. Marks can encode quantity of independent evidence or an organizer's grading convention. Real problems may have correlated parts, time pressure or different topic demands, and real attendance may vary with skill. During the pilot, record the prediction made before each round, compare both models on the same accepted marks, inspect results by rating and difficulty band, and check ratings through ties and corrected rounds before changing any published update.
