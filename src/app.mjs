import { checkMoreLists, loadProfile, MORE_LISTS, parseLogin } from './github.mjs';
import { actionCommit, asPNG, markdown, queryURL, workflow } from './share.mjs';
import { summarize, exportCSV, exportProjects } from './stats.mjs';
import { renderCard } from './card.mjs';
import { createReleaseView } from './release-view.mjs';

const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
let english = params.get('lang')
  ? params.get('lang') === 'en'
  : !navigator.language.startsWith('zh');
const t = (zh, en) => (english ? en : zh);
const fmt = (num) => num.toLocaleString('en-US');
const esc = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const gh = 'https://github.com/';
const batchSize = 8;
const stateNames = () => ({
  merged: t('已合并', 'Merged'),
  closed: t('未合并关闭', 'Closed'),
  open: t('开放中', 'Open'),
  listed: t('已上榜', 'Listed'),
  absent: t('名单暂未显示', 'Not listed yet'),
  unknown: t('未核实', 'Unverified'),
});
const icons = {
  card: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M2 9h20M6 15h5"/>',
  share: '<path d="M10 14l4-4M8 10l-2 2a4 4 0 0 0 6 6l2-2m-4-8 2-2a4 4 0 0 1 6 6l-2 2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  star: '<path d="m12 2 3 6.4 7 1-5 5 1.2 7L12 18l-6.2 3.4 1.2-7-5-5 7-1Z"/>',
};
const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[name]}</svg>`;
let profile, summary, currentRequest, sample, tab, page, exactRepo;
let releaseView;
const cache = new Map();

function download(text, name, type) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

function modal(title, content) {
  $('#body').innerHTML = `<h2 id="dialog-title">${title}</h2>${content}`;
  $('#modal').showModal();
}

async function copy(field, feedback) {
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    feedback.textContent = t('已复制', 'Copied');
  } catch {
    feedback.textContent = t('请手动复制已选内容', 'Copy the selected text manually');
  }
}

function shareURL() {
  const url = queryURL(location.href, profile.login, english);
  return tab === 'releases' ? url + '&view=releases' : url;
}

function bindPNG(svg, login) {
  const button = $('#png');
  const message = $('#body .foot');
  button.onclick = async () => {
    button.disabled = true;
    try {
      download(await asPNG(svg), login + '-footprints.png', 'image/png');
    } catch {
      message.textContent = t(
        'PNG 导出失败，请下载 SVG。',
        'PNG unavailable. Try the SVG download.',
      );
    } finally {
      button.disabled = false;
    }
  };
}

function showCard() {
  const svg = renderCard(summary);
  const name = 'pr-footprints.svg';
  const text = markdown(profile.login, shareURL());
  modal(
    sample ? t('示例卡片', 'Sample card') : t('贡献卡片', 'Profile card'),
    `
    <img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="PR Footprints · ${esc(profile.login)}">
    ${sample ? `<div class="sample-guide">${t('当前示例为', 'This sample is for')} @${esc(profile.login)}. <button id="own-card">${t('生成我的卡片', 'Make my own card')} →</button></div>` : ''}
    <p>${t('将 SVG 放在个人主页的 README.md 旁，或用下方的工作流自动生成图片。把这行 Markdown 粘贴进 README。', 'Save the SVG next to your profile README.md or let the workflow below create it. Paste this Markdown into the README.')}</p>
    <textarea aria-label="Markdown" readonly>${esc(text)}</textarea>
    <div class="buttons"><button id="svg" class="primary">${t('下载 SVG', 'Download SVG')}</button><button id="copy">${t('复制 Markdown', 'Copy Markdown')}</button><button id="png">${t('另存 PNG', 'Save PNG')}</button></div>
    <div class="foot" role="status"></div>
    <details><summary>${t('用 GitHub Actions 每周自动更新', 'Update the card weekly with GitHub Actions')}</summary>
    <p>${t('在公开的同名个人主页仓库中，将以下内容保存到', 'In your public USERNAME/USERNAME profile repository, save this as')} <code>.github/workflows/pr-footprints.yml</code>${t('，然后在 Actions 中手动运行一次。', ' and run it once from the Actions tab.')}</p>
    <textarea id="yaml" aria-label="GitHub Actions YAML" readonly>${esc(workflow)}</textarea>
    <div class="buttons"><button id="copy-workflow" class="primary">${t('复制工作流', 'Copy workflow')}</button><button id="download-workflow">${t('下载 YAML', 'Download YAML')}</button></div>
    <div class="foot" role="status"></div>
    <p>${t('工作流使用仓库自带的令牌写入根目录下的 pr-footprints.svg。请先检查写入权限和', 'The action uses the built-in token to write pr-footprints.svg at the repository root. Review write access and the')} <a href="${gh}bujishx/pr-footprints/tree/${actionCommit}" target="_blank" rel="noopener">${t('固定版本的源码', 'pinned source')} ↗</a></p></details>`,
  );
  $('#svg').onclick = () => download(svg, name, 'image/svg+xml');
  if (sample)
    $('#own-card').onclick = () => {
      $('#modal').close();
      $('#login').focus();
      $('#login').select();
      inform(
        t(
          '输入你的用户名，查询完成后再生成卡片。',
          'Enter your username, then open the profile card on your results.',
        ),
      );
    };
  $('#copy').onclick = () => copy($('#body textarea'), $('#body .foot'));
  $('#copy-workflow').onclick = () => copy($('#yaml'), $('details .foot'));
  $('#download-workflow').onclick = () => download(workflow, 'pr-footprints.yml', 'text/yaml');
  bindPNG(svg, profile.login);
}

function share() {
  const url = shareURL();
  const svg = renderCard(summary);
  modal(
    t('分享查询', 'Share lookup'),
    `
    <img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="PR Footprints · ${esc(profile.login)}">
    <p>${t('分享链接会重新查询公开数据。下载 PNG 可保留这一次的记录。', 'The link refreshes public data when opened. Save a PNG to share this snapshot.')}</p>
    <textarea aria-label="URL" readonly>${esc(url)}</textarea><div class="foot" role="status"></div>
    <div class="buttons"><button class="primary" id="copy">${t('复制链接', 'Copy link')}</button><button id="png">${t('下载 PNG', 'Download PNG')}</button></div>`,
  );
  $('#copy').onclick = () => copy($('#body textarea'), $('#body .foot'));
  bindPNG(svg, profile.login);
}

function help() {
  modal(
    t('数据说明', 'About the data'),
    `
    <p>${t('输入 GitHub 用户名即可查询。不需要登录，不接收令牌。查询从浏览器直达 GitHub 的公开 API，仅在当前页面短暂缓存。', 'Look up a GitHub username without signing in or supplying a token. Queries go directly to GitHub’s public API. Only this tab holds a short-lived cache.')}</p>
    <p>${t('只看本人发起、目标仓库不在本人账号下的公开 PR，包括向组织提交的 PR。按创建时间最多读取最新 500 条。合并率为已合并数除以本次读取的全部 PR 数，含开放中的 PR。', 'Public PRs authored by the user in repositories outside their account, including organizations. Up to 500 most recently created PRs. The merge rate divides merged PRs by all fetched PRs, including open ones.')}</p>
    <p>${t('按最近合并时间先核对 16 个仓库，可分批继续，每批最多 8 个。每个仓库最多查看 200 名贡献者。名单可能延迟更新，也可能包含之前的贡献。未核实表示检查不完整。', 'We check the 16 most recent repositories with merges first. Continue in batches of up to eight. We scan up to 200 contributors per repo. Lists may lag or reflect earlier work. Unverified means the check is incomplete.')}</p>
    <p>${t('Star 数按已合并项目去重相加，代表这些项目的关注度。地区来自仓库所有者公开填写的资料。GitHub 访问受限时可能只有部分数据。', 'Stars are summed once per merged-into repository, indicating project popularity. Locations come from public owner profiles. API limits may leave some fields unavailable.')}</p>
    <p><a href="https://github.com/bujishx/pr-footprints#readme">README ↗</a></p>`,
  );
}

function sidebar() {
  const s = summary;
  const labels = stateNames();
  const colors = { merged: '#137e68', open: '#9cddca', closed: '#f1a574' };
  const a = s.total ? (100 * s.merged) / s.total : 0;
  const b = s.total ? (100 * (s.merged + s.open)) / s.total : 0;
  const ring = s.total
    ? `conic-gradient(${colors.merged} ${a}%,${colors.open} ${a}% ${b}%,${colors.closed} ${b}%)`
    : '#e8eeed';
  const locations = s.rows.filter((r) => r.location);
  const next = Math.min(profile.remaining?.length || 0, MORE_LISTS);
  return `<section class="panel"><h2>${t('PR 状态', 'PR breakdown')}</h2>
    <div class="split"><div class="ring" style="background:${ring}"><div><strong>${s.rate}</strong><small>${t('合并率', 'Merge rate')}</small></div></div>
    <ul class="legend">${['merged', 'open', 'closed'].map((k) => `<li><i class="dot" style="background:${colors[k]}"></i>${labels[k]}<strong>${s[k]}</strong></li>`).join('')}</ul></div>
    <p class="foot">${t('按本次读取的全部外部 PR 计算，含开放中的 PR。', 'Based on all fetched external PRs, including open ones.')}</p></section>
    <section class="panel"><h2>${t('项目影响力', 'Project reach')}</h2>
    <div class="meter-label"><span>${t('提交过 PR 的仓库', 'Repos reached')}</span><b>${s.submittedTo}</b></div>
    <div class="meter-label"><span>${t('已合并的仓库', 'Repos with merges')}</span><b>${s.projects}</b></div>
    <div class="metric"><b>${s.starsKnown ? fmt(s.stars) : '—'}</b> ★<small>${t('已合并项目累计 Star，按仓库去重', 'Stars across unique merged-into repos')} · ${s.starsKnown}/${s.projects}</small></div>
    <div class="meter-label"><span>${t('贡献者名单已核实', 'Lists checked')}</span><b>${s.verified} / ${s.projects}</b></div>
    <progress aria-label="${t('已核实名单', 'Lists checked')}" value="${s.verified}" max="${s.projects || 1}"></progress>
    ${next && !sample && !profile.limited ? `<button id="more-lists">${t('继续核对 ' + next + ' 个仓库', 'Check ' + next + ' more ' + (next === 1 ? 'repository' : 'repositories'))} →</button>` : ''}
    ${s.projects ? `<button class="export" id="projects-csv">${icon('download')}${t('项目与名单 CSV', 'Projects & lists CSV')}</button>` : ''}
    <p class="foot" style="margin-top:17px">${t('名单可能延迟更新。未核实的仓库不计入已上榜数。', 'Contributor lists may lag. Unverified repositories do not count as listings.')}</p></section>
    ${
      locations.length
        ? `<section class="panel"><h2>${t('合作足迹', 'Community footprint')}</h2>
    <ul class="locations">${locations.map((r) => `<li>${esc(r.location)}<small>${esc(r.name)}</small></li>`).join('')}</ul>
    <p class="foot">${t('仅展示仓库所有者公开填写的地区。', 'Only locations shared by repository owners.')}</p></section>`
        : ''
    }`;
}

function warning() {
  if (!profile.limited) return '';
  const reset = profile.resetAt && new Date(profile.resetAt).toLocaleTimeString(t('zh-CN', 'en'));
  const retry = reset
    ? t(' 本地时间 ' + reset + ' 后可重试。', ' Try again after ' + reset + ' local time.')
    : '';
  return `<div class="notice">${t('GitHub 暂时限制了请求。仍可下载已读取的 PR，未核实的名单不计作未入榜。', 'GitHub limited some requests. You can still export the PRs shown. Unverified listings remain unknown.')}${esc(retry)}</div>`;
}

function statistics() {
  const s = summary;
  const metrics = [
    [s.total, t('外部 PR', 'External PRs')],
    [s.merged, t('已合并 PR', 'Merged PRs')],
    [s.projects, t('合并项目', 'Merged into')],
    [
      s.verified === s.projects ? s.listed : s.verified ? '≥ ' + s.listed : '—',
      t('已进贡献者名单', 'Contributor lists'),
    ],
  ];
  return metrics.map(([v, k]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('');
}

function render() {
  const s = summary;
  const stamp = new Date(s.updatedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const source = sample ? t('示例快照', 'Sample') : t('查询时间', 'Fetched');
  const avatar = /^https:\/\/avatars\.githubusercontent\.com\//.test(profile.avatarUrl)
    ? `<img src="${esc(profile.avatarUrl)}" alt="">`
    : '';
  const login = esc(profile.login);
  const reload = sample ? `<button id="reload">${t('查最新', 'Update')} ↗</button>` : '';
  $('#view').innerHTML = `<section class="hero">
      <div class="hero-head"><div class="identity"><div class="avatar">${login[0].toUpperCase()}${avatar}</div>
      <div><a class="handle" href="${gh}${login}">@${login} ↗</a>
      <small>${source} · ${stamp} ${reload}</small></div></div>
      <div class="buttons"><button id="share" class="share" aria-label="${t('分享', 'Share')}" title="${t('分享', 'Share')}">${icon('share')}</button>
      <button id="card" aria-label="${t('生成贡献卡片', 'Create profile card')}">${icon('card')}<span class="wide">${t('生成贡献卡片', 'Profile card')}</span></button></div></div>
      <div class="stats">${statistics()}</div></section>
      ${s.incomplete ? `<div class="notice">${t('仅统计本次读取的 ' + s.total + ' 条 PR。搜索匹配 ' + profile.total + ' 条，可能受分页、索引或额度限制。', 'Partial results. Showing ' + s.total + ' fetched PRs of ' + profile.total + ' search matches. Pagination, indexing or API limits may apply.')}</div>` : ''}
      <div id="warning">${warning()}</div>
      <div class="columns"><section class="panel list">
      <div class="panel-title"><div class="tabs">
      <button id="projects">${t('合并项目', 'Projects')}<span>${s.projects}</span></button>
      <button id="prs">${t('PR 记录', 'PRs')}<span>${s.total}</span></button>
      <button id="releases">${t('版本追踪', 'Releases')}</button></div>
      <button class="export" id="csv">${icon('download')}<span class="wide">${t('全部记录', 'All PRs')}</span> CSV</button></div>
      <div id="release-view" hidden></div><div id="standard-view">
      <div class="filters"><input type="search" id="filter"><select id="state"></select></div>
      <div id="rows" class="rows"></div>
      <div class="paging"><span id="count" aria-live="polite"></span><div><button id="prev">${t('上一页', 'Prev')}</button><button id="next">${t('下一页', 'Next')}</button></div></div></div></section>
      <aside></aside></div>`;
  renderSidebar();
  if (sample) $('#reload').onclick = () => search(profile.login);
  const img = $('.avatar img');
  if (img) {
    img.onerror = () => img.remove();
    if (img.complete && !img.naturalWidth) img.remove();
  }
  $('#share').onclick = share;
  $('#card').onclick = showCard;
  $('#csv').onclick = () =>
    download(exportCSV(profile.prs), s.login + '-prs.csv', 'text/csv;charset=utf-8');
  $('#projects').onclick = () => changeTab('projects');
  $('#prs').onclick = () => changeTab('prs');
  $('#releases').onclick = () => changeTab('releases');
  $('#filter').oninput = () => {
    exactRepo = '';
    page = 0;
    drawRows();
  };
  $('#state').onchange = () => {
    page = 0;
    drawRows();
  };
  $('#prev').onclick = () => {
    page--;
    drawRows();
  };
  $('#next').onclick = () => {
    page++;
    drawRows();
  };
  changeTab(tab || (s.projects ? 'projects' : 'prs'));
}

function changeTab(name, repo = '') {
  exactRepo = repo.toLowerCase();
  tab = name;
  page = 0;
  const projects = name === 'projects';
  for (const id of ['projects', 'prs', 'releases']) {
    $('#' + id).setAttribute('aria-pressed', name === id);
  }
  const releases = name === 'releases';
  $('#standard-view').hidden = releases;
  $('#release-view').hidden = !releases;
  $('#csv').hidden = releases;
  const url = new URL(location.href);
  if (releases) url.searchParams.set('view', 'releases');
  else url.searchParams.delete('view');
  history.replaceState(null, '', url.href);
  if (releases) return releaseView.mount();
  releaseView.stop();
  const label = projects
    ? t('搜索项目', 'Find a repository')
    : t('搜索仓库、标题或编号', 'Find a repository, title or #');
  $('#filter').value = repo;
  $('#filter').placeholder = label;
  $('#filter').setAttribute('aria-label', label);
  const labels = stateNames();
  const states = projects ? ['listed', 'absent', 'unknown'] : ['merged', 'open', 'closed'];
  $('#state').setAttribute('aria-label', t('状态筛选', 'Filter by status'));
  $('#state').innerHTML =
    `<option value="">${t('全部状态', 'All statuses')}</option>` +
    states.map((s) => `<option value="${s}">${labels[s]}</option>`).join('');
  drawRows();
}

function drawRows() {
  const query = $('#filter').value.toLowerCase().trim();
  const state = $('#state').value;
  const projects = tab === 'projects';
  const rows = (projects ? summary.rows : profile.prs).filter(
    (r) =>
      (!exactRepo || r.repo.toLowerCase() === exactRepo) &&
      (!state || state === (projects ? r.credit : r.state)) &&
      (projects ? r.name : r.repo + ' ' + r.title + ' #' + r.number).toLowerCase().includes(query),
  );
  const labels = stateNames();
  page = Math.min(page, Math.max(0, Math.ceil(rows.length / batchSize) - 1));
  const start = page * batchSize;
  const shown = rows.slice(start, start + batchSize);
  const color = {
    Python: '#3885bd',
    TypeScript: '#4979b4',
    Go: '#12b8c5',
    C: '#6b7280',
    JavaScript: '#e1be29',
    Rust: '#d4703f',
  };
  $('#rows').innerHTML =
    shown
      .map((r, i) => {
        const status = projects ? r.credit : r.state;
        const tag = `<span class="pill ${status}">${labels[status]}</span>`;
        if (!projects)
          return `<div class="row"><div><a href="${esc(r.url)}">${esc(r.title)}</a><small>${esc(r.repo)} #${r.number} · ${r.createdAt.slice(0, 10)}</small></div>${tag}</div>`;
        const [owner, name] = r.name.split('/');
        const lang = r.language
          ? `<span class="inline"><i class="dot" style="background:${Object.hasOwn(color, r.language) ? color[r.language] : '#73899a'}"></i>${esc(r.language)}</span>`
          : '';
        return `<div class="row"><div><a href="${gh}${esc(r.name)}"><span>${esc(owner)} / </span>${esc(name)}</a>
      <small>${lang}${r.stars != null ? `<span class="inline">${icon('star')}${fmt(r.stars)}</span>` : ''}
      <button class="latest" data-index="${i}">${r.count} ${t('个已合并 PR', 'merged')} →</button></small></div>
      <a href="${gh}${esc(r.name)}/graphs/contributors" class="pill ${status}">${labels[status]}</a></div>`;
      })
      .join('') || `<div class="empty">${t('没有符合条件的记录', 'No matching records')}</div>`;
  document.querySelectorAll('[data-index]').forEach(
    (b) =>
      (b.onclick = () => {
        const name = shown[Number(b.dataset.index)].name;
        changeTab('prs', name);
        $('#state').value = 'merged';
        drawRows();
        $('#prs').focus();
      }),
  );
  $('#prev').disabled = !page;
  $('#next').disabled = start + batchSize >= rows.length;
  $('#count').textContent =
    (rows.length ? start + 1 + '–' + (start + shown.length) : '0') + ' / ' + rows.length;
}

