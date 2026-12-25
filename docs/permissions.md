# 权限与数据生命周期

[图文版清单](../extension-store/manifest.json) 和 [完整版清单](../extension/manifest.json) 对应两个独立的 Manifest V3 构建。同一 Chrome 配置只开启一个版本。另见[图文版隐私说明](store/privacy.md)和[各来源处理方式](platforms.md)。

## 安装时

| 声明 | 用途 |
| --- | --- |
| `https://chatgpt.com/*`、`https://gemini.google.com/*` | 在顶层网页的当前提问框识别链接，显示预览，按用户选择写入草稿、交付附件、核对发送状态。管理页可以查询这两个站点的标签页做只读检查。 |
| `storage` | `storage.local` 保存这个浏览器配置的偏好。`storage.session` 记录临时来源标签及用户主动暂存的资料，便于选择和清理。 |
| `scripting` | 在扩展新建的来源页读取指定内容。用户开启外部解析后，在新建的 TGX.one 页填写 X 网址并读取结果。按用户选择注册附加平台，在临时授权的标签页执行只读检查或手动暂存。代码随包提供。 |
| `activeTab` | 用户在对话页点击扩展图标后可选择「仅检测此页」，或在普通网页右键临时读取选区、正文或图片。页面操作不自动授予长期站点权限。 |
| `contextMenus` | 为普通 HTTP、HTTPS 网页提供「暂存网页正文」「暂存选中文字」「暂存选中图片」右键入口。 |
| `alarms` | 清理过期文件或中断后仍属于扩展的临时标签。没有计划读取和定时发送功能。 |
| `offscreen`（仅完整版） | 在本机离屏扩展文档内用视频文件生成带时间戳的拼图。 |

扩展不申请全站常驻访问、浏览记录、Cookie、调试器、网络拦截或下载管理权限。无开发者云后端、遥测、远程脚本或广告。主机权限是浏览器授予的访问范围，扩展另用规则限制实际操作的页面、路径和数据类型。

## 点击授权后

「获取」按来源申请相关主域名、常用分享入口与配图域名。来源默认可在提问框里被识别。尚未授权时不会访问原站。可以单独移除授权，关闭获取规则也会释放不再需要的来源权限。

| 来源 | 页面与其他访问范围 |
| --- | --- |
| X / Twitter 本机解析（默认） | `x.com` 定位主帖，`pbs.twimg.com` 请求图片和静态封面。仅主帖超时时用 `publish.x.com` 尝试公开摘要。只有完整版申请 `video.twimg.com`。 |
| X / Twitter 外部服务（另行选择） | `tgx.one` 只接收规范化的公开 X 网址。插件从 `pbs.twimg.com` 取得原站图像。完整版额外授权 `media.tgx.one` 接收站方返回的视频文件。图文版没有视频域名权限。 |
| GitHub | `github.com` 的仓库、Issue、PR 和文件。`api.github.com` 在网页不完整时尝试公开读取。`raw.githubusercontent.com`、`user-images.githubusercontent.com`、`private-user-images.githubusercontent.com` 和指定的 GitHub 附件路径只用于配图。 |
| 微信公众号 | `mp.weixin.qq.com` 文章及 `mmbiz.qpic.cn`、`mmbiz.qlogo.cn`、`mmbiz.qpic.com` 图片。 |
| 知乎 | `zhihu.com` 的主站、www、专栏和 `*.zhimg.com` 配图。 |
| 小红书 | `xiaohongshu.com`、`xhslink.com` 及 www 别名和 `*.xhscdn.com` 图片。 |
| 抖音 | `douyin.com`、`www.douyin.com`、`v.douyin.com`、`iesdouyin.com` 及 www 别名，配图来自 `*.douyinpic.com`、`*.byteimg.com`、`*.douyincdn.com`。 |
| 哔哩哔哩 | `bilibili.com` 的主站、www、移动站，`b23.tv` 短链和 `*.hdslb.com` 配图。 |
| YouTube | `youtube.com` 的主站、www、移动站，`youtu.be` 分享链接和 `i.ytimg.com`、`i1.ytimg.com` 至 `i4.ytimg.com` 静态图。 |
| Reddit | `reddit.com` 的主站、www、old 版与 `redd.it`。图片限 `i.redd.it`、`preview.redd.it` 和 `external-preview.redd.it`。 |
| 微博 | `weibo.com`、`www.weibo.com`、`weibo.cn`、`m.weibo.cn` 与 `*.sinaimg.cn` 配图。 |

「附加」中可按平台授权 Kimi（`www.kimi.com`、`kimi.com`、`kimi.moonshot.cn`）、DeepSeek（`chat.deepseek.com`）、豆包（`www.doubao.com`、`doubao.com`）、Grok（`grok.com`、`www.grok.com`）、Google AI Studio（`aistudio.google.com`）和 Claude（`claude.ai`）。新平台仅在授权并启用后注册内容脚本。首次授权后请刷新相应标签。停用会停止处理并注销该站点的动态脚本。移除授权会让该平台中已经运行的内容脚本结束工作。

