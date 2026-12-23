import assert from 'node:assert/strict';
import test from 'node:test';
import { refresh } from '../scripts/refresh.mjs';

const env = {
  GITHUB_EVENT_NAME: 'schedule',
  GITHUB_REPOSITORY: 'Example/example',
  GITHUB_REF: 'refs/heads/profile',
  GITHUB_TOKEN: 'test-token',
};
const repo = '/repos/Example/example';
const card = repo + '/contents/pr-footprints.svg';
const metadata = { private: false, owner: { type: 'User' }, default_branch: 'profile' };
const previousCard = Buffer.from(
  '<svg><title id="title">PR Footprints for @Example</title></svg>',
).toString('base64');

function fixture(options = {}) {
  const writes = [];
  const lists = [];
  let content = options.content;
  async function api(url, init) {
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer test-token');
    if (init.method === 'PUT') {
      assert.equal(url.pathname, card);
      assert.equal(init.headers['Content-Type'], 'application/json');
      const body = JSON.parse(init.body);
      writes.push(body);
      if (options.conflict) return new Response(null, { status: 409 });
      content = body.content;
      return Response.json({});
    }
    if (url.pathname === repo) return Response.json({ ...metadata, ...options.info });
    if (url.pathname === card) {
      assert.equal(url.searchParams.get('ref'), 'profile');
      if (!content) return new Response(null, { status: 404 });
      return Response.json({ type: 'file', encoding: 'base64', sha: 'old-blob', content });
    }
    if (url.pathname === '/users/Example') return Response.json({ login: 'Example' });
    if (url.pathname === '/search/issues') {
      assert.equal(url.searchParams.get('q'), 'author:Example is:pr is:public -user:Example');
      const page = Number(url.searchParams.get('page'));
      if (page === 2 && options.failPage) return new Response(null, { status: 429 });
      const total = options.total ?? 1;
      const items = Array.from({ length: Math.min(total - 100 * (page - 1), 100) }, (_, i) => ({
        number: (page - 1) * 100 + i + 1,
        user: { login: 'Example' },
        repository_url:
          'https://api.github.com/repos/owner/project' + (options.distinct ? i + 1 : ''),
        created_at: '2026-01-01T00:00:00Z',
        pull_request: { merged_at: new Date(Date.UTC(2026, 0, i + 2)).toISOString() },
      }));
      return Response.json({ items, total_count: total, incomplete_results: !!options.partial });
    }
    if (/^\/repos\/owner\/project\d*\/contributors$/.test(url.pathname)) {
      lists.push(url.pathname);
      if (lists.length === options.failList) return new Response(null, { status: 503 });
      if (options.status) return new Response(null, { status: options.status });
      return Response.json([{ login: 'Example' }]);
    }
    assert.fail('Unexpected endpoint ' + url.pathname);
  }
  return { writes, api, lists };
}

test('creates a card with a manual run and skips an identical scheduled update', async () => {
  const { writes, api } = fixture();
  await refresh({ ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }, api);
  await refresh(env, api);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].branch, 'profile');
  assert.equal('sha' in writes[0], false);
  const svg = Buffer.from(writes[0].content, 'base64').toString();
  assert.match(svg, /PR Footprints for @Example/);
  assert.match(svg, /1 of 1 merged/);
  assert.doesNotMatch(svg, /test-token/);
});

test('uses the previous blob SHA and does not retry over concurrent edits', async () => {
  const { writes, api } = fixture({ content: previousCard, conflict: true });
  await assert.rejects(refresh(env, api), /409/);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].sha, 'old-blob');
});

test('checks the 50 most recent projects and shows a lower bound', async () => {
  const { api, writes, lists } = fixture({ total: 51, distinct: true });
  await refresh(env, api);
  assert.equal(lists.length, 50);
  assert.equal(lists.includes('/repos/owner/project1/contributors'), false);
  const svg = Buffer.from(writes[0].content, 'base64').toString();
  assert.match(svg, /51 repositories\. Confirmed on at least 50 contributor lists/);
  assert.match(svg, /≥/);
});

test('preserves the existing card when the ninth contributor request fails', async () => {
  const { api, writes, lists } = fixture({
    total: 9,
    distinct: true,
    failList: 9,
    content: previousCard,
  });
  await assert.rejects(refresh(env, api), /incomplete data/);
  assert.equal(lists.length, 9);
  assert.equal(writes.length, 0);
});

test('never replaces other files or publishes from the wrong repository, ref or event', async () => {
  for (const changes of [
    { GITHUB_REPOSITORY: 'Example/project' },
    { GITHUB_REPOSITORY: 'Example/../secrets' },
    { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_REF: 'refs/heads/feature' },
    { GITHUB_TOKEN: '' },
  ]) {
    const { api, writes } = fixture();
    await assert.rejects(refresh({ ...env, ...changes }, api));
    assert.equal(writes.length, 0);
  }
  for (const options of [
    { info: { private: true } },
    { info: { owner: { type: 'Organization' } } },
    { content: Buffer.from('<svg>My own card</svg>').toString('base64') },
  ]) {
    const { api, writes } = fixture(options);
    await assert.rejects(refresh(env, api), /public personal|unrelated file/);
    assert.equal(writes.length, 0);
  }
});

test('preserves the card if search or contributor data is incomplete', async () => {
  for (const options of [
    { status: 429 },
    { status: 503 },
    { partial: true },
    { total: 101, failPage: true },
  ]) {
    const { api, writes } = fixture(options);
    await assert.rejects(refresh(env, api), /incomplete data/);
    assert.equal(writes.length, 0);
  }
});

test('allows an explicitly labeled sample at the 500-PR cap', async () => {
  const { api, writes } = fixture({ total: 501 });
  await refresh(env, api);
  const svg = Buffer.from(writes[0].content, 'base64').toString();
  assert.match(svg, /Sample of public external PRs/);
  assert.match(svg, /500 of 500 merged/);
});
