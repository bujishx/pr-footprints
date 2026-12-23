import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMoreLists, loadProfile, parseLogin } from '../src/github.mjs';

function pr(number, repo = 'Group/Project', state = 'merged') {
  const date = new Date(Date.UTC(2025, 0, number)).toISOString();
  return {
    number,
    title: 'Change ' + number,
    user: { login: 'Example' },
    state: state === 'open' ? 'open' : 'closed',
    repository_url: 'https://api.github.com/repos/' + repo,
    pull_request: { merged_at: state === 'merged' ? date : null },
    created_at: date,
    updated_at: date,
  };
}

function fixture(items, options = {}) {
  const calls = [];
  async function fetchImpl(input, init) {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers.Authorization, undefined);
    calls.push(url.pathname);
    if (url.pathname.toLowerCase() === '/users/example') {
      return Response.json({
        login: 'Example',
        avatar_url: 'https://avatars.githubusercontent.com/u/1',
      });
    }
    if (url.pathname === '/search/issues') {
      assert.equal(
        url.searchParams.get('q').toLowerCase(),
        'author:example is:pr is:public -user:example',
      );
      const start = (Number(url.searchParams.get('page')) - 1) * 100;
      if (start && options.pageFailure) return new Response(null, { status: 429 });
      return Response.json({
        total_count: items.length,
        items: items.slice(start, start + 100),
        incomplete_results: options.incomplete ?? false,
      });
    }
    if (options.detail) return options.detail(url);
    if (url.pathname.endsWith('/contributors')) return Response.json([{ login: 'example' }]);
    if (url.pathname.startsWith('/users/')) return Response.json({ location: '  上海 ' });
    return Response.json({ language: 'Rust', stargazers_count: 23 });
  }
  return { calls, fetchImpl };
}

test('fetches only public external PRs, orders by creation, groups by repository', async () => {
  const mock = fixture([pr(1), pr(2, 'Group/Project', 'closed'), pr(3, 'Group/Other', 'open')]);
  const profile = await loadProfile(' @example ', mock);
  assert.equal(profile.login, 'Example');
  assert.equal(profile.total, 3);
  assert.equal(profile.incomplete, false);
  assert.deepEqual(
    profile.prs.map((p) => p.state),
    ['open', 'closed', 'merged'],
  );
  assert.equal(profile.prs[2].url, 'https://github.com/Group/Project/pull/1');
  assert.deepEqual(profile.repos, [
    { name: 'Group/Other', stars: null, language: null, location: null, credit: 'unknown' },
    { name: 'Group/Project', stars: 23, language: 'Rust', location: '上海', credit: 'listed' },
  ]);
  assert.equal(mock.calls.length, 4);
});

test('rejects invalid logins before reading the network', async () => {
  const mock = fixture([]);
  for (const login of ['a user:b', '@', '-name', 'a--b', 'a/b', 'a'.repeat(40), null]) {
    await assert.rejects(loadProfile(login, mock), /用户名/);
  }
  assert.equal(mock.calls.length, 0);
});

test('accepts pasted GitHub profile URLs without accepting repos or unrelated sites', () => {
  assert.equal(parseLogin(' https://github.com/Example/?tab=repositories '), 'Example');
  assert.equal(parseLogin('@code-writer'), 'code-writer');
  for (const value of [
    'https://github.com/org/repo',
    'https://github.com.evil.test/me',
    'https://github.com/@abc',
    'https://github.com/a--b',
    'https://user@github.com/a',
  ]) {
    assert.equal(parseLogin(value), '');
  }
});

test('returns PRs before checking contributor lists, skips metadata in card mode', async () => {
  const mock = fixture([pr(1)]);
  let overview;
  const profile = await loadProfile('example', {
    ...mock,
    onOverview(data) {
      assert.deepEqual(mock.calls, ['/search/issues']);
      overview = data;
    },
    includeMetadata: false,
  });
  assert.equal(overview.prs.length, 1);
  assert.deepEqual(overview.repos, []);
  assert.equal(profile.updatedAt, overview.updatedAt);
  assert.equal(profile.repos[0].credit, 'listed');
  assert.equal(mock.calls.length, 2);
});

test('does not count duplicates, non-PRs, own repos, foreign hosts or other authors', async () => {
  const mock = fixture([
    pr(1),
    pr(1),
    pr(2, 'example/fork'),
    { ...pr(3), pull_request: null },
    { ...pr(4), repository_url: 'https://example.com/repos/a/b' },
    { ...pr(5), user: { login: 'SomeoneElse' } },
  ]);
  const profile = await loadProfile('example', mock);
  assert.equal(profile.incomplete, true);
  assert.equal(profile.prs.length, 1);
  assert.equal(profile.repos.length, 1);
});

