# Contests, Elo and rankings implementation plan

12 December 2026. Local planning document. The sequence and defaults below are proposals. No production activation is authorized.

## Product contract

- **Contest place** answers “How did I do in this round?” Rank participants by total marks, including partial credit. Equal totals share a place (1, 2, 2, 4). Do not break ties by speed. Use a stable secondary order purely for display.
- **Elo** answers “How well do I usually perform on live rated physics problems?” Start at 1,200 internally. A player with no rated result sees “Not rated yet.” Only eligible performances in live rated rounds change Elo. Freeze whole-problem difficulty, subpart marks, grading keys and the model version before the round opens.
- **Global rank** answers “Where does my current Elo stand among players who chose to appear?” Equal public Elo shares a rank. Searching and paging must preserve global positions. An unlisted contestant still receives their own result.
- Keep the alpha labels. Keep solo practice, archive replays and unrated rounds outside player Elo. Defer anti-cheat, separate practice ratings, seasons, divisions and prizes. Identity checks, deadline enforcement and private answer keys remain essential.

## Baseline to build on

The [local contest flow](COMPETITION_LOCAL_FLOW.md) already supports organizer drafts, publication, joining, a timed room, checked submissions and result review. The [Elo alpha](CONTEST_ELO_ALPHA.md) already includes weighted subparts, frozen difficulties, chronological replay and tied ranks. Its current correction path preserves existing event handles. An ended empty round returns without replaying history. These are regression cases, not features to rebuild.

The local sample deliberately gives synthetic players public handles. It does not implement a real player's publication choice. The rankings route already exists independently of the development-only screen. Audit that boundary first. Existing evidence is local and does not qualify a public deployment.

## Ordered delivery

| Batch | Deliverable | Evidence required to finish |
| --- | --- | --- |
| 1. Bound public reads | Align Rankings UI and API exposure. Define independent controls for contest discovery, participation, Elo writes and public standings. Apply a shared request budget to anonymous rankings reads. Recheck and patch the previously flagged Next.js and cross-spawn versions. | With public rankings disabled, a direct request cannot read ranking data or require the new database bindings. With it enabled, valid reads succeed, limits return retry guidance, and private fields are absent. Production dependency audit is rerun and remaining findings are assessed. |
| 2. Finish unrated contests | Make the full organizer and participant journeys usable with Elo off. Publish entry rules, schedule, duration and scoring before registration. Separate fresh rated material from public archive material. | A verified participant can join, disconnect, return, submit near the cutoff and review confirmed marks. An organizer can cancel a scheduled round. Cancellation and an ordinary unrated finish produce no rating events. |
| 3. Qualify Elo | Compare the current model with a marks-weighted alternative on the same held-out rounds. Build a private result breakdown and a results-finalized state independent of the browser that requests it. | Produce the calibration report below. A completed round finalizes without a participant opening the results page. Repeated, simultaneous and interrupted finalization converge on identical events, including for a round with zero graded submissions. |
| 4. Publish rankings by choice | Offer an explicit public-handle opt-in, rename and withdrawal. Use that current preference consistently across new rounds and corrections. Keep personal history available privately. | A two-round fixture includes a public player, a private player, ties and a withdrawal. Search, pagination, replay, cached results and account deletion respect current visibility. Removing a latest public result cannot reveal an older handle after withdrawal. |
| 5. Rehearse and release in stages | Exercise the hosted path with synthetic accounts and operator recovery. Seek separate approval for public unrated contests first, invited rated rounds second and public rankings last. | Exact-head CI, disposable database checks, keyboard and phone review, a deadline load test, and a rollback rehearsal pass. No flag, grant, migration or deployment changes in production without explicit approval. |

## Contest rules and journeys

**Organizer.** Create in Studio, choose rated or unrated, select problems, preview the participant view, then publish. For rated rounds, use fresh problems with reviewed answer keys, available marks and difficulties from authorized authors. Show local time with the time zone and provide UTC. At publication, record immutable revisions. Before anyone joins, define late registration, retry rules and what happens if a problem is invalid. Proposed alpha default: retain existing open registration until close when enabled, and count each subpart's earned marks only once. List exactly which answers are automatically graded.

**Participant.** Browse as a guest. Show the entry requirement when joining. In the room, prioritize time remaining, problem statement, answer fields and the last confirmed receipt. Use database acceptance time to decide the cutoff. Preserve a typed answer through a transient failure and reuse the same request key after a lost receipt. At close, stop accepting new answers and distinguish “Results pending” from “No submission.” Anyone who submits a graded but incorrect answer participated and can lose Elo. Anyone with no graded submission gets no rating event.

**Correction.** Freeze the original inputs. An authorized organizer reports a defect and records a reason. Start with the existing whole-round exclusion. Add per-problem invalidation only after a tested scoring and regrading policy exists. For a correction, preview affected marks and ratings, recompute later events in chronological order, publish one consistent revision and show affected players what changed. A correction must never silently change a public handle or grant publication consent.

