# Contest Elo alpha

A rating is a prediction you can revise. Predict a result, observe what happens, and move the estimate by how much the result surprised you.

[Codeforces](https://codeforces.com/blog/entry/102) and [LeetCode](https://leetcode.com/discuss/post/468851/new-contest-rating-algorithm-its-here/) compare expected and actual contest placement. [Chess.com](https://support.chess.com/en/articles/8566476-how-do-ratings-work-on-chess-com) uses Glicko, which also accounts for uncertainty. The common idea is prediction and feedback. A useful estimate can help players find a challenge near their ability. Fairness and flow still depend on the contest itself.

## What Physcratic measures

Start at 1,200. Before a rated contest, freeze each problem's difficulty. Predict the fraction of marks the player will earn on each problem. After the contest, average the actual fractions minus the predictions, multiply by 64, add to the previous rating and round. The result is bounded between 0 and 4,000. Beating expectations raises Elo. Anyone who makes no graded submission sits out the update. Practice has no effect on contest Elo.

Contest place uses total marks. Elo weights each problem equally, regardless of its maximum marks. Global rankings order the latest published Elo for each public contestant. Equal ratings share a rank.

## Local experiment

Run the command at the top of `scripts/simulate-contest-elo.ts` against a disposable authoring test database on port 55434 with the contest schema installed. Seeded answers go through normal registration, submission, grading and finalization. The simulator refuses the shared preview database. Some PostgreSQL-compatible preview servers retain temporary tables across client connections. Only the synthetic result table is saved for the local rankings preview.

With 12 registered, 10 submitted. The perfect score gained 32, zero marks lost 32, and the two absent players stayed unrated. Two players with 7 marks gained 4 and lost 2 respectively. This difference comes from the fraction earned on each problem. One round demonstrates the mechanics. It cannot establish how well the difficulty estimates predict future performances.

## Result corrections

Recalculation preserves the identity and public handle of each surviving result. New results remain private by default. Removing a round recalculates later Elo changes in chronological order. A closed round with no eligible submissions awards no Elo. Repeated result requests for that round do not replay rating history.
