import { checkBatch, nextBatch, releaseMarkdown, releaseReport } from './release-report.mjs';

export function createReleaseView(profile, { t, esc, modal, copy }) {
  const rows = releaseReport(profile);
  const $ = (id) => document.getElementById(id);
  let active,
    current,
    progress,
    message,
    filter = '',
    query = '',
    limit = 10;
  const label = (key) =>
    ({
      confirmed: t('版本已确认', 'Confirmed'),
      waiting: t('等待新版', 'Waiting'),
      unverified: t('未核实', 'Unverified'),
      pending: t('待查询', 'Unchecked'),
    })[key];

  function result(row) {
    const { check: r } = row;
    if (current === row) return t('正在核对…', 'Checking…');
    if (!r) return t('尚未查询版本', 'Not checked yet');
    const tag =
      r.tag && `<a href="${esc(r.releaseUrl)}" target="_blank" rel="noopener">${esc(r.tag)} ↗</a>`;
    if (r.status === 'confirmed')
      return `${tag} · ${esc(r.publishedAt.slice(0, 10))} ${r.mentioned ? ' · ' + t('发布说明提及此 PR', 'PR in release notes') : ''}
      <a href="${esc(r.compareUrl)}" target="_blank" rel="noopener">${t('对比提交', 'Compare')} ${esc(r.commit.slice(0, 7))} ↗</a>`;
    if (r.reason === 'no-new-release')
      return t('最近正式版早于合并', 'Latest stable release predates merge') + ' · ' + tag;
    return (
      {
        'no-releases': t('近期未找到正式版', 'No stable release in this sample'),
        'no-match': t('抽查的标签未包含合并提交', 'No match in the tags checked'),
        error: t('请求失败，可重试', 'Request failed. Try again.'),
      }[r.reason] ?? t('数据不完整', 'Incomplete data')
    );
  }

  function rowHTML(row, i) {
    const { pr, check, checkedAt } = row;
    const state = check?.status ?? 'pending';
    const date = checkedAt
      ? new Date(checkedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
      : '';
    const display =
      state === 'waiting' && check.reason === 'no-releases'
        ? t('暂无正式版', 'No stable release')
        : label(state);
    return `<article class="release-row">
      <div class="release-top"><a href="${esc(pr.url)}" target="_blank" rel="noopener">${esc(pr.repo)} <span>#${pr.number}</span></a>
      <span class="pill ${state === 'confirmed' ? 'listed' : state === 'waiting' ? 'absent' : ''}">${display}</span></div>
      <p>${esc(pr.title)}</p>
      <div class="proof">${result(row)}</div>
      <div class="release-end"><small>${t('合并于', 'Merged')} ${esc(pr.mergedAt.slice(0, 10))}${date ? ' · ' + t('核对于', 'Checked') + ' ' + date : ''}</small>
      <button data-release="${i}" ${active ? 'disabled' : ''}>${check ? t('重新核对', 'Recheck') : t('查版本', 'Check release')} ↗</button></div></article>`;
  }

  function matches() {
    const q = query.trim().toLowerCase();
    return rows.filter(
      ({ pr, check }) =>
        (!filter || (check?.status ?? 'pending') === filter) &&
        (pr.repo + ' #' + pr.number + ' ' + pr.title).toLowerCase().includes(q),
    );
  }

  function paint() {
    if (!$('release-rows')) return;
    const found = matches(),
      visible = found.slice(0, limit);
    const checked = rows.filter((row) => row.check).length;
    const count = rows.filter((row) => row.check?.status === 'confirmed').length;
    $('release-tally').textContent = t(
      `已确认 ${count} 条进入正式版 · 已查 ${checked}/${rows.length}`,
      `${count} confirmed in stable releases · ${checked}/${rows.length} checked`,
    );
    const batch = nextBatch(found);
    $('release-check').hidden = !active && !batch.length;
    $('release-check').textContent = active
      ? t('停止', 'Stop')
      : t(`核对 ${batch.length} 条`, `Check ${batch.length} PR${batch.length === 1 ? '' : 's'}`);
    $('release-notes').disabled = !count;
    $('release-status').textContent = progress || message || '';
    $('release-rows').innerHTML =
      visible.map(rowHTML).join('') ||
      `<p class="empty">${rows.length ? t('没有符合条件的记录', 'No matching records') : t('合并后可在这里查询版本。', 'Merged PRs will appear here.')}</p>`;
    $('release-more').hidden = visible.length >= found.length;
    $('release-more').textContent =
      t('显示更多', 'Show more') + ` · ${visible.length}/${found.length}`;
    $('release-rows')
      .querySelectorAll('[data-release]')
      .forEach((b) => (b.onclick = () => run([visible[Number(b.dataset.release)]])));
  }

  async function run(batch) {
    if (active) return active.abort();
    if (!batch.length) return;
    const controller = (active = new AbortController());
    message = '';
    try {
      const outcome = await checkBatch(batch, {
        signal: controller.signal,
        onProgress(index, row) {
          current = row;
          progress =
            t('核对中', 'Checking') +
            ` ${index + 1}/${batch.length} · ${row.pr.repo} #${row.pr.number}`;
          paint();
        },
      });
      if (outcome === 'limited')
        message = t(
          'GitHub 暂时限制了查询，已停止。请稍后重试。',
          'GitHub limited requests. Checks stopped. Try later.',
        );
      if (outcome === 'retained')
        message = t('未能更新，保留上次核对结果。', 'Refresh unavailable. Previous result kept.');
    } catch {
      message = controller.signal.aborted
        ? t('已停止，保留已完成的结果。', 'Stopped. Completed checks kept.')
        : t('核对失败，请重试。', 'Check failed. Try again.');
    } finally {
      active = current = progress = null;
      if (!disposed) paint();
    }
  }

  function markdown() {
    const md = releaseMarkdown(rows, t(false, true));
    modal(
      t('已确认的版本', 'Confirmed releases'),
      `<p>${t('只包含已确认的记录，含 PR、版本和提交对比链接。', 'Includes all confirmed PRs with release and comparison links.')}</p>
      <textarea aria-label="Markdown" readonly id="release-md">${esc(md)}</textarea>
      <button class="primary" id="copy-release">${t('复制 Markdown', 'Copy Markdown')}</button><div id="release-feedback" class="foot" role="status"></div>`,
    );
    $('copy-release').onclick = () => copy($('release-md'), $('release-feedback'));
  }

  let disposed = false;
  function mount() {
    $('release-view').innerHTML = `
    <div class="release-intro">
      <h2>${t('哪些 PR 已经随版本发布？', 'Which PRs made it into a release?')}</h2>
      <p id="release-tally"></p>
      <div class="release-actions"><button class="primary" id="release-check"></button><button id="release-notes">${t('导出已确认记录', 'Export confirmed')} · Markdown</button></div>
      <details><summary>${t('如何核对版本', 'How verification works')}</summary><p>${t('每次点击最多查 3 条 PR，每条最多发出 5 次公开请求。只查看最近 20 条 GitHub Releases，从合并后发布的正式版中最多抽查 3 个标签。仅当标签历史包含合并提交时才确认。', 'Check up to 3 PRs per click, up to 5 public requests each. From the latest 20 GitHub Releases we compare up to 3 stable tags published after the merge. Confirmation requires the merge commit in the tag’s history.')}</p>
      <p>${t('命中的版本未必是首个版本。回滚、移植、其他发布渠道及实际部署情况请另行确认。', 'A match may not be the first release. Reverts, cherry-picks, other channels and deployments need separate checks.')}</p></details>
    </div>
    <div class="filters"><input id="release-filter" type="search" placeholder="${t('搜索仓库、标题或编号', 'Find a repository, title or #')}" aria-label="${t('搜索已合并 PR', 'Search merged PRs')}">
    <select id="release-state" aria-label="${t('版本状态', 'Release status')}"><option value="">${t('全部状态', 'All statuses')}</option>
    ${['confirmed', 'pending', 'waiting', 'unverified'].map((k) => `<option value="${k}">${label(k)}</option>`).join('')}</select></div>
    <p id="release-status" role="status"></p>
    <div id="release-rows"></div><button id="release-more"></button>`;
    $('release-filter').value = query;
    $('release-state').value = filter;
    $('release-filter').oninput = (e) => {
      query = e.target.value;
      limit = 10;
      paint();
    };
    $('release-state').onchange = (e) => {
      filter = e.target.value;
      limit = 10;
      paint();
    };
    $('release-more').onclick = () => {
      limit += 10;
      paint();
    };
    $('release-check').onclick = () => run(nextBatch(matches()));
    $('release-notes').onclick = markdown;
    paint();
  }
  return {
    mount,
    stop() {
      active?.abort();
    },
    dispose() {
      disposed = true;
      active?.abort();
    },
  };
}
