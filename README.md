# LinkContext · 链接上下文

把原文、代码和图片带进 AI 提问。可以直接粘贴分享文案，也可以从不同网页右键暂存几段文字和图片，再一起提问。

**默认本机解析，只提示，点击后才读取。** LinkContext 可以使用当前 Chrome 已有的登录状态。无需 API 密钥。公开 X 帖子还可单独选择 [TGX.one](https://tgx.one/) 解析。

[下载图文版](https://github.com/lldxflwb/LinkContext/releases/download/v2.1.0/LinkContext-Store.zip) · [下载完整版](https://github.com/lldxflwb/LinkContext/releases/download/v2.1.0/LinkContext-Full.zip) · [全部版本](https://github.com/lldxflwb/LinkContext/releases) · [权限与隐私](docs/permissions.md) · [许可](LICENSE)

<img src="docs/screenshots/zip.png" width="680" alt="在提问上方选择三张图，把正文和图片合成一个 context.zip，也可以换成 Markdown 或直接追加正文">

## 选一个版本安装

| 版本 | 适合的用途 | 仓库内可直接加载的目录 |
| --- | --- | --- |
| [图文版](https://github.com/lldxflwb/LinkContext/releases/download/v2.1.0/LinkContext-Store.zip) | 日常阅读、整理图文和代码。遇到视频只提示时长与可用的静态封面。 | [`extension-store/`](extension-store/) |
| [完整版](https://github.com/lldxflwb/LinkContext/releases/download/v2.1.0/LinkContext-Full.zip) | 额外处理有权使用的 X 站点 MP4，支持本机保存和时间戳拼图。其他来源的处理与图文版相同。 | [`extension/`](extension/) |

1. 使用 Chrome 120 或更高版本。下载上表中的一个 ZIP，解压到准备长期保留的目录。GitHub 的 Source code 是开发用的完整仓库。
2. 打开 `chrome://extensions/`，开启开发者模式，选择「加载未打包的扩展程序」，找到包含 `manifest.json` 的目录。升级时保留原路径并重新加载。一个浏览器配置中只启用一个版本，停用功能重叠的脚本。
3. 刷新已打开的提问页。ChatGPT 和 Gemini 随安装启用。其他平台在「附加」里逐一授权，刷新对应页面后生效。来源权限可在「获取」里管理，也可以首次读取时再授予。
4. 在提问框粘贴链接并保留自己的问题。默认点击「读取并附加到草稿」后才访问来源。忽略提示即可照常发送原文。

两个版本通过 GitHub 分发。图文版是 Chrome Web Store 候选构建，尚未提交审核。请先确认来源访问、复制和分享权限，详见[发布前核对事项](docs/store/README.md)。

## 可以读取什么

| 来源 | 当前识别范围 |
| --- | --- |
| X / Twitter | 本机读取指定主帖、引用、图片说明、原图与视频提示。可选 TGX.one 读取公开主帖。兼容旧域名和图片、视频子路径。 |
| GitHub | 仓库 README、Issue、Pull Request 正文，以及 `blob` 文本文件和 `#L2-L8` 指定行。页面不完整时才尝试官方公开接口。 |
| 微信公众号 | `mp.weixin.qq.com` 单篇文章、作者、日期、正文及配图。 |
| 知乎 | 问题及补充、指定回答、专栏文章。 |
| 小红书 | 分享文案、`xhslink.com` 短链、笔记和带编号的搜索结果页。保留标题、正文、话题和有序图集。 |
| 抖音 | `v.douyin.com` 短链、作品页、带 `modal_id` 的搜索分享链接。保留图文、表情和话题，视频仅取简介与静态封面。 |
| 哔哩哔哩 | BV、av、分 P、`b23.tv` 短链和专栏。视频页保留简介、封面与可确认的时长。 |
| YouTube | 视频页、`youtu.be`、Shorts、直播回放的标题、作者、简介与可用封面。 |
| Reddit | 主帖、图集、`redd.it`。评论默认关闭，可选择附上页面当前排序中前 3 条可见评论及作者。 |
| 微博 | 桌面或移动端单帖、配图和可见的转发原文。 |

小红书、抖音等支持直接粘贴带文字的分享内容。核对短链和原文指向同一条资料后合并。引用使用规范链接，**你自己输入的提问和原链接保持原样**，请在发送前检查原链接中的分享参数。遇到访问限制、缺图、正文截断或页面结构变化，请检查预览，再选择重试、仅用文字、跳过或手动暂存。

## 选择解析方式

打开「获取 → X / Twitter → X 解析方式」。新装和从旧版升级都默认选中「本机解析」。这个设置与「仅提示」「先读后确认」「自动附加」分别生效。

| 选择 | 哪些服务收到链接 |
| --- | --- |
| 本机解析 | 使用当前 Chrome 打开原帖。直接向原站的图片服务器取图也属于本机解析。遇到登录限制会停止，不会自动改用第三方。 |
| 外部服务 | 阅读说明，点「同意并启用 TGX.one」并授权。每次读取时向 TGX.one 的公开表单提交去掉查询和分享参数的 X 帖子网址。扩展不会转交问题、附件和 X 登录信息。仅用于公开帖子。 |

外部模式下，「先读后确认」会在你确认附加前就访问 TGX.one。图片和封面仍从 X 的媒体服务器获取，完整版还可请求 TGX 的视频文件。无法核对原帖或媒体时暂停，切回本机解析会撤销 TGX 域名授权。小红书、抖音和其他来源始终在本机解析。详见[接收方和权限](docs/permissions.md)。

<img src="docs/screenshots/resolver.png" width="680" alt="在 X 来源卡片中选择解析方式，确认前可查看会交给 TGX.one 的数据">

## 核对和下载多图帖子

在「获取」展开小红书或抖音，粘贴分享链接并点「读取并预览」。结果显示成功取得的图片数、合计大小、每张图的像素尺寸和文件大小。扩展按轮播顺序整理文件，排除重复背景、头像和推荐卡片。原站给出的图片可能经过压缩。

确认图集完整后，可以点「下载图文 ZIP」。文件包含 `context.md` 和按顺序命名的图片，正文中的相对引用与压缩包成员一一对应。一次可在本机保存最多 100 张图和一份文档，合计不超过 128 MiB。这项操作不会上传到聊天页。聊天页的[附件限制](#附加时机与文件形式)仍单独生效，超限时需要减少选择。

## 普通网页也可以用

在网页空白处、选中文字或图片上右键，选择 LinkContext 的暂存操作。打开提问页，点击输入框旁的「暂存」，按希望引用的顺序勾选，点「预览所选」。选中的资料也能和已经读取的链接合并。默认模式下，未点击读取的链接会被跳过，可以单独恢复。

<img src="docs/screenshots/clips.png" width="680" alt="在提问框旁按顺序选择一段网页文字和两张本机图片">

最多暂存 8 项，每项有效 15 分钟，浏览器重启后清空。可在[暂存页](docs/screenshots/shelf.png)逐项移除、清空或添加本机图片。网页图片受跨域限制时，可手动选择有权使用的本地文件。暂存网页正文不会自动收集整页图片。

## 对话平台

| 平台 | 可选资料形式 |
| --- | --- |
| ChatGPT、Gemini | Markdown、直接追加正文、ZIP |
| Kimi、DeepSeek、豆包、Grok、Google AI Studio、Claude | Markdown、直接追加正文。按当前提问框的文件入口决定能否附图。 |

在目标页点击扩展图标，再点「仅检测此页」，可以先用临时权限检查当前提问框、文件类型和发送控件。检测不改草稿、不上传、不发送。空草稿可能隐藏控件。无法可靠定位发送控件时只提供草稿操作。AI Studio 的运行快捷键为 Ctrl 或 Command 加 Enter。

新平台属于初步适配。已检查的真实网页与本机模拟的上传、回执场景分列在[验证记录](docs/testing.md)。不同账号、地区和站点版本的能力可能不同。

## 附加时机与文件形式

在「附加」中选择全局方式，也可以按平台分别设置。

| 方式 | 什么时候读取 | 接下来会发生什么 |
| --- | --- | --- |
| 仅提示是否附加（默认） | 点击提示后 | 把资料加入草稿，消息由你发送。 |
| 先读取，确认后附加 | 识别到支持的链接后 | 先看预览，选择配图或跳过来源。按发送键后先核对完整提问，可确认发送或仅加入草稿。 |
| 发送时自动附加 | 默认按原站发送键时 | 核对附件就绪后只请求提交一次。缺少资料或上传状态不明时暂停。 |

自动模式还可选择「粘贴链接后」。主动粘贴、草稿稳定且资料齐全后才进入 3 秒倒计时。继续编辑、切换对话或标签页、取消、改设置都会停止任务。恢复旧稿或选择暂存资料时不会触发粘贴发送。

- **Markdown 附件**为默认形式。多条资料按顺序合并到 [`context.md`](docs/example/context.md)，包含出处、正文、引用与相对文件名。选中的媒体分别交付，文件名与文档对应。
- **ZIP 压缩包**可在 ChatGPT 或 Gemini 的「资料形式」中选择，也可在预览里点「本次打包 ZIP」。本机生成 `context.zip`，内含 `context.md` 和所选图片，仅交付一个文件。包内无音视频。可在[确认窗口](docs/screenshots/zip-review.png)查看目录和正文。
- **直接追加正文**把带来源和边界的引用写到原问题之后。媒体核对完成后再写入附件清单。
- **页面不支持文件时，直接追加正文**默认勾选。缺少 Markdown 入口时保留能交付的配图，完全没有文件入口时说明哪些媒体被省略。若页面仍能接收其他文件但不接收 ZIP，会停下来让你改选。入口暂时禁用、原图读取失败或上传被拒也会暂停。

[ChatGPT 处理 ZIP](https://help.openai.com/en/articles/8555545-uploading-files-audio-and-videos-to-chatgpt) 取决于当前对话的数据分析工具和包内格式。扩展在本机限制为 40 项、128 MiB。[Gemini 的 ZIP 限制](https://support.google.com/gemini/answer/14903178?hl=en)为最多 10 项（含文档）、100 MB，不含音视频。具体平台可能有更低的额度。

**预览不会向 AI 平台上传。仅加入草稿也可能立即上传附件。** 取消无法撤回平台已经收到的内容。如果结果不明，请先核对对话，扩展不会自动重发。

[默认提示](docs/screenshots/hint.png) · [多图预览](docs/screenshots/pictures.png) · [核对提问](docs/screenshots/review.png) · [附加设置](docs/screenshots/settings.png) · [深色界面](docs/screenshots/settings-dark.png)

## 视频与本机限制

图文版检测到视频后，会在预览、确认窗口和[给 AI 的资料](docs/example/video-context.md)中注明没有附加视频，提醒只根据现有文字和图片回答。静态封面可取消，时长未知时不会猜测。没有正文和可用封面的纯视频帖需要单独确认。扩展不主动请求视频流，来源网页本身仍可能预加载媒体。

完整版只对 X 尝试取得可用的完整 MP4。ChatGPT 默认用 12 帧时间戳拼图，Gemini 支持时默认附加 MP4。拼图没有声音。下载文件可能是平台转码版本。文件不完整、超限或只取得封面时不会自动当作完整视频提交。

每次最多处理 8 条来源、10 个外层附件（含已有附件），单张图 20 MiB、Markdown 8 MiB、单段视频 96 MiB、合计 128 MiB、提问框 60,000 字符。暂存页添加的本机图片上限为 12 MiB。

[图文版视频提示](docs/screenshots/store-video.png) · [完整版预览](docs/screenshots/full-video.png) · [平台处理与调研](docs/platforms.md) · [图文版隐私说明](docs/store/privacy.md)

## 校验和构建

下载后可执行 `shasum -a 256 LinkContext-Store.zip` 或 `shasum -a 256 LinkContext-Full.zip`，与本次发布的 [SHA-256 校验文件](https://github.com/lldxflwb/LinkContext/releases/download/v2.1.0/SHA256SUMS.txt) 对照。

运行扩展无需安装开发依赖。构建使用 Node.js 22 或更高版本。测试与打包还使用 FFmpeg、OpenSSL、Playwright Chromium、zip 和 unzip。

```sh
npm ci
npx playwright install chromium
npm run build
npm test
npm run package
npm run test:zip
```

`src/` 是模块源码，`extension/` 保存基础清单、管理页静态资源、原始图标和完整版构建产物。`extension-store/` 由共享源码生成。可分别执行 `npm run build:store` 和 `npm run build:full`。改动后重新加载扩展，再刷新目标网页。

`npm test` 包括 `test:unit`、`test:browser`、`test:store`、`test:platforms` 和 `test:layout`。`npm run package` 生成两个安装包、供开发者使用的 `LinkContext-Source.zip` 及校验文件。`npm run test:zip` 验证归档。执行 `node tools/screens.mjs .work/preview store` 可生成图文版演示截图，去掉最后的 `store` 可生成完整版截图。详见[适配器说明](docs/adapters.md)。

## 许可

本项目使用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)，标识符为 `LicenseRef-MITNC-1.0`。使用与分发前请阅读完整条款，特别是第 2 节的排除条款。许可文本取自 [MITNC-1.0 存档](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)。