test('distinguishes empty profiles and incomplete searches', async () => {
  assert.equal((await loadProfile('example', fixture([]))).incomplete, false);
  assert.equal((await loadProfile('example', fixture([], { incomplete: true }))).incomplete, true);
});

test('limits searches to 500 PRs and keeps partial results if later pages fail', async () => {
  const items = Array.from({ length: 509 }, (_, i) => pr(509 - i, 'Org/App', 'open'));
  const mock = fixture(items);
  const profile = await loadProfile('example', mock);
  assert.equal(profile.total, 509);
  assert.equal(profile.prs.length, 500);
  assert.equal(profile.incomplete, true);
  assert.equal(mock.calls.length, 5);
  const partial = await loadProfile('example', fixture(items, { pageFailure: true }));
  assert.equal(partial.prs.length, 100);
  assert.equal(partial.incomplete, true);
});

test('checks the ninth contributor list without fetching extra metadata', async () => {
  const mock = fixture([
    pr(1, 'Other/Oldest'),
    ...Array.from({ length: 8 }, (_, i) => pr(i + 2, 'Group/p' + i)),
  ]);
  const profile = await loadProfile('example', mock);
  assert.equal(profile.repos.filter((repo) => repo.credit === 'listed').length, 9);
  assert.equal(profile.repos.filter((repo) => repo.stars === 23).length, 8);
  assert.equal(mock.calls.includes('/repos/Other/Oldest'), false);
  assert.equal(mock.calls.includes('/users/other'), false);
  assert.equal(mock.calls.filter((path) => path === '/users/group').length, 1);
});

test('checks 16 distinct projects by latest merge and leaves the rest unverified', async () => {
  const items = Array.from({ length: 17 }, (_, i) => pr(i + 1, 'Group/p' + i));
  // The oldest PR merged last. Two other merges belong to the same project.
  items[0].pull_request.merged_at = '2025-02-01T00:00:00Z';
  items.push(pr(18, 'group/P16'));
  for (const includeMetadata of [true, false]) {
    const mock = fixture(items);
    const { repos } = await loadProfile('example', { ...mock, includeMetadata });
    assert.equal(mock.calls.filter((path) => path.endsWith('/contributors')).length, 16);
    assert.equal(repos.filter((repo) => repo.credit === 'listed').length, 16);
    assert.equal(repos.find((repo) => repo.name === 'Group/p0').credit, 'listed');
    assert.equal(repos.find((repo) => repo.name === 'Group/p1').credit, 'unknown');
    if (!includeMetadata) assert.equal(mock.calls.length, 17);
  }
});

function profileWithMoreLists() {
  const items = Array.from({ length: 25 }, (_, i) => pr(i + 1, 'Group/p' + i));
  return loadProfile('example', fixture(items));
}

test('continues eight lists at a time without repeating search, metadata or prior lists', async () => {
  const profile = await profileWithMoreLists();
  const original = structuredClone(profile);
  const more = fixture([]);
  const next = await checkMoreLists(profile, more);
  assert.deepEqual(profile, original);
  assert.deepEqual(next.remaining, ['Group/p0']);
  assert.equal(next.repos.filter((repo) => repo.credit === 'listed').length, 24);
  assert.deepEqual(
    [...more.calls].sort(),
    Array.from({ length: 8 }, (_, i) => '/repos/Group/p' + (i + 1) + '/contributors'),
  );
  const complete = await checkMoreLists(next, more);
  assert.deepEqual(complete.remaining, []);
  assert.ok(complete.repos.every((repo) => repo.credit === 'listed'));
  assert.equal(more.calls.at(-1), '/repos/Group/p0/contributors');
  await checkMoreLists(complete, more);
  assert.equal(more.calls.length, 9);
});

test('aborting a continuation leaves the original report intact', async () => {
  const profile = await profileWithMoreLists();
  const original = structuredClone(profile);
  const controller = new AbortController();
  const more = fixture([], {
    detail() {
      if (more.calls.length === 4) controller.abort();
      return Response.json([{ login: 'Example' }]);
    },
  });
  await assert.rejects(checkMoreLists(profile, { ...more, signal: controller.signal }), {
    name: 'AbortError',
  });
  assert.deepEqual(profile, original);
});

