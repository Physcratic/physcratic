#!/usr/bin/env node
// Bounded public Production qualification. Uses no session, bypass header or writes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const origin = 'https://physcratic.com';
const [base, commit, extra] = process.argv.slice(2);
assert.ok((base === origin || base === origin + '/') && /^[a-f0-9]{40}$/.test(commit ?? '') && extra === undefined,
  'Supply the public Physcratic URL and a full reviewed serving commit.');

const pdfs = [
  '/corpus/documents/english-ipho-2024-t1-statement/document.pdf',
  '/corpus/documents/eupho-2024-statement/document.pdf',
  '/corpus/2026/ipho-t1/statement.pdf',
];
const sources = [
  ['ipho-2024-t1', '/corpus/english-problems/ipho-2024-t1.json'],
  ['eupho-2024-t2', '/corpus/problems/eupho-2024-t2.json'],
];
const pages = [
  '/problems', '/problems/archive/ipho/2024', '/problems/topics/mechanics',
  '/dashboard/problems/ipho-2024-t1', '/dashboard/problems/eupho-2024-t2',
];
const graphPages = [
  ...pages.slice(3), '/dashboard/problems/arena-the-infinite-v',
  '/learn/ipho-apho-eupho-differences', '/problems/topics/mechanics',
];

const sha256 = value => createHash('sha256').update(value).digest('hex');
const sourceHash = path => sha256(readFileSync(new URL('../public' + path, import.meta.url)));
let passed = 0;
let failed = 0;
async function get(path) {
  const response = await fetch(origin + path, {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: { 'user-agent': 'PhyscraticSmoke/1.0 (+https://physcratic.com)' },
  });
  assert.equal(response.status, 200, 'Unexpected HTTP status.');
  return response;
}
async function check(path, verify) {
  try {
    await verify(await get(path));
    passed++;
    console.log('PASS', path);
  } catch (error) {
    failed++;
    console.error('FAIL', path, error.message);
  }
}

const health = await (await get('/api/health')).json();
assert.ok(health.ok === true && health.version === commit.slice(0, 7), 'Unexpected serving commit.');
passed++;
console.log('PASS /api/health', health.version);

for (const path of pdfs) {
  await check(path, async (response) => {
    assert.match(response.headers.get('content-type') ?? '', /^application\/pdf\b/i);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal(sha256(bytes), sourceHash(path), 'PDF differs from the reviewed public file.');
  });
}
for (const [problemId, path] of sources) {
  await check('/api/submission-info/' + problemId, async (response) => {
    assert.match(response.headers.get('cache-control') ?? '', /(?:^|[ ,])no-store(?:$|[ ,])/i);
    const data = await response.json();
    assert.ok(data.problemId === problemId, 'Unexpected submission problem ID.');
    assert.equal(data.problemVersion, sourceHash(path), 'Submission source differs from the reviewed version.');
    assert.ok(Object.keys(data).sort().join(',') === 'gradingEnabled,parts,problemId,problemVersion,ratedEnabled,rating',
      'Unexpected submission metadata fields.');
  });
}
for (const path of pages) {
  await check(path, async (response) => {
    const html = await response.text();
    const head = /<head[\s>][\s\S]*?<\/head>/i.exec(html)?.[0] ?? '';
    const canonical = (head.match(/<link\b[^>]*>/gi) ?? []).find(tag => /\brel=["']canonical["']/i.test(tag));
    assert.equal(/\bhref=["']([^"']+)["']/i.exec(canonical ?? '')?.[1], origin + path, 'Wrong canonical URL.');
    assert.match(html, /<h1(?:\s[^>]*)?>/i, 'Missing server-rendered heading.');
    const robots = (head.match(/<meta\b[^>]*>/gi) ?? []).filter(tag => /\bname=["']robots["']/i.test(tag)).join('');
    assert.doesNotMatch(robots, /\bnoindex\b/i);
    if (path === pages[4]) assert.ok(html.includes(`href="${pdfs[1]}`), 'Missing PDF-only reader link.');
  });
}
function verifyPublicUrls(xml) {
  assert.match(xml, /<urlset(?:\s|>)/, 'Unexpected static sitemap format.');
  for (const path of pages.slice(0, 3)) {
    assert.ok(xml.includes(`<loc>${origin}${path}</loc>`), 'Missing public sitemap URL.');
  }
}
await check('/sitemap.xml', async (response) => {
  const xml = await response.text();
  if (/<sitemapindex(?:\s|>)/.test(xml)) {
    assert.ok(xml.includes(`<loc>${origin}/sitemap-static.xml</loc>`), 'Missing static sitemap.');
  } else {
    verifyPublicUrls(xml);
  }
});
await check('/sitemap-static.xml', async (response) => verifyPublicUrls(await response.text()));
for (const page of graphPages) {
  await check(page + '/opengraph-image', async (response) => {
    assert.match(response.headers.get('content-type') ?? '', /^image\/png\b/i);
    const png = Buffer.from(await response.arrayBuffer());
    assert.ok(png.length > 45, 'Incomplete PNG.');
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.toString('ascii', 12, 16), 'IHDR');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], 'Wrong Open Graph dimensions.');
    assert.equal(png.subarray(-8, -4).toString('ascii'), 'IEND', 'Incomplete PNG.');
  });
}

console.log(`Public corpus smoke: ${passed} passed, ${failed} failed, serving commit ${health.version}`);
if (failed) process.exitCode = 1;
