# LinkContext 图文版 · 上架准备

**Chrome Web Store 的候选文件只有 `LinkContext-Store.zip`。** 解压后的根目录包含 `manifest.json`，名称为「LinkContext · 图文版」。当前材料没有经过商店审核。

## 提交之前

1. 先确认来源访问和内容再利用的授权。[X 服务条款](https://x.com/en/tos)限制未经书面许可的抓取及未获授权的访问方式。当前仍会打开原帖、自动读取页面并获取图片，用户的登录状态和站点授权不能替代 X 的许可。对公开发布，应先落实适用授权，或接入获准的来源接口并核对其再分发要求。
2. 核对帖子正文、图片、封面、标志与截图的使用权。[商店的禁止产品政策](https://developer.chrome.com/docs/webstore/program-policies/malicious-and-prohibited/)涉及未经授权的受保护媒体访问、下载和播放。移除视频流只减少了其中一部分风险。
3. 核对[披露要求](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)、[隐私政策要求](https://developer.chrome.com/docs/webstore/program-policies/privacy)和[最小权限规则](https://developer.chrome.com/docs/webstore/program-policies/permissions)。发布时须保证商店描述、数据处理选项、隐私说明和实际行为一致，清楚告知并取得相应同意。[本地处理也需要披露](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)。
4. 用同一提交重新构建并检查 ZIP。只提交图文版，不同时提交两个相似条目。检查商店页面与发布材料只展示图文版的真实功能。可参阅[商店条目要求](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements)和[重复条目说明](https://developer.chrome.com/docs/webstore/program-policies/spam-faq/)。

## 商店说明草稿

**单一用途**

在 ChatGPT 和 Gemini 的当前提问里，按用户选择附加 X / Twitter 帖子的文字和图片资料。

**功能和数据处理**

粘贴帖子链接，默认只提示是否附加。可先预览并挑选图片，也可主动开启按发送键或粘贴后自动附加并发送。多条链接可合并为 Markdown 文档，图片单独附加。无法接收文件时，可改为直接追加正文。

扩展在本机识别提问框里的链接、核对附件和发送状态。授权后会通过当前浏览器访问 X，按所选模式读取帖子及图片，生成引用资料。遇到视频时会标明视频未附加，可选用原帖提供的静态封面和时长。图文版不下载、解码或附加视频。

仅用于你有权处理和分享的资料。预览不会上传，加入草稿可能立即把文件交给当前的 ChatGPT 或 Gemini 网页。取消无法撤回已经交付的资料。偏好保存在本机，临时文件最长有效 15 分钟。扩展不保存对话历史，没有额外云端服务。

**隐私说明**

[图文版隐私说明](privacy.md)包含触发时机、接收方、数据保存与撤销方式。填写商店表单时，请使用可匿名访问的公开地址。按实际用途核对网页内容、网址、用户活动、提问和所选资料可能涉及的个人信息，不要仅凭数据在本机处理就勾选“无数据处理”。

## 权限与包检查

| 声明 | 原因 |
| --- | --- |
| storage | 本机保存偏好，临时记住来源页以便清理。 |
| scripting | 在扩展新建的 X 标签页中执行随包提供的主帖读取与图片核对代码。 |
| alarms | 过期文件和异常中断的临时标签页清理。 |
| chatgpt.com、gemini.google.com | 在指定网页的当前提问框识别链接、展示预览、附加资料并核对发送状态。 |
| 可选的 x.com、pbs.twimg.com、publish.x.com | 分别用于原帖、图片和静态封面、加载超时后的公开摘要。 |

图文版没有视频主机权限、离屏文档、视频流提取器、视频解码器、取帧逻辑、远程脚本或切换到完整版的运行时开关。扩展页面的 CSP 将媒体来源设为 `'none'`。这条限制只适用于扩展页面，X 网站本身可能预加载媒体。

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
4. 可用 `npm run test:store` 在隔离样例中验证发送、拒收和无文件入口。模拟环境的媒体服务会统计视频请求。

## 界面截图

[图文预览](screenshots/pictures-dark.png) · [含视频的帖子](screenshots/video.png) · [确认窗口](screenshots/review.png) · [附加偏好](screenshots/settings.png) · [来源授权](screenshots/source.png)

按[商店截图规格](https://developer.chrome.com/docs/webstore/images)直接截取 1280 × 800 像素的图文版界面。对话区域来自模拟网页，演示作者和图表为本地样例。没有使用真实用户、聊天记录或第三方视频画面。
