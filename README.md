# PR Footprints · GitHub 贡献足迹

[打开在线工具](https://bujishx.github.io/pr-footprints/) · [English](#english) · [反馈问题](https://github.com/bujishx/pr-footprints/issues)

**给哪些项目提交过代码？多少 PR 已合并？哪些项目的贡献者名单已经能查到我？** 输入一个 GitHub 用户名即可分别查看。查询公开数据，无需登录或填写令牌。

[![示例贡献卡片](assets/sample.svg)](https://bujishx.github.io/pr-footprints/)

## 使用

1. 在搜索栏输入 GitHub 用户名，或点示例旁的「查最新」。首页示例为标注了日期的快照。
2. 在「合并项目」点合并次数，查看该仓库对应的 PR。也可切到「PR 记录」，搜索标题、仓库或编号，筛选状态。CSV 导出包含本次读取的所有记录。
3. 点击卡片图标，下载 SVG 并将它放到个人主页 README 同一目录，复制界面给出的 Markdown。图片保留导出时的数据，重新下载即可更新。分享按钮生成的查询链接会重新请求公开数据。

## 统计口径

- 只计本人发起、目标仓库不属于本人账号的公开 PR。向组织提交的 PR 也会计入。按创建时间最多读取最近 500 条。不完整时显示样本量和搜索匹配数。
- 合并率 = 已合并 PR 数 ÷ 本次读取的全部 PR 数。分母包含开放中和未合并关闭的 PR。
- 按最近合并时间核对最多 8 个仓库，每个最多查看 200 名贡献者。若名单超过上限且未查到该用户，或请求失败，标为「未核实」。名单可能延迟或包含此前的其他贡献。
- 项目 Star 按能查到数据的已合并仓库去重相加，表示项目热度。地区仅来自仓库所有者公开自填的资料。
- 使用 [GitHub REST API](https://docs.github.com/en/rest)。浏览器直接请求 GitHub，当前页面会短暂缓存同一账号的查询。请求额度不足时请稍后重试。

## 本地运行

使用现代浏览器和 Node.js 22 或更高版本。无需安装 npm 依赖。在项目根目录启动静态服务器，再访问 [本机页面](http://127.0.0.1:8080/)。

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

运行离线测试、生成示例卡片，或从公开 API 导出指定用户的卡片。

```sh
node --test
node scripts/card.mjs --sample > assets/sample.svg
node scripts/card.mjs bujishx > pr-footprints.svg
```

## English

[Try the app in English](https://bujishx.github.io/pr-footprints/?lang=en). Look up public pull requests authored outside a user's own repositories. Explore merged projects, check contributor listings, filter PRs, export a CSV or download a dated SVG card for your profile.

The app reads up to 500 recently created PRs. The merge rate includes open PRs in the denominator. It checks up to 200 contributors in each of the eight most recently merged-into projects. A missing or incomplete list is marked unverified. Stars belong to distinct projects. Locations reflect public repository owner profiles.

The example is a dated snapshot. Lookups go directly to GitHub's public API and may be rate-limited. No token, sign-in or package installation is required. Use the commands above to serve the site, run offline tests or render a profile card.
