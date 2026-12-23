# PR Footprints

**Did my fix make it into a release?** Follow a public pull request from merge to a stable GitHub release. Check contributor lists and turn the results into a weekly profile card.

[**Try it with your username →**](https://bujishx.github.io/pr-footprints/?lang=en) · [**See two verified releases**](https://bujishx.github.io/pr-footprints/?lang=en&view=releases) · [中文说明](README.zh-CN.md) · [Weekly card](#weekly-card) · [Report an issue](https://github.com/bujishx/pr-footprints/issues)

[![Example profile card for bujishx showing external PRs, merged projects and contributor listings](assets/sample.svg)](https://bujishx.github.io/pr-footprints/?lang=en)

## Follow a fix into a release

[goofish-cli #93](https://github.com/fancyboi999/goofish-cli/pull/93) fixed broken Markdown tables. The [v0.12.6 release](https://github.com/fancyboi999/goofish-cli/releases/tag/v0.12.6) mentions the fix. [Compare the merge with the tag](https://github.com/fancyboi999/goofish-cli/compare/ecd3c8533c1e033a64b89d4057c1a1defabcd52e...refs/tags/v0.12.6) to verify it yourself.

[![Release tracker with two confirmed PRs, tags, release notes and comparison links](assets/releases.png)](https://bujishx.github.io/pr-footprints/?lang=en&view=releases)

1. Search for your username and choose **Releases**. Filter by repository, PR number or title.
2. Check one PR or up to three at a time. You can stop between requests. **Export confirmed** gives you Markdown links to each PR, release and commit comparison.
3. Each check reads the 20 most recent GitHub Releases and samples up to three stable tags published since the merge. It makes up to five public API calls per PR. Checks only start on request. The example ships with a dated snapshot.

**Confirmed** means the tag history includes the merge commit. Release notes are a separate signal. A match may not be the earliest release and cannot establish whether a change was reverted or deployed. A backport with a different commit, a package registry release or a project with no GitHub Releases can remain unverified.

## Check your contributions

1. Enter a GitHub username or paste a profile URL. The browser reads public data directly from GitHub. No sign-in or personal token needed.
2. Open a project's **merged** count to see its PRs. Use **Listed** to see where GitHub returned your account. If you have merges in more than 16 repositories, use **Check more** under **Project reach** to check older lists in batches of up to eight.
3. Download **Projects & lists CSV** for one row per repository with merges, including its listing status, latest merged PR and contributor link. **All PRs CSV** includes each fetched PR, even if it didn't merge.
4. Choose **Profile card** to copy Markdown and download the SVG, or **Share** for a PNG and a link that reruns the initial lookup. Download the image to keep the extra lists you checked.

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
      - uses: bujishx/pr-footprints@064c0683429911451e4be73de008df53d5bf6cc6
```

Open **Actions → Update PR Footprints → Run workflow** once on the default branch. In `README.md`, replace `USERNAME` below with your GitHub handle.

```md
[![My PR Footprints](./pr-footprints.svg)](https://bujishx.github.io/pr-footprints/?user=USERNAME&lang=en)
```

[See a working profile](https://github.com/bujishx) · [View the workflow](https://github.com/bujishx/bujishx/blob/main/.github/workflows/pr-footprints.yml) · [Review the pinned action](https://github.com/bujishx/pr-footprints/tree/064c0683429911451e4be73de008df53d5bf6cc6)

The workflow runs on Mondays at 06:17 UTC and on manual dispatch. It uses the built-in GitHub token with `contents: write` to commit the card. It doesn't check out your repository or require a personal secret. It leaves an unrelated file at the target path alone and skips the write on incomplete API responses. If your branch rules prevent direct writes, use the manual SVG.

## How to read the numbers

- **External PRs** are public pull requests authored by the account in repositories it doesn't own, including organizations. The report covers up to the latest 500 by creation date. The merge rate includes open and closed PRs in the denominator.
- **Contributor lists** can lag behind merges or reflect other work. The website and CLI start with the 16 repositories with the most recent merges. The weekly action checks up to 50. Each check reads up to 200 contributors. In the project CSV, `listed` means a match, `absent` means a complete list had no match and `unknown` covers pending, truncated or unavailable lists without a match. A dash means no checks completed and ≥ marks a lower bound.
- **Stars and locations** use separate requests. The live website fetches these details for up to eight repositories and displays the coverage next to the star count. Locations come from public owner profiles.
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

## License

Copyright © 2026 bujishx. The project code and documentation are available under the [MIT License](LICENSE). Third-party data, names and artwork retain their respective rights.
