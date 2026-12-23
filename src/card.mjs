// A portable README image. All typography and geometry are local to the SVG.
function xmlText(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Pass the number of PRs actually examined as total, including for partial results. */
export function renderCard({
  login,
  updatedAt,
  total,
  merged,
  projects,
  listed,
  verified,
  incomplete,
}) {
  if (
    typeof login !== 'string' ||
    !login.trim() ||
    login.length > 39 ||
    /[\u0000-\u001f]/.test(login)
  ) {
    throw new TypeError('Invalid login');
  }
  if (
    ![total, merged, projects, listed].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    listed > projects ||
    projects > merged ||
    merged > total
  ) {
    throw new RangeError('Invalid PR counts');
  }

  const name = xmlText(login);
  const date = new Date(updatedAt).toISOString().slice(0, 10);
  const scope = incomplete ? 'Sample of public external PRs' : 'Public external PRs';
  const count =
    verified === projects
      ? listed
      : verified === 0
        ? '—'
        : `<tspan font-size="23" font-weight="normal">≥</tspan><tspan dx="4">${listed}</tspan>`;
  // Allow for a 39-character login in a system monospace font.
  const size = Math.min(39, Math.floor(820 / (login.length + 1)));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="248" viewBox="0 0 900 248" role="img" aria-labelledby="title summary">
  <title id="title">PR Footprints for @${name}</title>
  <desc id="summary">${scope} as of ${date} UTC. ${merged} of ${total} merged across ${projects} repositories. Confirmed on at least ${listed} contributor lists.</desc>
  <defs>
    <linearGradient id="sky" x2="1" y2=".16"><stop stop-color="#0d2330"/><stop offset=".59" stop-color="#102c38"/><stop offset="1" stop-color="#28606b"/></linearGradient>
    <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#ffe4a2"/><stop offset="1" stop-color="#ff9458"/></linearGradient>
    <clipPath id="edge"><rect width="900" height="248" rx="18"/></clipPath>
  </defs>
  <g clip-path="url(#edge)">
    <path fill="url(#sky)" d="M0 0h900v248H0z"/>
    <g fill="none" stroke="#a7dfcc" opacity=".2">
      <circle cx="777" cy="95" r="76"/>
      <circle cx="777" cy="95" r="97" stroke-dasharray="3 7"/>
      <circle cx="777" cy="95" r="129" stroke-dasharray="1 6"/>
    </g>
    <circle cx="777" cy="95" r="53" fill="url(#sun)"/>
    <path fill="#498b8b" d="m584 164 91-75 16 10 14-6 78 52 80-47 37 20v130H584Z"/>
    <path fill="#8ac7b4" d="m624 131 51-42 16 10 14-6 42 28-44-17-14 7-14-9Z"/>
    <path fill="#245566" d="m530 202 85-74 93 28 43-23 50 12 99-71v174H530Z"/>
    <path fill="#143845" d="m493 248 133-81 33 6 64-32 54 25 74-43 49 29v96Z"/>
    <path fill="#0e2733" d="m531 248 78-35 62-4 117-24 35 11 77-30v82Z"/>
    <path d="m555 201 75-44h35l60-40" stroke="#98e9cb" stroke-width="2" stroke-dasharray="4 5" fill="none"/>
    <g fill="#102c38" stroke="#98e9cb" stroke-width="2.5">
      <circle cx="630" cy="157" r="5"/><circle cx="665" cy="157" r="5"/><circle cx="725" cy="117" r="5"/>
    </g>
    <path stroke="#b6efdf" stroke-width="1.5" d="M602 68h10m-5-5v10m64-38h7m-3.5-3.5v7m181 21h9m-4.5-4.5v9"/>
    <g font-family="Arial, Helvetica, sans-serif">
      <path d="m36 42 7-13 8 13m-4-6 7-9 9 15H36" fill="none" stroke="#98e9cb" stroke-width="2.6" stroke-linejoin="round"/>
      <text x="74" y="41" fill="#98e9cb" font-size="16" letter-spacing="2.4" font-weight="bold">PR FOOTPRINTS</text>
      <text x="34" y="96" fill="#f6faf8" font-size="${size}" font-family="monospace" font-weight="bold">@${name}</text>
      <g fill="#98e9cb" font-size="36" font-weight="bold">
        <text x="36" y="151">${merged}<tspan dx="7" fill="#bfdbde" font-size="22" font-weight="normal">/ ${total}</tspan></text>
        <text x="214" y="151">${projects}</text>
        <text x="396" y="151">${count}</text>
      </g>
      <path d="M190 122v56m182-56v56" stroke="#87c6c0" stroke-opacity=".3"/>
      <g fill="#e6f1f2" font-size="16">
        <text x="36" y="178">PRs merged</text>
        <text x="214" y="178">Repos with merges</text>
        <text x="396" y="178">Contributor lists</text>
      </g>
      <text x="36" y="222" fill="#adcdd1" font-size="15">${scope} · Updated ${date} UTC</text>
    </g>
  </g>
</svg>\n`;
}
