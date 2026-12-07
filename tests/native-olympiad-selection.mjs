// Which keyed problems the native browser test opens. Pure, so tests/native-olympiad-selection.test.ts can prove the rules.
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
