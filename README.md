# LinkContext · 链接上下文

在 ChatGPT 或 Gemini 的提问框里粘贴 X / Twitter 帖子链接，LinkContext 可以把正文、引用帖和图片说明整理成 `context.md`，随问题附上所选图片。页面不接收文件时，可直接追加正文。

**默认只提示，点击后才读取。** 扩展优先使用当前 Chrome 个人资料的 X 登录态，无需 API 密钥或自建服务。

[全部版本](https://github.com/lldxflwb/LinkContext/releases) · [权限说明](docs/permissions.md) · [图文版隐私说明](docs/store/privacy.md) · [MIT + NO CLAUDE License](LICENSE)

## 选择一个版本

| 版本 | 视频帖的处理方式 | 可直接加载的目录 |
| --- | --- | --- |
| [下载图文版](https://github.com/lldxflwb/LinkContext/releases/download/v1.2.0/LinkContext-Store.zip) | 仅提示含视频，显示可用时长，可附页面已有的静态封面。没有视频流权限、视频下载或取帧代码。 | [`extension-store/`](extension-store/) |
| [下载完整版](https://github.com/lldxflwb/LinkContext/releases/download/v1.2.0/LinkContext-Full.zip) | 在有权使用的内容上读取可用的 MP4，支持完整文件、时间戳拼图和本机保存。 | [`extension/`](extension/) |

同一个 Chrome 个人资料里只启用一个版本，避免两个扩展同时处理提问。图文版是 Chrome Web Store 候选构建，当前通过 GitHub 分发。请先确认来源访问和资料分享权限，详见[发布前核对事项](docs/store/README.md)。

## 开始使用

1. 使用 Chrome 120 或更高版本，解压选定的 ZIP，或使用上表对应的目录。已从 `extension/` 加载旧版时，保留原路径并重新加载即可升级到完整版。
2. 打开 `chrome://extensions/`，开启开发者模式，点「加载未打包的扩展程序」，选择包含 `manifest.json` 的目录。保留此目录，已加载的扩展将从这里读取文件。
3. 刷新已打开的 ChatGPT 或 Gemini 对话页。点工具栏的 LinkContext 图标，在「获取」里授权 X。也可等到首次用到链接再授权。已有类似页面脚本时，请先停用重叠脚本。
4. 在提问框保留原问题，粘贴一条 X 帖子链接。默认只给出一条提示。直接点网页发送即可照常发送原问题和链接。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/pictures-dark.png">
  <img src="docs/screenshots/pictures.png" width="660" alt="先读后确认模式下，预览一条示例帖的正文、三张可选原图和 context.md 附件">
</picture>

[默认提示](docs/screenshots/hint.png) · [核对提问](docs/screenshots/review.png) · [附加设置](docs/screenshots/settings.png) · [深色设置](docs/screenshots/settings-dark.png)

## 遇到视频时

**图文版**会在预览卡和确认窗口中标明含视频。它只读取页面已有的静态封面和可确认的总时长，不启动播放器或请求视频流。封面默认选中，可以取消。没有封面、封面获取失败或网页不支持图片时，只保留视频说明。纯视频帖没有正文和可用封面时，自动附加暂停，可明确选择「仅附视频提示」。

在 [Markdown 示例](docs/example/video-context.md)、直接追加的正文和复制的引用里，都能看到视频没有附加的说明。扩展提醒 AI 只根据已提供的文字和图片作答，不推测视频细节。视频提示只属于检测到视频的那条来源。X 网页本身仍可能预加载媒体。

<img src="docs/screenshots/store-video.png" width="660" alt="图文版检测到一段 1 分 20 秒的视频，提示仅附静态封面">

**完整版**优先使用页面提供的可用 MP4 文件。ChatGPT 默认用时间戳拼图，在预览中可单独下载 MP4。Gemini 支持时默认附加 MP4。视频可能是平台提供的转码版本，不能保证获得作者上传的原始版本。受限、超限、缺少完整文件或仅有封面时不会自动补交残缺视频。见[完整版预览](docs/screenshots/full-video.png)。

## 三种方式

在「附加」顶部切换全局方式。ChatGPT、Gemini 可以各自跟随全局或单独选择。偏好保存在当前 Chrome 个人资料中。

| 方式 | 什么时候访问 X | 什么时候发送 |
| --- | --- | --- |
| **仅提示是否附加**（默认） | 点击读取并附加后 | 资料直接加入草稿，可能立即上传所选文件。消息由你在原站发送。忽略提示时，原站照常工作。 |
| 先读取，确认后附加 | 识别后自动读取并预览 | 你可以选择附件、仅用文字或跳过。按发送键先核对完整提问。确认后发送一次，或仅加入草稿。 |
| 发送时自动附加 | 默认在按原站发送键或点击发送时 | 核对正文、附件与发送状态后提交一次。缺少资料或无法判断就绪状态时暂停。 |

第三档还可主动选择「粘贴链接后」。只有真实粘贴操作才会在草稿稳定、资料就绪后进入 3 秒倒计时。继续编辑、切换对话或标签页、取消或改回手动方式都会停止当前自动任务。恢复旧草稿和程序写入不会触发倒计时。

**预览不会上传文件。** 「仅加入草稿」也可能触发聊天平台上传。取消只能阻止后续操作，已经交给平台的文件不会撤回。收到「已请求发送，结果不明」提示时请先检查对话，扩展不会自动重发。

## 资料附加形式

在「附加」页的三种发送方式下面选择[资料附加形式](docs/screenshots/format.png)。两套选项互相独立。ChatGPT 和 Gemini 也能分别指定形式。

- **Markdown 附件**（默认）保留输入框里的原问题和链接。选中的来源按出现顺序合并为一个 [context.md 示例](docs/example/context.md)，包含作者、日期、正文、引用帖以及所选文件的名称和说明。图片、MP4 或取帧图另作附件，文件名与文档相对应。文档占 1 个附件名额，遇到同名文件会另行编号。
- **直接追加正文**在问题后面写入带边界的外部引用。媒体就绪后再写入附件清单。
- **页面不支持文件时，直接追加正文**（默认勾选）在当前提问框没有可用的 Markdown 类型时生效。页面能接受图片时仍附上原图。完全没有上传入口时只追加正文，并写明哪些媒体未附加。关闭后缺少文件入口会暂停，预览里仍可点「本次直接追加正文」。

文件入口暂时禁用、原图读取失败、附件超限或上传被拒时，扩展会暂停。上传失败不会触发自动改写。需要改为只附正文时，请先核对已有附件。加入草稿后扩展在当前页面按已核对的文件去重。刷新后若自动模式无法确认已有 `context.md` 的内容，会先提示核对。

## 资料与限制

- 支持 `x.com/用户名/status/编号`、`twitter.com` 旧域名、`/i/web/status/编号`、分享参数及图片和视频子路径。按字符串编号去重，保留原文中的链接和顺序。
- 优先用本机非激活标签页读取目标主帖，按主帖编号和图片序号校验。若 X 自动翻译，在这张临时页面尝试显示原文。原帖加载超时才尝试 X 的公开摘要，提示可能缺失并暂停自动发送。登录受限、被删除或不可见的内容不会被强行读取。
- 完整版每段视频默认只附一种形式。拼图按时间顺序取 12 帧，最后几秒加密取样，无声音，非完整视频。仅有封面时需手动选择。
- 本地保护上限为每次 8 个来源、10 个附件（包含已有附件和资料文档）、单图 20 MiB、Markdown 8 MiB、所选文件合计 128 MiB、输入框文字 60,000 字符。完整版单视频上限为 96 MiB。平台自身限制可能更低。
- 若网页改版、权限不足或平台拒绝附件，检查预览中的缺失项，可重试、改用文字、复制引用内容或下载可用文件。需要手动操作时先核对已上传的文件。未能可靠定位发送控件的输入框仅支持加入草稿。
- 「获取」页的链接测试会从来源站读取资料。「附加」页的内置样例只检查同一浏览器里已打开的目标页面，不改写提问，不上传、不发送。空提问框可能隐藏发送按钮。

## 下载与校验

只需下载一个版本。需要校验时，在下载目录执行 `shasum -a 256 LinkContext-Store.zip` 或 `shasum -a 256 LinkContext-Full.zip`，与同一版本的 [SHA-256 校验文件](https://github.com/lldxflwb/LinkContext/releases/download/v1.2.0/SHA256SUMS.txt) 对照。

开发者可以从 [GitHub 发布页](https://github.com/lldxflwb/LinkContext/releases) 下载对应版本的 Source code，或克隆仓库。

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

`src/` 是未压缩的模块源码。管理页静态 HTML、样式、基础清单和原始图标在 `extension/` 中。`npm run build` 同时构建两个版本，也可分别使用 `npm run build:store` 和 `npm run build:full`。图文版目录由构建脚本生成。改动后在 Chrome 扩展管理页重新加载，再刷新目标网页。测试脚本只使用独立测试浏览器、临时目录和本机样例服务，不读取真实个人资料。

`npm test` 包含构建、单元、浏览器和布局检查，可分别使用 `npm run test:unit`、`npm run test:browser`、`npm run test:store`、`npm run test:layout` 重跑。改过代码后先构建。执行 `node tools/screens.mjs .work/preview store` 可用本地样例生成图文版预览，去掉最后的 `store` 可生成完整版预览。

`npm run package` 会在本地生成两个独立的扩展包、开发用的 `LinkContext-Source.zip` 和三者的 `SHA256SUMS.txt`。`npm run test:zip` 验证归档内容与两个扩展的默认行为。

## 许可

本项目使用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)，标识符为 `LicenseRef-MITNC-1.0`。使用与分发时请阅读完整条款，特别是第 2 节的排除条款。许可文本取自 [MITNC-1.0 存档](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)。
