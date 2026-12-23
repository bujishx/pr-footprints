import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRelease } from '../src/releases.mjs';

const pr = { repo: 'Org/App', state: 'merged', number: 17, mergedAt: '2026-01-01T00:00:00Z' };
const commit = 'bc'.repeat(20);
const pull = { merged: true, merge_commit_sha: commit };
const included = { status: 'ahead', behind_by: 0 };
const excluded = { status: 'diverged', behind_by: 2 };
const release = (day, extra) => ({
  published_at: new Date(Date.UTC(2026, 0, day)).toISOString(),
  tag_name: 'v' + day,
  draft: false,
  prerelease: false,
  ...extra,
});

function fixture(...responses) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const data = responses.shift();
    if (data instanceof Error) throw data;
    return data instanceof Response ? data : Response.json(data);
  };
  return { fetchImpl, calls, cache: new Map() };
}

test('compares the merge with a qualified stable tag and builds its own public evidence links', async () => {
  const row = release(1, {
    tag_name: 'lib/v1.0+fix#1',
    html_url: 'https://example.org/fake',
    body: 'Fixed (#17)',
  });
  const mock = fixture([row], pull, included);
  assert.deepEqual(await checkRelease(pr, mock), {
    status: 'confirmed',
    reason: 'match',
    tag: row.tag_name,
    publishedAt: row.published_at,
    mentioned: true,
    commit,
    releaseUrl: 'https://github.com/Org/App/releases/tag/lib%2Fv1.0%2Bfix%231',
    compareUrl:
      'https://github.com/Org/App/compare/' + commit + '...refs/tags/lib%2Fv1.0%2Bfix%231',
  });
  const api = 'https://api.github.com/repos/Org/App/';
  assert.deepEqual(
    mock.calls.map((c) => c.url),
    [
      api + 'releases?per_page=20',
      api + 'pulls/17',
      api + 'compare/' + commit + '...refs%2Ftags%2Flib%2Fv1.0%2Bfix%231?per_page=1',
    ],
  );
  for (const { init } of mock.calls) {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.headers.Authorization, undefined);
    assert.ok(init.signal instanceof AbortSignal);
  }
});

test('recognizes exact local references in notes independently of commit identity', async () => {
  for (const [body, mentioned] of [
    ['https://github.com/org/app/pull/17', true],
    ['Org/App#17', true],
    ['Org/App#172, #170, other/app#17, https://github.com/Other/App/pull/17', false],
    [null, false],
  ]) {
    const mock = fixture([release(2, { body })], pull, { status: 'identical', behind_by: 0 });
    const result = await checkRelease(pr, mock);
    assert.equal(result.status, 'confirmed');
    assert.equal(result.mentioned, mentioned);
  }
});

test('does not infer inclusion from a date or release notes, and marks incomplete comparisons', async () => {
  for (const [comparison, reason] of [
    [excluded, 'no-match'],
    [{ status: 'behind', behind_by: 1 }, 'no-match'],
    [{ status: 'ahead', behind_by: 1 }, 'incomplete'],
    [{ status: 'diverged', behind_by: 0 }, 'incomplete'],
    [{}, 'incomplete'],
    [new Response(null, { status: 404 }), 'incomplete'],
  ]) {
    const data = await checkRelease(pr, fixture([release(2, { body: '#17' })], pull, comparison));
    assert.equal(data.status, 'unverified');
    assert.equal(data.reason, reason);
    assert.equal(data.mentioned, false);
    assert.equal(data.releaseUrl, null);
    assert.equal(data.compareUrl, null);
  }
});