function translate() {
  document.documentElement.lang = t('zh-CN', 'en');
  $('h1').textContent = t('GitHub 贡献足迹', 'GitHub contribution footprint');
  $('#subtitle').textContent = t(
    '查看合并记录、贡献者名单和收录你代码的正式版，生成主页卡片。无需登录。',
    'Trace your PRs from merge to release. Check contributor lists and make a README card. No sign-in.',
  );
  $('#help').textContent = t('数据说明', 'About');
  $('#lang').textContent = t('EN', '中文');
  $('#go').textContent = t('查询', 'Explore');
  $('#login').placeholder = t('GitHub 用户名或主页链接', 'GitHub username or profile URL');
  $('#login').setAttribute('aria-label', $('#login').placeholder);
  $('#login').setCustomValidity('');
  $('#feedback').textContent = t('反馈问题 ↗', 'Report an issue ↗');
  $('.source').innerHTML = icon('star') + t('在 GitHub 加星', 'Star on GitHub');
  $('.source').setAttribute(
    'aria-label',
    t('前往 GitHub 给 PR Footprints 加星', 'Star PR Footprints on GitHub'),
  );
  document.title = 'PR Footprints · ' + $('h1').textContent;
}
function inform(message = '', action = '', callback = null) {
  const box = $('#status');
  box.className = action && action !== t('取消', 'Cancel') ? 'warn' : '';
  box.textContent = message;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action;
    b.onclick = callback;
    box.append(b);
  }
}
function setBusy(busy) {
  $('#go').disabled = busy;
  $('#lang').disabled = busy;
  $('#view').setAttribute('aria-busy', busy);
  for (const button of document.querySelectorAll(
    '#card, #share, #reload, #more-lists, #projects-csv',
  ))
    button.disabled = busy;
}