test('a rate limit during continuation keeps prior listings and blocks extra requests', async () => {
  const profile = await profileWithMoreLists();
  const more = fixture([], { detail: () => new Response(null, { status: 429 }) });
  const limited = await checkMoreLists(profile, more);
  assert.equal(limited.limited, true);
  assert.equal(profile.limited, false);
  assert.equal(limited.repos.filter((repo) => repo.credit === 'listed').length, 16);
  assert.equal(limited.repos.filter((repo) => repo.credit === 'unknown').length, 9);
  const attempts = more.calls.length;
  assert.ok(attempts > 0 && attempts <= 3);
  await checkMoreLists(limited, more);
  assert.equal(more.calls.length, attempts);
});

test('distinguishes second-page credit, absent, truncated, and failed contributor lookups', async () => {
  const people = Array(100).fill({ login: 'Different' });
  const mock = fixture(
    ['listed', 'absent', 'truncated', 'failed'].map((name) => pr(1, 'Org/' + name)),
    {
      detail(url) {
        if (!url.pathname.endsWith('/contributors')) return Response.json({});
        if (url.pathname.includes('failed')) return new Response(null, { status: 500 });
        if (url.searchParams.get('page') === '1' || url.pathname.includes('truncated')) {
          return Response.json(people);
        }
        return Response.json(url.pathname.includes('listed') ? [{ login: 'Example' }] : []);
      },
    },
  );
  const profile = await loadProfile('example', mock);
  assert.deepEqual(
    profile.repos.map((repo) => repo.credit),
    ['listed', 'absent', 'unknown', 'unknown'],
  );
});

test('surfaces account errors and stops optional requests at quota exhaustion', async () => {
  for (const [status, message] of [
    [404, /找不到/],
    [429, /限制/],
  ]) {
    await assert.rejects(
      loadProfile('example', {
        fetchImpl: async () => new Response(null, { status }),
      }),
      message,
    );
  }
  const mock = fixture([pr(1)], { detail: () => new Response(null, { status: 429 }) });
  const profile = await loadProfile('example', mock);
  assert.equal(profile.repos[0].credit, 'unknown');
  assert.equal(mock.calls.length, 2);
});

test('keeps PR results and author info when the separate repository quota runs out', async () => {
  const item = pr(2);
  item.user.avatar_url = 'https://avatars.githubusercontent.com/u/8';
  const reset = Math.ceil(Date.now() / 1000) + 900;
  const mock = fixture([item], {
    detail: () =>
      new Response(null, {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
      }),
  });
  const data = await loadProfile('example', mock);
  assert.equal(data.login, 'Example');
  assert.equal(data.avatarUrl, item.user.avatar_url);
  assert.deepEqual(mock.calls, ['/search/issues', '/repos/Group/Project/contributors']);
  assert.equal(data.limited, true);
  assert.equal(data.resetAt, new Date(reset * 1000).toISOString());
  assert.equal(data.prs[0].state, 'merged');
  assert.equal(data.repos[0].credit, 'unknown');
});

test('only falls back to querying the profile when no matching PR proves authorship', async () => {
  const mock = fixture([]);
  const empty = await loadProfile('example', mock);
  assert.equal(empty.total, 0);
  assert.deepEqual(mock.calls, ['/search/issues', '/users/example']);
  await assert.rejects(
    loadProfile('missing', {
      fetchImpl: async (input) =>
        input.includes('/search/issues')
          ? Response.json({ items: [], total_count: 0 })
          : new Response(null, { status: 404 }),
    }),
    /找不到/,
  );
});

test('aborting a lookup during enrichment cannot return an outdated profile', async () => {
  const controller = new AbortController();
  const mock = fixture([pr(1)], {
    detail: () => {
      controller.abort();
      return new Response(null, { status: 500 });
    },
  });
  await assert.rejects(loadProfile('example', { ...mock, signal: controller.signal }), {
    name: 'AbortError',
  });
});

test('checks every selected contributor list before spending quota on optional details', async () => {
  const mock = fixture(
    Array.from({ length: 6 }, (_, i) => pr(i + 1, 'Org/repo' + i)),
    {
      detail(url) {
        return url.pathname.endsWith('/contributors')
          ? Response.json([{ login: 'example' }])
          : new Response(null, { status: 429 });
      },
    },
  );
  const profile = await loadProfile('example', mock);
  assert.equal(profile.limited, true);
  assert.equal(profile.repos.filter((repo) => repo.credit === 'listed').length, 6);
  assert.ok(profile.repos.every((repo) => repo.stars === null));
});