test('skips drafts and prereleases, caches successful lists and only loads PRs for newer releases', async () => {
  const page = [
    release(4, { draft: true }),
    release(3, { prerelease: true }),
    release(-1),
    release(0),
  ];
  const mock = fixture(page, pull, included);
  const old = await checkRelease(pr, mock);
  assert.equal(old.status, 'waiting');
  assert.equal(old.reason, 'no-new-release');
  assert.equal(old.tag, 'v0');
  assert.equal(old.compareUrl, null);
  assert.equal(mock.calls.length, 1);
  const earlier = { ...pr, repo: 'org/app', number: 16, mergedAt: release(0).published_at };
  assert.equal((await checkRelease(earlier, mock)).status, 'confirmed');
  assert.equal(mock.calls.length, 3);
  for (const rows of [[], page.slice(0, 2)]) {
    const empty = fixture(rows);
    const result = await checkRelease(pr, empty);
    assert.equal(result.status, 'waiting');
    assert.equal(result.reason, 'no-releases');
    assert.equal(result.tag, null);
    assert.equal(empty.calls.length, 1);
  }
});

test('checks at most three candidates by publication date and can skip an unavailable tag', async () => {
  const mock = fixture(
    [5, 1, 4, 3, 2].map((day) => release(day)),
    pull,
    new Response(null, { status: 422 }),
    excluded,
    included,
  );
  const result = await checkRelease(pr, mock);
  assert.equal(result.tag, 'v5');
  assert.equal(mock.calls.length, 5);
  assert.deepEqual(
    mock.calls.slice(2).map((c) => c.url.split('%2F').at(-1)),
    ['v1?per_page=1', 'v2?per_page=1', 'v5?per_page=1'],
  );
  const fast = fixture([release(4), release(3)], pull, included);
  assert.equal((await checkRelease(pr, fast)).tag, 'v3');
  assert.equal(fast.calls.length, 3);
});

test('does not query malformed PR paths, use test merge commits or follow unsafe tags', async () => {
  const unused = fixture();
  for (const patch of [
    { state: 'open' },
    { number: 0 },
    { repo: 'a/..' },
    { repo: 'a/b?c' },
    { mergedAt: null },
  ]) {
    assert.equal((await checkRelease({ ...pr, ...patch }, unused)).reason, 'incomplete');
  }
  assert.equal(unused.calls.length, 0);
  for (const malformed of [
    null,
    {},
    [null],
    [release(1, { published_at: null })],
    [release(1, { published_at: '0' })],
    [release(1, { prerelease: 'false' })],
    [release(2, { tag_name: '../../api' })],
  ]) {
    const mock = fixture(malformed);
    assert.equal((await checkRelease(pr, mock)).reason, 'incomplete');
    assert.equal(mock.calls.length, 1);
    assert.equal(mock.cache.size, 0);
  }
  for (const detail of [{ ...pull, merged: false }, { ...pull, merge_commit_sha: 'bad' }, {}]) {
    const mock = fixture([release(2)], detail);
    assert.equal((await checkRelease(pr, mock)).reason, 'incomplete');
    assert.equal(mock.calls.length, 2);
  }
});

test('stops on rate limits, separates timeouts from no match and never caches failed requests', async () => {
  for (const status of [403, 429]) {
    const mock = fixture([release(2), release(3)], pull, new Response(null, { status }), included);
    const data = await checkRelease(pr, mock);
    assert.equal(data.status, 'limited');
    assert.equal(data.reason, 'rate-limit');
    assert.equal(mock.calls.length, 3);
  }
  for (const problem of [
    new Response(null, { status: 500 }),
    new DOMException('late', 'TimeoutError'),
    new TypeError('offline'),
  ]) {
    const mock = fixture(problem, []);
    const data = await checkRelease(pr, mock);
    assert.equal(data.status, 'unverified');
    assert.equal(data.reason, 'error');
    assert.equal((await checkRelease(pr, mock)).reason, 'no-releases');
    assert.equal(mock.calls.length, 2);
  }
});

test('propagates cancellation before or during requests without publishing a result', async () => {
  const controller = new AbortController();
  const mock = fixture([release(2)]);
  const options = {
    signal: controller.signal,
    cache: mock.cache,
    async fetchImpl(...args) {
      const response = await mock.fetchImpl(...args);
      controller.abort();
      return response;
    },
  };
  await assert.rejects(checkRelease(pr, options), { name: 'AbortError' });
  await assert.rejects(checkRelease(pr, options), { name: 'AbortError' });
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.cache.size, 0);
});
