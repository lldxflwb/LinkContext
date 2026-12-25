# LinkContext 图文版 · 上架准备

**Chrome Web Store 的候选文件只有 `LinkContext-Store.zip`。** 解压后的根目录包含 `manifest.json`，名称为「LinkContext · 图文版」。当前材料没有经过商店审核。

## 提交之前

1. 先确认来源访问和内容再利用的授权。[X 服务条款](https://x.com/en/tos)限制未经书面许可的抓取及未获授权的访问方式。当前仍会打开原帖、自动读取页面并获取图片，用户的登录状态和站点授权不能替代 X 的许可。对公开发布，应先落实适用授权，或接入获准的来源接口并核对其再分发要求。
2. 对全部来源逐一核对网页访问、正文、图片、封面、代码、标志与截图的使用权。也要核对目标平台对于附件和自动操作的要求。[商店的禁止产品政策](https://developer.chrome.com/docs/webstore/program-policies/malicious-and-prohibited/)涉及未经授权的受保护媒体访问、下载和播放。移除视频流只减少了其中一部分风险。
3. 核对[披露要求](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)、[隐私政策要求](https://developer.chrome.com/docs/webstore/program-policies/privacy)和[最小权限规则](https://developer.chrome.com/docs/webstore/program-policies/permissions)。发布时须保证商店描述、数据处理选项、隐私说明和实际行为一致，清楚告知并取得相应同意。[本地处理也需要披露](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)。
4. 用同一提交重新构建并检查 ZIP。只提交图文版，不同时提交两个相似条目。检查商店页面与发布材料只展示图文版的真实功能。可参阅[商店条目要求](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements)和[重复条目说明](https://developer.chrome.com/docs/webstore/program-policies/spam-faq/)。
5. 本版增加可选的外部网址处理。提交时应在隐私表单、商店说明和产品内同步披露接收方、网址范围和触发时机。核对 [TGX.one 服务条款](https://tgx.one/terms-of-service)、[服务方隐私政策](https://tgx.one/privacy-policy)与 [Chrome 的披露与同意要求](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)。视频功能限制和可选授权均不保证审核通过。

## 商店说明草稿

**单一用途**

按用户选择把链接和网页资料整理成当前 AI 提问的引用和附件。

**功能和数据处理**

粘贴文章、帖子和代码链接，默认只提示是否附加。可先预览并挑选图片，也可主动开启按发送键或粘贴后自动附加并发送。在普通网页右键暂存正文、选中文字或图片，再按顺序选择资料。可合并为 Markdown 文档并单独附图，或在 ChatGPT 和 Gemini 中选择 ZIP。无法接收文件时，可直接追加正文。

扩展在本机识别提问框里的链接、核对附件和发送状态。授权后通过当前浏览器访问所选来源。支持 X、GitHub、微信公众号、知乎、小红书、抖音、哔哩哔哩、YouTube、Reddit 和微博的指定链接。遇到视频时会标明视频未附加，可选用页面提供的静态封面和时长。图文版不下载、解码或附加视频。

默认在本机解析。仅在「获取」中明确选择并授权 TGX.one 后，才会按所选时机将去除分享参数的 X 帖子网址交给它。仅限公开帖，不转交问题、附件或 X 登录信息。其他来源仍在本机解析。切回本机会撤销服务权限。

仅用于你有权处理和分享的资料。预览不会向 AI 平台上传，加入草稿可能立即把文件交给当前 AI 平台。可将完整图集与正文打包下载到本机。默认平台为 ChatGPT、Gemini，其他平台需单独授权。取消无法撤回已经交付的资料。偏好保存在本机，暂存和临时文件最长有效 15 分钟。扩展不保存对话历史。

**隐私说明**

[图文版隐私说明](privacy.md)包含触发时机、接收方、数据保存与撤销方式。填写商店表单时，请使用可匿名访问的公开地址。按实际用途核对网页内容、网址、用户活动、提问和所选资料可能涉及的个人信息，不要仅凭数据在本机处理就勾选“无数据处理”。

## 权限与包检查

| 声明 | 原因 |
| --- | --- |
| storage | 本机保存偏好、临时来源标签标识与用户主动暂存的资料。 |
| scripting | 在来源页读取已获准的内容，向授权的对话平台注册内容脚本，按用户操作执行临时检测或暂存。 |
| activeTab、contextMenus | 仅在用户点击扩展图标后选择只读检测，或在页面上右键暂存当前网页正文、选区或图片。 |
| alarms | 过期文件和异常中断的临时标签页清理。 |
| chatgpt.com、gemini.google.com | 在指定网页的当前提问框识别链接、展示预览、附加资料并核对发送状态。 |
| 可选来源 | 各站原文、分享短链、配图与静态封面，X 公开摘要和 GitHub 官方公开接口。逐项说明见[权限清单](../permissions.md)。 |
| 可选 `tgx.one` | 用户明确同意后，使用 TGX.one 的公开表单读取公开 X 帖子正文及图片地址。只从原站取得图片。 |
| 可选平台 | Kimi、DeepSeek、豆包、Grok、Google AI Studio、Claude。用户分别授予所选平台权限后才注册相应的附加脚本。 |

图文版没有 `video.twimg.com` 或 `media.tgx.one` 权限、离屏文档、视频流提取器、视频解码器、取帧逻辑、远程脚本或切换到完整版的运行时开关。扩展页面的 CSP 将媒体来源设为 `'none'`。部分站点将多个文件类型放在同一个域名下，图文版的媒体请求只接受图片。来源网页本身可能预加载媒体。

```sh
npm ci
npx playwright install chromium
npm test
npm run package
npm run test:zip
unzip -Z1 LinkContext-Store.zip
unzip -p LinkContext-Store.zip manifest.json
```

只构建图文版目录时可执行 `npm run build:store`。代码与权限对照表见 [构建定义](../../tools/editions.mjs) 和 [验证记录](../testing.md)。

## 审核体验说明

1. 安装图文版后，打开扩展管理页检查版本、权限与数据说明。默认设置为「仅提示是否附加」和「Markdown 附件」。
2. 在已打开的 ChatGPT 或 Gemini 页使用「测试附加规则」。内置样例只检查页面控件，无需发送。网页可能需要登录。
3. 在具有测试权限的环境中使用获准的测试帖。「先读取，确认后附加」会显示正文、可选图片和视频说明。取消后检查草稿不变。无需把测试问题发给任何真实账号。
4. 在普通网页中选中无敏感信息的一段文字，右键暂存。用管理页核对和清空，确认资料未被自动提交。
5. 使用 `npm run test:store` 和 `node tests/platforms.mjs store` 在隔离样例中验证发送、拒收、ZIP、暂存和无文件入口。模拟环境的媒体服务会统计视频请求。

## 界面截图

[图文预览](screenshots/pictures-dark.png) · [含视频的帖子](screenshots/video.png) · [确认窗口](screenshots/review.png) · [附加偏好](screenshots/settings.png) · [来源授权](screenshots/source.png)

备选截图有 [ZIP 附件](screenshots/zip.png)、[暂存管理](screenshots/shelf.png)和[按顺序选取资料](screenshots/clips.png)。

按[商店截图规格](https://developer.chrome.com/docs/webstore/images)直接截取 1280 × 800 像素的图文版界面。对话区域来自模拟网页，演示作者和图表为本地样例。没有使用真实用户、聊天记录或第三方视频画面。
