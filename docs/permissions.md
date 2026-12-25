# 权限与数据生命周期

图文版和完整版为两个独立的 Manifest V3 构建。只应同时启用其中一个。查看[图文版清单](../extension-store/manifest.json)、[完整版清单](../extension/manifest.json)及[图文版隐私说明](store/privacy.md)。

## 安装时

| 声明 | 用途 |
| --- | --- |
| `https://chatgpt.com/*`、`https://gemini.google.com/*` | 两项附加规则默认开启。隔离的顶层内容脚本在 document_start 注册，在当前输入区域识别链接、显示提示、写入草稿和核对附件。管理页可查询这两个站点已打开的标签页做只读检查。 |
| `storage` | 本机偏好写入 storage.local。临时原帖标签的编号、目标编号和过期时间放在 storage.session，便于异常退出后回收。 |
| `scripting` | 只向扩展自己新建的 X 原帖标签注入随包提供的读取函数。按状态链接核对主帖，必要时核对主帖图片组件中的图片地址与说明。只有完整版会查询对应播放器的 MP4 变体。 |
| `offscreen`（仅完整版） | 在本机不可见的扩展文档中通过 Blob、video 和 canvas 生成缩略图与时间戳拼图，视频保持静音。 |
| `alarms` | 回收超时的文件或中断后仍属扩展的临时标签。没有定时读取、上传或发送功能。 |

## 点击授权后

| 可选站点 | 访问目的 |
| --- | --- |
| `https://x.com/*` | 借助当前 Chrome 个人资料已登录的浏览器打开主帖。Twitter 旧链接会先规范为 X 链接。用户接管、固定或跳离的标签不会被强制关闭。 |
| `https://pbs.twimg.com/*` | 下载来自目标主帖的图片和视频封面。优先尝试原尺寸。 |
| `https://video.twimg.com/*`（仅完整版） | 仅取目标帖播放器提供的 MP4 变体。 |
| `https://publish.x.com/*` | 仅在本机主帖加载超时时，以帖子编号请求 X 自己的公开摘要。摘要始终带警告，缺失内容需人工处理。 |

在「获取」里可以撤销授权。停用获取规则会移除不再需要的来源授权。关闭某一平台规则后，该平台的内容脚本停止处理输入。主机权限仍列在清单中，可在 Chrome 的扩展详情中管理。扩展没有申请全站访问、浏览记录、Cookie、调试器、网络拦截或下载管理权限。

## 图文版的视频边界

扩展从目标主帖的页面结构识别视频，读取播放器已有的总时长或明确标为时长的文字。静态封面仅使用页面已提供、通过域名和图片校验的地址。后台用图片 API 和 OffscreenCanvas 输出单张静态 JPEG，不创建离屏文档。无可用时长时不猜测，无可用封面时不尝试获取视频。选中封面但平台拒收时仍暂停。

图文版的扩展页面禁止加载媒体流。扩展不拦截 X 网页自己的请求，原站预加载和浏览器缓存由原站与 Chrome 管理。图片和封面仍需考虑访问和分享授权。

## 数据流

1. 默认只在提问框中识别链接。不向来源发送完整问题、文字选区、聊天记录或其他站点的链接。
2. 读取时只处理规范化的受支持网址。跨域文件请求要求 HTTPS、准确主机、限定路径、合法响应类型、文件签名和体积。请求不携带登录凭据、不跟随重定向。登录态由浏览器在实际打开 X 页面时使用。X 站点本身可能记录这次浏览。
3. 正文和预览保存在当前页面内存。图片、视频等大文件放在扩展自身的临时 IndexedDB 中，按 384 KiB 分块传输。引用绑定读取任务、标签和页面实例，过期后拒绝访问。临时文件最长有效期 15 分钟，过期清扫按分钟运行。关闭标签、结束任务或撤销来源授权时清理。休眠后可恢复有效预览，发送任务不会从存储中恢复执行。
4. Markdown 在当前页面的隔离环境用来源资料生成，仅驻留内存，不含原提问、登录信息、临时文件引用或媒体下载地址。预览按纯文本显示。用户选择附加后，平台可能立即收到文件。扩展先核对媒体，再交付与预览相同的文档。采用直接追加正文时先确认编辑器接受引用，随后核对文件，最后补充清单。仅在当前编辑器内暂记已附加资料的编号和文件标识，避免重复处理。
5. 只有符合本地模式与本次操作授权的调度器才能请求发送。用户主动复制或下载的副本、浏览器历史及原站已接收的资料由用户和对应软件管理。
6. 运行时无遥测，无额外云后端，无远程脚本。来源文本逐行引用和转义。网页数据不参与选择发送模式。插件不记录对话历史、完整问题、账号凭据或媒体临时地址。

实现参考 Chrome 的 [可选权限](https://developer.chrome.com/docs/extensions/reference/api/permissions)、[内容脚本隔离](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)、[Service Worker 生命周期](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)、[离屏文档](https://developer.chrome.com/docs/extensions/reference/api/offscreen) 与 [远程代码限制](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code)。公开摘要格式参考 [X oEmbed 文档](https://docs.x.com/x-for-websites/oembed-api)。
