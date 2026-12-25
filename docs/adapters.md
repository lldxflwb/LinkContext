# 适配器开发说明

规则只通过 [统一接口](../templates/contracts.d.ts) 和短期文件引用交接。扩展运行时没有可下载的 JS 规则，也不会对帖子文本求值。新增一端无需改动另一端。

## 文件位置

| 位置 | 职责 |
| --- | --- |
| `src/shared/registry.js` | 规则元信息、优先级、偏好、全局与平台覆盖。优先级相等时按注册顺序处理。 |
| `src/shared/links.js` | 本地 URL 识别、富文本去重、过滤已有引用块。 |
| `src/shared/plan.js` | 将统一资料、平台能力和用户选择组成正文、附件清单以及问题列表。 |
| `src/shared/references.js` | 转义外部原文，生成引用区或合并的 Markdown 文档及相对文件引用。 |
| `src/sources/` | X 链接规范化、提取器、只读取指定主帖的页面函数。 |
| `src/background/` | 消息鉴权、来源标签、媒体校验、文件库、发送前检查。 |
| `src/offscreen/` | 图片缩略图、视频解码和带时间戳的取帧图。 |
| `src/targets/` | 平台元信息、选择器、读写和核对操作。 |
| `src/content/controller.js`、`delivery.js` | 用户手势、工作模式、取消、单次发送与回执。只有 delivery 调用目标的 sendOnce。 |
| `src/content/drafts.js` | 仅在当前编辑器内核对已附加的文档和媒体。文件被移除或恢复旧稿时防止自动重复。 |
| `src/content/panel.*`、`src/options/` | 隔离的提问旁预览与管理页。 |
| `extension/` | 完整版可加载目录，含共享的静态资源、基础清单和 esbuild 生成的本地脚本。 |
| `extension-store/` | 图文版可加载目录，从共享源文件生成。 |
| `tools/editions.mjs` | 两个版本的运行文件白名单、构建常量、图文版清单和禁用代码检查。 |

## 区分构建

esbuild 在编译时确定 `import.meta.store`。图文版的入口不包含离屏页面，打包器还会检查依赖图和每个归档文件。新增来源或平台时，分别核对两个版本的来源权限、附件格式、设置文案和测试。不要让远程内容、页面或用户偏好决定是否载入另一版本的代码。

图文版的 `kind: 'video'` 表示识别到视频，仅允许一个格式为 `cover` 的静态图片变体或空数组。可选的 `duration` 是已确认的总秒数，与原始页面文本分开。策略层按来源写入未附加视频的说明，不把版本限制记为上传失败。选中的文件仍须核对真实上传结果。完整版的 MP4 获取与拼图调用位于 [x-video.js](../src/sources/x-video.js)。

## 新增获取端

1. 从 [获取模板](../templates/source.js) 开始。给规则独立 ID、版本、匹配说明、来源权限和优先级。`match(url)` 与 `normalize(url)` 只做本地计算。编号保留字符串。规范化 URL 使用固定可信域名、协议和允许的路径。
2. 在 `extract(url, signal, ctx)` 里读取用户可访问的主内容，返回 ContextItem。仅向 ctx.progress 报告简短进度。校验返回编号。每次等待外部操作之后检查取消状态。可信的 JS 随扩展打包，站点的 HTML 与文本都视为不可信输入。
3. 需要媒体时为该来源编写固定地址、主机、路径、体积、MIME 和签名校验。将校验后的 Blob 交给 `src/background/vault.js` 的 `save`。只返回分配到的 variant。缺失附件也保留对应的 Asset，variants 可为空，并填写 problem。截断和限制在 warnings 里说明。不要让 AI 页面指定任意请求地址。
4. 将元信息加入 `src/shared/registry.js` 的 sources，把实现加入 `src/background/worker.js` 的 extractors。需要联网时同步更新清单的 optional_host_permissions 和 connect-src。为来源设置 `sampleUrl`、`inputLabel`、`placeholder`、`description` 和按域名索引的 `purposes`。管理页自动为每条来源建立独立的输入框、进度和取消操作。配置缺省时使用通用标签。

## 新增附加端

1. 参考 [目标元信息](../templates/target-meta.js) 和 [目标实现](../templates/target.js)。元信息独立于 DOM 代码，方便后台和管理页使用。元信息注册到 `src/shared/registry.js` 的 targets，实现注册到 `src/targets/index.js`，在清单中添加对应目标主机和内容脚本范围。
2. 定位可见的唯一活动编辑器。所有上传和发送选择器限定在该提问区域。使用编辑器的输入事务，写入前确认选区，写入后回读完整内容。保留原链接、富文本和已有附件。
3. 报告文本、MIME、数量和大小限制。按实际页面配置视频格式顺序。若页面不能可靠拦截发送或无法核对回执，报告 `send: false`。未验证就绪的项目阻止提交。
4. 不能直接从适配器发起任务或根据内容选择发送方式。每次发送请求前必须验证标签页、站点、页面实例、对话、提问框、草稿与已存在附件。发送请求最多一次，只有新出现的用户消息与预期内容一致才报告成功。结果不明时等待用户核对。

## 文档与能力判定

附加规则只在能交付文档的输入区域报告 `text/markdown`。通用实现检查输入控件声明的文件扩展名和 MIME。暂时禁用的控件单列在 `disabledTypes`，防止误判页面不支持文档。通用文件入口允许尝试上传，实际成功仍需核对附件名称和完成状态。

获取规则无需生成 Markdown。调度器根据 `presentation`、`fallbackInline` 和现场能力决定使用文档或正文。文档内容由已选资料生成，在交付阶段本机构造 UTF-8 File，来源适配器不能用媒体变体伪造资料文档。确认后的能力变化会暂停。拒绝上传、超限、权限不足或资料不全不触发自动回退。文档模式的发送回执还会检查新消息中能否识别对应文件名。

## 验证适配器独立性

执行 `npm test`。测试构建通过 [临时注册](../tests/register-templates.mjs) 加入模板，两个正式目标适配器都能附加示例笔记。模板目标也能在一次提问中按顺序合并 X 和示例笔记。测试域名和模板不会进入交付的运行包。
