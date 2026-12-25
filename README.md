# LinkContext · 链接上下文

在 ChatGPT 或 Gemini 的提问框里粘贴 X / Twitter 帖子链接，LinkContext 可以把正文、引用帖和图片说明整理成 `context.md`，随问题附上选中的原图或视频。页面不接收文件时，可直接追加正文。

**默认只提示，点击后才读取。** 扩展优先使用当前 Chrome 个人资料的 X 登录态，无需 API 密钥或自建服务。

[下载 Chrome 扩展](https://github.com/lldxflwb/LinkContext/releases/latest/download/LinkContext-Chrome.zip) · [全部版本](https://github.com/lldxflwb/LinkContext/releases) · [权限说明](docs/permissions.md) · [MIT + NO CLAUDE License](LICENSE)

## 开始使用

1. 使用 Chrome 120 或更高版本，解压 `LinkContext-Chrome.zip`，或直接使用本项目的 `extension/`。
2. 打开 `chrome://extensions/`，开启开发者模式，点「加载未打包的扩展程序」，选择包含 `manifest.json` 的目录。保留此目录，已加载的扩展将从这里读取文件。
3. 刷新已打开的 ChatGPT 或 Gemini 对话页。点工具栏的 LinkContext 图标，在「获取」里授权 X。也可等到首次用到链接再授权。已有类似页面脚本时，请先停用重叠脚本。
4. 在提问框保留原问题，粘贴一条 X 帖子链接。默认只给出一条提示。直接点网页发送即可照常发送原问题和链接。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/pictures-dark.png">
  <img src="docs/screenshots/pictures.png" width="660" alt="先读后确认模式下，预览一条示例帖的正文、三张可选原图和 context.md 附件">
</picture>

[默认提示](docs/screenshots/hint.png) · [核对提问](docs/screenshots/review.png) · [附加设置](docs/screenshots/settings.png) · [深色设置](docs/screenshots/settings-dark.png)

## 三种方式

在「附加」顶部切换全局方式。ChatGPT、Gemini 可以各自跟随全局或单独选择。偏好保存在当前 Chrome 个人资料中。

| 方式 | 什么时候访问 X | 什么时候发送 |
| --- | --- | --- |
| **仅提示是否附加**（默认） | 点击读取并附加后 | 资料直接加入草稿，可能立即上传所选文件。消息由你在原站发送。忽略提示时，原站照常工作。 |
| 先读取，确认后附加 | 识别后自动读取并预览 | 你可以选图、选视频形式、仅用文字或跳过。按发送键先核对完整提问。确认后发送一次，或仅加入草稿。 |
| 发送时自动附加 | 默认在按原站发送键或点击发送时 | 核对正文、附件与发送状态后提交一次。缺少资料或无法判断就绪状态时暂停。 |

第三档还可主动选择「粘贴链接后」。只有真实粘贴操作才会在草稿稳定、资料就绪后进入 3 秒倒计时。继续编辑、切换对话或标签页、取消或改回手动方式都会停止当前自动任务。恢复旧草稿和程序写入不会触发倒计时。

**预览不会上传文件。** 「仅加入草稿」也可能触发聊天平台上传。取消只能阻止后续操作，已经交给平台的文件不会撤回。收到「已请求发送，结果不明」提示时请先检查对话，扩展不会自动重发。

## 资料附加形式

在「附加」页的三种发送方式下面选择[资料附加形式](docs/screenshots/format.png)。两套选项互相独立。ChatGPT 和 Gemini 也能分别指定形式。

- **Markdown 附件**（默认）保留输入框里的原问题和链接。选中的来源按出现顺序合并为一个 [context.md 示例](docs/example/context.md)，包含作者、日期、正文、引用帖以及所选文件的名称和说明。图片、MP4 或取帧图另作附件，文件名与文档相对应。文档占 1 个附件名额，遇到同名文件会另行编号。
- **直接追加正文**在问题后面写入带边界的外部引用。媒体就绪后再写入附件清单。
- **页面不支持文件时，直接追加正文**（默认勾选）在当前提问框没有可用的 Markdown 类型时生效。页面能接受图片时仍附上原图。完全没有上传入口时只追加正文，并写明哪些媒体未附加。关闭后缺少文件入口会暂停，预览里仍可点「本次直接追加正文」。

仅有图片或视频又无法附加、文件入口暂时禁用、图片读取失败、只有封面、附件超限或上传被拒时，扩展会暂停。上传失败不会触发自动改写。需要改为只附正文时，请先核对已有附件。加入草稿后扩展在当前页面按已核对的文件去重。刷新后若自动模式无法确认已有 `context.md` 的内容，会先提示核对。

## 资料与限制

- 支持 `x.com/用户名/status/编号`、`twitter.com` 旧域名、`/i/web/status/编号`、分享参数及图片和视频子路径。按字符串编号去重，保留原文中的链接和顺序。
- 优先用本机非激活标签页读取目标主帖，按主帖编号和图片序号校验。若 X 自动翻译，在这张临时页面尝试显示原文。原帖加载超时才尝试 X 的公开摘要，提示可能缺失并暂停自动发送。登录受限、被删除或不可见的内容不会被强行读取。
- ChatGPT 默认用时间戳拼图。Gemini 的当前媒体入口接受 MP4 时优先用 MP4，否则选拼图。每段视频默认只附一种形式。拼图按时间顺序取 12 帧，最后几秒加密取样，无声音，非完整视频。仅有封面时需手动选择。
- 本地保护上限为每次 8 个来源、10 个附件（包含已有附件和资料文档）、单图 20 MiB、单视频 96 MiB、Markdown 8 MiB、所选文件合计 128 MiB、输入框文字 60,000 字符。平台自身限制可能更低。
- 若网页改版、权限不足或平台拒绝附件，检查预览中的缺失项，可重试、改用文字、复制引用内容或下载可用文件。需要手动操作时先核对已上传的文件。未能可靠定位发送控件的输入框仅支持加入草稿。
- 「获取」页的链接测试会从来源站读取资料。「附加」页的内置样例只检查同一浏览器里已打开的目标页面，不改写提问，不上传、不发送。空提问框可能隐藏发送按钮。

## 下载与校验

安装只需下载 [LinkContext-Chrome.zip](https://github.com/lldxflwb/LinkContext/releases/latest/download/LinkContext-Chrome.zip)。如需核对文件，请把同一版本的 [SHA-256 校验文件](https://github.com/lldxflwb/LinkContext/releases/latest/download/LinkContext-Chrome.zip.sha256) 放在同一目录，运行 `shasum -a 256 -c LinkContext-Chrome.zip.sha256`。

开发者可以从 [GitHub 发布页](https://github.com/lldxflwb/LinkContext/releases) 下载对应版本的 Source code，或克隆仓库。源码中的 [`extension/`](extension/) 也可直接加载。

详见 [权限和数据生命周期](docs/permissions.md)、[适配器开发说明](docs/adapters.md) 与 [验证记录](docs/testing.md)。

## 从源码构建

运行扩展无需安装开发依赖。修改源码时使用 Node.js 22 或更高版本。自动化浏览器测试额外使用本机 FFmpeg、OpenSSL 与 Playwright Chromium，打包和校验使用 zip 与 unzip。

```sh
npm ci
npx playwright install chromium
npm run build
npm test
npm run package
npm run test:zip
```

`src/` 是未压缩的模块源码。管理页静态 HTML、样式和原始图标在 `extension/` 中。构建脚本生成运行脚本和 PNG 图标，并同步许可文件。改动后在 Chrome 扩展管理页重新加载，再刷新目标网页。测试脚本只使用独立测试浏览器、临时目录和本机样例服务，不读取真实个人资料。

`npm test` 包含构建、单元、浏览器和布局检查，可分别使用 `npm run test:unit`、`npm run test:browser`、`npm run test:layout` 重跑。改过代码后先构建。执行 `node tools/screens.mjs` 可用本地样例生成界面预览。

`npm run package` 会在本地生成扩展包、源码包和 `SHA256SUMS.txt`，`npm run test:zip` 验证归档内容与扩展的默认行为。

## 许可

本项目使用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)，标识符为 `LicenseRef-MITNC-1.0`。使用与分发时请阅读完整条款，特别是第 2 节的排除条款。许可文本取自 [MITNC-1.0 存档](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)。
