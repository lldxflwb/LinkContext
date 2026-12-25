(() => {
  // src/sources/x-rule.js
  function normalizeX(value) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || !/^(?:www\.|mobile\.|m\.)?(?:x|twitter)\.com$/.test(url.hostname)) return null;
    const hit = url.pathname.match(/^\/(i\/web|[a-zA-Z0-9_]{1,32})\/status\/(\d{1,32})(?:\/(?:photo|video)\/\d+)?\/?$/i);
    if (!hit) return null;
    const [, handle, id] = hit;
    return { id, url: "https://x.com/" + handle + "/status/" + id };
  }
  var xRule = {
    id: "x",
    name: "X / Twitter",
    version: "1.0.0",
    priority: 100,
    scope: "x.com、twitter.com · /用户名/status/数字 和 /i/web/status/数字",
    origins: ["https://publish.x.com/*", "https://x.com/*", "https://pbs.twimg.com/*", "https://video.twimg.com/*"],
    sampleUrl: "https://x.com/jack/status/20",
    inputLabel: "测试帖子链接",
    placeholder: "粘贴 X 或 Twitter 帖子链接",
    description: "优先通过当前浏览器已登录的 X 账号读取原帖",
    purposes: {
      "x.com": "优先使用当前登录态，在非激活标签页核对主帖",
      "publish.x.com": "原帖加载超时后仅尝试公开摘要，需人工核对",
      "pbs.twimg.com": "获取原图和视频封面",
      "video.twimg.com": "下载可访问的 MP4，在本机制作取帧拼图"
    },
    match: (url) => !!normalizeX(url),
    normalize: normalizeX
  };

  // src/targets/chatgpt-meta.js
  var chatgptMeta = {
    id: "chatgpt",
    name: "ChatGPT",
    version: "1.1.0",
    priority: 100,
    scope: "chatgpt.com · 当前对话输入框",
    origins: ["https://chatgpt.com/*"],
    match: (page) => page.origin === "https://chatgpt.com"
  };

  // src/targets/gemini-meta.js
  var geminiMeta = {
    id: "gemini",
    name: "Gemini",
    version: "1.1.0",
    priority: 100,
    scope: "gemini.google.com · 当前对话输入框",
    origins: ["https://gemini.google.com/*"],
    match: (page) => page.origin === "https://gemini.google.com"
  };

  // src/shared/registry.js
  function ordered(rules) {
    const ids = /* @__PURE__ */ new Set();
    for (const r of rules) {
      if (!/^[a-z][a-z0-9-]*$/.test(r.id) || ids.has(r.id)) throw Error("规则 ID 无效或重复");
      ids.add(r.id);
    }
    return [...rules].sort((a, b) => b.priority - a.priority);
  }
  var sources = ordered([xRule]);
  var targets = ordered([chatgptMeta, geminiMeta]);
  var active = (prefs2, id) => prefs2?.enabled?.[id] !== false;
  function preferences(raw) {
    const mode = (v) => ["confirm", "auto"].includes(v) ? v : "ask";
    const timing = (v) => v === "paste" ? "paste" : "send";
    return {
      global: mode(raw?.global),
      trigger: timing(raw?.trigger),
      presentation: raw?.presentation === "inline" ? "inline" : "markdown",
      fallbackInline: raw?.fallbackInline !== false,
      enabled: Object.fromEntries([...sources, ...targets].map((r) => [r.id, active(raw, r.id)])),
      overrides: Object.fromEntries(targets.map(({ id }) => {
        const entry = raw?.overrides?.[id];
        return [id, {
          mode: ["ask", "confirm", "auto"].includes(entry?.mode) ? entry.mode : "inherit",
          trigger: ["send", "paste"].includes(entry?.trigger) ? entry.trigger : "inherit",
          presentation: ["inline", "markdown"].includes(entry?.presentation) ? entry.presentation : "inherit"
        }];
      }))
    };
  }
  function effective(prefs2, id) {
    const local = prefs2.overrides[id];
    const mode = ["ask", "confirm", "auto"].includes(local?.mode) ? local.mode : prefs2.global;
    const trigger = local?.trigger === "send" || local?.trigger === "paste" ? local.trigger : prefs2.trigger;
    const presentation = ["inline", "markdown"].includes(local?.presentation) ? local.presentation : prefs2.presentation;
    return {
      mode,
      trigger,
      presentation,
      fallbackInline: prefs2.fallbackInline,
      label: mode === "ask" ? "仅提示" : mode === "confirm" ? "先读后确认" : trigger === "paste" ? "粘贴后自动发送" : "发送时自动附加"
    };
  }
  async function getSettings() {
    return preferences((await chrome.storage.local.get("settings")).settings);
  }

  // src/shared/view.js
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== void 0) n.textContent = text;
    return n;
  }
  function row(cls, ...children) {
    const n = el("div", cls);
    n.append(...children.filter(Boolean));
    return n;
  }
  function btn(text, action, cls = "") {
    const b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", (e) => {
      if (!e.isTrusted) return;
      e.stopPropagation();
      action(e);
    });
    return b;
  }
  var glyphs = {
    document: "M13.5 3H6a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5V9L13.5 3Zm0 0v6h6M8.5 13h7m-7 3.5h5",
    text: "M4 6h16M4 12h16M4 18h10",
    link: "M9.5 14.5l5-5M7.5 10.6l-2.7 2.7a4.1 4.1 0 0 0 5.8 5.8l2.7-2.7M10.6 7.5l2.7-2.7a4.1 4.1 0 0 1 5.8 5.8l-2.7 2.7",
    close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
    settings: "M4 7h4m4 0h8M4 17h8m4 0h4M10 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
    expand: "m6 9 6 6 6-6",
    up: "m6 15 6-6 6 6",
    open: "M9 15 19 5M12 5h7v7M5 9v10h10",
    download: "M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 18.5h14",
    check: "M5 12.5 9.8 17.5 19 7",
    shield: "M12 3 5 5.8v5.4c0 4.6 3 8.1 7 9.8 4-1.7 7-5.2 7-9.8V5.8L12 3Zm-3.2 9.2 2.2 2.2 4.4-4.6",
    arrow: "M5 12h14m-5-5 5 5-5 5",
    attach: "m10 12.5 5.5-5.5a3.2 3.2 0 0 1 4.5 4.5l-9.2 9.2a5.2 5.2 0 0 1-7.4-7.4l9.2-9.2",
    test: "M9 3h6M10 3v5.5L5.2 17a2.5 2.5 0 0 0 2.2 3.7h9.2a2.5 2.5 0 0 0 2.2-3.7L14 8.5V3",
    copy: "M9 9h10v11H9zM5 15V5h10",
    retry: "M4.5 10a7.5 7.5 0 1 1 1.4 7.5M4.5 5v5h5",
    warn: "M12 8.5v4.5m0 3.2h.01M10.3 4.3 3.4 16.5A1.8 1.8 0 0 0 5 19.2h14a1.8 1.8 0 0 0 1.6-2.7L13.7 4.3a1.8 1.8 0 0 0-3.4 0Z",
    info: "M12 11v5m0-8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    ask: "M12 4.5a7.5 7.5 0 1 0 7.5 7.5M12 8.5v7M8.5 12h7",
    eye: "M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Zm9.5 2.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Z",
    bolt: "M13 3 5.5 13.5h5.8L10.5 21 18.5 10.5h-5.8L13 3Z",
    video: "M4.5 7.5A2 2 0 0 1 6.5 5.5h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-9Zm11 2.7 4-2.5v8.6l-4-2.5",
    image: "M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11Zm2 10 3.5-3.8 2.8 2.8 2.2-2.2 2.5 3.2M9 9.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z",
    brand: [
      { d: "M10.5 5h6A2.5 2.5 0 0 1 19 7.5v6M13.5 19h-6A2.5 2.5 0 0 1 5 16.5v-6", w: 2.2 },
      { d: "M9 15 15 9", w: 2.2, stroke: "var(--mark-accent,#7ba3ff)" }
    ],
    x: [{ d: "M17.8 4h2.5l-5.5 6.3L21.3 20h-5.1l-4-5.2L7.7 20H5.2l5.9-6.7L4.8 4H10l3.6 4.8L17.8 4Zm-.9 14.4h1.4L9.2 5.5H7.7l9.2 12.9Z", fill: true }],
    gemini: [{ d: "M12 2.8c1.1 5 4.2 8.1 9.2 9.2-5 1.1-8.1 4.2-9.2 9.2-1.1-5-4.2-8.1-9.2-9.2 5-1.1 8.1-4.2 9.2-9.2Z", fill: true }],
    chatgpt: [
      { d: "M12 4.3a7.7 7.7 0 1 0 0 15.4 7.7 7.7 0 0 0 0-15.4Z", w: 1.65 },
      { d: "M9.2 10.4 16.8 6.1M12 8.8l7.6 4.3M14.8 10.4V19M14.8 13.6 7.2 17.9M12 15.2 4.4 10.9M9.2 13.6V5", w: 1.5 }
    ]
  };
  function icon(name, size2 = 16) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    Object.entries({ viewBox: "0 0 24 24", width: size2, height: size2, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).forEach(([k, v]) => s.setAttribute(k, v));
    const spec = glyphs[name];
    const layers = Array.isArray(spec) ? spec : [{ d: spec || glyphs.link }];
    for (const layer of layers) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", layer.d);
      if (layer.fill) {
        p.setAttribute("fill", "currentColor");
        p.setAttribute("stroke", "none");
        p.setAttribute("fill-rule", "evenodd");
      } else {
        if (layer.stroke) p.setAttribute("stroke", layer.stroke);
        if (layer.w) p.setAttribute("stroke-width", String(layer.w));
      }
      s.append(p);
    }
    return s;
  }
  function external(url, title = "原帖") {
    const a = el("a", "ext", title);
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") a.href = u.href;
    a.target = "_blank";
    a.rel = "noreferrer noopener";
    a.append(icon("open", 13));
    return a;
  }
  function select(label, entries, value, change) {
    const s = el("select");
    s.setAttribute("aria-label", label);
    for (const [id, title, disabled] of entries) {
      const opt = el("option", "", title);
      opt.value = id;
      opt.disabled = !!disabled;
      s.append(opt);
    }
    s.value = value;
    s.addEventListener("change", (e) => {
      if (e.isTrusted || location.protocol === "chrome-extension:") change(s.value);
    });
    return s;
  }

  // src/shared/util.js
  function stop(reason = "操作已取消") {
    return new DOMException(reason, "AbortError");
  }
  function check(signal) {
    if (signal?.aborted) throw signal.reason ?? stop();
  }
  function failure(e) {
    if (e?.name === "TimeoutError") return "读取超时，请稍后重试";
    if (e?.message?.includes("Extension context invalidated")) return "扩展已重新加载，请刷新当前页面";
    if (/message (?:port|channel)|Receiving end|Could not establish|connection/i.test(e?.message)) return "扩展后台已中断，请重试。不会自动重新上传。";
    return String(e?.message || "操作失败，请重试").slice(0, 230);
  }
  function size(n) {
    return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  }
  var uuid = () => crypto.randomUUID();
  var MB = 1024 * 1024;
  var limits = { image: 20 * MB, video: 96 * MB, document: 8 * MB, total: 128 * MB, part: 384 * 1024, ttl: 15 * 60 * 1e3, maxLinks: 8 };
  async function rpc(type, params = {}) {
    let response;
    try {
      response = await chrome.runtime.sendMessage({ channel: "linkcontext", type, ...params });
    } catch (e) {
      throw Error(failure(e));
    }
    if (!response?.ok) throw Error(response?.error || "后台未响应，请重试");
    return response.value;
  }

  // src/shared/parts.js
  async function readFile(spec, signal, progress) {
    check(signal);
    if (spec.format === "markdown") {
      if (spec.mime !== "text/markdown" || !/^context(?:-\d+)?\.md$/.test(spec.name) || typeof spec.content !== "string" || !spec.content || spec.bytes > limits.document) throw Error("资料文档无效或过大");
      const file = new File([spec.content], spec.name, { type: spec.mime });
      if (file.size !== spec.bytes) throw Error("资料文档与预览不一致");
      progress?.(1);
      return file;
    }
    if (!spec.bytes || spec.bytes > limits.video) throw Error("临时文件大小异常");
    const parts = [];
    for (let offset = 0; offset < spec.bytes; offset += limits.part) {
      check(signal);
      const data = await rpc("part", { job: spec.job, ref: spec.fileRef, offset });
      check(signal);
      const raw = atob(data);
      if (raw.length !== Math.min(limits.part, spec.bytes - offset)) throw Error("传输中断，请重新读取");
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      parts.push(bytes);
      progress?.((offset + bytes.length) / spec.bytes);
    }
    return new File(parts, spec.name, { type: spec.mime });
  }
  async function download(spec, signal) {
    const file = await readFile(spec, signal);
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = spec.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3e4);
  }

  // src/shared/links.js
  function matchLink(value, rules = sources, prefs2) {
    if (typeof value !== "string" || value.length > 4096) return null;
    const normalized = /^https?:\/\//i.test(value) ? value : "https://" + value;
    let url;
    try {
      url = new URL(normalized);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    for (const rule of rules) {
      if (!active(prefs2, rule.id) || !rule.match(url.href)) continue;
      const item = rule.normalize(url.href);
      if (item && typeof item.id === "string" && item.id && item.url) {
        return { key: rule.id + ":" + item.id, source: rule.id, id: item.id, url: item.url, original: url.href };
      }
    }
    return null;
  }

  // src/shared/plan.js
  var forms = {
    markdown: "Markdown 资料",
    original: "原图",
    mp4: "MP4 视频",
    frames: "按时间顺序取帧，无声音，非完整视频",
    cover: "仅封面，非完整视频"
  };
  var extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4" };
  function filename(item, index, v, ordinal, presentation = "inline") {
    if (presentation === "markdown") {
      const pad = (value) => String(value).padStart(2, "0");
      const kind = { original: "image", mp4: "video", frames: "frames", cover: "cover" }[v.format];
      return "post-" + pad(ordinal) + "-" + kind + "-" + pad(index + 1) + "." + extensions[v.mime];
    }
    const stem = item.id.replace(/[^a-z0-9_-]/ig, "").slice(0, 40) || "source";
    return ["lc", ordinal, stem, index + 1, v.format].join("-") + "." + extensions[v.mime];
  }

  // src/options/index.js
  var body = document.querySelector("#body");
  var saved = document.querySelector("#saved");
  var savedWrap = saved.closest(".savedWrap");
  var getTab = document.querySelector("#nav-get");
  var attachTab = document.querySelector("#nav-attach");
  getTab.prepend(icon("link", 15));
  attachTab.prepend(icon("attach", 15));
  document.querySelector("#privacy").append(icon("shield", 15));
  document.querySelector("#version").textContent = "v" + chrome.runtime.getManifest().version;
  var prefs;
  var saveTimer;
  var sessions = /* @__PURE__ */ new Map();
  var inputValues = /* @__PURE__ */ new Map();
  var drawing = 0;
  var sub = (t) => el("p", "sub", t);
  var warning = (t) => {
    const node = el("p", "warn");
    node.append(icon("warn", 14), el("span", "", t));
    return node;
  };
  var info = (t) => el("span", "mini", t);
  var modes = [["inherit", "跟随全局"], ["ask", "仅提示是否附加"], ["confirm", "先读取，确认后附加"], ["auto", "发送时自动附加"]];
  var timings = [["send", "按发送键时"], ["paste", "粘贴链接后 · 倒计时 3 秒"]];
  var presentations = [["markdown", "Markdown 附件"], ["inline", "直接追加正文"]];
  var tierDefs = [
    ["ask", "01 手动", "ask", "仅提示是否附加", "点击后读取并加入草稿", "只在输入框旁提示。忽略提示就能照常发送。"],
    ["confirm", "02 核对", "eye", "先读取，确认后附加", "自动读取，保留预览", "可选图或切换视频形式，再决定加入草稿或发送。"],
    ["auto", "03 自动", "bolt", "发送时自动附加", "无需再次确认", "默认按发送键时读取并附加。资料不全时暂停。"]
  ];
  var brandIcons = { chatgpt: "chatgpt", gemini: "gemini", x: "x" };
  async function save() {
    prefs = preferences(prefs);
    await chrome.storage.local.set({ settings: prefs });
    saved.textContent = "已保存在本机";
    savedWrap?.classList.add("is-saved");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saved.textContent = "偏好仅保存在本机";
      savedWrap?.classList.remove("is-saved");
    }, 2400);
    render();
  }
  function clearTest(state) {
    clearTimeout(state.expiry);
    if (state.job) rpc("cancel", { job: state.job }).catch(() => {
    });
    state.job = null;
    state.reading = false;
    state.button.textContent = state.label;
    state.result.replaceChildren();
  }
  function clearTests() {
    for (const state of sessions.values()) clearTest(state);
    sessions.clear();
  }
  function ruleLogo(r) {
    const box = el("span", "logo " + r.id);
    if (brandIcons[r.id]) box.append(icon(brandIcons[r.id], 18));
    else box.textContent = r.name[0];
    return box;
  }
  function header(r, extra) {
    const enabled = prefs.enabled[r.id];
    const toggle = btn("", async () => {
      prefs.enabled[r.id] = !enabled;
      await save();
      if (enabled && sources.includes(r)) {
        const needed = sources.filter((s) => prefs.enabled[s.id]).flatMap((s) => s.origins);
        const origins = r.origins.filter((o) => !needed.includes(o));
        if (origins.length) await chrome.permissions.remove({ origins });
        render();
      }
    }, "switch");
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-label", r.name + " 规则");
    toggle.setAttribute("aria-checked", String(enabled));
    const text = row("info", el("h3", "", r.name), el("p", "scope", r.scope));
    const status = el("span", "chip" + (enabled ? "" : " off"), enabled ? "已启用" : "已停用");
    return row("ruleHead", row("ruleIdentity", ruleLogo(r), text), row("ruleRight", extra, status, toggle));
  }
  function details(r) {
    const box = el("details", "ruleDetails");
    box.append(el("summary", "", "查看站点权限与用途"));
    const meta = row(
      "ruleMeta",
      el("span", "metaItem", "版本 v" + r.version),
      el("span", "metaItem", "优先级 " + r.priority),
      el("span", "metaItem", "匹配范围 " + r.scope)
    );
    const table = el("table");
    const purpose = sources.includes(r) ? "读取匹配的来源资料" : "匹配当前页面的提问框和附件控件";
    for (const origin of r.origins) {
      const tr = el("tr");
      const host = new URL(origin).hostname;
      tr.append(el("td", "", host), el("td", "", r.purposes?.[host] || purpose));
      table.append(tr);
    }
    box.append(meta, table);
    return box;
  }
  async function sourceCard(r) {
    const granted = await chrome.permissions.contains({ origins: r.origins });
    const enabled = prefs.enabled[r.id];
    const grant = btn(granted ? "移除授权" : "授权读取", async () => {
      if (granted) await chrome.permissions.remove({ origins: r.origins });
      else await chrome.permissions.request({ origins: r.origins });
      render();
    }, granted ? "subtleBtn" : "primary");
    grant.disabled = !enabled && !granted;
    const authPill = el("span", "authPill" + (granted ? " ok" : ""), granted ? "已授权" : "待授权");
    const note = granted ? r.description || "已允许读取此来源" : "授权后可通过当前浏览器读取此来源";
    const card = row("ruleCard" + (enabled ? "" : " is-off"), header(r, authPill));
    card.append(row("permStrip", el("span", "sub", note), grant));
    const field = el("input");
    const result = el("div", "result");
    const state = { id: r.id, result, job: null, reading: false, label: granted ? "读取并预览" : "授权并读取" };
    field.type = "url";
    field.placeholder = r.placeholder || "粘贴链接";
    field.setAttribute("aria-label", r.inputLabel || "测试 " + r.name + " 链接");
    field.value = inputValues.get(r.id) || "";
    const changed = () => {
      clearTest(state);
      inputValues.set(r.id, field.value);
    };
    field.addEventListener("input", changed);
    const startTest = async () => {
      if (state.reading) {
        clearTest(state);
        result.replaceChildren(sub("已取消读取。"));
        return;
      }
      const ref = matchLink(field.value.trim(), [r]);
      if (!ref) {
        result.replaceChildren(warning("请填写完整的来源链接" + (r.sampleUrl ? "，例如 " + r.sampleUrl : "")));
        return;
      }
      if (!granted) {
        const ok = await chrome.permissions.request({ origins: r.origins });
        if (!ok) {
          result.replaceChildren(warning("未授权，未访问来源。"));
          return;
        }
        if (sessions.get(r.id) !== state || matchLink(field.value.trim(), [r])?.url !== ref.url) return;
        await render();
        const current = sessions.get(r.id);
        if (current) return readTest(ref, current);
        return;
      }
      await readTest(ref, state);
    };
    const check2 = state.button = btn(state.label, startTest, "primary");
    check2.disabled = !enabled;
    field.disabled = !enabled;
    field.addEventListener("keydown", (e) => {
      if (e.isTrusted && e.key === "Enter" && !e.isComposing && !check2.disabled) startTest();
    });
    const fill = r.sampleUrl && enabled && btn("填入示例", () => {
      field.value = r.sampleUrl;
      changed();
      field.focus();
    }, "link");
    result.setAttribute("role", "status");
    card.append(
      row("test", row("testHead", el("h4", "", "测试获取规则"), fill), row("line", field, check2), result),
      row("ruleFoot", details(r))
    );
    return { card, state };
  }
  async function readTest(ref, state) {
    clearTest(state);
    const { button, result } = state;
    const id = state.job = uuid();
    state.reading = true;
    button.textContent = "取消读取";
    result.replaceChildren(sub("正在读取…"));
    try {
      const { item, permission } = await rpc("read", { job: id, source: ref.source, url: ref.url });
      if (state.job !== id) return;
      if (permission) throw Error("请先授权再读取");
      result.replaceChildren(
        row("resultHead", el("h3", "", item.author || "读取完成"), external(item.url)),
        sub([item.publishedAt, item.assets.length + " 项媒体", item.quotes.length + " 条引用"].filter(Boolean).join(" · ")),
        el("p", "resultText", item.text || "（无正文）")
      );
      for (const quote of item.quotes) {
        const node = row("quoteBox", row("quoteHead", el("strong", "", quote.author || "引用帖"), quote.url && external(quote.url, "查看引用帖")), el("p", "", quote.text));
        result.append(node);
      }
      if (item.assets.length) {
        const mediaGrid = row("mediaGrid");
        for (const [i, asset] of item.assets.entries()) {
          const group = row("file");
          if (asset.thumbnail?.startsWith("data:image/jpeg;base64,")) {
            const img = el("img");
            img.src = asset.thumbnail;
            img.alt = asset.alt || "预览";
            group.append(img);
          }
          const meta = row("info", el("h4", "", "媒体 " + (i + 1)));
          if (asset.alt) {
            const alt = el("details", "probeDetails");
            alt.append(el("summary", "", "图片说明"), el("p", "resultText", asset.alt));
            meta.append(alt);
          }
          for (const v of asset.variants) {
            const file = { ...v, job: id, name: filename(item, i, v, 1) };
            const saveButton = btn("下载", () => download(file).catch((e) => result.append(warning(failure(e)))), "link");
            saveButton.prepend(icon("download", 13));
            meta.append(row("variantRow", info(forms[v.format] + " · " + size(v.bytes)), saveButton));
          }
          if (asset.problem) meta.append(warning(asset.problem));
          group.append(meta);
          mediaGrid.append(group);
        }
        result.append(mediaGrid);
      }
      for (const t of item.warnings) result.append(warning(t));
      if (!item.warnings.length && !item.assets.some((a) => a.problem)) result.append(el("p", "note", "已完成读取，未检测到缺失项。"));
      result.append(row("resultFoot", btn("清除测试资料", () => clearTest(state), "link")));
      state.expiry = setTimeout(() => {
        if (state.job !== id) return;
        clearTest(state);
        result.append(sub("临时资料已清理，请重新读取。"));
      }, limits.ttl - 1e4);
    } catch (e) {
      if (state.job === id) result.replaceChildren(warning(failure(e)), row("resultFoot", external(ref.url, "打开来源")));
    } finally {
      if (state.job === id) {
        state.reading = false;
        button.textContent = state.label;
      }
    }
  }
  function presentationSettings() {
    const group = row("formatChoice");
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", "资料附加形式");
    for (const [value, name] of presentations) {
      const option = el("label", "formatOption");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "presentation";
      radio.value = value;
      radio.checked = prefs.presentation === value;
      radio.addEventListener("change", () => {
        prefs.presentation = value;
        save();
      });
      option.append(radio, icon(value === "markdown" ? "document" : "text", 15), el("span", "", name));
      group.append(option);
    }
    const explanation = prefs.presentation === "markdown" ? "多条链接合并为一个 context.md，保留你的原提问。" : "在原提问后追加引用正文和附件清单。";
    const toggle = el("label", "fallbackOption");
    const fallback = el("input");
    fallback.type = "checkbox";
    fallback.checked = prefs.fallbackInline;
    fallback.setAttribute("aria-label", "页面不支持文件时，直接追加正文");
    fallback.addEventListener("change", () => {
      prefs.fallbackInline = fallback.checked;
      save();
    });
    const note = prefs.fallbackInline ? "保留页面能接收的媒体，缺失项写入正文。上传失败仍会暂停。" : "缺少文件入口时暂停，等你选择附加形式。";
    toggle.append(fallback, row("fallbackText", el("span", "", "页面不支持文件时，直接追加正文"), info(note)));
    return row("formatSettings", row("formatTop", row("formatCopy", el("h3", "", "资料附加形式"), sub(explanation + "图片和视频单独附加。")), group), toggle);
  }
  function sendSettings() {
    const list = row("tierList");
    for (const [value, tag, glyph, title, flow, explain] of tierDefs) {
      const field = el("input");
      field.type = "radio";
      field.name = "mode";
      field.value = value;
      field.checked = prefs.global === value;
      field.addEventListener("change", () => {
        prefs.global = value;
        save();
      });
      const badge = el("span", "tierTag");
      badge.append(icon(glyph, 13), el("span", "", tag));
      const head = row("tierHead", row("tierTitle", badge, el("span", "tierName", title)), el("span", "tierFlow", flow));
      const choice = el("label", "tier");
      choice.dataset.tier = value;
      choice.append(field, row("tierBody", head, el("p", "tierDesc", explain)));
      list.append(choice);
    }
    const wrap = row("sheetPanel", row("panelHead", el("h3", "", "全局附加方式"), el("span", "mini", "可为每个平台单独设置")), list);
    const timing = select("自动模式触发时机", timings, prefs.trigger, (v) => {
      prefs.trigger = v;
      save();
    });
    if (prefs.global === "auto" || targets.some((t) => prefs.overrides[t.id].mode === "auto")) {
      wrap.append(row("timingRow", el("span", "fieldTitle", "自动模式触发时机"), timing));
    }
    const paste = targets.some((t) => {
      const e = effective(prefs, t.id);
      return prefs.enabled[t.id] && e.mode === "auto" && e.trigger === "paste";
    });
    if (paste) wrap.append(row("panelWarn", warning("已开启粘贴后自动发送。主动粘贴支持的链接后，草稿稳定且资料齐全时开始 3 秒倒计时。继续编辑即可取消。")));
    wrap.append(presentationSettings());
    return wrap;
  }
  function platformCard(t) {
    const enabled = prefs.enabled[t.id];
    const pref = prefs.overrides[t.id];
    const mode = effective(prefs, t.id);
    const statePill = el("span", "state", "当前 · " + mode.label);
    statePill.dataset.tier = mode.mode;
    const card = row("ruleCard" + (enabled ? "" : " is-off"), header(t, statePill));
    const config = row("configGroup");
    const custom = el("label", "actionLabel");
    custom.append(el("span", "fieldTitle", "发送方式"), select(t.name + " 发送方式", modes, pref.mode, (v) => {
      pref.mode = v;
      save();
    }));
    config.append(custom);
    const format = el("label", "actionLabel");
    format.append(el("span", "fieldTitle", "资料形式"), select(t.name + " 资料形式", [["inherit", "跟随全局"], ...presentations], pref.presentation, (v) => {
      pref.presentation = v;
      save();
    }));
    config.append(format);
    if (mode.mode === "auto") {
      const when = el("label", "actionLabel");
      when.append(el("span", "fieldTitle", "触发时机"), select(t.name + " 触发时机", [["inherit", "跟随全局"], ...timings], pref.trigger, (v) => {
        pref.trigger = v;
        save();
      }));
      config.append(when);
    }
    const open = external(t.origins[0].slice(0, -1), "打开 " + t.name);
    const out = el("div", "result");
    out.setAttribute("role", "status");
    const check2 = btn("测试附加规则", async () => {
      check2.disabled = true;
      out.replaceChildren(sub("正在检查已打开的页面…"));
      try {
        const data = await rpc("probe", { id: t.id });
        if (!data.found) {
          out.replaceChildren(warning("没有找到可见的提问框。识别到 " + data.roots + " 个输入区域，请打开对话后重试。"));
          return;
        }
        const rows = [
          data.editor + " · " + data.scope + " · 已找到提问框",
          "检测到 " + data.inputs + " 个文件入口。样例方案为" + [...data.presentation === "inline" ? ["直接追加正文"] : [], ...data.formats].join("、") + "。",
          ...data.notice ? [data.notice] : [],
          data.button ? "已定位发送控件（" + data.button + "）" : "当前没有可用的发送按钮。空草稿时部分平台会隐藏它。"
        ];
        out.replaceChildren(el("p", "resultText", rows.join("\n")));
        for (const item of data.issues) out.append(warning(item));
        const d = el("details", "probeDetails");
        d.append(el("summary", "", "查看控件检查结果"), el("p", "probeRaw", [...data.fields, ...data.buttons].join("\n") || "暂无可见控件"));
        out.append(d);
      } catch (e) {
        out.replaceChildren(warning(failure(e)));
      } finally {
        check2.disabled = false;
      }
    }, "subtleBtn");
    check2.prepend(icon("test", 14));
    check2.disabled = !enabled;
    card.append(
      row("ruleBody", config, row("actions", open, check2)),
      out,
      row("ruleFoot", details(t), info("内置样例 · 不改草稿、不上传、不发送"))
    );
    return card;
  }
  async function render() {
    clearTests();
    const seq = ++drawing;
    const isAttach = location.hash === "#attach";
    for (const [tab, on] of [[getTab, !isAttach], [attachTab, isAttach]]) {
      if (on) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    if (isAttach) {
      body.replaceChildren(
        sendSettings(),
        row("sectionHead", el("h2", "", "平台规则"), info(targets.length + " 个对话平台")),
        ...targets.map(platformCard)
      );
    } else {
      const cards = await Promise.all(sources.map(sourceCard));
      if (seq !== drawing) return;
      for (const { state } of cards) sessions.set(state.id, state);
      body.replaceChildren(
        row("sectionHead", el("h2", "", "来源规则"), info("自动识别 · 按来源去重")),
        ...cards.map(({ card }) => card)
      );
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id !== chrome.runtime.id || sender.tab || msg?.channel !== "linkcontext-event" || msg.type !== "progress") return;
    for (const state of sessions.values()) {
      if (state.reading && state.job === msg.job) state.result.replaceChildren(sub(msg.message));
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings && JSON.stringify(preferences(changes.settings.newValue)) !== JSON.stringify(prefs)) {
      prefs = preferences(changes.settings.newValue);
      render();
    }
  });
  window.addEventListener("hashchange", () => {
    window.scrollTo(0, 0);
    render();
  });
  window.addEventListener("pagehide", clearTests);
  getSettings().then((p) => {
    prefs = p;
    render();
  });
})();