function renderSidebar() {
  $('aside').innerHTML = sidebar();
  if ($('#more-lists')) $('#more-lists').onclick = moreLists;
  if ($('#projects-csv'))
    $('#projects-csv').onclick = () =>
      download(exportProjects(summary), summary.login + '-projects.csv', 'text/csv;charset=utf-8');
}

// Keep the chosen page, filter and tab when more evidence arrives.
function updateDetails(data) {
  profile = data;
  summary = summarize(data);
  $('.stats').innerHTML = statistics();
  renderSidebar();
  $('#warning').innerHTML = warning();
  if (tab === 'projects') drawRows();
}

async function moreLists() {
  const req = (currentRequest = new AbortController());
  setBusy(true);
  inform(t('正在核对更多名单…', 'Checking more lists…'), t('取消', 'Cancel'), () => req.abort());
  try {
    const previous = profile;
    const data = await checkMoreLists(previous, { signal: req.signal });
    if (req !== currentRequest || req.signal.aborted) return;
    const key = data.login.toLowerCase();
    const hit = cache.get(key);
    if (data.limited) cache.delete(key);
    else if (hit?.data === previous) hit.data = data;
    updateDetails(data);
    inform(
      t(
        '已核实 ' + summary.verified + ' / ' + summary.projects + ' 份名单。',
        summary.verified + ' of ' + summary.projects + ' lists verified.',
      ),
    );
  } catch {
    if (req === currentRequest)
      inform(
        req.signal.aborted
          ? t('已取消，保留之前的结果。', 'Canceled. Previous results kept.')
          : t('未能继续核对，请重试。', 'Could not check more lists. Please retry.'),
      );
  } finally {
    if (req === currentRequest) setBusy(false);
  }
}
function display(data, isSample, initialValue) {
  profile = data;
  sample = isSample;
  summary = summarize(data);
  releaseView?.dispose();
  releaseView = createReleaseView(data, { t, esc, modal, copy });
  tab = new URL(location.href).searchParams.get('view') === 'releases' ? 'releases' : null;
  if ($('#login').value === initialValue) $('#login').value = isSample ? '' : profile.login;
  render();
}

