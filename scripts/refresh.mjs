// The action never checks out or executes files from the caller's repository.
import { pathToFileURL } from 'node:url';
import { renderCard } from '../src/card.mjs';
import { loadProfile } from '../src/github.mjs';
import { summarize } from '../src/stats.mjs';

const API = 'https://api.github.com';
const FILE = 'pr-footprints.svg';

// A browser can display partial results. A scheduled update must keep the old
// card if GitHub drops a page or fails to return a contributor list.
async function buildCard(login, request) {
  let failed = false;
  let count;
  async function fetchImpl(input, options) {
    try {
      const url = new URL(input);
      const search = url.pathname === '/search/issues';
      if (search && !url.searchParams.get('q')?.split(' ').includes('is:public')) {
        throw new Error('Only public PRs can be included.');
      }
      const response = await request(input, options);
      const data = response.status === 204 ? [] : await response.clone().json();
      if (search) {
        count ??= data.total_count;
        if (data.incomplete_results || data.total_count !== count) failed = true;
      } else if (url.pathname.endsWith('/contributors') && !Array.isArray(data)) {
        failed = true;
      }
      return response;
    } catch (error) {
      failed = true;
      throw error;
    }
  }
  // The scheduled action has its own authenticated quota and needs no repo metadata.
  const profile = await loadProfile(login, { fetchImpl, includeMetadata: false, listLimit: 50 });
  // The documented 500-PR sample is valid, a smaller partial result is not.
  if (failed || profile.limited || profile.prs.length !== Math.min(count, 500)) {
    throw new Error('GitHub returned incomplete data. The existing card has been preserved.');
  }
  return renderCard(summarize(profile));
}

export async function refresh(env, fetchImpl = globalThis.fetch) {
  const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = env;
  if (!['schedule', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)) {
    throw new Error('Run manually or on a schedule.');
  }
  if (!token) throw new Error('The workflow needs a GitHub token with contents: write.');
  if (!/^([a-z0-9-]{1,39})\/\1$/i.test(repo)) {
    throw new Error('Run this action in your USERNAME/USERNAME profile repository.');
  }
  const [login] = repo.split('/');
  async function request(input, options = {}, allowMissing = false) {
    const url = new URL(input);
    if (url.origin !== API) throw new Error('Unexpected API origin.');
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(20000),
      ...options,
      redirect: 'error',
      headers: {
        ...options.headers,
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'User-Agent': 'pr-footprints-action',
      },
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) {
      throw new Error('GitHub API request failed (HTTP ' + response.status + ').');
    }
    return response;
  }

  const endpoint = API + '/repos/' + repo;
  const info = await (await request(endpoint)).json();
  if (info.private !== false || info.owner?.type !== 'User') {
    throw new Error('Use a public personal profile repository.');
  }
  const branch = info.default_branch;
  if (!branch || env.GITHUB_REF !== 'refs/heads/' + branch) {
    throw new Error('Run this workflow on the default branch.');
  }

  const path = endpoint + '/contents/' + FILE;
  const current = await request(path + '?ref=' + encodeURIComponent(branch), {}, true);
  let sha, previous;
  if (current) {
    const file = await current.json();
    sha = file.sha;
    previous = Buffer.from(file.content ?? '', 'base64').toString('utf8');
    const title = '<title id="title">PR Footprints for @' + login + '</title>';
    if (
      !sha ||
      file.type !== 'file' ||
      file.encoding !== 'base64' ||
      !previous.toLowerCase().includes(title.toLowerCase())
    ) {
      throw new Error('Refusing to replace an unrelated file at ' + FILE + '.');
    }
  }
  const svg = await buildCard(login, request);
  if (previous === svg) return 'Card already up to date.';

  // GitHub checks the original blob SHA so a concurrent edit wins.
  await request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      branch,
      sha,
      message: 'Refresh PR Footprints card',
      content: Buffer.from(svg).toString('base64'),
    }),
  });
  return 'Updated ' + FILE + '.';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await refresh(process.env));
}
