import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { workflow, queryURL, markdown } from '../src/share.mjs';

test('English and Chinese instructions match the downloadable workflow', async () => {
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const readme = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    assert.equal(readme.split('```yaml\n')[1].split('```')[0], workflow);
  }
});

test('shares a portable language-specific link without unrelated query parameters', () => {
  const root = 'https://user.github.io/pr-footprints/';
  const zh = queryURL(root + 'index.html?tracking=private#section', 'Someone', false);
  assert.equal(zh, root + '?user=Someone&lang=zh');
  assert.equal(queryURL(root, 'Someone', true), root + '?user=Someone&lang=en');
  assert.equal(
    markdown('Someone', zh),
    '[![PR Footprints · @Someone](./pr-footprints.svg)](' + zh + ')',
  );
});

test('the weekly workflow is pinned and needs neither a checkout nor a personal token', () => {
  assert.match(workflow, /uses: bujishx\/pr-footprints@[0-9a-f]{40}\n/);
  assert.match(workflow, /contents: write/);
  assert.doesNotMatch(workflow, /secrets|checkout|pull_request|run:/);
});