async function demo() {
  const initialValue = $('#login').value;
  currentRequest?.abort();
  const req = (currentRequest = new AbortController());
  setBusy(true);
  inform();
  try {
    const response = await fetch('./assets/bujishx.json', { signal: req.signal });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (currentRequest !== req) return;
    display(data, true, initialValue);
    history.replaceState(
      null,
      '',
      (english ? '?lang=en' : '?lang=zh') + (tab === 'releases' ? '&view=releases' : ''),
    );
  } catch {
    if (!req.signal.aborted)
      inform(t('示例加载失败，请直接查询用户名。', 'Example unavailable. Try a username.'));
  } finally {
    if (currentRequest === req) setBusy(false);
  }
}

async function search(value) {
  releaseView?.stop();
  currentRequest?.abort();
  const req = (currentRequest = new AbortController());
  setBusy(true);
  const key = parseLogin(value).toLowerCase();
  const hit = cache.get(key);
  let preview = false;
  try {
    inform(t('正在查询公开记录…', 'Looking up public activity…'));
    const data =
      hit && Date.now() - hit.at < 180000
        ? hit.data
        : await loadProfile(value, {
            signal: req.signal,
            onOverview(data) {
              if (req !== currentRequest || req.signal.aborted) return;
              preview = true;
              display(data, false, value);
              setBusy(true);
              history.replaceState(null, '', shareURL());
            },
            onProgress: (msg) => {
              if (req === currentRequest)
                inform(
                  t(msg, 'Reading GitHub data… ' + (msg.match(/\d+ \/ \d+/)?.[0] || '')),
                  t('取消', 'Cancel'),
                  () => {
                    req.abort();
                    if (!profile) $('#view').replaceChildren();
                    inform(
                      t('查询已取消。', 'Lookup canceled.'),
                      t('查看示例', 'Show example'),
                      demo,
                    );
                  },
                );
            },
          });
    if (req !== currentRequest || req.signal.aborted) return;
    if (!data.limited && (!hit || hit.data !== data)) cache.set(key, { data, at: Date.now() });
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    if (preview) {
      updateDetails(data);
    } else {
      display(data, false, value);
    }
    history.replaceState(null, '', shareURL());
    inform();
  } catch (error) {
    if (req !== currentRequest || req.signal.aborted) return;
    const hint = /用户名|找不到/.test(error.message)
      ? 'Check the GitHub username.'
      : /限制|额度/.test(error.message)
        ? 'GitHub rate limit reached. Please try later.'
        : 'Unable to reach GitHub. Please retry later.';
    const prior = profile
      ? t(' 下方仍为 @' + profile.login + ' 的数据。', ' Still showing @' + profile.login + '.')
      : '';
    if (!profile) $('#view').replaceChildren();
    inform(t(error.message, hint) + prior, t('查看示例', 'Show example'), demo);
  } finally {
    if (req === currentRequest) setBusy(false);
  }
}

$('#search').onsubmit = (e) => {
  e.preventDefault();
  search($('#login').value);
};
$('#help').onclick = help;
$('#lang').onclick = () => {
  english = !english;
  translate();
  if (profile) render();
  inform();
  const url = new URL(location.href);
  url.searchParams.set('lang', t('zh', 'en'));
  history.replaceState(null, '', url.href);
};
translate();
if (params.get('user')) {
  $('#login').value = params.get('user').slice(0, 256);
  search(params.get('user'));
} else {
  demo();
}
