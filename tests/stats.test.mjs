import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, exportCSV } from '../src/stats.mjs';

test('repeated merges count once toward stars and project credit', () => {
  const data = {
    total: 4,
    repos: [{ name: 'a/b', stars: 10, credit: 'listed' }],
    prs: [
      { repo: 'a/b', state: 'merged', mergedAt: '2026-01-01' },
      { repo: 'A/b', state: 'merged', mergedAt: '2026-02-01' },
      { repo: 'x/y', state: 'closed' },
      { repo: 'x/y', state: 'open' },
    ],
  };
  const s = summarize(data);
  assert.deepEqual(
    [s.stars, s.projects, s.merged, s.submittedTo, s.listed, s.closed, s.open, s.rate],
    [10, 1, 2, 2, 1, 1, 1, '50.0%'],
  );
  assert.equal(s.rows[0].latest.mergedAt, '2026-02-01');
});

test('unknown coverage and empty sets are distinct from zero results', () => {
  const partial = summarize({
    total: 700,
    prs: [{ repo: 'a/b', state: 'merged', mergedAt: '2025' }],
    repos: [],
  });
  assert.equal(partial.incomplete, true);
  assert.equal(partial.starsKnown, 0);
  assert.equal(partial.verified, 0);
  assert.equal(summarize({ prs: [], repos: [], total: 0 }).rate, '—');
});

test('CSV quotes multiline titles and neutralizes spreadsheet formula prefixes', () => {
  const csv = exportCSV([{ title: '  =1,"x"\nnext' }]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'  =1,""x""\nnext"'));
});
