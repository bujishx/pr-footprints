// The browser uses public REST endpoints without credentials. The optional
// profile action supplies its own fetch implementation for the same public data.
const API = 'https://api.github.com';
const LOGIN = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i;
const REPO_URL = /^https:\/\/api\.github\.com\/repos\/([a-z0-9-]+)\/([a-z0-9_.-]+)$/i;
const MAX_PAGES = 5;
const DETAIL_LIMIT = 8;
const LIST_LIMIT = 16;
export const MORE_LISTS = 8;

export function parseLogin(input) {
  if (typeof input !== 'string') return '';
  const value = input.trim();
  const name =
    value.match(/^https:\/\/(?:www\.)?github\.com\/([\w-]+)\/?(?:[?#].*)?$/i)?.[1] ??
    value.replace(/^@/, '');
  return LOGIN.test(name) ? name : '';
}

function client(fetchImpl, signal, limits) {
  let exhausted = false;
  return async (path) => {
    signal?.throwIfAborted();
    if (exhausted) throw new Error('GitHub 请求额度已用完，请稍后重试。');
    const timeout = AbortSignal.timeout(15000);
    try {
      const response = await fetchImpl(API + path, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (response.status === 429 || response.status === 403) {
        limits.hit = true;
        const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
        if (
          response.headers.get('x-ratelimit-remaining') === '0' &&
          reset > Date.now() &&
          Number.isFinite(new Date(reset).getTime())
        ) {
          limits.resetAt = new Date(reset).toISOString();
        }
        exhausted =
          response.status === 429 ||
          response.headers.get('x-ratelimit-remaining') === '0' ||
          response.headers.has('retry-after');
        throw new Error('GitHub 暂时限制了访问，请稍后重试。');
      }
      if (response.status === 404) throw new Error('找不到该 GitHub 用户或公开数据。');
      if (response.status === 422) throw new Error('GitHub 暂时无法搜索该用户，请检查用户名。');
      if (!response.ok) throw new Error('GitHub 服务暂时不可用，请稍后重试。');
      return response.status === 204 ? [] : await response.json();
    } catch (error) {
      signal?.throwIfAborted();
      if (timeout.aborted) throw new Error('访问 GitHub 超时，请重试。');
      if (error instanceof TypeError) throw new Error('无法连接 GitHub，请检查网络后重试。');
      throw error;
    }
  };
}

function parsePR(item, login) {
  const match = REPO_URL.exec(item?.repository_url);
  if (!match || !item.pull_request || !Number.isSafeInteger(item.number) || item.number < 1) return;
  const [, owner, name] = match;
  if (
    !LOGIN.test(owner) ||
    name === '.' ||
    name === '..' ||
    owner.toLowerCase() === login.toLowerCase()
  )
    return;
  if (item.user?.login?.toLowerCase() !== login.toLowerCase()) return;
  const repo = owner + '/' + name;
  const mergedAt = item.pull_request.merged_at ?? null;
  return {
    repo,
    number: item.number,
    title: item.title,
    url: 'https://github.com/' + repo + '/pull/' + item.number,
    state: mergedAt ? 'merged' : item.state === 'open' ? 'open' : 'closed',
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    mergedAt,
  };
}

async function search(get, login, onProgress) {
  const query = 'author:' + login + ' is:pr is:public -user:' + login;
  const seen = new Map();
  let author;
  let total = 0;
  let incomplete = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    onProgress?.('正在读取公开 PR，第 ' + page + ' 页');
    const params = new URLSearchParams({
      q: query,
      sort: 'created',
      order: 'desc',
      per_page: 100,
      page,
    });
    const data = await get('/search/issues?' + params).catch((error) => {
      if (!seen.size) throw error;
      return null;
    });
    if (!data) {
      incomplete = true;
      break;
    }
    if (!Number.isSafeInteger(data.total_count) || !Array.isArray(data.items)) {
      throw new Error('GitHub 返回了无法识别的搜索结果，请重试。');
    }
    if (page === 1) total = data.total_count;
    if (data.incomplete_results || data.total_count !== total) incomplete = true;
    for (const item of data.items) {
      const pr = parsePR(item, login);
      if (pr) {
        author ??= item.user;
        seen.set(pr.url.toLowerCase(), pr);
      }
    }
    if (page * 100 >= total || data.items.length < 100) break;
  }
  const prs = [...seen.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { author, total, incomplete: incomplete || total !== prs.length, prs };
}

async function creditFor(get, repo, login) {
  // A full second page cannot establish absence. GitHub may also cache its list.
  for (let page = 1; page <= 2; page++) {
    const people = await get('/repos/' + repo + '/contributors?per_page=100&page=' + page);
    if (!Array.isArray(people)) return 'unknown';
    if (people.some((person) => person.login?.toLowerCase() === login.toLowerCase()))
      return 'listed';
    if (people.length < 100) return 'absent';
  }
  return 'unknown';
}

async function batch(rows, visit, signal) {
  const pending = [...rows];
  async function worker() {
    while (pending.length) {
      signal?.throwIfAborted();
      await visit(pending.shift());
    }
  }
  await Promise.all([worker(), worker(), worker()]);
}

async function checkLists(get, rows, login, signal, onProgress) {
  let completed = 0;
  await batch(
    rows,
    async (repo) => {
      try {
        repo.credit = await creditFor(get, repo.name, login);
      } catch {
        signal?.throwIfAborted();
        repo.credit = 'unknown';
      }
      onProgress?.('正在核对已合并项目 ' + ++completed + ' / ' + rows.length);
    },
    signal,
  );
  signal?.throwIfAborted();
}

// Continue the same lookup without repeating search, previous lists or metadata.
// Work on copies so a cancelled batch never changes the displayed or cached data.
export async function checkMoreLists(profile, { signal, fetchImpl = globalThis.fetch } = {}) {
  if (!profile.remaining?.length || profile.limited) return profile;
  const limits = { hit: false };
  const get = client(fetchImpl, signal, limits);
  const names = new Set(profile.remaining.slice(0, MORE_LISTS));
  const repos = profile.repos.map((repo) => (names.has(repo.name) ? { ...repo } : repo));
  const selected = repos.filter((repo) => names.has(repo.name));
  await checkLists(get, selected, profile.login, signal);
  return {
    ...profile,
    repos,
    remaining: profile.remaining.slice(MORE_LISTS),
    limited: limits.hit,
    resetAt: limits.resetAt,
  };
}

async function enrich(get, prs, login, onProgress, signal, includeMetadata, listLimit) {
  // A single unavailable repository should never discard the rest of the report.
  function unavailable() {
    signal?.throwIfAborted();
    return null;
  }
  const repos = new Map();
  for (const pr of prs) {
    const id = pr.repo.toLowerCase();
    if (!repos.has(id))
      repos.set(id, {
        name: pr.repo,
        stars: null,
        language: null,
        credit: 'unknown',
        location: null,
      });
  }
  const merged = prs
    .filter((pr) => pr.mergedAt)
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt));
  const queue = [...new Set(merged.map((pr) => pr.repo.toLowerCase()))].map((id) => repos.get(id));
  // Checking another list shouldn't also cost two requests for stars and location.
  await checkLists(get, queue.slice(0, listLimit), login, signal, onProgress);
  const result = {
    repos: [...repos.values()],
    remaining: queue.slice(listLimit).map((repo) => repo.name),
  };
  if (!includeMetadata) return result;
  const selected = queue.slice(0, DETAIL_LIMIT);
  if (selected.length) onProgress?.('正在读取仓库详情');
  await batch(
    selected,
    async (repo) => {
      const info = await get('/repos/' + repo.name).catch(unavailable);
      repo.stars = info?.stargazers_count ?? null;
      repo.language = info?.language ?? null;
    },
    signal,
  );
  const ownerOf = (repo) => repo.name.split('/')[0].toLowerCase();
  const owners = new Set(selected.map(ownerOf));
  if (owners.size) onProgress?.('正在读取公开地区');
  await batch(
    owners,
    async (owner) => {
      const profile = await get('/users/' + owner).catch(unavailable);
      for (const repo of selected) {
        if (ownerOf(repo) === owner) repo.location = profile?.location?.trim() || null;
      }
    },
    signal,
  );
  return result;
}

export async function loadProfile(
  login,
  {
    signal,
    onProgress,
    onOverview,
    includeMetadata = true,
    listLimit = LIST_LIMIT,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const name = parseLogin(login);
  if (!name) throw new Error('请输入有效的 GitHub 用户名。');
  const limits = { hit: false };
  const get = client(fetchImpl, signal, limits);
  // Search has its own quota. A matching PR already supplies the public author.
  // Only an empty result needs a separate lookup to distinguish a missing account.
  const { author, ...result } = await search(get, name, onProgress);
  signal?.throwIfAborted();
  const user = author ?? (await get('/users/' + name));
  if (user?.login?.toLowerCase() !== name.toLowerCase())
    throw new Error('无法确认该 GitHub 用户。');
  signal?.throwIfAborted();
  const overview = {
    login: user.login,
    avatarUrl: user.avatar_url,
    updatedAt: new Date().toISOString(),
    ...result,
  };
  if (result.prs.some((pr) => pr.mergedAt)) {
    onOverview?.({ ...overview, repos: [], limited: limits.hit });
  }
  const details = await enrich(
    get,
    result.prs,
    user.login,
    onProgress,
    signal,
    includeMetadata,
    listLimit,
  );
  signal?.throwIfAborted();
  return { ...overview, limited: limits.hit, resetAt: limits.resetAt, ...details };
}