## How to choose the Elo model

Preserve v1 while testing. For a player rated R facing a problem of difficulty D, v1 predicts a fraction of marks of 1 / (1 + 10^((D-R)/400)). Average each problem's earned fraction minus its prediction, multiply by 64, add to R, round once and bound to 0–4,000. Once a player has a graded submission, unattempted problems contribute zero earned marks.

Compare two hypotheses before adjusting the scale:

1. **One vote per problem (current).** A short problem and a long problem contribute equally. This can reward different distributions of partial credit even when total marks tie.
2. **One vote per available mark (candidate).** Weight each problem's residual by its maximum marks. Players with the same prior Elo, same problem set and equal total marks then receive equal updates. The tradeoff is that organizers give a problem more rating influence when they assign it more marks.

Use expected versus actual contest placement only as a diagnostic for now. Placement alone discards evidence from the problem difficulties and is unstable with very small fields. Keep versioned inputs and replay fixtures so a formula change can be evaluated without rewriting historical results.

**Experiment.** Run fixed-seed seasons in a disposable database. Vary skill levels, field size, absences, ties, partial credit, newcomers, repeat participants, improvement over time, and misestimated problem difficulties. Include single-participant and all-zero rounds. Use multiple seeds and reserve later rounds for evaluation. Compare next-round prediction error, predicted versus earned marks by difficulty band, rating drift for unchanged skill, newcomer convergence, and movement after one unusually good or bad round. Also compare results for the two 7-mark players in the original sample. Measure the early 2,000 range and exceptional 2,300 target as calibration observations, never as quotas.

**Decision.** Prefer the simpler model if differences are inconclusive. Change v1 only if the candidate improves the intended fairness rule without a material loss in predictive accuracy or unstable movement in small fields. Publish numerical comparisons and examples, and distinguish synthetic evidence from observed performance during an invited pilot. Introduce uncertainty or a provisional player label only if that pilot shows a concrete need.

## Rankings, integrity and operations

- Keep per-round standings distinct from the global Elo table. Show rank, public handle, latest Elo, last change and number of rated contests. Offer personal result details explaining marks, prior Elo, change and new Elo. Never publish email, internal IDs, attempts, raw submissions or private draft media.
- Define publication eligibility centrally and resolve handles from explicit consent. If caching standings, include a publication revision and invalidate on withdrawal, correction and deletion. Display the last successful update. A failed read must not become an empty leaderboard.
- Separate private accepted submissions, round snapshots, finalization state, versioned rating events and the public standings view. Use existing tables where they fit. Add durable job or finalization records only with a migration tested on disposable PostgreSQL. Make retries safe with unique event identities and serialized corrections. Normal result reads should eventually avoid full-history recomputation.
- Test role and session boundaries, organizer ownership, private statement and key embargoes, registration and deadline races, duplicate requests, score aggregation and correction order. Monitor accepted versus rejected submissions, grading errors, finalization lag, replay duration, rankings latency and database contention. Logs must omit answer keys and private answers.
- Before the pilot, choose a realistic peak audience and measure the closing minute under that load. Require zero lost acknowledged submissions, zero duplicate rating events and no public private fields. Record latency and backlog targets against pilot capacity. If rating publication fails, pause publication, keep acknowledged receipts and show results pending. Rehearse restoring the last consistent standings revision without deleting submissions.

## First implementation ticket

Start with Batch 1. Trace every public standings reader, including direct API access. Write tests for disabled, private-only, enabled, rate-limited and database-unavailable states. Add the production-off server gate before importing database-backed services, reuse the project's shared limits, and verify the local preview still works. Ship the dependency patches in a separate focused change. No decision on Elo math is needed to start either ticket.

## Local contest and rankings integration (12 December 2026)

- Rankings reads now follow the development-only UI gate before database imports. The existing rateLimit table provides one atomic allowance of 120 valid requests per minute across preview processes. It is a capacity limit for the whole preview. One busy client can consume it. Choose and load-test a fair public policy before launch.
- An on-demand [local reconciliation command](CONTEST_FINALIZATION.md) finds eligible missing rating events without waiting for a results-page visit. It does not install a scheduler or enable production.
- [Elo calibration](ELO_CALIBRATION.md) compared two models on 8,779 held-out synthetic player-rounds. Keep v1 pending pilot evidence. The marks-weighted candidate gives equal changes for equal marks at the same prior rating on the same paper.
- The pnpm manifest and lockfile select Next.js and eslint-config-next 15.5.29 and cross-spawn 7.1.1. Production dependency audit reported no known vulnerabilities. The running local preview was left on its installed runtime during parallel work.
- Next: rehearse an unrated round end to end, design opt-in handle publication and withdrawal, and qualify scheduled finalization and read capacity before any production release. No production changes authorized or performed.
