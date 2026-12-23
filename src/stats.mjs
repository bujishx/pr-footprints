// Counts always refer to fetched PRs, never to unseen search results.
export function summarize(profile) {
  const { prs, repos, login, updatedAt } = profile;
  const meta = new Map(repos.map((r) => [r.name.toLowerCase(), r]));
  const groups = new Map();
  let merged = 0,
    closed = 0;
  for (const pr of prs) {
    if (pr.state === 'closed') closed++;
    if (pr.state !== 'merged') continue;
    merged++;
    const key = pr.repo.toLowerCase();
    if (!groups.has(key))
      groups.set(key, {
        name: pr.repo,
        stars: null,
        language: null,
        location: null,
        credit: 'unknown',
        ...meta.get(key),
        count: 0,
        latest: pr,
      });
    const row = groups.get(key);
    row.count++;
    if (pr.mergedAt > row.latest.mergedAt) row.latest = pr;
  }
  const rows = [...groups.values()].sort(
    (a, b) => b.latest.mergedAt.localeCompare(a.latest.mergedAt) || a.name.localeCompare(b.name),
  );
  return {
    login,
    updatedAt,
    merged,
    closed,
    total: prs.length,
    open: prs.length - closed - merged,
    incomplete: Boolean(profile.incomplete || profile.total > prs.length),
    projects: rows.length,
    rows,
    submittedTo: new Set(prs.map((p) => p.repo.toLowerCase())).size,
    listed: rows.filter((r) => r.credit === 'listed').length,
    verified: rows.filter((r) => r.credit !== 'unknown').length,
    stars: rows.reduce((n, r) => n + (r.stars ?? 0), 0),
    starsKnown: rows.filter((r) => r.stars != null).length,
    rate: prs.length ? ((merged * 100) / prs.length).toFixed(1) + '%' : '—',
  };
}

export function exportCSV(prs) {
  // Prefix spreadsheet formulas even if the first character is whitespace.
  function cell(value) {
    const text = String(value ?? '');
    const prefix = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" : '';
    return '"' + prefix + text.replaceAll('"', '""') + '"';
  }
  return (
    '\uFEFF' +
    [
      ['repository', 'number', 'state', 'title', 'created_at', 'updated_at', 'merged_at', 'url'],
      ...prs.map((p) => [
        p.repo,
        p.number,
        p.state,
        p.title,
        p.createdAt,
        p.updatedAt,
        p.mergedAt,
        p.url,
      ]),
    ]
      .map((row) => row.map(cell).join(','))
      .join('\r\n') +
    '\r\n'
  );
}
