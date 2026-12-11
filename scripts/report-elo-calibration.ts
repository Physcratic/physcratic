import { season, seeds } from "./elo-calibration";
const runs = (["independent", "scaled"] as const).flatMap(rubric => seeds.map(seed => season(seed, rubric)));
if (process.argv.includes("--json")) console.log(JSON.stringify(runs, null, 2));
else for (const rubric of ["independent", "scaled"]) {
  const group = runs.filter(run => run.rubric === rubric);
  console.log(rubric, group.reduce((n, x) => n + x.heldOutPlayerRounds, 0), "held-out player-rounds");
  for (const model of ["current", "weighted"] as const) {
    const metrics = group.map(run => run[model]);
    const avg = (values: number[]) => +(values.reduce((sum, n) => sum + n, 0) / values.length).toFixed(4);
    console.log(model, {
      problemRMSE: avg(metrics.map(m => m.problemRMSE)), contestRMSE: avg(metrics.map(m => m.contestRMSE)),
      bandBias: [0,1,2].map(i => avg(metrics.map(m => m.bandBias[i]))), drift: avg(metrics.map(m => m.drift)),
      smallMove: avg(metrics.map(m => m.smallMove)), newcomer1: avg(metrics.map(m => m.newcomer1)),
      newcomer10: avg(metrics.map(m => m.newcomer10)), peak: Math.max(...metrics.map(m => m.peak)),
    });
  }
  console.log("Weighted wins on problem RMSE", group.filter(r => r.weighted.problemRMSE < r.current.problemRMSE).length, "/", group.length);
}
