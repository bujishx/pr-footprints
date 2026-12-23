import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkBatch, nextBatch, releaseMarkdown, releaseReport } from '../src/release-report.mjs';

const profile = JSON.parse(readFileSync(new URL('../assets/bujishx.json', import.meta.url)));
const pending = () => releaseReport({ ...profile, releaseSample: undefined });
const mock = (data, status = 200) => new Response(JSON.stringify(data), { status });

test('the public sample only exports verified PRs, releases and comparison links', () => {
  const rows = releaseReport(profile);
  assert.equal(rows.length, profile.prs.filter((r) => r.state === 'merged').length);
  assert.equal(nextBatch(rows).length, 0);
  const links = releaseMarkdown(rows, true).split('\n');
  assert.ok(links.length >= 1);
  let matched = 0;
  for (const { check, pr } of rows) {
    assert.ok(check);
    if (check.status !== 'confirmed') continue;
    const base = 'https://github.com/' + pr.repo;
    assert.ok(check.compareUrl.startsWith(base + '/compare/' + check.commit + '...refs/tags/'));
    assert.ok(check.releaseUrl.startsWith(base + '/releases/tag/'));
    assert.ok(
      links.some(
        (link) =>
          link.includes(pr.url + ')') &&
          link.includes(check.compareUrl) &&
          link.includes(check.releaseUrl),
      ),
    );
    matched++;
  }
  assert.equal(links.length, matched);
  assert.equal(releaseMarkdown(pending(), false), '');
});

test('a tag cannot add an unsolicited link to exported Markdown', () => {
  const row = releaseReport(profile)[0];
  row.check = { ...row.check, tag: 'v1](evil)[<img>' };
  const md = releaseMarkdown([row], false);
  assert.match(md, /提交对比/);
  assert.ok(md.includes('v1\\](evil)\\[\\<img\\>'));
});

test('checks three at a time, skips earlier checks and keeps independent lookups separate', async () => {
  const rows = pending(),
    batch = nextBatch(rows);
  assert.equal(batch.length, 3);
  const events = [];
  await checkBatch(batch, { fetchImpl: async () => mock([]), onProgress: (i) => events.push(i) });
  assert.deepEqual(events, [0, 1, 2]);
  assert.ok(batch.every((r) => r.check.status === 'waiting'));
  assert.equal(nextBatch(rows)[0], rows[3]);
  assert.ok(pending().every((row) => !row.check));
});

test('a rate limit stops the batch at the first affected row and permits retry', async () => {
  const rows = nextBatch(pending());
  let calls = 0;
  const result = await checkBatch(rows, {
    fetchImpl: async () => (++calls === 1 ? mock([]) : mock({}, 429)),
  });
  assert.equal(result, 'limited');
  assert.equal(calls, 2);
  assert.equal(nextBatch(rows).length, 2);
  assert.ok(rows[0].checkedAt);
  assert.equal(rows[1].checkedAt, null);
});

test('a failed refresh cannot silently replace an earlier result', async () => {
  const rows = releaseReport(profile);
  const before = structuredClone(rows);
  assert.equal(await checkBatch([rows[0]], { fetchImpl: async () => mock(null, 500) }), 'retained');
  assert.deepEqual(rows, before);
});

test('stopping a batch preserves earlier checks', async () => {
  const rows = nextBatch(pending());
  const controller = new AbortController();
  await assert.rejects(
    checkBatch(rows, {
      signal: controller.signal,
      onProgress: (i) => {
        if (i === 1) controller.abort();
      },
      fetchImpl: async () => mock([]),
    }),
    { name: 'AbortError' },
  );
  assert.equal(rows[0].check.status, 'waiting');
  assert.equal(nextBatch(rows).length, 2);
});
