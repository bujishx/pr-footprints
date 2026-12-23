export const actionCommit = '064c0683429911451e4be73de008df53d5bf6cc6';
export const workflow = `name: Update PR Footprints

on:
  workflow_dispatch:
  schedule:
    - cron: '17 6 * * 1'

permissions:
  contents: write

jobs:
  card:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: bujishx/pr-footprints@${actionCommit}
`;

export function queryURL(base, login, english) {
  const url = new URL('./', base);
  url.searchParams.set('user', login);
  url.searchParams.set('lang', english ? 'en' : 'zh');
  return url.href;
}

export function markdown(login, url) {
  return `[![PR Footprints · @${login}](./pr-footprints.svg)](${url})`;
}

// Rasterize a self-contained SVG locally. No profile data is uploaded.
export async function asPNG(svg) {
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 496;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))),
      'image/png',
    ),
  );
}