## TGX.one 的选择与撤销

打开「获取 → X / Twitter → X 解析方式 → 外部服务」只展示说明。点击「同意并启用 TGX.one」并取得权限后，才保存选择。「仅提示」仍需用户点击才会查询。选择「先读后确认」会在识别到链接时查询，自动模式按触发时机查询。来源测试同样遵循这个设置。

扩展新建临时标签，把类似 `https://x.com/用户名/status/帖号` 的网址填入服务公开表单。不会提交分享参数、文字问题、附件、X 登录凭据或其他来源的网址。公开和非公开帖的网址形态相同，使用外部服务时请只粘贴可公开分享的链接。TGX.one 可以像普通网站一样取得网络和设备信息，详见[服务方隐私政策](https://tgx.one/privacy-policy)与[服务条款](https://tgx.one/terms-of-service)。

两条路径不会相互重试。切换方式会停止旧路径的读取并使旧预览失效。切回「本机解析」会移除 TGX 站点授权，保留原有本机来源授权。撤销授权无法收回已经交给第三方的网址。小红书、抖音和其他来源不使用此服务。

## 本机处理与交付

1. 默认只在当前提问框识别支持的地址。确认模式在识别后读取，自动模式按所选时机读取。不会把完整问题、对话或其他链接发给来源网站。读取原文会在浏览器中产生网站访问记录，网站可以按它的政策处理这次访问。
2. 浏览器在临时非激活页面中使用当前登录态。扩展不提取登录 Cookie、密码或令牌。小红书链接中的分享参数只供打开原文使用，不作为规范引用。原本粘贴到提问框的文字，包括网址参数，由用户自行检查。若用户接管、固定或导航离开临时页，扩展停止读取并保留该页。
3. 后台请求原站图片、公开 API 及完整版 X 文件时使用 HTTPS、无凭据、不自动跟随重定向，另检查域名、路径、类型、文件头与体积。图文版只识别视频存在与否、静态封面和可用时长。其扩展页面禁止加载媒体流。来源网页自己仍可能预加载媒体。
4. 右键操作只处理用户指定的当前普通网页，跳过隐身窗口、子框架和编辑区。暂存的通用网页出处去掉查询和片段。图片优先取当前页面已展示的静态图，跨域时只有原服务器允许才会无凭据重试所选图片。无法读取时可使用本机图片选择器。不会截取整屏或读取系统剪贴板。
5. 提问、预览、Markdown 和 ZIP 在内存处理。来源正文逐行引用和转义，文件名由扩展生成。用户输入可能包含私人内容，请核对原文和附件。仅预览不会向聊天平台上传。「下载图文 ZIP」把文档和图片保存在浏览器下载位置。点击加入草稿就可能将文件交给当前平台。取消或撤销授权都无法撤回已交付的内容。
6. 发送前验证提问框、草稿、来源、文件、当前标签与任务有效期。文件分批交付，每次核对一个。总共只发起一次提交请求。对话中未出现可匹配的新用户消息时，提示核对，不自动重发。

## 保存与清理

- 站点规则、X 解析方式、发送偏好、附加形式和评论开关保存在本机。授权由 Chrome 管理。只读检测向设置页传递平台和临时标签编号，显示控件类型和结构，未将提问内容加入诊断。
- 普通来源的文字和预览在当前页面内存中。图片、视频及任务记录存放在扩展专用 IndexedDB，按 384 KiB 分块传输，绑定标签页、页面实例和任务。任务结束、取消、对应标签关闭、权限撤销或过期时清理。
- 手动暂存是独立的本机资料区。`storage.session` 最多存 8 项标题、出处、正文或选文、缩略图与文件引用。图片文件在独立的临时作用域。跨页只显示数量，主动打开后可查看摘要与选择资料。用户可以在「暂存」中逐项移除或清空。
- 每项临时资料最多有效 15 分钟，过期后拒绝读取。后台按分钟清扫，休眠时物理清理可能推迟。重启浏览器或重装扩展清空临时状态。已下载的文件、剪贴板、浏览记录、原站草稿和已提交内容需要分别管理。

实现参考 Chrome 的 [可选权限](https://developer.chrome.com/docs/extensions/reference/api/permissions)、[activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)、[右键菜单](https://developer.chrome.com/docs/extensions/reference/api/contextMenus)、[脚本注册](https://developer.chrome.com/docs/extensions/reference/api/scripting)、[内容脚本隔离](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) 与 [扩展存储](https://developer.chrome.com/docs/extensions/reference/api/storage)。
