import { checkRelease } from './releases.mjs';

export function releaseReport(profile) {
  const { matches = {}, checkedAt } = profile.releaseSample ?? {};
  const records = profile.prs
    .filter((pr) => pr.state === 'merged')
    .map((pr) => ({ pr, check: matches[pr.url], checkedAt: matches[pr.url] ? checkedAt : null }));
  // Keep the order stable as live results arrive so a button never moves under the pointer.
  const confirmed = (row) => Number(row.check?.status === 'confirmed');
  return records.sort(
    (a, b) => confirmed(b) - confirmed(a) || b.pr.mergedAt.localeCompare(a.pr.mergedAt),
  );
}

export function nextBatch(rows) {
  return rows.filter((row) => !row.check || row.check.status === 'limited').slice(0, 3);
}

export async function checkBatch(rows, { signal, onProgress, fetchImpl } = {}) {
  const cache = new Map();
  for (const [index, row] of rows.entries()) {
    signal?.throwIfAborted();
    onProgress?.(index, row);
    const check = await checkRelease(row.pr, { signal, cache, fetchImpl });
    signal?.throwIfAborted();
    // A failed refresh should never erase earlier evidence.
    if (check.status === 'limited') return 'limited';
    if (row.check && ['error', 'incomplete'].includes(check.reason)) return 'retained';
    row.check = check;
    row.checkedAt = new Date().toISOString();
  }
  return 'done';
}

function text(value) {
  return value.replace(/[\\`*_[\]~<>|@!&]/g, (c) => '\\' + c);
}

export function releaseMarkdown(rows, english) {
  return rows
    .filter((row) => row.check?.status === 'confirmed')
    .map(
      ({ pr, check }) =>
        `- [${text(pr.repo)}#${pr.number}](${pr.url}) → [${text(check.tag)}](${check.releaseUrl}) · ${check.publishedAt.slice(0, 10)} · [${english ? 'Compare' : '提交对比'}](${check.compareUrl})`,
    )
    .join('\n');
}
