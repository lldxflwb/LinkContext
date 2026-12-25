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
    let hit = url.pathname.match(/^\/(i\/web|[a-zA-Z0-9_]{1,32})\/status\/(\d{1,32})(?:\/(?:photo|video)\/\d+)?\/?$/i);
    if (!hit) return null;
    let [, handle, id] = hit;
    return { id, url: "https://x.com/" + handle + "/status/" + id };
  }
  var imageOrigins = ["https://publish.x.com/*", "https://x.com/*", "https://pbs.twimg.com/*"], xRule = {
    id: "x",
    name: "X / Twitter",
    version: "2.0.0",
    priority: 100,
    scope: "x.com、twitter.com · /用户名/status/数字 和 /i/web/status/数字",
    origins: [...imageOrigins, "https://video.twimg.com/*"],
    sampleUrl: "https://x.com/jack/status/20",
    inputLabel: "测试帖子链接",
    placeholder: "粘贴 X 或 Twitter 帖子链接",
    description: "优先通过当前浏览器已登录的 X 账号读取原帖",
    purposes: {
      "x.com": "优先使用当前登录态，在非激活标签页核对主帖",
      "publish.x.com": "原帖加载超时后仅尝试公开摘要，需人工核对",
      "pbs.twimg.com": "获取原图和页面提供的静态封面",
      "video.twimg.com": "下载可访问的 MP4，在本机制作取帧拼图"
    },
    match: (url) => !!normalizeX(url),
    normalize: normalizeX
  };

  // src/targets/chatgpt-meta.js
  var chatgptMeta = {
    id: "chatgpt",
    name: "ChatGPT",
    version: "2.0.0",
    priority: 100,
    scope: "chatgpt.com · 当前对话输入框",
    origins: ["https://chatgpt.com/*"],
    match: (page) => page.origin === "https://chatgpt.com"
  };

  // src/targets/gemini-meta.js
  var geminiMeta = {
    id: "gemini",
    name: "Gemini",
    version: "2.0.0",
    priority: 100,
    scope: "gemini.google.com · 当前对话输入框",
    origins: ["https://gemini.google.com/*"],
    match: (page) => page.origin === "https://gemini.google.com"
  };

  // src/sources/sites.js
  var match = (id, url, attributes = {}) => ({ id, url, ...attributes }), base = (host, path) => "https://" + host + path, sites = [
    {
      id: "github",
      name: "GitHub",
      hosts: ["github.com"],
      api: ["api.github.com"],
      images: ["raw.githubusercontent.com", "user-images.githubusercontent.com", "private-user-images.githubusercontent.com", "github.com"],
      scope: "仓库 README、Issue、Pull Request、文件与行号",
      sampleUrl: "https://github.com/lldxflwb/LinkContext",
      parse(u, p) {
        let route = p.match(/^\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})(?:\/(.+))?$/i);
        if (!route || /^(?:settings|orgs|users|topics|marketplace|apps|features|search|login|notifications|sponsors|collections|events|trending|discussions|organizations|codespaces|security|account|site|explore)$/i.test(route[1])) return;
        let repo = route[1] + "/" + route[2].replace(/\.git$/i, "");
        if (/\/\.{0,2}$/.test(repo)) return;
        let path = route[3] || "", url = "https://github.com/" + repo, key = repo.toLowerCase();
        if (!path) return match(key, url, { kind: "readme", repo });
        let thread = path.match(/^(issues|pull)\/([1-9]\d{0,14})(?:\/(?:files|commits|checks))?$/);
        if (thread) {
          let kind = thread[1], num = thread[2];
          return match(key + "/" + kind + "/" + num, url + "/" + kind + "/" + num, { kind, repo, num });
        }
        if (!path.match(/^blob\/([^/]+)\/(.+)$/) || path.length > 1200 || /%2f|%5c|%00|%0[ad]|\/\//i.test(path)) return;
        let parts;
        try {
          parts = path.split("/").map(decodeURIComponent);
        } catch {
          return;
        }
        if (parts.some((s) => !s || /[\0-\x1f\\]/.test(s) || s === ".." || s === ".")) return;
        let lines = u.hash.match(/^#L([1-9]\d{0,6})(?:-L?([1-9]\d{0,6}))?$/);
        if (/^#L\d/.test(u.hash) && !lines) return;
        let range = lines ? [Number(lines[1]), Number(lines[2] || lines[1])] : null;
        if (range && range[1] < range[0]) return;
        let suffix = "/" + path + (lines ? lines[0] : "");
        return match(key + suffix, url + suffix, { kind: "blob", repo, branch: parts[1], path: parts.slice(2).join("/"), range });
      }
    },
    {
      id: "wechat",
      name: "微信公众号",
      hosts: ["mp.weixin.qq.com"],
      images: ["mmbiz.qpic.cn", "mmbiz.qlogo.cn", "mmbiz.qpic.com"],
      scope: "单篇文章、作者、正文和原文配图",
      parse(u, p) {
        let m = p.match(/^\/s\/([\w-]{6,92})$/);
        if (m) return match(m[1], base(u.host, p));
        if (p !== "/s") return;
        let q = new URLSearchParams();
        for (let k of ["__biz", "mid", "idx", "sn"]) {
          let v = u.searchParams.get(k);
          if (!v || !(/^(mid|idx)$/.test(k) ? /^\d{1,32}$/ : /^[\w+=/-]{1,160}$/).test(v)) return;
          q.set(k, v);
        }
        return match(q.toString(), base(u.host, "/s?" + q));
      }
    },
    {
      id: "zhihu",
      name: "知乎",
      hosts: ["www.zhihu.com", "zhihu.com", "zhuanlan.zhihu.com"],
      images: ["*.zhimg.com"],
      scope: "问题、指定回答和专栏文章",
      parse(u, p) {
        let article = u.host === "zhuanlan.zhihu.com", m = p.match(article ? /^\/p\/(\d{1,32})$/ : /^\/question\/(\d{1,32})(?:\/answer\/(\d{1,32}))?$/);
        if (m) return match(p, base(article ? u.host : "www.zhihu.com", p), { kind: article ? "article" : m[2] ? "answer" : "question", num: m[2] || m[1] });
      }
    },
    {
      id: "xhs",
      name: "小红书",
      hosts: ["www.xiaohongshu.com", "xiaohongshu.com", "xhslink.com", "www.xhslink.com"],
      images: ["*.xhscdn.com"],
      scope: "分享文案、笔记与有序图集 · 支持 xhslink.com",
      parse(u, p) {
        if (u.host.endsWith("xhslink.com")) return short(u, p, /^\/(?:[a-zA-Z0-9_-]{1,16}\/)?[\w-]{3,100}$/);
        let m = p.match(/^\/(?:explore|discovery\/item|user\/profile\/[a-z0-9]{16,40})\/([a-z0-9]{16,40})$/i);
        if (!m) return;
        let url = base("www.xiaohongshu.com", "/explore/" + m[1]), open = new URL(url);
        for (let key of ["xsec_token", "xsec_source"]) {
          let v = u.searchParams.get(key)?.replaceAll(" ", "+");
          v && /^[a-zA-Z0-9_+=/.-]{1,1024}$/.test(v) && open.searchParams.set(key, v);
        }
        return match(m[1], url, { openUrl: open.href });
      }
    },
    {
      id: "douyin",
      name: "抖音",
      hosts: ["www.douyin.com", "douyin.com", "v.douyin.com", "www.iesdouyin.com", "iesdouyin.com"],
      images: ["*.douyinpic.com", "*.byteimg.com", "*.douyincdn.com"],
      scope: "作品、图文和短链 · 支持 v.douyin.com",
      parse(u, p) {
        if (u.host === "v.douyin.com") return short(u, p, /^\/[\w-]{3,80}$/);
        let m = p.match(/^\/(?:share\/)?(note|video)\/(\d{5,32})$/), modal = /^(?:|\/discover|\/recommend|\/jingxuan|\/user\/[\w-]+)$/.test(p) ? u.searchParams.get("modal_id") : null, id = m?.[2] || modal;
        if (!/^\d{5,32}$/.test(id || "")) return;
        let kind = m?.[1] || "video";
        return match(id, base("www.douyin.com", "/" + kind + "/" + id), { kind });
      }
    },
    {
      id: "bilibili",
      name: "哔哩哔哩",
      hosts: ["www.bilibili.com", "bilibili.com", "m.bilibili.com", "b23.tv"],
      images: ["*.hdslb.com"],
      scope: "BV / av、b23.tv、分 P 与专栏 · 视频仅附封面和简介",
      parse(u, p) {
        if (u.host === "b23.tv") return short(u, p, /^\/[\w-]{3,80}$/);
        let m = p.match(/^\/(video\/(BV[a-zA-Z0-9]{10}|av\d{1,22})|read\/(cv\d{1,22}))$/);
        if (!m) return;
        let part = u.searchParams.get("p"), suffix = m[2] && /^[1-9]\d{0,3}$/.test(part || "") && part !== "1" ? "?p=" + part : "";
        return match((m[2] || m[3]) + suffix, base("www.bilibili.com", p + suffix), { kind: m[2] ? "video" : "article" });
      }
    },
    {
      id: "youtube",
      name: "YouTube",
      hosts: ["www.youtube.com", "m.youtube.com", "youtube.com", "youtu.be"],
      images: ["i.ytimg.com", "i1.ytimg.com", "i2.ytimg.com", "i3.ytimg.com", "i4.ytimg.com"],
      scope: "视频、Shorts 与直播回放 · 简介、时长和封面",
      parse(u, p) {
        let id = u.host === "youtu.be" ? p.slice(1) : p === "/watch" ? u.searchParams.get("v") : p.match(/^\/(?:shorts|live|embed)\/([\w-]+)$/)?.[1];
        if (/^[\w-]{11}$/.test(id || "")) return match(id, base("www.youtube.com", "/watch?v=" + id), { kind: "video" });
      }
    },
    {
      id: "reddit",
      name: "Reddit",
      hosts: ["www.reddit.com", "reddit.com", "old.reddit.com", "redd.it"],
      images: ["i.redd.it", "preview.redd.it", "external-preview.redd.it"],
      scope: "主帖、图集与可选的前 3 条可见评论",
      parse(u, p) {
        let m = p.match(u.host === "redd.it" ? /^\/([a-z0-9]{4,15})$/i : /^\/(?:r\/[\w-]{1,40}\/)?comments\/([a-z0-9]{4,15})(?:\/[^/]+){0,2}$/i);
        if (m) return match(m[1].toLowerCase(), base("www.reddit.com", "/comments/" + m[1].toLowerCase() + "/"));
      }
    },
    {
      id: "weibo",
      name: "微博",
      hosts: ["weibo.com", "www.weibo.com", "m.weibo.cn", "weibo.cn"],
      images: ["*.sinaimg.cn"],
      scope: "微博正文、配图、转发原文与移动分享链接",
      parse(u, p) {
        let status = p.match(/^\/(?:detail|status)\/([a-zA-Z0-9]{6,32})$/), desktop = p.match(/^\/(\d{3,22})\/([a-zA-Z0-9]{6,32})$/);
        if (desktop) return match(desktop[2], base("weibo.com", p));
        if (status) return match(status[1], base("m.weibo.cn", "/detail/" + status[1]));
      }
    }
  ];
  function short(u, p, pattern) {
    if (pattern.test(p)) return match("share:" + p, base(u.host, p + "/"), { short: !0 });
  }
  function safePage(value) {
    if (typeof value != "string" || value.length > 4096 || /[\0-\x1f\\]/.test(value)) return null;
    try {
      let u = new URL(value);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password && !u.port ? u : null;
    } catch {
      return null;
    }
  }
  var origin = (h) => "https://" + h + "/*", siteRules = sites.map(({ id, name, scope, hosts, images, api = [], parse, sampleUrl }) => {
    let normalize = (value) => {
      let u = safePage(value);
      return !u || !hosts.includes(u.hostname) ? null : parse(u, u.pathname.replace(/\/+$/, "")) || null;
    };
    return {
      id,
      name,
      scope,
      version: "2.0.0",
      priority: 80,
      hosts,
      images,
      normalize,
      match: (value) => !!normalize(value),
      sampleUrl,
      placeholder: "粘贴" + name + "链接或分享文案",
      inputLabel: "测试" + name + "链接",
      description: "在本机读取" + name + "的指定内容，按需获取图片",
      origins: [...hosts, ...images, ...api].map(origin).filter((v, i, a) => a.indexOf(v) === i),
      purposes: Object.fromEntries([
        ...hosts.map((h) => [h, "在本机核对指定内容或分享短链"]),
        ...images.filter((h) => !hosts.includes(h)).map((h) => [h, "仅取原文配图或静态封面"]),
        ...api.map((h) => [h, "查询公开仓库的说明、议题、合并请求或文件"])
      ])
    };
  });
  var imageHosts = [...new Set(sites.flatMap((s) => s.images))];

  // src/targets/more-meta.js
  var sites2 = [
    ["kimi", "Kimi", ["www.kimi.com", "kimi.com", "kimi.moonshot.cn"], "https://www.kimi.com/"],
    ["deepseek", "DeepSeek", ["chat.deepseek.com"], "https://chat.deepseek.com/"],
    ["doubao", "豆包", ["www.doubao.com", "doubao.com"], "https://www.doubao.com/chat/"],
    ["grok", "Grok", ["grok.com", "www.grok.com"], "https://grok.com/"],
    ["aistudio", "Google AI Studio", ["aistudio.google.com"], "https://aistudio.google.com/prompts/new_chat"],
    ["claude", "Claude", ["claude.ai"], "https://claude.ai/new"]
  ], moreTargets = sites2.map(([id, name, hosts, home]) => ({
    id,
    name,
    home,
    scope: hosts[0] + " · 当前提问框",
    priority: 80,
    version: "2.0.0",
    optional: !0,
    origins: hosts.map((h) => "https://" + h + "/*"),
    match: (page) => page.protocol === "https:" && !page.port && hosts.includes(page.hostname) && !/^\/(?:(?:auth|login|logout|signup|register|settings|account|billing|feedback|privacy|help|support)(?:\/|$))/i.test(page.pathname)
  }));

  // src/shared/registry.js
  function ordered(rules) {
    let ids = /* @__PURE__ */ new Set();
    for (let r of rules) {
      if (!/^[a-z][a-z0-9-]*$/.test(r.id) || ids.has(r.id)) throw Error("规则 ID 无效或重复");
      ids.add(r.id);
    }
    return [...rules].sort((a, b) => b.priority - a.priority);
  }
  var sources = ordered([xRule, ...siteRules]), targets = ordered([chatgptMeta, geminiMeta, ...moreTargets]), active = (prefs2, id) => prefs2?.enabled?.[id] !== !1;
  function preferences(raw) {
    let mode = (v) => ["confirm", "auto"].includes(v) ? v : "ask", timing = (v) => v === "paste" ? "paste" : "send";
    return {
      global: mode(raw?.global),
      trigger: timing(raw?.trigger),
      presentation: raw?.presentation === "inline" ? "inline" : "markdown",
      redditComments: raw?.redditComments === !0,
      fallbackInline: raw?.fallbackInline !== !1,
      enabled: Object.fromEntries([...sources, ...targets].map((r) => [r.id, active(raw, r.id)])),
      overrides: Object.fromEntries(targets.map(({ id }) => {
        let entry = raw?.overrides?.[id];
        return [id, {
          mode: ["ask", "confirm", "auto"].includes(entry?.mode) ? entry.mode : "inherit",
          trigger: ["send", "paste"].includes(entry?.trigger) ? entry.trigger : "inherit",
          presentation: ["inline", "markdown"].includes(entry?.presentation) || entry?.presentation === "zip" && ["chatgpt", "gemini"].includes(id) ? entry.presentation : "inherit"
        }];
      }))
    };
  }
  function effective(prefs2, id) {
    let local = prefs2.overrides[id], mode = ["ask", "confirm", "auto"].includes(local?.mode) ? local.mode : prefs2.global, trigger = local?.trigger === "send" || local?.trigger === "paste" ? local.trigger : prefs2.trigger, presentation = ["inline", "markdown", "zip"].includes(local?.presentation) ? local.presentation : prefs2.presentation;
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
    let n = document.createElement(tag);
    return cls && (n.className = cls), text !== void 0 && (n.textContent = text), n;
  }
  function row(cls, ...children) {
    let n = el("div", cls);
    return n.append(...children.filter(Boolean)), n;
  }
  function btn(text, action, cls = "") {
    let b = el("button", cls, text);
    return b.type = "button", b.addEventListener("click", (e) => {
      e.isTrusted && (e.stopPropagation(), action(e));
    }), b;
  }
  var glyphs = {
    code: "m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16",
    article: "M5 3h12v14.5a3 3 0 1 0 6 0V9h-6M5 3v5H2v9.5a3 3 0 0 0 3 3h15M7 11h6m-6 4h4M8 7h5",
    question: "M20 12a8 8 0 0 1-8 8H4l1.8-3.5A8 8 0 1 1 20 12ZM9.5 9.5a2.5 2.5 0 1 1 3.8 2.1Q12 12.3 12 13.5M12 16h.01",
    gallery: "M7 3h12a2 2 0 0 1 2 2v12H7ZM3 7v14h14M7 14l5-5 4 4 2-2 3 3M16.5 7h.1",
    mobile: "M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Zm3 6 4 3-4 3ZM11 18h2",
    display: "M5 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm3-4 4 4 4-4M8 12v2m8-2v2",
    play: "M5 5h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Zm5 4 5 3-5 3Z",
    conversation: "M4 3h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm17 6v12l-5-3h-5M6 8h7",
    broadcast: "M6 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM4 8a8 8 0 0 1 8 8M4 3a13 13 0 0 1 13 13M17 4a17 17 0 0 1 5 12",
    letterK: "M6 4v16M18 4 6 16m5-5 7 9M19.5 3h1",
    waves: "M3 9q3-6 9 0t9 0M3 15q3-6 9 0t9 0",
    bubble: "M21 11a9 8 0 0 1-9 8H9l-5 2 1-5A9 8 0 1 1 21 11ZM9 10v2m6-2v2",
    orbit: "M20 9a8.5 8.5 0 1 1-5-5m6-2L4 20M12 12l9-10",
    studio: "M12 3 5 16a3 3 0 0 0 2.7 4.4h8.6A3 3 0 0 0 19 16ZM8 14h8M20 3v5m-2.5-2.5h5",
    rays: "M12 2v20M2 12h20M5 5l14 14M5 19 19 5M8 3l8 18M3 8l18 8M3 16l18-8M8 21l8-18",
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
    x: [{ d: "M17.8 4h2.5l-5.5 6.3L21.3 20h-5.1l-4-5.2L7.7 20H5.2l5.9-6.7L4.8 4H10l3.6 4.8L17.8 4Zm-.9 14.4h1.4L9.2 5.5H7.7l9.2 12.9Z", fill: !0 }],
    gemini: [{ d: "M12 2.8c1.1 5 4.2 8.1 9.2 9.2-5 1.1-8.1 4.2-9.2 9.2-1.1-5-4.2-8.1-9.2-9.2 5-1.1 8.1-4.2 9.2-9.2Z", fill: !0 }],
    chatgpt: [
      { d: "M12 4.3a7.7 7.7 0 1 0 0 15.4 7.7 7.7 0 0 0 0-15.4Z", w: 1.65 },
      { d: "M9.2 10.4 16.8 6.1M12 8.8l7.6 4.3M14.8 10.4V19M14.8 13.6 7.2 17.9M12 15.2 4.4 10.9M9.2 13.6V5", w: 1.5 }
    ]
  }, ruleIcons = {
    x: "x",
    github: "code",
    wechat: "article",
    zhihu: "question",
    xhs: "gallery",
    douyin: "mobile",
    bilibili: "display",
    youtube: "play",
    reddit: "conversation",
    weibo: "broadcast",
    chatgpt: "chatgpt",
    gemini: "gemini",
    kimi: "letterK",
    deepseek: "waves",
    doubao: "bubble",
    grok: "orbit",
    aistudio: "studio",
    claude: "rays",
    shelf: "document"
  };
  function icon(name, size2 = 16) {
    let ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg");
    Object.entries({ viewBox: "0 0 24 24", width: size2, height: size2, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).forEach(([k, v]) => s.setAttribute(k, v));
    let spec = glyphs[name], layers = Array.isArray(spec) ? spec : [{ d: spec || glyphs.link }];
    for (let layer of layers) {
      let p = document.createElementNS(ns, "path");
      p.setAttribute("d", layer.d), layer.fill ? (p.setAttribute("fill", "currentColor"), p.setAttribute("stroke", "none"), p.setAttribute("fill-rule", "evenodd")) : (layer.stroke && p.setAttribute("stroke", layer.stroke), layer.w && p.setAttribute("stroke-width", String(layer.w))), s.append(p);
    }
    return s;
  }
  function external(url, title = "原帖") {
    let a = el("a", "ext", title), u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && (a.href = u.href), a.target = "_blank", a.rel = "noreferrer noopener", a.append(icon("open", 13)), a;
  }
  function select(label, entries, value, change) {
    let s = el("select");
    s.setAttribute("aria-label", label);
    for (let [id, title, disabled] of entries) {
      let opt = el("option", "", title);
      opt.value = id, opt.disabled = !!disabled, s.append(opt);
    }
    return s.value = value, s.addEventListener("change", (e) => {
      (e.isTrusted || location.protocol === "chrome-extension:") && change(s.value);
    }), s;
  }

  // src/shared/util.js
  function stop(reason = "操作已取消") {
    return new DOMException(reason, "AbortError");
  }
  function check(signal) {
    if (signal?.aborted) throw signal.reason ?? stop();
  }
  function failure(e) {
    return e?.name === "TimeoutError" ? "读取超时，请稍后重试" : e?.message?.includes("Extension context invalidated") ? "扩展已重新加载，请刷新当前页面" : /message (?:port|channel)|Receiving end|Could not establish|connection/i.test(e?.message) ? "扩展后台已中断，请重试。不会自动重新上传。" : String(e?.message || "操作失败，请重试").slice(0, 230);
  }
  function size(n) {
    return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  }
  var uuid = () => crypto.randomUUID();
  var MB = 1024 * 1024, limits = { image: 20 * MB, video: 96 * MB, document: 8 * MB, total: 128 * MB, part: 384 * 1024, ttl: 900 * 1e3, maxLinks: 8 };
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

  // src/shared/zip.js
  var utf8 = new TextEncoder(), crcTable = Uint32Array.from({ length: 256 }, (_, seed) => {
    let n = seed;
    for (let i = 0; i < 8; i++) n = n & 1 ? n >>> 1 ^ 3988292384 : n >>> 1;
    return n >>> 0;
  });
  function crc32(bytes) {
    let crc = 4294967295;
    for (let byte of bytes) crc = crc >>> 8 ^ crcTable[(crc ^ byte) & 255];
    return ~crc >>> 0;
  }
  function header(n) {
    let bytes = new Uint8Array(n), view = new DataView(bytes.buffer);
    return { bytes, short: (offset, n2) => view.setUint16(offset, n2, !0), long: (offset, n2) => view.setUint32(offset, n2, !0) };
  }
  var zipMime = "application/zip", imageFormats = { original: "image", cover: "cover", frames: "frames" }, extensions = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };
  function zipSize(entries) {
    return 22 + entries.reduce((sum, e) => sum + 76 + 2 * utf8.encode(e.name).length + e.bytes, 0);
  }
  async function localZip(spec, read, signal, progress) {
    let { members, name } = spec;
    if (spec.mime !== zipMime || !/^context(?:-\d+)?\.zip$/.test(name) || !Array.isArray(members) || members.length < 1 || members.length > 40 || !Number.isSafeInteger(spec.maxBytes) || !Number.isSafeInteger(spec.maxEntries) || members[0]?.name !== "context.md" || members[0].format !== "markdown" || members[0].mime !== "text/markdown" || members.some((e) => !e || typeof e.name != "string") || !Number.isSafeInteger(spec.bytes) || spec.bytes !== zipSize(members) || spec.bytes > limits.total || spec.bytes > spec.maxBytes || members.length > spec.maxEntries) throw Error("压缩包清单无效或超限");
    let names = /* @__PURE__ */ new Set();
    for (let [i, entry] of members.entries()) {
      let doc = i === 0, match2 = doc ? null : entry.name.match(/^post-\d+-([a-z]+)-\d+(?:-\d+)?\.([a-z]+)$/);
      if (!doc && (!match2 || match2[1] !== imageFormats[entry.format] || match2[2] !== extensions[entry.mime]) || names.has(entry.name) || !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0 || entry.bytes > (doc ? limits.document : limits.image))
        throw Error("压缩包只允许资料文档和本次选择的图片");
      names.add(entry.name);
    }
    let body2 = [], index = [], offset = 0, dirSize = 0;
    for (let [i, entry] of members.entries()) {
      let doc = i === 0;
      check(signal);
      let file = await read(entry, signal, (ratio) => progress?.((i + ratio) / members.length));
      if (check(signal), file.size !== entry.bytes || file.name !== entry.name || file.type !== entry.mime) throw Error("压缩包资料已改变");
      let bytes = new Uint8Array(await file.arrayBuffer()), checksum = crc32(bytes), content = bytes, method = 0;
      if (doc && bytes.length > 128 && typeof CompressionStream < "u") {
        let stream = file.stream().pipeThrough(new CompressionStream("deflate-raw")), compressed = new Uint8Array(await new Response(stream).arrayBuffer());
        compressed.length < bytes.length && (content = compressed, method = 8);
      }
      check(signal);
      let path = utf8.encode(entry.name), local = header(30), central = header(46);
      local.long(0, 67324752), central.long(0, 33639248), central.short(4, 20);
      for (let [record, start] of [[local, 4], [central, 6]])
        record.short(start, 20), record.short(start + 2, 2048), record.short(start + 4, method), record.short(start + 8, 10273), record.long(start + 10, checksum), record.long(start + 14, content.length), record.long(start + 18, bytes.length), record.short(start + 22, path.length);
      central.long(42, offset), body2.push(local.bytes, path, content), index.push(central.bytes, path), offset += 30 + path.length + content.length, dirSize += 46 + path.length;
    }
    let end = header(22);
    return end.long(0, 101010256), end.short(8, members.length), end.short(10, members.length), end.long(12, dirSize), end.long(16, offset), progress?.(1), new File([...body2, ...index, end.bytes], name, { type: zipMime });
  }

  // src/shared/parts.js
  async function readFile(spec, signal, progress) {
    if (check(signal), spec.format === "zip") return localZip(spec, readFile, signal, progress);
    if (spec.format === "markdown") {
      if (spec.mime !== "text/markdown" || !/^context(?:-\d+)?\.md$/.test(spec.name) || typeof spec.content != "string" || !spec.content || spec.bytes > limits.document) throw Error("资料文档无效或过大");
      let file = new File([spec.content], spec.name, { type: spec.mime });
      if (file.size !== spec.bytes) throw Error("资料文档与预览不一致");
      return progress?.(1), file;
    }
    if (!Number.isSafeInteger(spec.bytes) || spec.bytes <= 0 || spec.bytes > (spec.mime?.startsWith("image/") ? limits.image : limits.video)) throw Error("临时文件大小异常");
    let parts = [];
    for (let offset = 0; offset < spec.bytes; offset += limits.part) {
      check(signal);
      let data = await rpc("part", { job: spec.job, ref: spec.fileRef, offset });
      check(signal);
      let raw = atob(data);
      if (raw.length !== Math.min(limits.part, spec.bytes - offset)) throw Error("传输中断，请重新读取");
      let bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      parts.push(bytes), progress?.((offset + bytes.length) / spec.bytes);
    }
    return new File(parts, spec.name, { type: spec.mime });
  }
  async function download(spec, signal) {
    let file = await readFile(spec, signal), url = URL.createObjectURL(file), a = document.createElement("a");
    a.href = url, a.download = spec.name, a.click(), setTimeout(() => URL.revokeObjectURL(url), 3e4);
  }

  // src/shared/links.js
  var urlPattern = /(?:https?:\/\/|(?<![\w.@/:-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/)[^\s\u3000<>\u200B\u2028\u2029"'`，。、！？；：‘’“”（）【】《》\u4e00-\u9fff]+/gi, fileListPattern = /^【引用附件清单】(?:\n│[ \t]+资料[ \t]+\d+[^\n]*)+/gm, blockPattern = /^【引用资料开始 · (\d+)】\n来源[ \t]+(https?:\/\/[^\s]+|手动选取的本地图片)[^\n]*\n[\s\S]*?^【引用资料结束 · \1】(?=\n|$)/gm;
  function matchLink(value, rules = sources, prefs2) {
    if (typeof value != "string" || value.length > 4096 || /[\0-\x1f\\]/.test(value)) return null;
    let normalized = /^https?:\/\//i.test(value) ? value : "https://" + value, url;
    try {
      url = new URL(normalized);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    for (let rule of rules) {
      if (!active(prefs2, rule.id) || !rule.match(url.href)) continue;
      let item = rule.normalize(url.href);
      if (item && typeof item.id == "string" && item.id && item.url)
        return {
          key: rule.id + ":" + item.id,
          source: rule.id,
          id: item.id,
          url: item.url,
          original: url.href,
          ...item.openUrl && item.openUrl !== item.url ? { openUrl: item.openUrl } : {}
        };
    }
    return null;
  }
  function scanLinks(text, anchors = [], prefs2, rules = sources) {
    let included = /* @__PURE__ */ new Set(), ranges = [];
    for (let m of text.matchAll(blockPattern)) {
      ranges.push([m.index, m.index + m[0].length]);
      let ref = matchLink(m[2], rules, prefs2);
      if (ref && included.add(ref.key), ref) for (let alias of m[0].matchAll(/^(?:原文|同一来源)[ \t]+(https?:\/\/[^\s]+)$/gm)) {
        let other = matchLink(alias[1], rules, prefs2);
        other?.source === ref.source && included.add(other.key);
      }
    }
    for (let m of text.matchAll(fileListPattern)) ranges.push([m.index, m.index + m[0].length]);
    let entries = anchors.map((a) => ({ index: a.index, url: a.url, end: a.end ?? a.index })), separated = text.replace(/[,;|](?=https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)/gi, " ");
    for (let m of separated.matchAll(urlPattern)) {
      if (anchors.some((x) => m.index >= x.index && m.index < x.end)) continue;
      let value = m[0];
      if (/^(?:https?:\/\/)?github\.com\/[\w.-]+\/[\w.-]+\/blob\/[^?#]*$/i.test(value)) {
        let tail = separated.slice(m.index + value.length, m.index + 4096);
        /^[\u4e00-\u9fff]/.test(tail) && (value += tail.match(/^[\w\u4e00-\u9fff./%~+#-]*/)[0]);
      }
      entries.push({ index: m.index, url: value.replace(/[.,!?:;\]}）)]+$/u, ""), end: m.index + value.length });
    }
    let result = [], byKey = /* @__PURE__ */ new Map();
    for (let { index, url } of entries.sort((a, b) => a.index - b.index)) {
      if (ranges.some(([start, end]) => index >= start && index < end)) continue;
      let ref = matchLink(url, rules, prefs2);
      ref && !included.has(ref.key) ? (result.push(ref), byKey.set(ref.key, ref), included.add(ref.key)) : ref?.openUrl && byKey.has(ref.key) && (byKey.get(ref.key).openUrl ??= ref.openUrl);
    }
    return result;
  }
  function sharedLink(text, rule) {
    let hits = scanLinks(text, [], void 0, [rule]);
    return hits.length === 1 ? hits[0] : null;
  }

  // src/shared/video-note.js
  function durationLabel(value) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 86400) return "";
    let pad = (n) => String(n).padStart(2, "0"), h = Math.floor(value / 3600), m = Math.floor(value / 60) % 60;
    return (h ? h + ":" + pad(m) : m) + ":" + pad(value % 60);
  }

  // src/shared/plan.js
  var forms = {
    zip: "ZIP 压缩包",
    markdown: "Markdown 资料",
    original: "原图",
    mp4: "MP4 视频",
    frames: "按时间顺序取帧，无声音，非完整视频",
    cover: "仅封面，非完整视频"
  };
  var extensions2 = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4"
  };
  function filename(item, index, v, ordinal, presentation = "inline") {
    if (presentation === "markdown" || presentation === "zip") {
      let pad = (value) => String(value).padStart(2, "0"), kind = { original: "image", mp4: "video", frames: "frames", cover: "cover" }[v.format];
      return "post-" + pad(ordinal) + "-" + kind + "-" + pad(index + 1) + "." + extensions2[v.mime];
    }
    let stem = item.id.replace(/[^a-z0-9_-]/ig, "").slice(0, 40) || "source";
    return ["lc", ordinal, stem, index + 1, v.format].join("-") + "." + extensions2[v.mime];
  }

  // src/options/index.js
  var body = document.querySelector("#body"), saved = document.querySelector("#saved"), savedWrap = saved.closest(".savedWrap"), getTab = document.querySelector("#nav-get"), attachTab = document.querySelector("#nav-attach"), shelfTab = document.querySelector("#nav-shelf");
  shelfTab.prepend(icon("document", 15));
  getTab.prepend(icon("link", 15));
  attachTab.prepend(icon("attach", 15));
  document.querySelector("#privacy").append(icon("shield", 15));
  document.querySelector("#version").textContent = "完整版 · v" + chrome.runtime.getManifest().version;
  document.querySelector("#edition-summary").textContent = "从链接和右键暂存中选取资料。X 支持视频，其他来源只附封面和提示。";
  document.querySelector("#edition-privacy").textContent = "完整版会请求图片和可用的 MP4，在本机生成取帧拼图。主帖超时才尝试 X 的公开摘要。";
  var prefs, saveTimer, sessions = /* @__PURE__ */ new Map(), inputValues = /* @__PURE__ */ new Map(), expanded = /* @__PURE__ */ new Set(), currentCheck;
  function checkRequest() {
    let params = new URLSearchParams(location.hash.split("?")[1] || ""), target = targets.find((t) => t.id === params.get("site"));
    if (target && /^\d{1,10}$/.test(params.get("tab") || "")) return { id: target.id, tabId: Number(params.get("tab")) };
  }
  function optionalCard(card, rule, granted) {
    if (card.dataset.rule = rule.id, !rule.hosts && !rule.optional) return card;
    let top = card.querySelector(".ruleHead"), rest = row("optionalBody", ...[...card.children].filter((n) => n !== top)), change = () => {
      let visible = expanded.has(rule.id);
      rest.hidden = !visible, more.setAttribute("aria-expanded", String(visible)), more.textContent = visible ? "收起" : granted ? "设置" : "授权与设置";
    }, more = btn("", () => {
      expanded.has(rule.id) ? expanded.delete(rule.id) : expanded.add(rule.id), change();
    }, "link ruleMore");
    return more.setAttribute("aria-label", rule.name + " 授权与设置"), top.querySelector(".ruleRight").append(more), card.append(rest), change(), card;
  }
  var drawing = 0, sub = (t) => el("p", "sub", t), warning = (t) => {
    let node = el("p", "warn");
    return node.append(icon("warn", 14), el("span", "", t)), node;
  }, info = (t) => el("span", "mini", t), modes = [["inherit", "跟随全局"], ["ask", "仅提示是否附加"], ["confirm", "先读取，确认后附加"], ["auto", "发送时自动附加"]], timings = [["send", "按发送键时"], ["paste", "粘贴链接后 · 倒计时 3 秒"]], presentations = [["markdown", "Markdown 附件"], ["inline", "直接追加正文"]], tierDefs = [
    ["ask", "01 手动", "ask", "仅提示是否附加", "点击后读取并加入草稿", "只在输入框旁提示。忽略提示就能照常发送。"],
    ["confirm", "02 核对", "eye", "先读取，确认后附加", "自动读取，保留预览", "可选图或切换视频形式，再决定加入草稿或发送。"],
    ["auto", "03 自动", "bolt", "发送时自动附加", "无需再次确认", "默认按发送键时读取并附加。资料不全时暂停。"]
  ];
  async function save() {
    prefs = preferences(prefs), await chrome.storage.local.set({ settings: prefs }), saved.textContent = "已保存在本机", savedWrap?.classList.add("is-saved"), clearTimeout(saveTimer), saveTimer = setTimeout(() => {
      saved.textContent = "偏好仅保存在本机", savedWrap?.classList.remove("is-saved");
    }, 2400), render();
  }
  function clearTest(state) {
    clearTimeout(state.expiry), state.job && rpc("cancel", { job: state.job }).catch(() => {
    }), state.job = null, state.reading = !1, state.button.textContent = state.label, state.result.replaceChildren();
  }
  function clearTests() {
    for (let state of sessions.values()) clearTest(state);
    sessions.clear();
  }
  function ruleLogo(r) {
    let box = el("span", "logo " + r.id);
    return ruleIcons[r.id] ? box.append(icon(ruleIcons[r.id], 19)) : box.textContent = r.name[0], box;
  }
  function header2(r, extra, granted) {
    let enabled = prefs.enabled[r.id], toggle = btn("", async () => {
      if (prefs.enabled[r.id] = !enabled, await save(), enabled && sources.includes(r)) {
        let needed = sources.filter((s) => prefs.enabled[s.id]).flatMap((s) => s.origins), origins = r.origins.filter((o) => !needed.includes(o));
        origins.length && await chrome.permissions.remove({ origins }), render();
      }
    }, "switch");
    toggle.setAttribute("role", "switch"), toggle.setAttribute("aria-label", r.name + " 规则"), toggle.setAttribute("aria-checked", String(enabled));
    let text = row("info", el("h3", "", r.name), el("p", "scope", r.scope)), status = enabled && !granted ? null : el("span", "chip" + (enabled ? "" : " off"), enabled ? "已启用" : "已停用");
    return row("ruleHead", row("ruleIdentity", ruleLogo(r), text), row("ruleRight", extra, status, toggle));
  }
  function details(r) {
    let box = el("details", "ruleDetails");
    box.append(el("summary", "", r.id === "x" ? "查看站点权限与用途" : "查看" + r.name + "站点权限与用途"));
    let meta = row(
      "ruleMeta",
      el("span", "metaItem", "版本 v" + r.version),
      el("span", "metaItem", "优先级 " + r.priority),
      el("span", "metaItem", "匹配范围 " + r.scope)
    ), table = el("table"), purpose = sources.includes(r) ? "读取匹配的来源资料" : "匹配当前页面的提问框和附件控件";
    for (let origin2 of r.origins) {
      let tr = el("tr"), host = new URL(origin2).hostname;
      tr.append(el("td", "", host), el("td", "", r.purposes?.[host] || purpose)), table.append(tr);
    }
    return box.append(meta, table), box;
  }
  async function sourceCard(r) {
    let granted = await chrome.permissions.contains({ origins: r.origins }), enabled = prefs.enabled[r.id], grant = btn(granted ? "移除授权" : "授权读取", async () => {
      granted ? await chrome.permissions.remove({ origins: r.origins }) : await chrome.permissions.request({ origins: r.origins }), render();
    }, granted ? "subtleBtn" : "primary");
    grant.disabled = !enabled && !granted;
    let authPill = el("span", "authPill" + (granted ? " ok" : ""), granted ? "已授权" : "待授权"), note = granted ? r.description || "已允许读取此来源" : "授权后可通过当前浏览器读取此来源", card = row("ruleCard" + (enabled ? "" : " is-off"), header2(r, authPill, granted));
    card.append(row("permStrip", el("span", "sub", note), grant));
    let field = el("input"), result = el("div", "result"), state = { id: r.id, result, job: null, reading: !1, label: granted ? "读取并预览" : "授权并读取" };
    field.type = "text", field.placeholder = r.placeholder || "粘贴链接", field.setAttribute("aria-label", r.inputLabel || "测试 " + r.name + " 链接"), field.value = inputValues.get(r.id) || "";
    let changed = () => {
      clearTest(state), inputValues.set(r.id, field.value);
    };
    field.addEventListener("input", changed);
    let startTest = async () => {
      if (state.reading) {
        clearTest(state), result.replaceChildren(sub("已取消读取。"));
        return;
      }
      let ref = sharedLink(field.value.trim(), r);
      if (!ref) {
        result.replaceChildren(warning("请粘贴一条完整的来源链接或分享文案" + (r.sampleUrl ? "，例如 " + r.sampleUrl : "")));
        return;
      }
      if (!granted) {
        if (!await chrome.permissions.request({ origins: r.origins })) {
          result.replaceChildren(warning("未授权，未访问来源。"));
          return;
        }
        if (sessions.get(r.id) !== state || sharedLink(field.value.trim(), r)?.url !== ref.url) return;
        await render();
        let current = sessions.get(r.id);
        return current ? readTest(ref, current) : void 0;
      }
      await readTest(ref, state);
    }, check2 = state.button = btn(state.label, startTest, "primary");
    check2.disabled = !enabled, field.disabled = !enabled, field.addEventListener("keydown", (e) => {
      e.isTrusted && e.key === "Enter" && !e.isComposing && !check2.disabled && startTest();
    });
    let fill = r.sampleUrl && enabled && btn("填入示例", () => {
      field.value = r.sampleUrl, changed(), field.focus();
    }, "link");
    if (result.setAttribute("role", "status"), r.id === "reddit") {
      let opt = el("input");
      opt.type = "checkbox", opt.checked = prefs.redditComments, opt.addEventListener("change", () => {
        prefs.redditComments = opt.checked, save();
      });
      let group = el("label", "commentOpt");
      group.append(opt, el("span", "", "附上页面当前排序中前 3 条可见评论（含作者）")), card.append(group);
    }
    return card.append(
      row("test", row("testHead", el("h4", "", r.id === "x" ? "测试获取规则" : "测试" + r.name), fill), row("line", field, check2), result),
      row("ruleFoot", details(r))
    ), { card: optionalCard(card, r, granted), state };
  }
  async function readTest(ref, state) {
    clearTest(state);
    let { button, result } = state, id = state.job = uuid();
    state.reading = !0, button.textContent = "取消读取", result.replaceChildren(sub("正在读取…"));
    try {
      let { item, permission } = await rpc("read", { job: id, source: ref.source, url: ref.url, openUrl: ref.openUrl });
      if (state.job !== id) return;
      if (permission) throw Error("请先授权再读取");
      result.replaceChildren(
        row("resultHead", el("h3", "", item.author || "读取完成"), external(item.canonical || item.url, "原文")),
        sub([item.publishedAt, item.assets.length + " 项媒体", item.quotes.length + " 条引用"].filter(Boolean).join(" · ")),
        el("p", "resultText", [item.title, item.text].filter(Boolean).join(`
`) || "（无正文）")
      );
      for (let quote of item.quotes) {
        let node = row("quoteBox", row("quoteHead", el("strong", "", quote.author || "引用帖"), quote.url && external(quote.url, "查看引用帖")), el("p", "", quote.text));
        result.append(node);
      }
      if (item.assets.length) {
        let mediaGrid = row("mediaGrid");
        for (let [i, asset] of item.assets.entries()) {
          let group = row("file");
          if (asset.thumbnail?.startsWith("data:image/jpeg;base64,")) {
            let img = el("img");
            img.src = asset.thumbnail, img.alt = asset.alt || "预览", group.append(img);
          }
          let meta = row("info", el("h4", "", "媒体 " + (i + 1)));
          if (asset.posterOnly && asset.kind === "video") {
            let time = durationLabel(asset.duration), label = asset.variants.length ? "可附静态封面" : asset.posterUnavailable ? "封面读取失败，仅附提示" : "没有可用封面，仅附提示";
            meta.append(sub("含视频" + (time ? " · " + time : "") + " · " + label + "。此来源不附加视频。"));
          }
          if (asset.alt) {
            let alt = el("details", "probeDetails");
            alt.append(el("summary", "", "图片说明"), el("p", "resultText", asset.alt)), meta.append(alt);
          }
          for (let v of asset.variants) {
            let file = { ...v, job: id, name: filename(item, i, v, 1) }, saveButton = btn("下载", () => download(file).catch((e) => result.append(warning(failure(e)))), "link");
            saveButton.prepend(icon("download", 13)), meta.append(row("variantRow", info(forms[v.format] + " · " + size(v.bytes)), saveButton));
          }
          asset.problem && meta.append(warning(asset.problem)), group.append(meta), mediaGrid.append(group);
        }
        result.append(mediaGrid);
      }
      for (let t of item.warnings) result.append(warning(t));
      !item.warnings.length && !item.assets.some((a) => a.problem) && result.append(el(
        "p",
        "note",
        item.assets.some((a) => a.kind === "video" && a.posterOnly) ? "附加时会提示 AI 仅根据已提供的文字和图片回答。" : "已完成读取，未检测到缺失项。"
      )), result.append(row("resultFoot", btn("清除测试资料", () => clearTest(state), "link"))), state.expiry = setTimeout(() => {
        state.job === id && (clearTest(state), result.append(sub("临时资料已清理，请重新读取。")));
      }, limits.ttl - 1e4);
    } catch (e) {
      state.job === id && result.replaceChildren(warning(failure(e)), row("resultFoot", external(ref.url, "打开来源")));
    } finally {
      state.job === id && (state.reading = !1, button.textContent = state.label);
    }
  }
  function presentationSettings() {
    let group = row("formatChoice");
    group.setAttribute("role", "radiogroup"), group.setAttribute("aria-label", "资料附加形式");
    for (let [value, name] of presentations) {
      let option = el("label", "formatOption"), radio = el("input");
      radio.type = "radio", radio.name = "presentation", radio.value = value, radio.checked = prefs.presentation === value, radio.addEventListener("change", () => {
        prefs.presentation = value, save();
      }), option.append(radio, icon(value === "markdown" ? "document" : "text", 15), el("span", "", name)), group.append(option);
    }
    let explanation = prefs.presentation === "markdown" ? "多条链接合并为一个 context.md，保留你的原提问。" : "在原提问后追加引用正文和附件清单。", toggle = el("label", "fallbackOption"), fallback = el("input");
    fallback.type = "checkbox", fallback.checked = prefs.fallbackInline, fallback.setAttribute("aria-label", "页面不支持文件时，直接追加正文"), fallback.addEventListener("change", () => {
      prefs.fallbackInline = fallback.checked, save();
    });
    let note = prefs.fallbackInline ? "保留页面能接收的媒体，缺失项写入正文。上传失败仍会暂停。" : "缺少文件入口时暂停，等你选择附加形式。";
    return toggle.append(fallback, row("fallbackText", el("span", "", "页面不支持文件时，直接追加正文"), info(note))), row("formatSettings", row("formatTop", row("formatCopy", el("h3", "", "资料附加形式"), sub(explanation + "图片和视频单独附加。")), group), toggle);
  }
  function sendSettings() {
    let list = row("tierList");
    for (let [value, tag, glyph, title, flow, explain] of tierDefs) {
      let field = el("input");
      field.type = "radio", field.name = "mode", field.value = value, field.checked = prefs.global === value, field.addEventListener("change", () => {
        prefs.global = value, save();
      });
      let badge = el("span", "tierTag");
      badge.append(icon(glyph, 13), el("span", "", tag));
      let head = row("tierHead", row("tierTitle", badge, el("span", "tierName", title)), el("span", "tierFlow", flow)), choice = el("label", "tier");
      choice.dataset.tier = value, choice.append(field, row("tierBody", head, el("p", "tierDesc", explain))), list.append(choice);
    }
    let wrap = row("sheetPanel", row("panelHead", el("h3", "", "全局附加方式"), el("span", "mini", "可为每个平台单独设置")), list), timing = select("自动模式触发时机", timings, prefs.trigger, (v) => {
      prefs.trigger = v, save();
    });
    return (prefs.global === "auto" || targets.some((t) => prefs.overrides[t.id].mode === "auto")) && wrap.append(row("timingRow", el("span", "fieldTitle", "自动模式触发时机"), timing)), targets.some((t) => {
      let e = effective(prefs, t.id);
      return prefs.enabled[t.id] && e.mode === "auto" && e.trigger === "paste";
    }) && wrap.append(row("panelWarn", warning("已开启粘贴后自动发送。主动粘贴支持的链接后，草稿稳定且资料齐全时开始 3 秒倒计时。继续编辑即可取消。"))), wrap.append(presentationSettings()), wrap;
  }
  async function platformCard(t) {
    let tabId = currentCheck?.id === t.id ? currentCheck.tabId : void 0, single = Number.isInteger(tabId), enabled = prefs.enabled[t.id], granted = !t.optional || await chrome.permissions.contains({ origins: t.origins }), pref = prefs.overrides[t.id], mode = effective(prefs, t.id), statePill = el("span", "state", granted ? "当前 · " + mode.label : "待授权");
    granted && (statePill.dataset.tier = mode.mode);
    let card = row("ruleCard" + (enabled ? "" : " is-off"), header2(t, statePill, granted));
    if (t.optional) {
      let description = el("span", "sub", granted ? "已授权。首次启用后，请刷新已打开的对话页面。" : single ? "授权后刷新此平台的提问页即可使用。" : "授权后刷新此平台即可使用。也可先在提问页点击扩展图标，进行一次只读检测。"), grant = btn(granted ? "移除授权" : "授权此平台", async () => {
        try {
          let op = granted ? "remove" : "request";
          if (!await chrome.permissions[op]({ origins: t.origins })) {
            description.textContent = "权限未更改。";
            return;
          }
          await rpc("refreshTargets"), render();
        } catch (e) {
          description.textContent = failure(e);
        }
      }, granted ? "subtleBtn" : "primary");
      grant.disabled = !enabled && !granted, card.append(row("permStrip", description, grant));
    }
    let config = row("configGroup"), custom = el("label", "actionLabel");
    custom.append(el("span", "fieldTitle", "发送方式"), select(t.name + " 发送方式", modes, pref.mode, (v) => {
      pref.mode = v, save();
    })), config.append(custom);
    let format = el("label", "actionLabel"), formats = [["inherit", "跟随全局"], ...presentations];
    if (["chatgpt", "gemini"].includes(t.id) && formats.push(["zip", "ZIP 压缩包"]), format.append(el("span", "fieldTitle", "资料形式"), select(t.name + " 资料形式", formats, pref.presentation, (v) => {
      pref.presentation = v, save();
    })), config.append(format), mode.mode === "auto") {
      let when = el("label", "actionLabel");
      when.append(el("span", "fieldTitle", "触发时机"), select(t.name + " 触发时机", [["inherit", "跟随全局"], ...timings], pref.trigger, (v) => {
        pref.trigger = v, save();
      })), config.append(when);
    }
    let open = external(t.home || t.origins[0].slice(0, -1), "打开 " + t.name), out = el("div", "result");
    out.setAttribute("role", "status");
    let check2 = btn(single ? "仅检测此页" : "测试附加规则", async () => {
      check2.disabled = !0, out.replaceChildren(sub("正在检查已打开的页面…"));
      try {
        let data = await rpc("probe", { id: t.id, tabId });
        if (!data.found) {
          out.replaceChildren(warning("没有找到可见的提问框。识别到 " + data.roots + " 个输入区域，请打开对话后重试。")), data.structure?.length && out.append(el("p", "probeRaw", data.structure.join(`
`)));
          return;
        }
        let rows = [
          data.editor + " · " + data.scope + " · 已找到提问框",
          "检测到 " + data.inputs + " 个文件入口。样例方案为" + [...data.presentation === "inline" ? ["直接追加正文"] : [], ...data.formats].join("、") + "。",
          ...data.caps?.zip ? [data.caps.types.includes("application/zip") ? "文件入口允许选择 ZIP。能否解压取决于当前对话。" : "当前文件入口未开放 ZIP。"] : [],
          ...data.notice ? [data.notice] : [],
          data.button ? "已定位发送控件（" + data.button + "）" : "当前没有可用的发送按钮。空草稿时部分平台会隐藏它。"
        ];
        out.replaceChildren(el("p", "resultText", rows.join(`
`)));
        for (let item of data.issues) out.append(warning(item));
        let d = el("details", "probeDetails");
        d.append(el("summary", "", "查看控件检查结果"), el("p", "probeRaw", [...data.fields, ...data.buttons].join(`
`) || "暂无可见控件")), out.append(d);
      } catch (e) {
        out.replaceChildren(warning(failure(e)));
      } finally {
        check2.disabled = !1;
      }
    }, "subtleBtn");
    return check2.prepend(icon("test", 14)), check2.disabled = !single && (!enabled || !granted), formats.length > 3 && card.append(row("formatGuide", icon("document", 14), info(t.id === "gemini" ? "可选 ZIP · 最多 10 项（含文档）、100 MB，包内只放文档和图片。" : "可选 ZIP · 资料和图片合为一个文件。当前对话需要具备解压与分析文件的能力。"))), single && card.append(row("formatGuide", icon("shield", 14), info("只读检测刚才的标签页，不查看提问内容，不会新增长期授权。"))), card.append(
      row("ruleBody", config, row("actions", open, check2)),
      out,
      row("ruleFoot", details(t), info("内置样例 · 不改草稿、不上传、不发送"))
    ), optionalCard(card, t, granted);
  }
  async function shelfPage() {
    let rows = await rpc("shelf"), list = row("shelfRows"), msg = el("p", "sub");
    msg.setAttribute("role", "status");
    let choose = el("input");
    choose.type = "file", choose.hidden = !0, choose.accept = "image/png,image/jpeg,image/webp,image/gif,image/avif", choose.setAttribute("aria-label", "选择本地图片");
    let insert = btn("添加图片", () => choose.click(), "subtleBtn");
    insert.disabled = rows.length >= 8, choose.addEventListener("change", async () => {
      let file = choose.files[0];
      if (file) {
        try {
          if (file.size > 12 * 1024 * 1024) throw Error("图片不能超过 12 MiB");
          let reader = new FileReader(), image = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(reader.result), reader.onerror = () => reject(Error("无法读取图片")), reader.readAsDataURL(file);
          });
          await rpc("saveImage", { name: file.name, image }), await render();
        } catch (e) {
          msg.textContent = failure(e);
        }
        choose.value = "";
      }
    });
    let clear = btn("清空暂存", async () => {
      if (clear.textContent !== "确认清空") {
        clear.textContent = "确认清空", setTimeout(() => {
          clear.textContent = "清空暂存";
        }, 3500);
        return;
      }
      await rpc("removeShelf", { savedId: "all" });
    }, "link");
    clear.disabled = !rows.length;
    for (let r of rows) {
      let item = row("savedItem"), mark = el("span", "savedMark");
      if (r.thumb?.startsWith("data:image/jpeg;base64,")) {
        let img = el("img");
        img.src = r.thumb, img.alt = "", mark.append(img);
      } else mark.append(icon(r.kind === "网页正文" ? "document" : "text", 19));
      let by = [r.kind, r.url ? new URL(r.url).hostname : "本机图片", r.bytes ? size(r.bytes) : "", Math.max(1, Math.ceil((r.expires - Date.now()) / 6e4)) + " 分钟后清理"].filter(Boolean), details2 = row("savedCopy", el("h3", "", r.title || r.kind), info(by.join(" · ")), r.excerpt && sub(r.excerpt)), remove = btn("移除", () => rpc("removeShelf", { savedId: r.id }), "link");
      item.append(mark, details2, remove), list.append(item);
    }
    return rows.length || list.append(row("shelfEmpty", icon("document", 25), el("h3", "", "还没有暂存资料"), sub("在网页空白处、选中文字或图片上右键，选择 LinkContext 的暂存操作。"))), [
      row("sectionHead", el("h2", "", "本机暂存 · " + rows.length + " / 8"), info("每项保留 15 分钟")),
      row(
        "ruleCard",
        row("shelfToolbar", sub("在任一已启用的 AI 提问框旁点「暂存」，按顺序勾选要附加的资料。"), insert, choose),
        list,
        row("ruleFoot", info("仅本次浏览器会话 · 不会自动加入对话"), clear)
      ),
      msg
    ];
  }
  async function render() {
    clearTests();
    let seq = ++drawing, isAttach = location.hash.split("?")[0] === "#attach", request = isAttach ? checkRequest() : null, focus = request && (request.id !== currentCheck?.id || request.tabId !== currentCheck?.tabId);
    currentCheck = request, focus && expanded.add(request.id);
    let isShelf = location.hash === "#shelf";
    for (let [tab, on] of [[getTab, !isAttach && !isShelf], [shelfTab, isShelf], [attachTab, isAttach]])
      on ? tab.setAttribute("aria-current", "page") : tab.removeAttribute("aria-current");
    if (isShelf) {
      let view = await shelfPage().catch((e) => [warning(failure(e))]);
      seq === drawing && body.replaceChildren(...view);
    } else if (isAttach) {
      let cards = await Promise.all(targets.map(platformCard));
      if (seq !== drawing) return;
      body.replaceChildren(
        sendSettings(),
        row("sectionHead", el("h2", "", "平台规则"), info(targets.length + " 个对话平台")),
        ...cards
      ), focus && cards.find((card) => card.dataset.rule === request.id)?.scrollIntoView({ block: "center" });
    } else {
      let cards = await Promise.all(sources.map(sourceCard));
      if (seq !== drawing) return;
      for (let { state } of cards) sessions.set(state.id, state);
      body.replaceChildren(
        row("sectionHead", el("h2", "", "来源规则"), info(sources.length + " 个来源 · 单独授权")),
        ...cards.map(({ card }) => card)
      );
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id === chrome.runtime.id && !sender.tab && msg?.channel === "linkcontext-event" && msg.type === "shelf" && location.hash === "#shelf" && render(), !(sender.id !== chrome.runtime.id || sender.tab || msg?.channel !== "linkcontext-event" || msg.type !== "progress"))
      for (let state of sessions.values())
        state.reading && state.job === msg.job && state.result.replaceChildren(sub(msg.message));
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    area === "local" && changes.settings && JSON.stringify(preferences(changes.settings.newValue)) !== JSON.stringify(prefs) && (prefs = preferences(changes.settings.newValue), render());
  });
  window.addEventListener("hashchange", () => {
    window.scrollTo(0, 0), render();
  });
  window.addEventListener("pagehide", clearTests);
  getSettings().then((p) => {
    prefs = p, render();
  });
})();
