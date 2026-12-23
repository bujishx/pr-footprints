import assert from 'node:assert/strict';
import test from 'node:test';
import { renderCard } from '../src/card.mjs';

const data = {
  login: 'someone',
  updatedAt: '2026-12-23T03:57:29Z',
  total: 39,
  merged: 9,
  projects: 8,
  listed: 7,
  incomplete: false,
};

test('renders an accessible, standalone SVG without remote dependencies', () => {
  const svg = renderCard(data);
  assert.match(svg, /^<svg .*role="img" aria-labelledby="title summary">/);
  assert.match(svg, /<title id="title">PR Footprints for @someone<\/title>/);
  assert.match(svg, /9 of 39 merged across 8 repositories/);
  assert.match(svg, /at least 7 contributor lists/);
  assert.match(svg, /Public external PRs · Updated 2026-12-23 UTC/);
  assert.doesNotMatch(svg, /<script|href=|<image|<foreignObject|@import/i);
});

test('labels a sample and uses a UTC date even across midnight', () => {
  const svg = renderCard({ ...data, incomplete: true, updatedAt: '2026-09-01T01:00:00+08:00' });
  assert.match(svg, /Sample of public external PRs · Updated 2026-08-31 UTC/);
});

test('distinguishes a verified zero, an unknown and a lower bound', () => {
  assert.match(renderCard({ ...data, listed: 0, verified: 8 }), /x="396" y="151">0</);
  assert.match(renderCard({ ...data, listed: 0, verified: 0 }), /x="396" y="151">—</);
  assert.match(renderCard({ ...data, verified: 7 }), /≥/);
});

test('renders empty counts and the longest GitHub handle', () => {
  const svg = renderCard({
    ...data,
    total: 0,
    merged: 0,
    projects: 0,
    listed: 0,
    login: 'w'.repeat(39),
  });
  assert.ok(svg.includes('@' + 'w'.repeat(39)));
  assert.match(svg, /0 of 0 merged/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test('escapes unexpected XML and rejects malformed dates and counts', () => {
  const svg = renderCard({ ...data, login: '<script>&"' });
  assert.ok(svg.includes('@&lt;script&gt;&amp;&quot;'));
  assert.doesNotMatch(svg, /<script>/);
  assert.throws(() => renderCard({ ...data, login: 'a\0b' }), TypeError);
  assert.throws(() => renderCard({ ...data, merged: '<script>' }), RangeError);
  assert.throws(() => renderCard({ ...data, updatedAt: 'invalid' }), RangeError);
  assert.throws(() => renderCard({ ...data, listed: 9 }), RangeError);
});
