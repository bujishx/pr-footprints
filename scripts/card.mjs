// Generate the same portable card as the web UI. No authentication is required.
import { readFile } from 'node:fs/promises';
import { renderCard } from '../src/card.mjs';
import { loadProfile } from '../src/github.mjs';
import { summarize } from '../src/stats.mjs';

const login = process.argv[2];
if (!login) {
  console.error('Usage: node scripts/card.mjs USERNAME > pr-footprints.svg');
  process.exitCode = 1;
} else {
  const profile =
    login === '--sample'
      ? JSON.parse(await readFile(new URL('../assets/bujishx.json', import.meta.url), 'utf8'))
      : await loadProfile(login, { includeMetadata: false });
  process.stdout.write(renderCard(summarize(profile)).trimEnd() + '\n');
}
