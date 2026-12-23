# PR Footprints

**Where did your PRs land?** See which projects merged your pull requests and which ones list you as a contributor. Put both counts on your GitHub profile.

[**Try it with your username →**](https://bujishx.github.io/pr-footprints/?lang=en) · [中文说明](README.zh-CN.md) · [Weekly card](#weekly-card) · [Report an issue](https://github.com/bujishx/pr-footprints/issues)

[![Example profile card for bujishx showing external PRs, merged projects and contributor listings](assets/sample.svg)](https://bujishx.github.io/pr-footprints/?lang=en)

## Check your contributions

1. Enter a GitHub username or paste a profile URL. The browser reads public data directly from GitHub. No sign-in or personal token needed.
2. Open a project's **merged** count to see the individual PRs. Use the **Listed** filter to find projects where GitHub returned your account in the contributor list.
3. Choose **Profile card** to copy Markdown and download the SVG, or **Share** for a PNG and a link that reruns the lookup. Export all fetched PRs as CSV for a spreadsheet.

[![Search results showing project filters, PRs and separate contributor checks](assets/dashboard.png)](https://bujishx.github.io/pr-footprints/?lang=en)

## Weekly card

For a one-time snapshot, save `pr-footprints.svg` next to your profile README and paste the Markdown from the app. **Search for your own username first.** The initial example belongs to @bujishx.

To generate the SVG automatically, add this file to **your public personal profile repository** (`USERNAME/USERNAME`) on its default branch. Save it as `.github/workflows/pr-footprints.yml`.

```yaml
name: Update PR Footprints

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
      - uses: bujishx/pr-footprints@0f5e8380972d2eccd2073054626a9db2061e66a1
```

Open **Actions → Update PR Footprints → Run workflow** once on the default branch. In `README.md`, replace `USERNAME` below with your GitHub handle.

```md
[![My PR Footprints](./pr-footprints.svg)](https://bujishx.github.io/pr-footprints/?user=USERNAME&lang=en)
```

[See a working profile](https://github.com/bujishx) · [View the workflow](https://github.com/bujishx/bujishx/blob/main/.github/workflows/pr-footprints.yml) · [Review the pinned action](https://github.com/bujishx/pr-footprints/tree/0f5e8380972d2eccd2073054626a9db2061e66a1)

The workflow runs on Mondays at 06:17 UTC and on manual dispatch. It uses the built-in GitHub token with `contents: write` to commit the card. It doesn't check out your repository or require a personal secret. It leaves an unrelated file at the target path alone and skips the write on incomplete API responses. If your branch rules prevent direct writes, use the manual SVG.

## How to read the numbers

- **External PRs** are public pull requests authored by the account in repositories it doesn't own, including organizations. The report covers up to the latest 500 by creation date. The merge rate includes open and closed PRs in the denominator.
- **Contributor lists** are a separate check. A merge can appear before a list updates, and a listing can reflect other work. PR Footprints checks up to 200 contributors in each of the eight most recently merged-into repositories. A truncated or unavailable list without a match stays **Unverified**. A dash means no checks completed and ≥ marks a lower bound.
- **Stars** belong to distinct repositories with available data. Locations come from public owner profiles.
- **Privacy and limits**. The site has no analytics scripts. The web app keeps successful lookups in tab memory for three minutes. Usernames appear in share links. GitHub may throttle requests. If that happens, wait and retry. The demo and exported images are dated snapshots.

## Run locally

Use Node.js 22 or newer for the tests and command-line card generator. No package installation is required. For the app, serve the repository with a static web server.

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [localhost:8080](http://127.0.0.1:8080/). In another terminal, run the tests or generate a card locally.

```sh
node --test
node scripts/card.mjs --sample > sample.svg
node scripts/card.mjs USERNAME > pr-footprints.svg
```
