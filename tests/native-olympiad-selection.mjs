// Which keyed problems the native browser test opens, and how CI splits them into shards. Pure, so
// tests/native-olympiad-selection.test.ts can prove the rules.
// A key or definition change changes that problem's generated grading or record file, so those files name it.
// Grading code, the grade route and the answer UI change no version hash, so a change to any of them opens every problem.
export const fixedSample = ['eupho-2018-t1','eupho-2018-t2','eupho-2022-t3','ipho-2012-t2','ipho-2010-t2','apho-2012-t1','apho-2012-t3','apho-2014-t2'];
export const fullRunPaths = [
  'lib/archive-grading.ts', 'lib/archive-grading/', 'lib/archive-grading-contracts.ts', 'lib/archive-grading-request.ts',
  'lib/archive-grade-rate-limit.ts', 'lib/answer-reader.ts', 'lib/sampled-check.ts', 'app/api/archive-grade/',
  'components/physics/archive-answer-panel.tsx', 'components/physics/answer-check-form.tsx', 'components/physics/imported-problem-reader.tsx',
  'tests/native-olympiad.browser.mjs', 'tests/native-olympiad-harness.tsx', 'tests/native-olympiad-selection.mjs',
];
const recordFile = /^public\/corpus\/(?:grading|problems|english-problems)\/((?:ipho|apho|eupho)-\d{4}-t\d+)\.json$/;
/**
 * files: the paths changed against the base, or null when the diff could not be read.
 * Returns the definitions to open and the reason, for the log.
 */
export function selectKeyedProblems({ files, definitions, nativeIds, all = false }) {
  if (all) return { selected: definitions, reason: 'every keyed problem was asked for' };
  if (files === null) return { selected: definitions, reason: 'the diff against the base could not be read' };
  const trigger = files.find(f => fullRunPaths.some(p => p.endsWith('/') ? f.startsWith(p) : f === p));
  if (trigger) return { selected: definitions, reason: 'grading code or answer UI changed: ' + trigger };
  const changed = new Set(files.map(f => recordFile.exec(f)?.[1]).filter(Boolean));
  const firstKeyOnly = definitions.find(d => !nativeIds.has(d.problemId));
  return {
    selected: definitions.filter(d => fixedSample.includes(d.problemId) || changed.has(d.problemId) || d === firstKeyOnly),
    reason: 'fixed sample, first key only problem and changed problems: ' + ([...changed].join(' ') || 'none'),
  };
}

// The selected problems run in parallel shards. A shard gets about this many problems, and the shard count stays between 1 and maxShards.
// One problem takes about 20 seconds for both sessions, so a full shard runs about 12 minutes plus setup.
export const problemsPerShard = 36;
export const maxShards = 8;
export const sessions = ['verified', 'guest'];
export function shardCount(n) {
  if (!Number.isInteger(n) || n < 1) throw new Error('A sweep needs at least one problem, got ' + n);
  return Math.min(maxShards, Math.ceil(n / problemsPerShard));
}
/** Deals the ids round robin by index, so shard k (1 based) gets ids k-1, k-1+total and so on. */
export function shardKeyedProblems(ids, total = shardCount(ids.length)) {
  if (new Set(ids).size !== ids.length) throw new Error('A problem id is listed twice');
  return Array.from({ length: total }, (_, k) => ids.filter((_, i) => i % total === k));
}
/** The plan the shard jobs and the final check share. */
export function planSweep(ids, reason) {
  const total = shardCount(ids.length);
  return { reason, ids, total, shards: shardKeyedProblems(ids, total).map((shardIds, k) => ({ shard: k + 1, ids: shardIds })) };
}
/** The ids one shard runs, read from the plan. Throws when the shard is not in it. */
export function shardIds(plan, shard) {
  const entry = plan?.shards?.find(s => s.shard === shard);
  if (!entry || shard > plan.total) throw new Error('Shard ' + shard + ' is not in the sweep plan');
  return entry.ids;
}
/**
 * results: one { shard, session, ids, checks } per shard and session that passed.
 * Returns the problems found, empty when every planned problem ran exactly once in each session.
 */
export function checkSweepResults(plan, results) {
  const problems = [];
  const planned = plan.shards.flatMap(s => s.ids);
  if (plan.shards.length !== plan.total) problems.push('the plan has ' + plan.shards.length + ' shards, expected ' + plan.total);
  if (planned.length !== new Set(planned).size) problems.push('the plan lists a problem in two shards');
  if ([...planned].sort().join() !== [...plan.ids].sort().join()) problems.push('the shards do not cover the selected problems exactly');
  for (const session of sessions) {
    const ran = [];
    for (const { shard, ids } of plan.shards) {
      const found = results.filter(r => r.shard === shard && r.session === session);
      if (found.length === 0) { problems.push('shard ' + shard + ' has no passing ' + session + ' result'); continue; }
      if (found.length > 1) problems.push('shard ' + shard + ' reported ' + session + ' ' + found.length + ' times');
      if (found[0].ids.join() !== ids.join()) problems.push('shard ' + shard + ' ran different ' + session + ' problems than planned');
      if (!(found[0].checks > 0)) problems.push('shard ' + shard + ' reported no ' + session + ' checks');
      ran.push(...found[0].ids);
    }
    const missing = plan.ids.filter(id => !ran.includes(id));
    if (missing.length) problems.push(session + ' never ran ' + missing.join(' '));
    if (ran.length !== new Set(ran).size) problems.push(session + ' ran a problem twice');
  }
  const unknown = results.filter(r => !plan.shards.some(s => s.shard === r.shard) || !sessions.includes(r.session));
  if (unknown.length) problems.push(unknown.length + ' results name a shard or session outside the plan');
  return problems;
}
