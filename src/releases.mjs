// Inspect only published GitHub Releases. Tags alone, the release date and a PR
// number in the notes are not evidence that a release includes the merge.
const PAGE_SIZE = 20;
const empty = {
  tag: null,
  publishedAt: null,
  releaseUrl: null,
  commit: null,
  compareUrl: null,
  mentioned: false,
};

function result(status, reason, fields) {
  return { status, reason, ...empty, ...fields };
}

function validDate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function validTag(tag) {
  return (
    typeof tag === 'string' &&
    tag.length > 0 &&
    !/[\s\x00-\x1f\x7f~^:?*\\\[]/.test(tag) &&
    !tag.includes('..') &&
    !tag.includes('@{') &&
    !tag.endsWith('.') &&
    tag.split('/').every((part) => part && !part.startsWith('.') && !part.endsWith('.lock'))
  );
}

// Escape punctuation that could also end a Markdown link.
function encode(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16));
}

function mentions(body, { repo, number }) {
  if (typeof body !== 'string') return false;
  const name = repo.replaceAll('.', '\\.');
  const short = '(?:' + name + ')?#';
  const link = 'https://github\\.com/' + name + '/pull/';
  return new RegExp('(?:^|[^\\w./-])(?:' + short + '|' + link + ')' + number + '(?!\\w)', 'i').test(
    body,
  );
}

function releaseFields(repo, release) {
  return {
    tag: release.tag_name,
    publishedAt: release.published_at,
    releaseUrl: 'https://github.com/' + repo + '/releases/tag/' + encode(release.tag_name),
  };
}

async function get(path, fetchImpl, signal) {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(15000);
  const response = await fetchImpl('https://api.github.com/repos/' + path, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/vnd.github+json' },
  });
  signal?.throwIfAborted();
  if (!response.ok)
    throw Object.assign(new Error('GitHub request failed'), { status: response.status });
  const data = await response.json();
  signal?.throwIfAborted();
  return data;
}

export async function checkRelease(
  pr,
  { signal, fetchImpl = globalThis.fetch, cache = new Map() } = {},
) {
  signal?.throwIfAborted();
  const incomplete = result('unverified', 'incomplete');
  if (
    pr?.state !== 'merged' ||
    !validDate(pr.mergedAt) ||
    typeof pr.repo !== 'string' ||
    !/^[a-z0-9-]+\/(?!\.{1,2}$)[\w.-]+$/i.test(pr.repo) ||
    !Number.isSafeInteger(pr.number) ||
    pr.number < 1
  )
    return incomplete;

  const { repo, number } = pr;
  try {
    const key = repo.toLowerCase();
    let releases = cache.get(key);
    if (!releases) {
      const page = await get(repo + '/releases?per_page=' + PAGE_SIZE, fetchImpl, signal);
      if (!Array.isArray(page)) return incomplete;
      releases = page
        .slice(0, PAGE_SIZE)
        .filter((r) => r?.draft !== true && r?.prerelease !== true);
      if (
        releases.some(
          (r) =>
            r?.draft !== false ||
            r.prerelease !== false ||
            !validDate(r.published_at) ||
            !validTag(r.tag_name),
        )
      )
        return incomplete;
      releases.sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at));
      cache.set(key, releases);
    }
    if (!releases.length) return result('waiting', 'no-releases');
    const candidates = releases.filter(
      (r) => Date.parse(r.published_at) >= Date.parse(pr.mergedAt),
    );
    if (!candidates.length) {
      return result('waiting', 'no-new-release', releaseFields(repo, releases.at(-1)));
    }

    const pull = await get(repo + '/pulls/' + number, fetchImpl, signal);
    const commit = pull?.merge_commit_sha;
    // Open PRs may carry a temporary test merge SHA.
    if (pull?.merged !== true || typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit))
      return incomplete;

    // Prefer an early match, but leave one probe for the newest stable tag.
    // This is a bounded sample, never a claim about the first release.
    const sample =
      candidates.length > 3 ? [candidates[0], candidates[1], candidates.at(-1)] : candidates;
    let unresolved = false;
    for (const release of sample) {
      const tag = release.tag_name;
      // Qualify the tag so a same-named branch cannot prove inclusion.
      const base = repo + '/compare/' + commit + '...';
      let comparison;
      try {
        comparison = await get(
          base + encode('refs/tags/' + tag) + '?per_page=1',
          fetchImpl,
          signal,
        );
      } catch (error) {
        if (error.status !== 404 && error.status !== 422) throw error;
        // A deleted or unavailable tag need not hide a later valid release.
        unresolved = true;
        continue;
      }
      if (comparison?.behind_by === 0 && ['ahead', 'identical'].includes(comparison.status)) {
        return result('confirmed', 'match', {
          ...releaseFields(repo, release),
          commit,
          compareUrl: 'https://github.com/' + base + 'refs/tags/' + encode(tag),
          mentioned: mentions(release.body, pr),
        });
      }
      if (
        !Number.isSafeInteger(comparison?.behind_by) ||
        comparison.behind_by < 1 ||
        !['behind', 'diverged'].includes(comparison.status)
      )
        unresolved = true;
    }
    return unresolved ? incomplete : result('unverified', 'no-match');
  } catch (error) {
    signal?.throwIfAborted();
    return error?.status === 403 || error?.status === 429
      ? result('limited', 'rate-limit')
      : result('unverified', 'error');
  }
}
