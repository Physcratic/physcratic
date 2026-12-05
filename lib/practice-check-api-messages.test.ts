import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createPracticeCheckApi, type PracticeCheckAction } from './practice-check-api';
import { practiceCatalogWithLegacyFixture as fixtureCatalog } from '../tests/fixtures/practice-catalog';
import { gradeArchiveAnswers } from './archive-grading';

/**
 * The words each saved-check failure gives, without a database. The pool answers just enough SQL for each branch.
 * lib/practice-check-api.test.ts covers the real database behaviour.
 */
const numeric = fixtureCatalog().find((entry) => entry.metadata.problemId === 'incline')!;
type Rate = { requests: number; submissions: number };
type Fake = { rate?: Rate; existing?: Record<string, unknown>; daily?: number; failOnConnect?: boolean };

function fakePool(fake: Fake): Pool {
  const client = {
    async query(text: string) {
      if (text.startsWith('SELECT * FROM practice_check_attempt WHERE user_id=$1 AND idempotency_key')) return { rows: fake.existing ? [fake.existing] : [] };
      if (text.startsWith('SELECT count(*)')) return { rows: [{ total: fake.daily ?? 0 }] };
      return { rows: [] };
    },
    release() {},
  };
  return {
    async query() { return { rows: [fake.rate ?? { requests: 1, submissions: 1 }] }; },
    async connect() { if (fake.failOnConnect) throw new Error('PRIVATE_DATABASE_DETAIL'); return client; },
  } as unknown as Pool;
}

const user = { id: 'user-1', emailVerified: true };
function input() { return { problemId: 'incline', version: numeric.metadata.version, answers: [{ partId: 'answer', latex: '4.9' }], idempotencyKey: randomUUID() }; }
function request(body?: unknown, options: { account?: string; type?: string; query?: string; method?: string } = {}) {
  return new Request('https://physcratic.test/api' + (options.query ?? ''), {
    method: options.method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { 'content-type': options.type ?? 'application/json', 'X-Practice-Account': options.account ?? user.id },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
async function said(fake: Fake, action: PracticeCheckAction, req: Request, who: typeof user | null = user, origin = true) {
  const api = createPracticeCheckApi({ pool: fakePool(fake), user: async () => who, origin: () => origin, catalog: fixtureCatalog, grade: gradeArchiveAnswers });
  const response = await api(action, req);
  return { status: response.status, ...(await response.json()) as { error: string; saveState?: string } };
}
const reload = 'Reload the page and try again.';

test('a request from an old or broken page asks for a reload, whatever the technical cause', async () => {
  assert.deepEqual(await said({}, 'submit', request(input()), user, false), { status: 403, error: reload, saveState: 'unconfirmed' });
  assert.deepEqual(await said({}, 'submit', request(undefined, { method: 'GET' })), { status: 405, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'history', request(input(), { method: 'POST' })), { status: 405, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'progress', request(undefined, { query: '?x=1' })), { status: 400, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'history', request(undefined, { query: '?a=1&a=2' })), { status: 400, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'history', request(undefined, { query: '?unknown=1' })), { status: 400, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'history', request(undefined, { query: '?after=%21' })), { status: 400, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'history', request(undefined, { query: '?after=abc' })), { status: 400, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'submit', request(input(), { type: 'text/plain' })), { status: 415, error: reload, saveState: 'rejected' });
  assert.deepEqual(await said({}, 'submit', request('{')), { status: 400, error: reload, saveState: 'rejected' });
});

test('a body over the byte limit asks for shorter answers', async () => {
  assert.deepEqual(await said({}, 'submit', request(' '.repeat(70_000))), { status: 413, error: "That's too much to check at once. Shorten your answers.", saveState: 'rejected' });
});

test('signed out: a save asks to sign in to save, a read asks to sign in to see', async () => {
  assert.deepEqual(await said({}, 'submit', request(input()), null), { status: 401, error: "You've been signed out. Sign in again to save this check.", saveState: 'unconfirmed' });
  assert.deepEqual(await said({}, 'history', request(), null), { status: 401, error: "You've been signed out. Sign in again to see your saved checks.", saveState: 'unconfirmed' });
});

test('another account in another tab asks for a reload', async () => {
  assert.deepEqual(await said({}, 'submit', request(input(), { account: 'someone-else' })), { status: 409, error: 'You signed in as someone else in another tab. Reload this page to continue.', saveState: 'rejected' });
});

test('the per-minute limit: a save says it will be tried again, a read does not', async () => {
  const busy = { rate: { requests: 999, submissions: 999 } };
  assert.deepEqual(await said(busy, 'submit', request(input())), { status: 429, error: "Too many checks in a minute. We'll try saving again shortly.", saveState: 'unconfirmed' });
  assert.deepEqual(await said(busy, 'history', request()), { status: 429, error: 'Too many checks in a minute. Try again in a minute.', saveState: 'unconfirmed' });
});

test('the daily save limit points to Check without saving', async () => {
  assert.deepEqual(await said({ daily: 10_000 }, 'submit', request(input())), { status: 429, error: "You've reached today's limit for saved checks. You can still check without saving.", saveState: 'unconfirmed' });
});

test('a retry key that belongs to other answers says it got mixed up', async () => {
  const body = input();
  const other = { id: randomUUID(), user_id: user.id, kind: 'practice', problem_id: 'incline', version: body.version, answers: [{ partId: 'answer', latex: '5' }], results: [], created_at: new Date() };
  assert.deepEqual(await said({ existing: other }, 'submit', request(body)), { status: 409, error: 'Something got mixed up saving this. Reload the page and check again.', saveState: 'rejected' });
});

test('a save that fails inside says it was not saved and leaks nothing', async () => {
  const result = await said({ failOnConnect: true }, 'submit', request(input()));
  assert.deepEqual(result, { status: 503, error: "We couldn't save this check.", saveState: 'unconfirmed' });
});
