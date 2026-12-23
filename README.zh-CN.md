# PR Footprints · GitHub 贡献足迹

**我的修复进了哪个正式版？** 输入 GitHub 用户名，查看外部 PR、合并记录和贡献者名单，还能沿着合并提交找到对应的版本标签。

[**查询我的贡献 →**](https://bujishx.github.io/pr-footprints/?lang=zh) · [**看两个真实案例**](https://bujishx.github.io/pr-footprints/?lang=zh&view=releases) · [English](README.md) · [反馈问题](https://github.com/bujishx/pr-footprints/issues)

[![bujishx 的个人主页贡献卡片](assets/sample.svg)](https://bujishx.github.io/pr-footprints/?lang=zh)

## 从 PR 查到正式版

[goofish-cli #93](https://github.com/fancyboi999/goofish-cli/pull/93) 修复了商品标题带竖线时 Markdown 表格错位的问题。[v0.12.6](https://github.com/fancyboi999/goofish-cli/releases/tag/v0.12.6) 的发布说明提到了这次修复。点开[提交对比](https://github.com/fancyboi999/goofish-cli/compare/ecd3c8533c1e033a64b89d4057c1a1defabcd52e...refs/tags/v0.12.6)，还可以核对版本标签的提交历史。

1. 查询自己的用户名，打开「版本追踪」，按仓库、标题或编号筛选。
2. 单独查一个 PR，也可以每批查 3 条。可以随时停止。导出 Markdown 时只包含已确认的 PR、版本和提交对比链接。
3. 查询由你手动发起。每条 PR 最多请求 5 次，从最近 20 条 GitHub Releases 中选取合并后发布的正式版，最多核对 3 个标签。首页示例附带有时间标记的快照。

「版本已确认」表示标签历史包含合并提交。发布说明是否提及会单独标出。查到的版本可能晚于首个收录版本。后续回滚、实际部署、换了提交编号的移植和其他渠道发布的安装包需要另行确认。

[![版本追踪界面与提交证据](assets/releases.png)](https://bujishx.github.io/pr-footprints/?lang=zh&view=releases)

## 第一次使用

1. 打开网站，先查询自己的账号。首页的示例是 @bujishx 的历史快照。浏览器直接访问 GitHub 公开接口，无需登录或填写令牌。
2. 在「合并项目」下点合并次数，可查看对应的 PR。选「已上榜」查看贡献者名单里已找到你的项目。若有超过 16 个合并项目，在「项目影响力」下点「继续核对」，每批最多查 8 个更早的项目。
3. 下载「项目与名单 CSV」，每个合并项目占一行，包含上榜状态、最近合并的 PR 和贡献者页面链接。「全部记录 CSV」则包含本次读取的所有 PR，包括还没合并的记录。
4. 点「生成贡献卡片」下载 SVG，把它放在个人主页 README 同一目录并粘贴页面给出的 Markdown。分享链接会重新发起初次查询。若要保留续查结果，请下载 PNG 或 SVG。

## 让卡片每周自动更新

在你的公开同名个人主页仓库 `用户名/用户名` 的默认分支新建 `.github/workflows/pr-footprints.yml`，写入以下内容。也可直接在网页卡片弹窗下载这个文件。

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

在 **Actions → Update PR Footprints → Run workflow** 选择默认分支并手动运行一次。将下一行的 `USERNAME` 替换为自己的用户名，再加入个人主页的 `README.md`。

```md
[![我的 GitHub 贡献足迹](./pr-footprints.svg)](https://bujishx.github.io/pr-footprints/?user=USERNAME&lang=zh)
```

[主页示例](https://github.com/bujishx) · [运行配置](https://github.com/bujishx/bujishx/blob/main/.github/workflows/pr-footprints.yml) · [固定版本的源代码](https://github.com/bujishx/pr-footprints/tree/064c0683429911451e4be73de008df53d5bf6cc6)

工作流在每周一北京时间 14:17 调度，也可以手动触发。它使用 GitHub 内置令牌和 `contents: write` 权限，提交根目录的 `pr-footprints.svg`。无需个人令牌，不检出你的仓库。目标位置有无关文件、接口限流或返回数据不完整时会停止写入。默认分支受保护而无法直接提交时，可以使用手动下载的 SVG。

## 数字怎么读

- **外部 PR** 只计算本人发起、目标仓库不在本人账号下的公开 PR，包括向组织提交的 PR。按创建时间最多读取最近 500 条。合并率的分母包括开放中、已合并和未合并关闭的记录。
- **贡献者名单** 可能延迟，也可能包含你此前的其他贡献。网页和命令行先按合并时间核对最近 16 个项目，每周工作流最多查 50 个。每个项目最多查看 200 名贡献者。项目 CSV 里，`listed` 表示已找到账号，`absent` 表示查完名单未找到，尚未检查、名单不完整且未找到或请求失败都记为 `unknown`。卡片上 ≥ 表示已核实数量的下限，破折号表示还没有完成核对。
- **项目 Star 和地区** 需要额外请求。在线查询只读取最近 8 个合并项目的详情，Star 总数旁会显示覆盖范围。地区来自仓库所有者公开填写的资料。
- **隐私与限流**。网页没有访问统计脚本，成功的查询会在当前标签页内存里缓存三分钟。分享链接会包含用户名。遇到 GitHub 限流时请稍后重试。

## 本地运行

项目无需安装第三方依赖。用静态服务器打开网页，使用 Node.js 22 或更高版本运行测试和命令行工具。

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

访问 [本地页面](http://127.0.0.1:8080/)。另开终端运行测试，或将用户名替换为自己的账号生成卡片。

```sh
node --test
node scripts/card.mjs --sample > sample.svg
node scripts/card.mjs USERNAME > pr-footprints.svg
```

## 许可证

版权所有 © 2026 bujishx。项目代码和文档采用 [MIT 许可证](LICENSE)。第三方数据、名称和图像的权利归各自权利人所有。
