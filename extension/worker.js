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
    let [, handle2, id] = hit;
    return { id, url: "https://x.com/" + handle2 + "/status/" + id };
  }
  var imageOrigins = ["https://publish.x.com/*", "https://x.com/*", "https://pbs.twimg.com/*"], tgxOrigin = "https://tgx.one/*", tgxOrigins = [tgxOrigin, "https://media.tgx.one/*"], localOrigins = [...imageOrigins, "https://video.twimg.com/*"];
  function sourceOrigins(source, prefs) {
    return source.id !== "x" ? source.origins : prefs?.xResolver === "tgx" ? [...tgxOrigins, "https://pbs.twimg.com/*"] : localOrigins;
  }
  var xRule = {
    id: "x",
    name: "X / Twitter",
    version: "2.1.0",
    priority: 100,
    scope: "x.com、twitter.com · /用户名/status/数字 和 /i/web/status/数字",
    origins: [...localOrigins, ...tgxOrigins],
    sampleUrl: "https://x.com/jack/status/20",
    inputLabel: "测试帖子链接",
    placeholder: "粘贴 X 或 Twitter 帖子链接",
    description: "优先通过当前浏览器已登录的 X 账号读取原帖",
    purposes: {
      "tgx.one": "仅在选择外部服务后，用公开的 X 帖子网址查询图文",
      "x.com": "优先使用当前登录态，在非激活标签页核对主帖",
      "publish.x.com": "原帖加载超时后仅尝试公开摘要，需人工核对",
      "pbs.twimg.com": "获取原图和页面提供的静态封面",
      "video.twimg.com": "下载可访问的 MP4，在本机制作取帧拼图",
      "media.tgx.one": "只在外部模式下读取返回的完整视频"
    },
    match: (url) => !!normalizeX(url),
    normalize: normalizeX
  };

  // src/targets/chatgpt-meta.js
  var chatgptMeta = {
    id: "chatgpt",
    name: "ChatGPT",
    version: "2.1.0",
    priority: 100,
    scope: "chatgpt.com · 当前对话输入框",
    origins: ["https://chatgpt.com/*"],
    match: (page) => page.origin === "https://chatgpt.com"
  };

  // src/targets/gemini-meta.js
  var geminiMeta = {
    id: "gemini",
    name: "Gemini",
    version: "2.1.0",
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
        let path = route[3] || "", url = "https://github.com/" + repo, key2 = repo.toLowerCase();
        if (!path) return match(key2, url, { kind: "readme", repo });
        let thread = path.match(/^(issues|pull)\/([1-9]\d{0,14})(?:\/(?:files|commits|checks))?$/);
        if (thread) {
          let kind = thread[1], num = thread[2];
          return match(key2 + "/" + kind + "/" + num, url + "/" + kind + "/" + num, { kind, repo, num });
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
        return match(key2 + suffix, url + suffix, { kind: "blob", repo, branch: parts[1], path: parts.slice(2).join("/"), range });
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
        let m = p.match(/^\/(?:explore|search_result|discovery\/item|user\/profile\/[a-z0-9]{16,40})\/([a-z0-9]{16,40})$/i);
        if (!m) return;
        let url = base("www.xiaohongshu.com", "/explore/" + m[1]), open2 = new URL(url);
        for (let key2 of ["xsec_token", "xsec_source"]) {
          let v = u.searchParams.get(key2)?.replaceAll(" ", "+");
          v && /^[a-zA-Z0-9_+=/.-]{1,1024}$/.test(v) && open2.searchParams.set(key2, v);
        }
        return match(m[1], url, { openUrl: open2.href });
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
        let m = p.match(/^\/(?:share\/)?(note|video)\/(\d{5,32})$/), modal = /^(?:|\/discover|\/recommend|\/jingxuan|\/user\/[\w-]+|\/search\/[^/]{1,2048})$/.test(p) && u.searchParams.getAll("modal_id").length === 1 ? u.searchParams.get("modal_id") : null, id = m?.[2] || modal;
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
        let part2 = u.searchParams.get("p"), suffix = m[2] && /^[1-9]\d{0,3}$/.test(part2 || "") && part2 !== "1" ? "?p=" + part2 : "";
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
      version: "2.1.0",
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
  }), siteFor = (id) => siteRules.find((s) => s.id === id), imageHosts = [...new Set(sites.flatMap((s) => s.images))];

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
    version: "2.1.0",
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
  var sources = ordered([xRule, ...siteRules]), targets = ordered([chatgptMeta, geminiMeta, ...moreTargets]), active = (prefs, id) => prefs?.enabled?.[id] !== !1;
  function preferences(raw) {
    let mode = (v) => ["confirm", "auto"].includes(v) ? v : "ask", timing = (v) => v === "paste" ? "paste" : "send";
    return {
      global: mode(raw?.global),
      trigger: timing(raw?.trigger),
      presentation: raw?.presentation === "inline" ? "inline" : "markdown",
      xResolver: raw?.xResolver === "tgx" ? "tgx" : "local",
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
  function effective(prefs, id) {
    let local = prefs.overrides[id], mode = ["ask", "confirm", "auto"].includes(local?.mode) ? local.mode : prefs.global, trigger = local?.trigger === "send" || local?.trigger === "paste" ? local.trigger : prefs.trigger, presentation = ["inline", "markdown", "zip"].includes(local?.presentation) ? local.presentation : prefs.presentation;
    return {
      mode,
      trigger,
      presentation,
      fallbackInline: prefs.fallbackInline,
      label: mode === "ask" ? "仅提示" : mode === "confirm" ? "先读后确认" : trigger === "paste" ? "粘贴后自动发送" : "发送时自动附加"
    };
  }
  async function getSettings() {
    return preferences((await chrome.storage.local.get("settings")).settings);
  }

  // src/shared/util.js
  function stop(reason = "操作已取消") {
    return new DOMException(reason, "AbortError");
  }
  function check(signal) {
    if (signal?.aborted) throw signal.reason ?? stop();
  }
  function delay(ms, signal) {
    return check(signal), new Promise((resolve, reject) => {
      let timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort), resolve();
      }, ms);
      function abort() {
        clearTimeout(timer), reject(signal.reason ?? stop());
      }
      signal?.addEventListener("abort", abort, { once: !0 });
    });
  }
  function failure(e) {
    return e?.name === "TimeoutError" ? "读取超时，请稍后重试" : e?.message?.includes("Extension context invalidated") ? "扩展已重新加载，请刷新当前页面" : /message (?:port|channel)|Receiving end|Could not establish|connection/i.test(e?.message) ? "扩展后台已中断，请重试。不会自动重新上传。" : String(e?.message || "操作失败，请重试").slice(0, 230);
  }
  var uuid = () => crypto.randomUUID(), isId = (x) => typeof x == "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x), MB = 1024 * 1024, limits = { image: 20 * MB, video: 96 * MB, document: 8 * MB, total: 128 * MB, part: 384 * 1024, ttl: 900 * 1e3, maxLinks: 8 };

  // src/background/network.js
  function validateMedia(value, kind) {
    if (kind !== "image" && kind !== "video") return null;
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (typeof value != "string" || url.protocol !== "https:" || url.username || url.password || url.port || value.length > 2048 || /%2f|%5c|%00/i.test(url.pathname)) return null;
    if (kind === "image" && (url.pathname = url.pathname.replace(/:(?:orig|large|medium|small|thumb)$/, "")), kind === "video") {
      if (url.hostname !== "video.twimg.com" || !/^\/(ext_tw_video|amplify_video|tweet_video)\/[a-zA-Z0-9_./-]+\.mp4$/i.test(url.pathname)) return null;
    } else if (url.hostname !== "pbs.twimg.com" || !/^\/(media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\/[a-zA-Z0-9_./-]+$/.test(url.pathname)) return null;
    return url.hash = "", url.href;
  }
  function photoCandidates(value) {
    let valid = validateMedia(value, "image");
    if (!valid) return [];
    let u = new URL(valid), ext = u.pathname.match(/\.([a-zA-Z]+)$/)?.[1];
    return ext && (u.pathname = u.pathname.slice(0, -ext.length - 1), u.searchParams.set("format", ext.toLowerCase())), u.searchParams.set("name", "orig"), [.../* @__PURE__ */ new Set([u.href, valid])];
  }
  function validHeader(b, mime) {
    let has = (s, i = 0) => [...s].every((c, n) => b[n + i] === c.charCodeAt(0));
    return mime === "image/jpeg" ? b[0] === 255 && b[1] === 216 && b[2] === 255 : mime === "image/png" ? b[0] === 137 && has(`PNG\r

`, 1) : mime === "image/gif" ? has("GIF89a") || has("GIF87a") : mime === "image/webp" ? has("RIFF") && has("WEBP", 8) : mime === "image/avif" ? has("ftyp", 4) && has("avif", 8) : mime === "video/mp4" ? has("ftyp", 4) && !["avif", "heic", "mif1"].some((tag2) => has(tag2, 8)) : !1;
  }
  async function fetchLimited(url, types, max, signal, timeout) {
    check(signal);
    let combined = AbortSignal.any([signal, AbortSignal.timeout(timeout)]), response = await fetch(url, { signal: combined, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store" });
    if (response.status !== 200 || response.headers.has("content-range") || !response.body)
      throw await response.body?.cancel(), Error("来源请求失败或仅返回部分文件（" + response.status + "）");
    let mime = response.headers.get("content-type")?.split(";")[0].toLowerCase().trim();
    if (!types.includes(mime))
      throw await response.body.cancel(), Error("来源返回的文件类型不受支持");
    let reader = response.body.getReader(), parts = [], total = 0;
    function ensureSize(n) {
      if (n > max) throw Error("文件超过本地处理上限");
    }
    try {
      let length = Number(response.headers.get("content-length"));
      for (ensureSize(length); ; ) {
        check(combined);
        let { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength, ensureSize(total), parts.push(value);
      }
      if (!total) throw Error("来源返回空文件");
      if (length && !response.headers.has("content-encoding") && length !== total) throw Error("来源文件不完整，请重新读取");
      return new Blob(parts, { type: mime });
    } finally {
      await reader.cancel().catch(() => {
      });
    }
  }
  async function fetchPublic(id, signal) {
    if (typeof id != "string" || !/^\d{1,32}$/.test(id)) throw Error("帖子编号无效");
    let url = new URL("https://publish.x.com/oembed");
    url.search = new URLSearchParams({ url: "https://x.com/i/status/" + id, omit_script: "true", dnt: "true", hide_thread: "true" }).toString();
    let data = await fetchLimited(url.href, ["application/json"], 512 * 1024, signal, 11e3);
    return JSON.parse(await data.text());
  }
  function tgxVideo(value) {
    return typeof value != "string" || value.length > 4096 ? null : /^https:\/\/media\.tgx\.one\/\?code=[a-zA-Z0-9_.~%+/=-]{12,4000}$/.test(value) ? value : null;
  }
  async function fetchMedia(value, kind, signal, budget = limits.total, resolver = "local") {
    let url = resolver === "tgx" && kind === "video" ? tgxVideo(value) : validateMedia(value, kind);
    if (!url) throw Error("已阻止来源范围外的媒体地址");
    let blob = kind === "video" ? await fetchLimited(url, ["video/mp4"], Math.min(limits.video, budget), signal, 55e3) : await fetchLimited(url, ["image/jpeg", "image/webp", "image/gif", "image/png"], Math.min(limits.image, budget), signal, 2e4);
    if (!validHeader(new Uint8Array(await blob.slice(0, 16).arrayBuffer()), blob.type)) throw Error("媒体格式与文件内容不符");
    return blob;
  }

  // src/sources/x-dom.js
  function readArticle(id, showOriginal = !0) {
    let findId = (href) => {
      try {
        let u = new URL(href, location.href);
        return u.origin !== "https://x.com" ? null : u.pathname.match(/^\/(?:\w+|i\/web)\/status\/(\d+)(?:\/|$)/)?.[1];
      } catch {
        return null;
      }
    };
    if (findId(location.href) !== id) return { state: "away" };
    let articles = document.querySelectorAll('article[data-testid="tweet"],article[role="article"]'), primary = (el) => el.closest("article") && !el.closest('[data-testid="quoteTweet"],[data-testid="quotedTweet"],div[role="link"],[aria-hidden=true]'), visible = (el) => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden", main, time, handle2, state = articles.length ? "matching" : "loading";
    for (let article of articles) {
      if (!visible(article) || article.parentElement.closest("article")) continue;
      let ownTime = [...article.querySelectorAll("time[datetime]")].find((t) => primary(t) && t.closest("article") === article && findId(t.closest("a[href]")?.href) === id);
      if (ownTime && !article.closest('[data-testid="placementTracking"]')) {
        main = article, time = ownTime, handle2 = new URL(time.closest("a").href).pathname.split("/")[1];
        break;
      }
    }
    if (!main) {
      let login = document.querySelector('[data-testid="LoginForm_Login_Button"],form[action*="/login"] input:not([type=hidden]),[role="dialog"] input[autocomplete="username"],[role="dialog"] a[href*="/i/flow/login"]');
      if (visible(login)) return { state: "login" };
      let error = document.querySelector("main [data-testid=error-detail],main [data-testid=emptyState],main [data-testid=errorBoundary]");
      return visible(error) ? { state: "restricted" } : { state };
    }
    function str(el) {
      if (!el) return "";
      let clone = el.cloneNode(!0);
      for (let img of clone.querySelectorAll("img[alt]")) img.replaceWith(document.createTextNode(img.alt));
      for (let br of clone.querySelectorAll("br")) br.replaceWith(document.createTextNode(`
`));
      for (let ignore of clone.querySelectorAll("[aria-hidden=true],script,style,[data-testid=tweet-text-show-more-link]")) ignore.remove();
      for (let a of clone.querySelectorAll("a[href]")) {
        let label = a.textContent;
        /^https?:\/\//.test(a.title) && label.includes("…") && (a.textContent = a.title);
      }
      return clone.textContent.trim();
    }
    let own = (selector) => [...main.querySelectorAll(selector)].filter((n) => primary(n) && n.closest("article") === main), original = own("button,[role=button]").find((b) => visible(b) && /^(显示原文|查看原文|顯示原文|查看原始貼文|Show original|View original)$/i.test(b.innerText.trim()) && !b.closest("[data-testid=tweetText]"));
    if (original && showOriginal)
      return original.click(), { state: "original" };
    let textNode = own("[data-testid=tweetText]")[0], author = ((own('[data-testid="User-Name"]')[0]?.innerText || "").split(/\n|@/)[0].trim() + " @" + handle2).trim(), text = str(textNode), warnings = [];
    original && warnings.push("当前页面显示的是平台译文，无法确认原文"), (own('[data-testid=tweet-text-show-more-link],a[href$="/analytics/extended"]')[0] || textNode && textNode.scrollHeight > textNode.clientHeight + 5 && getComputedStyle(textNode).overflow === "hidden") && warnings.push("原帖正文可能被截断");
    let articleText = own('[data-testid="twitterArticleReadView"],[data-testid="twitterArticleRichTextView"],[data-testid="longformRichTextComponent"]')[0]?.innerText?.trim() || "";
    own('[data-testid="article-cover-image"],[data-testid="articlePreview"]')[0] && !articleText && warnings.push("仅检测到文章预览，长文可能不完整");
    let quotes = [], quoteRoots = /* @__PURE__ */ new Set();
    for (let el of main.querySelectorAll('[data-testid="quoteTweet"],[data-testid="quotedTweet"],div[role="link"],article')) {
      if (!el.querySelector('[data-testid="tweetText"],[data-testid="User-Name"]') || [...quoteRoots].some((q2) => q2.contains(el))) continue;
      quoteRoots.add(el);
      let q = { url: [...el.querySelectorAll("a[href]")].find((a) => findId(a.href) && findId(a.href) !== id)?.href?.split("?")[0] || "", author: el.querySelector('[data-testid="User-Name"]')?.innerText?.split(`
`).slice(0, 2).join(" ") || "", text: str(el.querySelector('[data-testid="tweetText"]')) };
      (q.text || q.author || q.url) && quotes.push(q), (!q.text || !q.url || el.querySelector("[data-testid=tweet-text-show-more-link]")) && warnings.push("引用帖正文或出处未完整显示");
    }
    let media = [], seen = /* @__PURE__ */ new Set(), add = (key2, asset) => {
      key2 && !seen.has(key2) && (seen.add(key2), media.push(asset));
    }, ownMedia = (n) => n.closest("article") === main && !n.closest('[data-testid="card.wrapper"],[data-testid="Tweet-User-Avatar"],[data-testid="tweetText"]') && ![...quoteRoots].some((q) => q.contains(n)), photoNumber = (el) => {
      let a = el.closest("a[href]");
      return a && findId(a.href) === id ? a.pathname.match(/\/photo\/(\d+)\/?$/)?.[1] : null;
    };
    function photoData(root) {
      let nodes = [root, ...root.querySelectorAll('img,picture source,[role=img],[style*="background"],[data-testid=tweetPhoto]')], url = "", alt = "", valid = (src) => /^https:\/\/pbs\.twimg\.com\/media\//i.test(src || "");
      for (let el of nodes) {
        if (!ownMedia(el)) continue;
        let label = el.alt || el.getAttribute("aria-label") || "";
        label && !/^(image|图像|图片|相片|照片|photo|媒体)$/i.test(label) && label.length > alt.length && (alt = label);
        let imgSrc = [el.currentSrc, el.src, el.getAttribute("data-src"), el.srcset?.split(" ")[0]].find(valid);
        if (imgSrc && (url = imgSrc), !url) {
          let bg = (el.style.backgroundImage || getComputedStyle(el).backgroundImage).match(/url\(["']?(https:\/\/pbs\.twimg\.com\/media\/[^"')\s]+)/i);
          bg && (url = bg[1]);
        }
      }
      return { url, alt };
    }
    function durationOf(wrap, video) {
      let valid = (n) => Number.isFinite(n) && n > 0 && n < 86400;
      if (valid(video?.duration)) return Math.max(1, Math.round(video.duration));
      let clock = (s) => {
        if (!/^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/.test(s)) return;
        let fields = s.split(":").map(Number);
        if (fields.length === 3 && fields[1] > 59) return;
        let n = fields.reduce((t, f) => t * 60 + f, 0);
        if (valid(n)) return n;
      }, readouts = '[data-testid="videoDuration"],[data-testid="video-duration"],[data-testid="videoTime"],[role="timer"],[aria-valuetext],span';
      for (let el of [wrap, ...wrap.querySelectorAll(readouts)]) {
        if (!ownMedia(el)) continue;
        let label = (el.getAttribute("aria-valuetext") || el.textContent || "").trim(), total = label.match(/^\d{1,2}(?::\d{2}){1,2}\s*(?:\/|of|共)\s*(\d{1,2}(?::\d{2}){1,2})$/i)?.[1] || (/^video-?duration$/i.test(el.dataset.testid || "") ? label : ""), seconds = clock(total);
        if (seconds) return seconds;
      }
      for (let el of [wrap, video, ...wrap.querySelectorAll("[aria-label]")]) {
        if (!el || !ownMedia(el)) continue;
        let total = (el.getAttribute("aria-label") || "").match(/(?:duration|时长|時長)\s*[:：]?\s*(\d{1,2}(?::\d{2}){1,2})(?![:\d])/i), seconds = clock(total?.[1] || "");
        if (seconds) return seconds;
      }
    }
    let videoMarker = '[data-testid="videoPlayer"],[data-testid="videoComponent"],video,img[src*="_video_thumb/"]';
    function videoOf(node) {
      let player = node.closest(videoMarker) || node.querySelector(videoMarker), anchor = node.closest('a[href*="/video/"]') || player?.closest('a[href*="/video/"]'), numbered2 = anchor && findId(anchor.href) === id && /\/video\/[1-9]\d*\/?$/.test(anchor.pathname);
      if (!player && !numbered2 || player && !ownMedia(player)) return null;
      let base2 = player || node, wrap = base2.closest('[data-testid="videoComponent"]') || base2.closest('[data-testid="tweetPhoto"]') || base2.closest('[data-testid="videoPlayer"]') || numbered2 && anchor || base2, video = wrap.matches("video") ? wrap : wrap.querySelector("video"), safe = (src) => /^https:\/\/pbs\.twimg\.com\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//i.test(src || ""), poster = safe(video?.poster) ? video.poster : "";
      if (!poster)
        for (let img of [wrap, ...wrap.querySelectorAll('img,[style*="background"],[role=img]')]) {
          if (!ownMedia(img)) continue;
          let src = img.matches("img") && [img.currentSrc, img.src, img.getAttribute("data-src")].find(safe), bg = (img.style.backgroundImage || getComputedStyle(img).backgroundImage).match(/url\(["']?(https:\/\/pbs\.twimg\.com\/[^"')\s]+)/i)?.[1];
          if (src || safe(bg)) {
            poster = src || bg;
            break;
          }
        }
      let asset = { kind: "video", poster, duration: durationOf(wrap, video), alt: video?.getAttribute("aria-description") || "" };
      {
        let src = video?.currentSrc || video?.src || "";
        asset.urls = /^https:\/\/video\.twimg\.com\//.test(src) ? [src] : [];
      }
      return { key: numbered2 ? "video:" + anchor.pathname : wrap, asset };
    }
    let candidates = main.querySelectorAll('a[href*="/photo/"],a[href*="/video/"],[data-testid="tweetPhoto"],img[src*="pbs.twimg.com/media/"],' + videoMarker), missingPhoto = !1;
    for (let node of candidates) {
      if (!ownMedia(node)) continue;
      let a = node.closest("a[href]");
      if (a && findId(a.href) && findId(a.href) !== id) continue;
      let clip = videoOf(node);
      if (clip) {
        add(clip.key, clip.asset);
        continue;
      }
      let number = photoNumber(node);
      if (number) {
        let key2 = "photo:" + number;
        if (seen.has(key2)) continue;
        let { url: url2, alt: alt2 } = photoData(a);
        url2 || (missingPhoto = !0), add(key2, { kind: "image", url: url2, alt: alt2, number });
        continue;
      }
      if (!primary(node) || node.matches("a") || node.querySelector('a[href*="/photo/"]')) continue;
      let { url, alt } = photoData(node);
      url ? add(url.split("?")[0], { kind: "image", url, alt }) : node.matches("[data-testid=tweetPhoto]") && (missingPhoto = !0, add(node, { kind: "image", url: "", alt }));
    }
    let numbered = [...main.querySelectorAll('a[href*="/photo/"]')].filter(ownMedia).map(photoNumber).filter(Boolean), indices = new Set(numbered);
    if ((indices.size > media.filter((m) => m.kind === "image").length || indices.size && !media.some((m) => m.kind === "video") && [...indices].some((n) => Number(n) > indices.size)) && warnings.push("检测到原帖图片未完整加载，请核对媒体数量"), own('[data-testid="sensitiveMediaWarning"],[data-testid="sensitiveMediaWarningBox"]')[0] && (warnings.push("原站未显示受限媒体，请到原帖核对"), media.length = 0), !text && !articleText && !media.length && !quotes.length) return { state: "empty" };
    media.length > 4 && !articleText && warnings.push("媒体数量异常，请核对原帖");
    let content = articleText.length > text.length ? articleText : text;
    return content.length > 6e4 && warnings.push("超长正文已截断，请核对原帖"), {
      state: "ready",
      missingPhoto,
      text: content.slice(0, 6e4),
      author: author.slice(0, 250),
      publishedAt: time.dateTime,
      media: media.slice(0, 8),
      quotes: quotes.slice(0, 1),
      warnings
    };
  }
  function playerSources(id, poster, position) {
    if (location.origin !== "https://x.com" || location.pathname.split("/status/")[1]?.split("/")[0] !== id) return [];
    let main = [...document.querySelectorAll("article")].find((a) => [...a.querySelectorAll("time")].some((el) => el.closest("article") === a && !el.closest('div[role="link"],[data-testid="quoteTweet"],[data-testid="quotedTweet"]') && el.closest("a")?.pathname.split("/status/")[1]?.split("/")[0] === id));
    if (!main) return [];
    let videoNodes = [...main.querySelectorAll("video")].filter((n) => n.closest("article") === main && !n.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]")), player = (poster ? videoNodes.find((n) => n.poster === poster) : videoNodes[position]) || [...main.querySelectorAll('[data-testid="videoPlayer"]')].filter((n) => !n.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]"))[position];
    if (!player) return [];
    let seen = /* @__PURE__ */ new Set(), urls = /* @__PURE__ */ new Map(), allowed2 = ["video_info", "videoInfo", "variants", "media", "mediaEntity", "mediaDetails", "mediaInfo", "video", "videoConfig", "sources", "source", "videoVariants", "config", "src", "playback", "playbackInfo", "entity", "item", "content", "track", "tracks", "mediaMetadata"];
    function visit(obj, depth = 0) {
      if (!obj || depth > 6 || typeof obj != "object" || seen.has(obj) || seen.size > 300) return;
      if (seen.add(obj), Array.isArray(obj)) {
        for (let o of obj.slice(0, 16)) visit(o, depth + 1);
        return;
      }
      if (obj.media_url_https && poster && obj.media_url_https.split("?")[0].replace(/\.\w+$/, "") !== poster.split("?")[0].replace(/\.\w+$/, "")) return;
      let url = obj.url || obj.src;
      typeof url == "string" && /^https:\/\/video\.twimg\.com\/[^\s?#]+\.mp4(\?|$)/i.test(url) && urls.set(url, Number(obj.bitrate) || 0);
      for (let k of allowed2) visit(obj[k], depth + 1);
    }
    for (let el = player; el && el !== main; el = el.parentElement) {
      let keys = Object.keys(el), pk = keys.find((k) => k.startsWith("__reactProps$"));
      pk && visit(el[pk]);
      let fk = keys.find((k) => k.startsWith("__reactFiber$"));
      if (fk) {
        let fiber = el[fk];
        for (let i = 0; i < 18 && fiber && fiber.stateNode !== main; i++, fiber = fiber.return) {
          let p = fiber.memoizedProps;
          if (p?.tweet?.id_str === id) {
            let media = p.tweet.extended_entities?.media;
            Array.isArray(media) && visit(media.filter((m) => m.type === "video" || m.type === "animated_gif")[position]);
          }
          if (p?.tweet || p?.conversation) break;
          visit(p);
        }
      }
    }
    return [...urls.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 6);
  }
  function renderedPhoto(id, number) {
    if (location.origin !== "https://x.com" || location.pathname.split("/status/")[1]?.split("/")[0] !== id || !/^[1-9]\d?$/.test(number)) return null;
    let suffix = "/status/" + id + "/photo/" + number, anchor = [...document.querySelectorAll('article a[href*="/photo/"]')].find((el) => {
      if (!el.pathname.endsWith(suffix) || el.origin !== location.origin || el.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet],[data-testid=tweetText]")) return !1;
      let article2 = el.closest("article");
      return article2 && [...article2.querySelectorAll("time")].some((t) => t.closest("a")?.pathname.endsWith("/status/" + id) && !t.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]"));
    });
    if (!anchor) return null;
    let article = anchor.closest("article");
    if (article.querySelector('[data-testid="sensitiveMediaWarning"],[data-testid="sensitiveMediaWarningBox"]')) return null;
    let urls = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Set(), valid = (url) => typeof url == "string" && /^https:\/\/pbs\.twimg\.com\/media\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9]+)?(?:[?:]|$)/.test(url) && url.length <= 2048;
    function visit(obj, depth = 0) {
      if (!(!obj || typeof obj != "object" || seen.has(obj) || depth > 5 || seen.size > 220) && !(obj.type === "video" || obj.type === "animated_gif")) {
        if (seen.add(obj), Array.isArray(obj)) {
          let photo = obj.filter((o) => o?.expanded_url?.split("?")[0]?.endsWith(suffix))[0] || obj[Number(number) - 1];
          photo && visit(photo, depth + 1);
          return;
        }
        if (!(obj.expanded_url && /\/status\/\d+\/(?:photo|video)\//.test(obj.expanded_url) && !obj.expanded_url.split("?")[0].endsWith(suffix))) {
          for (let source of [obj.media_url_https, obj.mediaUrlHttps, obj.mediaUrl, obj.imageURL, obj.src, obj.uri, obj.url]) {
            if (!valid(source)) continue;
            let key2 = source.split(/[?]/)[0].replace(/:\w+$/, "").replace(/\.\w+$/, ""), alt = [obj.ext_alt_text, obj.alt_text, obj.altText, obj.alt, obj.accessibilityLabel].find((a) => typeof a == "string" && a.length > 1);
            (!urls.has(key2) || alt) && urls.set(key2, { url: source, alt: alt?.slice(0, 2e3) || "" });
          }
          for (let k of ["media", "mediaEntity", "mediaDetails", "mediaInfo", "entity", "item", "photo", "image", "source", "asset", "content", "imageData", "data"]) visit(obj[k], depth + 1);
        }
      }
    }
    for (let el = anchor; el && el !== article; el = el.parentElement) {
      let keys = Object.keys(el), props = keys.find((k) => k.startsWith("__reactProps$"));
      props && visit(el[props]);
      let fk = keys.find((k) => k.startsWith("__reactFiber$"));
      if (!fk) continue;
      let fiber = el[fk];
      for (let depth = 0; fiber && depth < 24 && fiber.stateNode !== article; depth++, fiber = fiber.return) {
        let props2 = fiber.memoizedProps;
        if (props2?.tweet) {
          props2.tweet.id_str === id && visit(props2.tweet.extended_entities?.media);
          break;
        }
        if (props2?.conversation) break;
        visit(props2);
      }
    }
    return urls.size === 1 ? [...urls.values()][0] : null;
  }

  // src/sources/page.js
  function readPage(site, route, comments = !1) {
    if (location.href !== route.href || document.readyState === "loading" || !document.body) return { state: "loading" };
    let one = (s, root2 = document) => root2?.querySelector(s), many = (s, root2 = document) => Array.from(root2?.querySelectorAll(s) || []), str = (s, root2) => one(s, root2)?.innerText?.trim() || "", attr = (s, key2, root2) => one(s, root2)?.getAttribute(key2)?.trim() || "", meta = (key2) => attr('meta[property="' + key2 + '"],meta[name="' + key2 + '"],meta[itemprop="' + key2 + '"]', "content"), visible = (e) => e && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden", docText = document.body.innerText.slice(0, 1e3), denial = /^(?:验证你是人类|请完成安全验证|安全验证|登录后查看全文|请先登录|打开APP查看全文|此内容暂时无法查看|该内容已被发布者删除|笔记已删除|笔记暂时无法浏览|页面不存在|作品已删除|此视频无法播放|视频不见了|访问受限|环境异常|Just a moment|Page not found|Access Denied|Video unavailable|This video is private|This post has been removed|This community is private|Sign in to confirm)/im;
    if (many('iframe[src*="captcha"],[data-testid=challenge],[role=dialog] input[type=password],.verify-dialog').some(visible) || denial.test(document.title) || docText.length < 700 && denial.test(docText)) return { state: "restricted" };
    let clean = (raw) => String(raw || "").replace(/\r/g, "").replace(/[ \t]+\n/g, `
`).replace(/\n{3,}/g, `

`).trim(), ignored = "script,style,noscript,template,svg,nav,aside,form,input,button,textarea,select,dialog,iframe,canvas,[contenteditable=true],[hidden],[inert],[aria-hidden=true],[role=button],[data-testid*=recommend i],.comments,.comment-list,.recommend,.related,.advertisement,.RichContent-actions,.highlight-copy,.copy-button";
    function content(root2) {
      if (!root2) return "";
      let out = [];
      function walk(n) {
        if (out.length > 3e4) return;
        if (n.nodeType === 3) {
          out.push(n.textContent);
          return;
        }
        if (n.nodeType !== 1 || n.matches(ignored) || n !== root2 && (n.style.display === "none" || n.style.visibility === "hidden" || !n.getClientRects().length && getComputedStyle(n).display === "none")) return;
        if (n.tagName === "BR") {
          out.push(`
`);
          return;
        }
        if (n.tagName === "IMG") {
          n.alt && (/emoji|emoticon|smile/i.test(n.className) || site === "douyin" && n.alt.length <= 32 && new RegExp("\\p{Extended_Pictographic}|\\u20e3|\\p{Regional_Indicator}", "u").test(n.alt)) && out.push(n.alt);
          return;
        }
        let block = /^(?:DIV|ARTICLE|SECTION|P|UL|OL|LI|H[1-6]|PRE|BLOCKQUOTE|TR)$/.test(n.tagName);
        block && out.push(`
`), n.tagName === "LI" && out.push("• ");
        for (let child of n.childNodes) walk(child);
        (n.tagName === "TD" || n.tagName === "TH") && out.push("	"), block && out.push(`
`);
      }
      return walk(root2), clean(out.join(""));
    }
    let standard = [];
    for (let script of many('script[type="application/ld+json"]').slice(0, 10))
      if (!(script.textContent.length > 6e5))
        try {
          let obj = JSON.parse(script.textContent);
          standard.push(...Array.isArray(obj) ? obj : Array.isArray(obj?.["@graph"]) ? obj["@graph"] : [obj]);
        } catch {
        }
    let structured = standard.find((o) => o && /^(?:Article|NewsArticle|BlogPosting|VideoObject|SocialMediaPosting|DiscussionForumPosting)$/.test(o["@type"])) || {}, scalar = (v) => typeof v == "string" ? v : "", first = (s) => s.split("|").map((sel) => one(sel)).find(Boolean), absolute = (v) => {
      if (!v || v.length > 4096) return "";
      try {
        let u = new URL(v, location.href);
        return u.protocol === "http:" && (u.protocol = "https:"), u.protocol !== "https:" || u.port || u.username || u.password ? "" : (u.hash = "", u.href);
      } catch {
        return "";
      }
    }, root = null, title = "", text = "", author = "", publishedAt = "", gallery = "", video = !1, strict = !1, clip, poster = "", expected = 0, declared = 0, player = null, album = !1, conflictingSlide = !1, warnings = [], quotes = [], media = [], seen = /* @__PURE__ */ new Set(), isGit = site === "github", albumSite = site === "douyin" || site === "xhs", githubImage = (value) => {
      if (!isGit) return value;
      if (!value || /^(?:data|blob):/i.test(value)) return "";
      try {
        let url = new URL(value, location.href);
        if (url.origin === "https://github.com" && !url.username && !url.password) {
          let path = url.pathname.match(/^\/([\w.-]+\/[\w.-]+)\/(?:raw|blob)\/(.+)$/);
          if (path) return "https://raw.githubusercontent.com/" + path[1] + "/" + path[2];
          if (url.pathname.startsWith("/user-attachments/")) return url.href;
        }
        return /^(?:https?:)?\/\//i.test(value) ? value : new URL(value.replace(/^\/+/, ""), "https://raw.githubusercontent.com/" + route.repo + "/HEAD/").href;
      } catch {
        return "";
      }
    };
    function image(value, alt = "") {
      let url = absolute(githubImage(value || ""));
      if (!url || /(?:\/avatar[s_\/]|\/emoji[s_\/]|\/favicon|\/icon[s_\/]|\/profile_images\/|\/badge[s\/]|\/logo\.)/i.test(url)) return;
      let u = new URL(url), key2 = site === "douyin" && u.hostname.endsWith(".douyinpic.com") ? u.pathname.split("~")[0] : site === "xhs" && u.hostname.endsWith(".xhscdn.com") ? u.pathname.split("!")[0] : url.split("?")[0] + (u.searchParams.get("wx_fmt") || "");
      if (!seen.has(key2))
        return seen.add(key2), media.push({ kind: "image", url, alt: clean(alt).slice(0, 1e3) }), !0;
    }
    switch (site) {
      case "github": {
        if (one('[data-testid="private-repo-badge"]') || /(?:^|\s)(?:Private|私有)(?:\s|$)/i.test(str("#repository-container-header .Label,.AppHeader-context .Label"))) return { state: "private" };
        if (route.kind === "readme")
          root = first('#readme .markdown-body|#readme article|article.markdown-body|[data-testid="readme"]'), title = route.repo + " · README";
        else if (route.kind === "blob") {
          let lines = many('.react-code-text,[data-testid="code-cell"],td.blob-code'), code = one('textarea#read-only-cursor-text-area,textarea[data-testid="read-only-cursor-text-area"]')?.value;
          if (!code && !lines.length) return { state: "incomplete" };
          let rows = code ? code.split(`
`) : lines.map((el) => el.textContent);
          if (!code && (lines.some((el, i) => el.id?.match(/^LC\d+$/) && el.id !== "LC" + (i + 1)) || one(".react-code-view-container [data-virtualized]"))) return { state: "incomplete" };
          if (route.range && route.range[1] > rows.length) return { state: "incomplete" };
          text = (route.range ? rows.slice(route.range[0] - 1, route.range[1]) : rows).join(`
`), title = route.repo + " · " + route.path + (route.range ? " · L" + route.range.join("–L") : "");
        } else
          root = first('[data-testid="issue-body"] .markdown-body|[data-testid="issue-body"]|.js-issue-body .comment-body|.timeline-comment .comment-body|[data-testid="issue-viewer-issue-body"]|.comment-body.markdown-body'), title = str('[data-testid="issue-title"],.js-issue-title,h1 bdi') || meta("og:title"), author = str('.timeline-comment-header .author,[data-testid="issue-body-author"]'), publishedAt = attr("relative-time[datetime]", "datetime");
        if (route.kind !== "blob" && !root) return { state: "incomplete" };
        author ||= route.repo.split("/")[0], gallery = "img:not(.emoji)", strict = !0;
        break;
      }
      case "wechat":
        root = one("#js_content"), title = str("#activity-name,.rich_media_title"), author = str("#js_name,#js_profile_qrcode .profile_nickname"), publishedAt = str("#publish_time"), gallery = "img[data-src],img[src]", strict = !0;
        break;
      case "zhihu": {
        title = str(".QuestionHeader-title,.Post-Title,h1");
        let article = route.kind === "article";
        if (route.kind === "answer") {
          let items = many('.AnswerItem,[itemprop="acceptedAnswer"],[itemprop="suggestedAnswer"]'), match2 = items.find((n) => n.dataset.answerId === route.num || n.getAttribute("name") === route.num || many('meta[itemprop="url"],a[href*="/answer/"]', n).some((x) => (x.content || x.href || "").split(/[?#]/)[0].replace(/\/$/, "").endsWith("/answer/" + route.num))) || (items.length === 1 && !one('meta[itemprop="url"]', items[0]) ? items[0] : null);
          if (!match2) return { state: "loading" };
          root = one(".RichContent-inner,.RichText,.content", match2), author = str(".AuthorInfo-name,.UserLink-link", match2), one(".RichContent.is-collapsed,.RichContent-cover", match2) && warnings.push("当前回答仅显示部分内容，请核对原文");
        } else
          root = first(article ? ".Post-RichTextContainer|.Post-RichText|article .RichText" : ".QuestionRichText|.QuestionHeader-detail"), article && (author = str("article .AuthorInfo-name,.Post-Header .UserLink-link")), !article && root && (text = content(root));
        gallery = "figure img,img.content_image,img.origin_image,img[data-original]", strict = route.kind !== "question";
        break;
      }
      case "xhs": {
        if (root = first("#noteContainer|.note-detail-mask .note-container|.note-container|.note-detail|main article"), root?.dataset.noteId && root.dataset.noteId !== route.id) return { state: "mismatch" };
        title = str("#detail-title,.note-content .title", root), text = content(one("#detail-desc,.note-content .desc,.note-text", root)), author = str(".author-wrapper .username,.author .username,.author-container .name", root), publishedAt = str(".bottom-container .date,.publish-date", root), gallery = '.swiper-slide:not(.swiper-slide-duplicate) img,.slider-container img,.note-slider-img,[class*="carousel"] img', album = !!one('.swiper-wrapper,.slider-container,.note-slider-img,[class*="carousel"]', root);
        break;
      }
      case "douyin": {
        if (root = first('main[data-e2e="note-detail"]|main[data-e2e="video-detail"]|[data-e2e="note-detail"]|[data-e2e="video-detail"]|#douyin-right-container .video-detail|.video-detail|.note-detail|main article|main'), root?.dataset.awemeId && root.dataset.awemeId !== route.id) return { state: "mismatch" };
        player = one('#player-container,[data-e2e="player-container"],.basePlayerContainer', root);
        let user = one('#user-info,[data-e2e="user-info"]', root), info = user?.parentElement || root, time = many("span", info).findLast((n) => /^发布时间\s*[：:]/.test(n.textContent.trim()) && n.textContent.length < 80 && !n.closest('aside,li,[data-e2e*="comment"],[data-e2e*="recommend"]'))?.closest("div"), caption = time?.previousElementSibling, known = one('[data-e2e="video-desc"],[data-e2e="note-desc"],.video-info-detail,.note-desc', root), direct = caption && info.contains(caption) && !caption.contains(user) && !caption.contains(player) && !caption.matches("aside,nav,form") && !one("form,textarea,[contenteditable],video", caption);
        text = content(direct ? caption : known), title = str(':scope > h1,[data-e2e="video-title"],[data-e2e="note-title"]', root), author = str('a[href*="/user/"]', user) || str('[data-e2e="video-author-name"],[data-e2e="user-name"],.author-info .name', root), publishedAt = (time?.innerText || str('[data-e2e="video-publish-time"],.publish-time', root)).replace(/^发布时间\s*[：:]\s*/, "").trim(), gallery = '[data-e2e="note-image"] img,img[data-e2e="note-image"],.dySwiperSlide img,.swiper-slide:not(.swiper-slide-duplicate) img,.note-images img,[class*="noteSwiper"] img', album = !!one('.dySwiperSlide,[data-e2e="note-image"],.note-images', player || root), video = !album && route.kind === "video";
        break;
      }
      case "bilibili":
        route.kind === "article" ? (root = first("#read-article-holder|.article-holder|.read-article-holder|article"), title = str("h1.title,.article-title,h1"), gallery = "figure img,img[data-src],img[data-original]", strict = !0) : (root = one("#video-info-container,#app"), title = str("h1.video-title,.video-title,h1"), text = content(one("#v_desc .desc-info-text,#v_desc .desc-info,.video-desc-container .desc-info-text,.video-description")), clip = one("#bilibili-player video,.bpx-player-container video"), video = !0), author = str(".up-name,.up-info__detail .username,.article-author .name"), publishedAt = str(".pubdate-text,.video-publish");
        break;
      case "youtube": {
        let watch = one("ytd-watch-flexy[video-id]");
        if (watch && watch.getAttribute("video-id") !== route.id) return { state: "loading" };
        root = one("ytd-watch-metadata,#primary-inner"), title = str("h1 yt-formatted-string,h1", root), text = content(one("#description-inline-expander .yt-core-attributed-string,#description-inline-expander #description-text,#description-text", root)), author = str("#owner #channel-name,ytd-video-owner-renderer #channel-name", root), publishedAt = meta("datePublished"), video = !0;
        break;
      }
      case "reddit": {
        let post = many("shreddit-post,div.thing.link").find((e) => [e.id, e.getAttribute("post-id"), e.dataset.fullname].includes("t3_" + route.id));
        if (!post) return { state: "loading" };
        if (root = post, title = post.getAttribute("post-title") || str("[slot=title],a.title", post), text = content(one('[slot="text-body"],.usertext-body .md', post)), author = post.getAttribute("author") || str("a.author", post), publishedAt = post.getAttribute("created-timestamp") || attr("time", "datetime", post), /\[(?:removed|deleted)\]/i.test(text)) return { state: "restricted" };
        if (gallery = '[slot="text-body"] img,[slot="post-media-container"] img,shreddit-gallery img,img#post-image,img.media-element', comments)
          for (let c of many("shreddit-comment,div.thing.comment")) {
            if (quotes.length >= 3 || !visible(c) || c.closest("aside") || c.matches("[collapsed],[removed]")) continue;
            let t = content(one('[slot="comment"],.usertext-body .md', c));
            !t || /\[(removed|deleted)\]/i.test(t) || quotes.push({ label: "可见评论", author: c.getAttribute("author") || str(".author", c), url: route.url, text: t.slice(0, 3500) });
          }
        break;
      }
      case "weibo": {
        root = first('article[class*="wbpro-feed"]|.weibo-main|.card9|article|.weibo-detail');
        let main = one('[class*="detail_wbtext"],.weibo-text,[node-type="feed_list_content"],.wbtext', root);
        text = content(main), author = str('[class*="head_name"],.m-text-box .m-text-cut,.weibo-name,.username', root), publishedAt = str('time,[class*="head-info_time"],.time', root), gallery = '[class*="picture"] img,.weibo-media-wrap img,.media-pic-list img';
        let forwarded = one('[class*="Feed_retweet"],[class*="retweet"],.weibo-rp,[node-type="feed_list_forwardContent"]', root), q = content(one('.weibo-text,[class*="detail_wbtext"],.wbtext', forwarded));
        q && q !== text && quotes.push({ author: str('.username,.weibo-name,[class*="head_name"]', forwarded), text: q.slice(0, 12e3), url: route.url, label: "转发原文" });
        break;
      }
      default:
        return { state: "restricted" };
    }
    if (strict && !root && !text) return { state: "loading" };
    if (strict && root && !text && (text = content(root)), !isGit && ((site !== "douyin" || !text) && (title ||= meta("og:title") || scalar(structured.headline) || scalar(structured.name)), author ||= meta("author") || scalar(structured.author?.name) || scalar(structured.author), publishedAt ||= meta("article:published_time") || scalar(structured.datePublished) || scalar(structured.uploadDate), !text && !strict)) {
      let caption = scalar(structured.articleBody) || scalar(structured.description) || meta("og:description") || meta("description");
      caption && caption !== title && (text = caption), text && (!root || albumSite && !scalar(structured.articleBody)) && warnings.push("只读取到页面公开摘要，正文或图集可能不完整");
    }
    if (gallery && root) {
      let scope = player || root, nodes = many(gallery, scope).slice(0, albumSite ? 400 : 100), occupied = /* @__PURE__ */ new Set();
      if (albumSite) {
        let counter = one('.fraction,.swiper-pagination-fraction,.note-slider-count,[data-e2e="note-image-count"],[class*="image-count"]', root), fraction = player && many("span,div", player).find((n) => n.childElementCount < 4 && /^\s*\d{1,4}\s*\/\s*\d{1,4}\s*$/.test(n.textContent)), count2 = (counter || fraction)?.textContent.match(/\/\s*(\d{1,4})\b/), slideIndex = (n) => Number(n.closest("[data-swiper-slide-index]")?.dataset.swiperSlideIndex), indexed = nodes.map(slideIndex);
        indexed.length && indexed.every((i) => Number.isInteger(i) && i >= 0 && i < 1e3) && (nodes.sort((a, b) => slideIndex(a) - slideIndex(b)), expected = Math.max(...indexed) + 1);
        let slides = many(".dySwiperSlide,.swiper-slide:not(.swiper-slide-duplicate)", scope).filter((n) => !n.closest('.recommend,.related,.comments,[data-e2e*="recommend"],[data-e2e*="comment"]'));
        declared = Number(count2?.[1] || 0), expected = Math.max(expected, declared, slides.length);
      }
      for (let img of nodes) {
        if (img.closest('.swiper-slide-duplicate,[class*="avatar" i],.recommend,.related,.weibo-rp,[class*="retweet"],[class*="Feed_retweet"],[data-e2e*="recommend"],[data-testid*="recommend"],a[href*="/users/"]') || !isGit && img.closest('[class*="comment" i]') || img.naturalWidth && img.naturalWidth <= 4 && !img.dataset.src && !img.dataset.original) continue;
        let bg = img.style.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/)?.[1], src = img.dataset.original || img.dataset.actualsrc || img.dataset.src || img.dataset.url || img.currentSrc || img.getAttribute("src") || bg;
        if (!src || /^(data:|blob:)/.test(src)) continue;
        let added = image(src, img.alt);
        if (!albumSite || !added) continue;
        let slide = img.closest(".dySwiperSlide,.swiper-slide,[data-swiper-slide-index]");
        if (!slide) continue;
        let position = slide.dataset.swiperSlideIndex || slide;
        occupied.has(position) && (conflictingSlide = !0), occupied.add(position);
      }
    }
    ["xhs", "douyin", "reddit", "weibo"].includes(site) && (clip = many("video", player || root).find((el) => !el.closest('aside,.recommend,.related,.comments,.weibo-rp,[class*="retweet"],[data-e2e*="recommend"]')), video ||= !!clip || /^video/i.test(meta("og:type")) || structured["@type"] === "VideoObject", site === "douyin" && (album || media.length && !clip && !/^video/i.test(meta("og:type"))) && (video = !1));
    let og = many('meta[property="og:image"],meta[property="og:image:secure_url"]').map((e) => e.content), images = Array.isArray(structured.image) ? structured.image : [structured.image];
    if (!isGit && !strict && !video && !media.length && ["xhs", "douyin", "weibo", "reddit"].includes(site)) {
      for (let u of [...images.map((v) => v?.url || v), ...og]) typeof u == "string" && image(u);
      media.length && ["xhs", "douyin"].includes(site) && warnings.push("图集未完整展示，只读取到公开预览图，请核对后再附加");
    }
    if (strict && root)
      for (let el of many('video,iframe.video_iframe,iframe[data-vid],iframe[src*="player.bilibili.com/"],iframe[src*="youtube.com/embed/"]', root).slice(0, 32)) {
        if (el.closest("aside,.recommend,.related,.comments,[hidden]")) continue;
        let duration = Number.isFinite(el.duration) && el.duration > 0 && el.duration <= 86400 ? Math.max(1, Math.round(el.duration)) : void 0;
        media.push({ kind: "video", poster: absolute(el.poster || el.dataset.cover || el.dataset.poster), duration });
      }
    if (video) {
      let thumbs = structured.thumbnailUrl;
      poster = absolute(clip?.poster || (Array.isArray(thumbs) ? thumbs[0] : thumbs) || meta("thumbnailUrl") || og[0]);
      let iso = String(structured.duration || meta("duration") || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/), value = iso && Number(iso[1] || 0) * 3600 + Number(iso[2] || 0) * 60 + Number(iso[3] || 0) || Number(meta("video:duration")) || clip?.duration, duration = Number.isFinite(value) && value > 0 && value <= 86400 ? Math.max(1, Math.round(value)) : void 0;
      for (let i = media.length - 1; i >= 0; i--) poster && media[i].url.split("?")[0] === poster.split("?")[0] && media.splice(i, 1);
      media.push({ kind: "video", poster, duration });
    }
    expected > media.length && warnings.push("图集显示 " + expected + " 项，当前只读到 " + media.length + " 项，请核对后再附加"), albumSite && !video && (conflictingSlide || declared && media.length > declared || expected && media.length > expected) && warnings.push("图片与相册页码无法一一对应，请核对后再附加"), site === "douyin" && !text && !title && media.length && warnings.push("没有读取到作品说明，请核对原文"), (site === "douyin" || album) && !video && !media.length && !expected && (title || text) && warnings.push("未读取到作品配图，请核对原文"), text.length > 6e4 && warnings.push("正文超过 60000 字符，已截断");
    let cap = albumSite ? 100 : 32;
    return media.length > cap && warnings.push("媒体超过 " + cap + " 项，仅预览前 " + cap + " 项"), !text && !media.length && !title ? { state: "loading" } : (!text && !media.length && route.kind !== "question" && warnings.push("只读取到标题，请核对页面是否完整"), !root && !text && !title ? { state: "loading" } : !title && !text && !media.some((m) => m.url || m.poster) ? { state: "loading" } : {
      state: "ready",
      identity: absolute(meta("og:url") || attr('link[rel="canonical"]', "href")),
      title: clean(title).slice(0, 500),
      author: clean(author).slice(0, 230),
      publishedAt: clean(publishedAt).slice(0, 100),
      text: clean(text).slice(0, 6e4),
      media: media.slice(0, cap),
      expected,
      warnings,
      quotes
    });
  }

  // src/sources/tgx.js
  var tgxHome = "https://tgx.one/";
  function tgxPage(url, stage) {
    let state = (state2) => ({ state: state2 });
    if (location.href !== "https://tgx.one/" || window.top !== window || !/^https:\/\/x\.com\/(?:i\/web|[A-Za-z0-9_]{1,32})\/status\/\d{1,32}$/.test(url)) return state("mismatch");
    let all = (s, n = document) => Array.from(n?.querySelectorAll(s) || []), visible = (n) => n?.getClientRects().length && getComputedStyle(n).visibility !== "hidden";
    if (document.readyState !== "complete" || !document.body) return state("loading");
    if (all('iframe[src*="captcha"],[data-testid=challenge],input[type=password]').some(visible) || /^(Just a moment|Access Denied|安全验证|访问受限)/i.test(document.title)) return state("restricted");
    let fields = all('form input[data-slot="input"][type="text"]').filter(visible);
    if (fields.length !== 1) return state("loading");
    let field = fields[0], form = field.form;
    if (!form || !/[X𝕏]|twitter/i.test(field.placeholder) || field.disabled || field.readOnly) return state("loading");
    let users = all("main h5").filter((n) => /^@\s*\w{1,32}$/.test(n.textContent.trim())), user = users[0];
    if (users.length > 1) return state("mismatch");
    if (stage === "fill")
      return field.value || user ? state("mismatch") : (field.value = url, field.dispatchEvent(new InputEvent("input", { bubbles: !0, inputType: "insertText", data: url })), field.dispatchEvent(new Event("change", { bubbles: !0 })), state("entered"));
    if (field.value !== url) return state("mismatch");
    let submit = form.querySelector("button[type=submit]");
    if (stage === "submit" && !user)
      return submit?.disabled || submit?.getAttribute("aria-busy") === "true" ? state("submitted") : !submit || !visible(submit) ? state("loading") : (form.requestSubmit(submit), state("submitted"));
    let alert = all("[role=alert],[data-sonner-toast]").some((el) => visible(el) && el.innerText?.trim());
    if (alert && !user) return state("error");
    if (!user) return state("loading");
    let profile = user.parentElement?.parentElement?.parentElement, card = profile?.parentElement, name = user.parentElement?.querySelector("h4"), list = card?.previousElementSibling;
    if (!card || !name || !list || !form.closest("main")?.contains(card) || list.contains(form)) return state("mismatch");
    let sections = Array.from(card.children), after = sections.slice(sections.indexOf(profile) + 1), text = (after.length >= 2 && after.at(-1).classList.contains("flex-auto") ? after.at(-1) : null)?.innerText?.trim() || "", handle2 = user.textContent.replace(/^@\s*/, "").trim(), link = profile.querySelector('a[href*="/status/"]')?.href || "", media = [], id = url.split("/").at(-1), publishedAt = "", fileId = !1;
    if (list.children.length > 12) return state("mismatch");
    for (let entry of list.children) {
      let picture = entry.querySelector("img"), sources2 = all("a[download]", entry), stamp = all("time,p", entry).find((el) => /^\d{4}[-/]\d{1,2}[-/]\d{1,2}\s/.test(el.innerText?.trim()));
      if (!picture && !sources2.length && !stamp) continue;
      publishedAt || (publishedAt = stamp?.innerText?.trim().slice(0, 55) || "");
      let src = picture?.src || "", alt = picture?.alt?.trim().slice(0, 2e3) || "", size = (a) => a.innerText?.trim().match(/^(\d{2,5})\s*[×x]\s*(\d{2,5})$/), videos = sources2.filter(size);
      if (sources2.some((a) => a.download.split(/\D+/).includes(id)) && (fileId = !0), videos.length || /\/(?:ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//.test(src)) {
        let seconds = all("span,time,p,div", entry).find((el) => el !== stamp && !el.childElementCount && /^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/.test(el.innerText?.trim()))?.innerText.trim(), duration = seconds ? seconds.split(":").reduce((t, v) => 60 * t + Number(v), 0) : 0, raw = { kind: "video", poster: src, duration };
        {
          let area = (a) => Number(size(a)[1]) * Number(size(a)[2]);
          raw.urls = videos.sort((a, b) => area(b) - area(a)).slice(0, 4).map((a) => a.href);
        }
        media.push(raw);
      } else media.push({ kind: "image", url: src, alt });
    }
    return {
      state: "ready",
      handle: handle2,
      author: name.innerText.trim().slice(0, 180),
      link,
      fileId,
      publishedAt,
      text: text.slice(0, 6e4),
      truncated: text.length > 6e4,
      media,
      alert
    };
  }
  function parseTgxResult(ref, data) {
    let mismatch = () => {
      throw Error("无法核对 TGX.one 返回的帖子编号或作者，已停止读取");
    };
    (normalizeX(ref.url)?.id !== ref.id || !/^\w{1,32}$/.test(data?.handle || "") || !Array.isArray(data.media) || data.media.length > 12) && mismatch();
    let expected = new URL(ref.url).pathname.split("/status/")[0].slice(1).toLowerCase();
    expected !== "i/web" && expected !== "i" && expected !== data.handle.toLowerCase() && mismatch(), data.link && normalizeX(data.link)?.id !== ref.id && mismatch();
    let verified = !!data.link || data.fileId === !0, time = String(data.publishedAt || "").match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})$/), publishedAt = "", timeMatches = !1;
    if (time) {
      let date = new Date(+time[1], +time[2] - 1, +time[3], +time[4], +time[5], +time[6]);
      if (/^\d{16,19}$/.test(ref.id)) {
        let ms = Number(BigInt(ref.id) >> 22n) + 1288834974657;
        timeMatches = Math.abs(date.getTime() - ms) < 1e3, !timeMatches && !verified && mismatch();
      }
      Number.isFinite(date.getTime()) && (publishedAt = date.toISOString());
    }
    let warnings = [], media = [], seen = /* @__PURE__ */ new Set();
    !verified && !timeMatches && warnings.push("TGX.one 未返回可核对的帖号和时间，请对照原帖确认");
    for (let raw of data.media) {
      let video = raw.kind === "video", src = validateMedia(video ? raw.poster : raw.url, "image"), path = src && new URL(src).pathname;
      if (path && seen.has(path)) {
        warnings.push("外部结果包含重复媒体，请核对原帖");
        continue;
      }
      if (path && seen.add(path), video) {
        let item = { kind: "video", poster: path && !path.startsWith("/media/") ? src : "", duration: raw.duration };
        item.urls = Array.isArray(raw.urls) ? raw.urls.slice(0, 4) : [], media.push(item);
      } else path?.startsWith("/media/") ? media.push({ kind: "image", url: src, alt: String(raw.alt || "").slice(0, 2e3) }) : warnings.push("TGX.one 未提供可核对的原站图片，请核对后再附加");
    }
    let text = String(data.text || "").trim().slice(0, 6e4);
    if (!media.length && !text) throw Error("TGX.one 没有返回可用的正文或媒体");
    return (data.truncated || /(?:…|\.\.\.)$/.test(text)) && warnings.push("外部结果的正文可能未完整显示，请核对原帖"), !media.length && (data.alert || /https?:\/\/t\.co\//.test(text)) && warnings.push("TGX.one 只返回文字，未核实媒体是否完整"), text || warnings.push("TGX.one 没有返回正文，请核对原帖"), { text, author: [data.author, "@" + data.handle].filter(Boolean).join(" "), publishedAt, media, quotes: [], warnings };
  }

  // src/background/source-tab.js
  var temp = /* @__PURE__ */ new Map(), tag = (id) => "source-" + id;
  function samePost(url, id) {
    return url?.startsWith("https://x.com/") && normalizeX(url)?.id === id;
  }
  function destination(url, state) {
    if (!state.source) return samePost(url, state.id);
    if (state.source === "tgx") return url === tgxHome;
    let next = url?.startsWith("https://") && siteFor(state.source)?.normalize(url);
    return next ? state.resolved ? next.id === state.resolved : next.id === state.id ? !0 : state.short && !next.short ? (state.resolved = next.id, !0) : !1 : !1;
  }
  function taken(tabId) {
    let state = temp.get(tabId);
    state && (state.taken = !0), chrome.storage.session.remove(tag(tabId)).catch(() => {
    });
  }
  function trackSourceTabs() {
    chrome.tabs.onActivated.addListener(({ tabId }) => taken(tabId)), chrome.tabs.onUpdated.addListener((id, change) => {
      let state = temp.get(id);
      state && (change.url && !destination(change.url, state) || change.pinned === !0) && taken(id);
    }), chrome.tabs.onRemoved.addListener((id) => taken(id));
  }
  async function closeIfOwned(tabId, id) {
    try {
      let tab = await chrome.tabs.get(tabId), record = (await chrome.storage.session.get(tag(tabId)))[tag(tabId)];
      if (!record || record.id !== id || tab.active || tab.pinned || tab.highlighted || temp.get(tabId)?.taken || !destination(tab.pendingUrl || tab.url, temp.get(tabId) || record)) return;
      await chrome.tabs.remove(tabId);
    } catch {
    } finally {
      temp.delete(tabId), await chrome.storage.session.remove(tag(tabId));
    }
  }
  async function closeStaleTabs() {
    let records = await chrome.storage.session.get(null);
    for (let [key2, entry] of Object.entries(records))
      key2.startsWith("source-") && entry.expires <= Date.now() && await closeIfOwned(Number(key2.slice(7)), entry.id);
  }
  async function readTgxTab(ref, ctx) {
    let { signal, windowId, progress } = ctx;
    if (ctx.xResolver !== "tgx" || normalizeX(ref.url)?.url !== ref.url || normalizeX(ref.url)?.id !== ref.id) throw Error("外部解析请求不匹配");
    check(signal);
    let tab = await chrome.tabs.create({ windowId, url: tgxHome, active: !1 }), record = { id: ref.id, source: "tgx", expires: Date.now() + 45e3 }, state = { ...record, taken: tab.active };
    temp.set(tab.id, state);
    try {
      await chrome.storage.session.set({ [tag(tab.id)]: record }), await chrome.alarms.create("source-cleanup-" + tab.id, { when: record.expires + 1e3 });
      let start = Date.now(), stage = "fill", doc = "", last = "", since = 0;
      for (progress("正在打开外部服务 TGX.one"); Date.now() - start < 25e3; ) {
        await delay(350, signal);
        let current2 = await chrome.tabs.get(tab.id).catch(() => null);
        if (!current2 || state.taken || current2.active || current2.pinned || current2.highlighted)
          throw taken(tab.id), stop("TGX.one 页面已关闭、跳转或由你接管");
        if (!current2.url || current2.pendingUrl || current2.url === "about:blank" || current2.status !== "complete") continue;
        if (!destination(current2.url, state)) throw Error("外部服务地址不匹配");
        let target = doc ? { tabId: tab.id, documentIds: [doc] } : { tabId: tab.id, frameIds: [0] };
        check(signal);
        let [reply] = await chrome.scripting.executeScript({ target, func: tgxPage, args: [ref.url, stage] }).catch(() => []);
        if (check(signal), state.taken) throw stop("TGX.one 页面已由你接管");
        let data = reply?.result;
        if (!data || !reply.documentId || doc && reply.documentId !== doc) throw Error("无法核对 TGX.one 返回页面，已停止解析");
        if (doc = reply.documentId, data.state === "restricted") throw Error("TGX.one 暂时无法访问或需要验证，可在获取设置中切回本机解析");
        if (data.state === "mismatch") throw Error("TGX.one 返回的内容与请求不一致，已停止解析");
        if (data.state === "error") throw Error("TGX.one 未找到可用内容，请检查公开链接或切回本机解析");
        if (data.state === "entered") {
          stage = "submit", progress("正在通过 TGX.one 查询 X 帖子");
          continue;
        }
        if (data.state === "submitted") {
          stage = "result";
          continue;
        }
        if (data.state !== "ready") {
          last = "";
          continue;
        }
        let snapshot = JSON.stringify(data);
        if (last !== snapshot) {
          last = snapshot, since = Date.now();
          continue;
        }
        if (Date.now() - since >= 1050) return parseTgxResult(ref, data);
      }
      throw Error("TGX.one 未在限定时间内返回可核对的结果，可重试或切回本机解析");
    } finally {
      await closeIfOwned(tab.id, ref.id);
    }
  }
  async function readSiteTab(site, ref, ctx) {
    let { signal, progress, windowId } = ctx, url = ref.openUrl || ref.url;
    if (check(signal), !url.startsWith("https://") || site.normalize(url)?.id !== ref.id) throw Error("来源链接不匹配");
    let tab = await chrome.tabs.create({ windowId, url, active: !1 }), record = { id: ref.id, source: site.id, short: !!ref.short, expires: Date.now() + 45e3 }, state = { ...record, taken: tab.active };
    temp.set(tab.id, state);
    try {
      await chrome.storage.session.set({ [tag(tab.id)]: record }), await chrome.alarms.create("source-cleanup-" + tab.id, { when: record.expires + 1e3 });
      let start = Date.now(), last = "", since = 0, pinned = !1;
      for (progress("正在用当前浏览器读取" + site.name); Date.now() - start < 2e4; ) {
        await delay(350, signal);
        let current2 = await chrome.tabs.get(tab.id).catch(() => null);
        if (!current2 || state.taken || current2.active || current2.pinned || current2.highlighted)
          throw taken(tab.id), stop("来源页面已关闭、跳转或由你接管");
        if (current2.pendingUrl || !current2.url || current2.url === "about:blank") continue;
        if (!destination(current2.url, state)) throw Error("来源已跳转，请核对登录状态和内容链接");
        let route = site.normalize(current2.url);
        if (route.short) continue;
        state.resolved && !pinned && (pinned = !0, await chrome.storage.session.set({ [tag(tab.id)]: { ...record, resolved: state.resolved } }));
        let [reply] = await chrome.scripting.executeScript({
          target: { tabId: tab.id, frameIds: [0] },
          func: readPage,
          args: [site.id, { ...route, href: current2.url }, ctx.redditComments === !0]
        }).catch(() => []);
        if (check(signal), state.taken) throw stop("已离开来源页");
        let data = reply?.result;
        if (data?.state === "restricted" || data?.state === "private") throw Error("页面受限、需要登录或为私有内容，请直接在原网页选择有权分享的资料");
        let identity2 = data?.identity && site.normalize(data.identity);
        if (data?.state === "mismatch" || identity2 && !identity2.short && ["xhs", "douyin", "youtube", "reddit"].includes(site.id) && identity2.id !== route.id)
          throw Error("来源内容编号与链接不一致，未读取其他帖子");
        if (data?.state === "incomplete" && Date.now() - start > 4200) break;
        if (data?.state !== "ready") continue;
        let fingerprint = JSON.stringify(data);
        if (fingerprint !== last) {
          last = fingerprint, since = Date.now();
          continue;
        }
        let wait = data.warnings.length ? 3e3 : ["xhs", "douyin", "wechat"].includes(site.id) ? 1550 : 900;
        if (!(Date.now() - since < wait))
          return { ...data, canonical: route.url };
      }
      throw Object.assign(Error("没有取得可核对的" + site.name + "正文。请检查登录状态，或从原网页右键暂存。"), { code: "page-incomplete" });
    } finally {
      await closeIfOwned(tab.id, ref.id);
    }
  }
  async function fromTab(ref, signal, progress = () => {
  }, windowId) {
    if (check(signal), !samePost(ref.url, ref.id)) throw Error("无效的原帖地址");
    let tab = await chrome.tabs.create({ windowId, url: ref.url, active: !1 }), state = { id: ref.id, taken: tab.active };
    temp.set(tab.id, state);
    try {
      await chrome.storage.session.set({ [tag(tab.id)]: { id: ref.id, expires: Date.now() + 5e4 } }), await chrome.alarms.create("source-cleanup-" + tab.id, { when: Date.now() + 52e3 });
      let previous = "", stable = 0, translationClicked = !1, stage = "", stages = {
        loading: "等待原帖页面加载",
        matching: "正在核对主帖编号",
        empty: "等待主帖正文或媒体",
        ready: "正在核对原帖内容",
        original: "原帖已自动翻译，正在切回原文",
        navigation: "等待原帖页面响应",
        blocked: "暂时无法读取页面"
      }, report = (current2) => {
        stage !== current2 && (stage = current2, progress(stages[current2] || "正在核对原帖"));
      }, deadline = Date.now() + 32e3;
      for (; Date.now() < deadline; ) {
        await delay(400, signal);
        let current2 = await chrome.tabs.get(tab.id).catch(() => null);
        if (current2 && !current2.active && !current2.pinned && /^https:\/\/x\.com\/(?:i\/flow\/login|login)\b/.test(current2.pendingUrl || current2.url))
          throw Error("当前浏览器需要登录 X 后才能读取原帖");
        if (!current2 || state.taken || current2.active || current2.pinned)
          throw taken(tab.id), stop("原帖页面已关闭或已由你接管");
        if (current2.pendingUrl) {
          report("navigation");
          continue;
        }
        if (!samePost(current2.url, ref.id)) throw Error("原帖需要登录、已跳转或无权查看");
        let target = { tabId: tab.id, frameIds: [0] }, [reply] = await chrome.scripting.executeScript({ target, func: readArticle, args: [ref.id, !translationClicked] }).catch(() => []);
        check(signal);
        let data = reply?.result;
        if (data?.state === "login") throw Error("当前浏览器需要登录 X 后才能读取原帖");
        if (data?.state === "restricted") throw Error("原帖被删除、受限或暂时无法显示");
        if (report(data?.state || "blocked"), data?.state === "original") {
          translationClicked = !0;
          continue;
        }
        if (data?.state !== "ready") continue;
        let snapshot = JSON.stringify([data.text, data.author, data.publishedAt, data.media.map((m) => [m.kind, m.url, m.poster, m.duration]), data.quotes, data.warnings]);
        if (snapshot !== previous) {
          previous = snapshot, stable = Date.now();
          continue;
        }
        let videos = data.media.filter((a) => a.kind === "video");
        if (Date.now() - stable < (data.missingPhoto ? 1400 : videos.length ? 1650 : 1e3)) continue;
        let photos = data.media.filter((m) => m.kind === "image" && m.number && (!validateMedia(m.url, "image") || !m.alt));
        photos.length && progress("正在核对 " + photos.length + " 张图片的原始文件");
        for (let m of photos) {
          if (check(signal), state.taken) throw stop("原帖已由你接管");
          let [r] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, documentIds: [reply.documentId] },
            world: "MAIN",
            func: renderedPhoto,
            args: [ref.id, m.number]
          }).catch(() => []);
          validateMedia(r?.result?.url, "image") && (m.url = r.result.url, typeof r.result.alt == "string" && r.result.alt && (m.alt = r.result.alt.slice(0, 2e3)));
        }
        for (let [i, m] of videos.entries()) {
          if (check(signal), state.taken) throw stop("原帖已由你接管");
          if (m.urls.length) continue;
          let [v] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, documentIds: [reply.documentId] },
            world: "MAIN",
            func: playerSources,
            args: [ref.id, m.poster, i]
          }).catch(() => []);
          Array.isArray(v?.result) && (m.urls = v.result.filter((url) => typeof url == "string").slice(0, 6));
        }
        return data;
      }
      throw Object.assign(Error("原帖读取超时（" + (stages[stage] || "等待页面") + "），请打开原帖核对"), { code: "page-timeout" });
    } finally {
      await closeIfOwned(tab.id, ref.id);
    }
  }

  // src/background/vault.js
  var database;
  function open() {
    return database ??= new Promise((resolve, reject) => {
      let r = indexedDB.open("linkcontext-tmp", 1);
      r.onupgradeneeded = () => {
        let files = r.result.createObjectStore("files", { keyPath: "ref" });
        for (let field of ["job", "tab", "expires"]) files.createIndex(field, field);
      }, r.onsuccess = () => resolve(r.result), r.onerror = () => reject(r.error);
    });
  }
  async function run(writable, op) {
    let db = await open();
    return new Promise((resolve, reject) => {
      let t = db.transaction("files", writable ? "readwrite" : "readonly"), request = op(t.objectStore("files"));
      t.oncomplete = () => resolve(request?.result), t.onabort = t.onerror = () => reject(t.error || Error("临时文件操作失败"));
    });
  }
  async function save(blob, ctx, format) {
    let ref = uuid(), { job, owner: owner2, tab } = ctx;
    return await run(!0, (s) => s.put({ ref, job, owner: owner2, tab, blob, xResolver: ctx.source === "x" ? ctx.xResolver : void 0, expires: Date.now() + limits.ttl })), { fileRef: ref, format, mime: blob.type, bytes: blob.size };
  }
  function receipt({ job, owner: owner2, tab, source, savedId, redditComments, xResolver }) {
    return run(!0, (s) => s.add({
      ref: job,
      job,
      owner: owner2,
      tab,
      source,
      savedId,
      xResolver: source === "x" ? xResolver : void 0,
      comments: source === "reddit" && !!redditComments,
      expires: Date.now() + limits.ttl
    }));
  }
  async function isLive(job, ctx, prefs) {
    let r = await run(!1, (s) => s.get(job.id));
    return r && r.job === job.id && r.owner === ctx.owner && r.tab === ctx.tab && r.source === job.source && r.savedId === job.savedId && (r.source !== "reddit" || r.comments === prefs.redditComments) && (r.source !== "x" || (r.xResolver || "local") === prefs.xResolver) && r.expires > Date.now();
  }
  async function load(ref, ctx) {
    let row = await run(!1, (s) => s.get(ref));
    if (!row?.blob || row.job !== ctx.job || row.owner !== ctx.owner || row.tab !== ctx.tab || row.expires <= Date.now())
      throw Error("临时文件已过期或不属于当前页面，请重新读取");
    return row.blob;
  }
  async function cleanup(key2, value, owner2) {
    return run(!0, (s) => {
      let req = s.index(key2).openCursor(value);
      req.onsuccess = () => {
        let c = req.result;
        c && ((!owner2 || c.value.owner === owner2) && c.delete(), c.continue());
      };
    });
  }
  function cleanupResolver(resolver) {
    return run(!0, (s) => {
      let req = s.openCursor();
      req.onsuccess = () => {
        let cursor = req.result;
        cursor && (cursor.value.xResolver === resolver && cursor.delete(), cursor.continue());
      };
    });
  }
  var purgeExpired = () => cleanup("expires", IDBKeyRange.upperBound(Date.now())), purgeAll = () => run(!0, (s) => s.clear()), count = () => run(!1, (s) => s.count());

  // src/background/offscreen.js
  var creating;
  async function ensure() {
    if (!await chrome.offscreen.hasDocument())
      return creating ??= chrome.offscreen.createDocument({
        url: "offscreen/index.html",
        reasons: ["BLOBS"],
        justification: "在本机生成短期媒体缩略图和带时间戳的视频拼图。"
      }).finally(() => {
        creating = null;
      }), creating;
  }
  async function localMedia(op, ref, { job, owner: owner2, tab, signal, source, xResolver }) {
    check(signal), await ensure(), check(signal);
    let send = (operation) => chrome.runtime.sendMessage({ channel: "linkcontext-local-media", op: operation, ref, job, owner: owner2, tab, source, xResolver }), onAbort = () => send("cancel").catch(() => {
    });
    signal.addEventListener("abort", onAbort, { once: !0 });
    try {
      let result = await send(op);
      if (check(signal), !result?.ok) throw Error(result?.error || "本地媒体处理失败");
      return result.value;
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  // src/sources/x-video.js
  async function previewMedia(variant, result, ctx) {
    try {
      result.thumbnail = await localMedia("thumbnail", variant.fileRef, ctx);
    } catch {
      check(ctx.signal);
    }
  }
  async function readVideo(raw, result, ctx, budget, get) {
    let { signal } = ctx, mp4s = (raw.urls || []).filter((u) => ctx.xResolver === "tgx" ? tgxVideo(u) : validateMedia(u, "video"));
    try {
      let mp4 = await get(mp4s, "video", "mp4");
      ctx.progress("正在本机制作时间戳拼图");
      let { preview: thumb, variant } = await localMedia("frames", mp4.fileRef, ctx);
      result.variants.push(variant), result.thumbnail = thumb, budget.remaining -= variant.bytes;
    } catch (e) {
      check(signal), result.problem = result.variants.length ? "无法生成取帧图，" + failure(e) : "未取得 MP4，" + failure(e);
    }
    if (!result.thumbnail && validateMedia(raw.poster, "image"))
      try {
        let poster = await get([raw.poster], "image", "cover");
        await previewMedia(poster, result, ctx), result.variants.some((v) => v.format === "mp4") || (result.problem = "仅封面，未取得原视频。请手动选择。");
      } catch {
        check(signal);
      }
  }

  // src/background/images.js
  async function jpeg(blob, width, height, dimensions) {
    let image = await createImageBitmap(blob);
    try {
      dimensions && (dimensions.width = image.width, dimensions.height = image.height);
      let scale = Math.min(1, width / image.width, height / image.height), canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale))), ctx = canvas.getContext("2d", { alpha: !1 });
      return ctx.fillStyle = "#f2f4f8", ctx.fillRect(0, 0, canvas.width, canvas.height), ctx.drawImage(image, 0, 0, canvas.width, canvas.height), await canvas.convertToBlob({ type: "image/jpeg", quality: width > 240 ? 0.92 : 0.78 });
    } finally {
      image.close();
    }
  }
  var stillPoster = (blob) => jpeg(blob, 1920, 1920);
  async function imageThumbnail(blob, dimensions) {
    let small = await jpeg(blob, 240, 300, dimensions), bytes = new Uint8Array(await small.arrayBuffer()), binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return "data:image/jpeg;base64," + btoa(binary);
  }

  // src/sources/x.js
  function entities(text) {
    let known = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—" };
    return text.replace(/&(\w+|#\d+|#x[0-9a-f]+);/gi, (full, key2) => {
      if (Object.hasOwn(known, key2)) return known[key2];
      if (key2[0] !== "#") return full;
      let num = key2[1] === "x" ? parseInt(key2.slice(2), 16) : parseInt(key2.slice(1), 10);
      return num >= 0 && num <= 1114111 ? String.fromCodePoint(num) : full;
    });
  }
  function parseEmbed(data, id) {
    let target = normalizeX(data?.url), html = typeof data?.html == "string" ? data.html : "";
    if (!target || target.id !== id || !html || data.type !== "rich") return null;
    let p = html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || "", anchor = [...html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].find((m) => normalizeX(m[1])?.id === id);
    if (!anchor) return null;
    let media = /pic\.(?:twitter|x)\.com\//i.test(p), text = entities(p.replace(/<a\b[^>]*>pic\.(?:twitter|x)\.com\/[^<]*<\/a>/gi, "").replace(/<br\s*\/?>/gi, `
`).replace(/<[^>]+>/g, "")).trim(), handle2 = new URL(target.url).pathname.split("/")[1], publishedAt = entities(anchor[2]).trim(), partial = media || !text || /…|\.\.\.|<a\s|(?:https?:\/\/)?t\.co\//i.test(p);
    return {
      url: target.url,
      author: [data.author_name, "@" + handle2].filter(Boolean).join(" "),
      publishedAt,
      text,
      media: [],
      quotes: [],
      warnings: [],
      partial,
      hasMedia: media
    };
  }
  function cleanQuote(q) {
    return { url: normalizeX(q.url)?.url || "", author: String(q.author || "").slice(0, 240), text: String(q.text || "").slice(0, 35e3) };
  }
  async function getAsset(raw, index, ctx, budget) {
    let { signal } = ctx, result = { id: "m" + index, kind: raw.kind, alt: String(raw.alt || "").slice(0, 2e3), variants: [] };
    async function get(urls, kind, format) {
      let last;
      for (let url of [...new Set(urls)].slice(0, 4)) {
        check(signal);
        try {
          let blob = await fetchMedia(url, kind, signal, budget.remaining, ctx.xResolver);
          check(signal);
          let v = await save(blob, ctx, format);
          return budget.remaining -= blob.size, result.variants.push(v), v;
        } catch (e) {
          last = e, check(signal);
        }
      }
      throw last || Error("原帖缺少可读取的媒体地址");
    }
    if (raw.kind === "image") {
      try {
        let photo = await get(photoCandidates(raw.url), "image", "original");
        await previewMedia(photo, result, ctx);
      } catch (e) {
        result.problem = "图片读取失败，" + failure(e);
      }
      return result;
    }
    return Number.isSafeInteger(raw.duration) && raw.duration > 0 && raw.duration <= 86400 && (result.duration = raw.duration), await readVideo(raw, result, ctx, budget, get), result;
  }
  var xSource = {
    ...xRule,
    async extract(url, signal, ctx) {
      let ref = normalizeX(url);
      if (!ref) throw Error("不支持的 X 链接");
      let remote = ctx.xResolver === "tgx", data;
      if (remote) data = await readTgxTab(ref, ctx);
      else try {
        ctx.progress("正在用当前浏览器的 X 登录态读取原帖"), data = await fromTab(ref, signal, ctx.progress, ctx.windowId), data.text.endsWith("…") && data.warnings.push("正文以省略号结尾，请核对是否完整");
      } catch (e) {
        if (check(signal), e.code !== "page-timeout") throw e;
        ctx.progress("本机页面超时，正在检查 X 公开摘要");
        let embed;
        try {
          embed = parseEmbed(await fetchPublic(ref.id, signal), ref.id);
        } catch {
          check(signal);
        }
        if (!embed?.text) throw e;
        data = embed, data.warnings.push(e.message + "。仅获取 X 的公开摘要，正文、引用帖或媒体可能缺失。");
      }
      check(signal);
      let item = {
        id: ref.id,
        url: ref.url,
        text: data.text,
        author: data.author,
        publishedAt: data.publishedAt,
        quotes: data.quotes.map(cleanQuote),
        assets: [],
        warnings: [...new Set(data.warnings)]
      };
      remote && (item.resolver = "tgx");
      let budget = { remaining: limits.total };
      for (let [i, raw] of data.media.entries())
        check(signal), ctx.progress("正在读取媒体 " + (i + 1) + " / " + data.media.length), item.assets.push(await getAsset(raw, i, ctx, budget));
      if (check(signal), !item.text && !item.quotes.length && !item.assets.length) throw Error("原帖内容不可用");
      return item;
    }
  };

  // src/sources/extract.js
  function validSiteImage(source, value) {
    if (!source || typeof value != "string" || value.length > 4096 || !value.startsWith("https://")) return null;
    let u;
    try {
      u = new URL(value);
    } catch {
      return null;
    }
    if (u.port || u.username || u.password || /[\0-\x1f\\]|%2f|%5c|%00/i.test(value.split("?")[0]) || !source.images.some((domain) => domain.startsWith("*.") ? u.hostname.endsWith(domain.slice(1)) : u.hostname === domain) || u.hostname === "github.com" && !/^\/user-attachments\/assets\/[a-f0-9-]{20,60}$/i.test(u.pathname) || u.hostname === "raw.githubusercontent.com" && !/^\/[\w.-]+\/[\w.-]+\/[^/]+\/.*\.(?:jpe?g|png|webp|gif|avif)$/i.test(u.pathname)) return null;
    let path;
    try {
      path = decodeURIComponent(u.pathname);
    } catch {
      return null;
    }
    return /\.(?:html?|svg|js|mjs|php|m4v|mp\d|webm|mov|m3u\d|ts|mpd|flv)(?:[!/@~.;]|$)/i.test(path) || [...u.searchParams].some(([key2, v]) => /^(?:format|type|mime|ext|fm)$/i.test(key2) && /^(?:video|audio|m4v|mp\d|webm|mov|m3u\d|ts|mpd|flv)\b/i.test(v)) ? null : (u.hash = "", u.href);
  }
  function githubAPI(r) {
    let root = "https://api.github.com/repos/" + r.repo;
    return r.kind === "readme" ? root + "/readme" : r.kind === "issues" || r.kind === "pull" ? root + (r.kind === "pull" ? "/pulls/" : "/issues/") + r.num : root + "/contents/" + r.path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(r.branch);
  }
  async function githubPublic(ref, signal) {
    let bytes = await fetchLimited(githubAPI(ref), ["application/json"], 2097152, signal, 1e4), data = JSON.parse(await bytes.text()), text = "", title = ref.repo, author = ref.repo.split("/")[0], publishedAt = "", warnings = [], media = [];
    if (ref.kind === "issues" || ref.kind === "pull") {
      if (String(data.number) !== ref.num || data.html_url?.toLowerCase() !== ref.url.toLowerCase()) throw Error("GitHub 资源编号不匹配");
      title = String(data.title || ""), text = String(data.body || ""), author = data.user?.login || "", publishedAt = data.created_at || "";
    } else {
      if (data.type !== "file" || data.encoding !== "base64" || typeof data.content != "string" || !data.content || ref.kind === "blob" && data.path !== ref.path) throw Error("GitHub 文件未完整返回");
      let buffer = Uint8Array.from(atob(data.content), (s) => s.charCodeAt(0));
      if (data.size !== buffer.length || buffer.includes(0)) throw Error("仅支持完整的文本文件");
      if (text = new TextDecoder("utf-8", { fatal: !0 }).decode(buffer), title += " · " + data.path, ref.range) {
        let lines = text.split(`
`);
        if (ref.range[1] > lines.length) throw Error("代码行号超出文件范围");
        title += " · L" + ref.range.join("–L"), text = lines.slice(ref.range[0] - 1, ref.range[1]).join(`
`);
      }
    }
    if (text.length > 6e4 && warnings.push("文件超过 60000 字符，已截断"), ref.kind !== "blob")
      for (let m of text.slice(0, 6e4).matchAll(/!\[([^\]\n]{0,250})\]\(([^ )\n]{1,2048})/g)) {
        if (media.length === 32) {
          warnings.push("图片较多，只读取前 32 张");
          break;
        }
        try {
          let url = new URL(m[2], "https://raw.githubusercontent.com/" + ref.repo + "/HEAD/").href;
          media.push({ kind: "image", url, alt: m[1] });
        } catch {
          warnings.push("一张配图无法核对来源");
        }
      }
    return { text: text.slice(0, 6e4), title, author, publishedAt, warnings, quotes: [], media };
  }
  async function assetOf(site, raw, index, ctx, budget) {
    let video = raw.kind === "video", asset = { id: "m" + index, kind: video ? "video" : "image", variants: [], alt: String(raw.alt || "").slice(0, 1e3) };
    if (video && (asset.posterOnly = !0, Number.isSafeInteger(raw.duration) && (asset.duration = raw.duration), !raw.poster))
      return asset;
    try {
      let src = validSiteImage(site, video ? raw.poster : raw.url);
      if (!src) throw Error("图片域名或路径不在此来源的授权范围");
      let blob = await fetchLimited(src, ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"], Math.min(limits.image, budget.remaining), ctx.signal, 14e3), header = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
      if (!validHeader(header, blob.type)) throw Error("文件与声明的图片格式不符");
      if ((video || blob.type === "image/avif") && (blob = await stillPoster(blob)), blob.size > Math.min(limits.image, budget.remaining)) throw Error("文件超过本机处理上限");
      check(ctx.signal);
      let dimensions = {}, thumbnail = await imageThumbnail(blob, dimensions);
      if (["douyin", "xhs"].includes(site.id) && Math.min(dimensions.width, dimensions.height) <= 4)
        throw Error("该位置仅返回占位图片");
      if (check(ctx.signal), blob.size > budget.remaining) throw Error("图片合计超过本机处理上限");
      budget.remaining -= blob.size;
      try {
        asset.variants.push(await save(blob, ctx, video ? "cover" : "original"));
      } catch (e) {
        throw budget.remaining += blob.size, e;
      }
      Object.assign(asset, { thumbnail, ...dimensions });
    } catch (e) {
      check(ctx.signal), video ? asset.posterUnavailable = !0 : asset.problem = "图片读取失败，" + failure(e);
    }
    return asset;
  }
  async function extract(site, url, signal, ctx) {
    let ref = site.normalize(ctx.openUrl || url);
    if (!ref || ref.url !== url) throw Error("请核对" + site.name + "链接");
    let data;
    try {
      data = await readSiteTab(site, ref, ctx);
    } catch (e) {
      if (check(signal), site.id !== "github" || e.code !== "page-incomplete") throw e;
      ctx.progress("网页未完整显示，正在核对 GitHub 公开接口"), data = await githubPublic(ref, signal);
    }
    let item = {
      id: ref.id,
      url: ref.url,
      title: data.title || "",
      author: data.author || "",
      text: data.text || "",
      publishedAt: data.publishedAt || "",
      quotes: data.quotes,
      assets: [],
      warnings: [...new Set(data.warnings)]
    };
    data.canonical && data.canonical !== ref.url && site.normalize(data.canonical) && (item.canonical = data.canonical);
    let budget = { remaining: limits.total }, album = ["xhs", "douyin"].includes(site.id), batch = album ? 3 : 1;
    album && data.expected && (item.expectedImages = data.expected);
    for (let i = 0; i < data.media.length; i += batch) {
      check(signal);
      let group = data.media.slice(i, i + batch);
      ctx.progress("正在核对媒体 " + (i + 1) + (group.length > 1 ? "–" + (i + group.length) : "") + " / " + data.media.length);
      let result = await Promise.allSettled(group.map((raw, j) => assetOf(site, raw, i + j, ctx, budget)));
      check(signal);
      for (let row of result) {
        if (row.status === "rejected") throw row.reason;
        item.assets.push(row.value);
      }
    }
    if (!(item.text || item.assets.length || item.title)) throw Error("未取得可供附加的资料");
    return item;
  }
  var siteSources = siteRules.map((site) => ({ ...site, extract: (url, signal, ctx) => extract(site, url, signal, ctx) }));

  // src/background/targets.js
  var queue = Promise.resolve();
  function refreshTargets() {
    let update = async () => {
      let registered = await chrome.scripting.getRegisteredContentScripts(), prefs = await getSettings();
      for (let site of moreTargets) {
        let id = "lc-" + site.id, enabled = active(prefs, site.id) && await chrome.permissions.contains({ origins: site.origins }), prev = registered.find((r) => r.id === id);
        if (enabled) {
          let rule = { id, matches: site.origins, runAt: "document_start", js: ["content.js"], persistAcrossSessions: !0 };
          prev ? prev.matches.slice().sort().join() !== site.origins.slice().sort().join() && await chrome.scripting.updateContentScripts([rule]) : await chrome.scripting.registerContentScripts([rule]);
        } else prev && await chrome.scripting.unregisterContentScripts({ ids: [id] });
      }
    };
    return queue = queue.catch(() => {
    }).then(update), queue;
  }

  // src/background/shelf.js
  var key = "lc-shelf", maxItems = 8, owner = "local-shelf", fileScope = (id) => ({ job: id, owner, tab: -1 }), kinds = { page: "网页正文", selection: "选中文字", image: "选中图片" }, notify = () => {
  }, queue2 = Promise.resolve();
  function serial(action) {
    return queue2 = queue2.catch(() => {
    }).then(action), queue2;
  }
  function citation(url) {
    let u = safePage(url);
    if (!u) throw Error("只支持普通网页");
    let known = normalizeX(url) || siteRules.map((r) => r.normalize(url)).find(Boolean);
    return known ? known.url : (u.search = "", u.hash = "", u.href);
  }
  async function replace(rows, discard = []) {
    await chrome.storage.session.set({ [key]: rows }), await Promise.all(discard.map((item) => cleanup("job", item.id, owner))), await chrome.action.setBadgeText({ text: rows.length ? String(rows.length) : "" }), rows.length && !await chrome.alarms.get("linkcontext-expire") && await chrome.alarms.create("linkcontext-expire", { periodInMinutes: 1 }), notify();
  }
  async function current() {
    let all = (await chrome.storage.session.get(key))[key] || [], now = Date.now(), kept = all.filter((row) => row.expires > now);
    return kept.length !== all.length && await replace(kept, all.filter((r) => r.expires <= now)), kept;
  }
  var listShelf = () => serial(async () => (await current()).map(({ id, title, url, kind, text, expires, thumb, bytes }) => ({ id, title, url, kind: kinds[kind], excerpt: text.slice(0, 170), expires, thumb, bytes }))), removeShelf = (id) => serial(async () => {
    if (id !== "all" && !isId(id)) throw Error("暂存编号无效");
    let rows = await current(), drop = (row) => id === "all" || row.id === id;
    return await replace(rows.filter((row) => !drop(row)), rows.filter(drop)), !0;
  }), hasShelf = (id) => serial(async () => (await current()).some((r) => r.id === id)), copyShelf = (id, ctx) => serial(async () => {
    let record = (await current()).find((i) => i.id === id);
    if (!record) throw Error("暂存资料已移除或过期，请重新选取");
    check(ctx.signal);
    let { title, url, text, kind, variant, thumb, warnings } = record, item = { id, url, text, title, author: kinds[kind], quotes: [], warnings, assets: [] };
    if (variant) {
      let blob = await load(variant.fileRef, fileScope(id));
      check(ctx.signal);
      let copy = await save(blob, ctx, "original");
      item.assets.push({ id: "m0", kind: "image", variants: [copy], thumbnail: thumb, alt: "手动选取的静态图片" });
    }
    return item;
  });
  async function collectHere(url, kind, src) {
    if (location.href !== url || document.visibilityState === "hidden") return { error: "页面刚刚切换，请重试" };
    let title = (document.title || location.hostname).slice(0, 320);
    if (kind === "selection") {
      let selection = getSelection();
      return !selection?.rangeCount || selection.isCollapsed ? { error: "请先选中网页正文" } : selection.anchorNode?.parentElement?.closest('input,textarea,[contenteditable=true],[role="textbox"]') ? { error: "请在网页正文中选择文字" } : { title, text: selection.toString().trim().slice(0, 60001) };
    }
    if (kind === "image") {
      let img = Array.from(document.images).find((el) => [el.currentSrc, el.src].includes(src) && el.complete && el.naturalWidth && el.getClientRects().length);
      if (!img || !img.naturalHeight) return { error: "没有找到已加载的原图，请直接在图片上右键" };
      if (img.naturalWidth * img.naturalHeight > 4e7) return { error: "图片尺寸过大，请选择较小图片" };
      let canvas = document.createElement("canvas"), scale = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)), canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      let ctx = canvas.getContext("2d"), render = (node) => (ctx.drawImage(node, 0, 0, canvas.width, canvas.height), canvas.toDataURL("image/webp", 0.96)), data = "";
      try {
        data = render(img);
      } catch {
        if (!src.startsWith("https://")) return { error: "原站不允许读取此图，可在暂存页手动选择本地图片" };
        canvas.width = canvas.width;
        try {
          let resp = await fetch(src, { credentials: "omit", mode: "cors", redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(9e3) });
          if (!resp.ok || !/^image\/(png|jpe?g|webp|avif|gif)\b/i.test(resp.headers.get("content-type") || "") || Number(resp.headers.get("content-length")) > 12 * 1024 * 1024) throw Error();
          let reader = resp.body.getReader(), parts2 = [], total = 0;
          try {
            for (; ; ) {
              let { done, value } = await reader.read();
              if (done) break;
              if (total += value.length, total > 12 * 1024 * 1024) throw Error();
              parts2.push(value);
            }
          } finally {
            await reader.cancel().catch(() => {
            });
          }
          let bitmap = await createImageBitmap(new Blob(parts2, { type: resp.headers.get("content-type") }));
          try {
            data = render(bitmap);
          } finally {
            bitmap.close();
          }
        } catch {
          return { error: "原站不允许读取此图，可在暂存页手动选择本地图片" };
        }
      }
      return data.length > 16 * 1024 * 1024 ? { error: "所选图片过大" } : { title: img.alt?.slice(0, 240) || title, text: "", image: data };
    }
    let candidates = [...document.querySelectorAll('main article,article,[role="article"],#js_content,.markdown-body,main,[role="main"]')].filter((el) => el.getClientRects().length && !el.closest("aside,nav,[hidden],[inert]")), root = candidates.find((el) => el.matches('article,[role="article"],#js_content,.markdown-body') && el.innerText.trim().length >= 120) || candidates[0] || document.body, parts = [], length = 0, visit = (n) => {
      if (length > 6e4) return;
      if (n.nodeType === 3) {
        parts.push(n.data), length += n.length;
        return;
      }
      if (n.nodeType !== 1 || n.matches('input,textarea,form,button,select,nav,aside,footer,script,style,template,noscript,dialog,svg,iframe,canvas,[contenteditable],[aria-hidden=true],[role="navigation"],[role="textbox"],[hidden],[inert]')) return;
      let style = getComputedStyle(n);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return;
      let block = /^(?:DIV|SECTION|BR|P|LI|UL|OL|PRE|BLOCKQUOTE|TR|H[1-6])$/.test(n.tagName);
      block && parts.push(`
`);
      for (let child of n.childNodes) visit(child);
      block && parts.push(`
`);
    };
    return visit(root), { title, text: parts.join("").replace(/\r/g, "").replace(/[ \t]+\n/g, `
`).replace(/\n{3,}/g, `

`).trim().slice(0, 60001), truncated: length > 6e4 };
  }
  async function imageBlob(data) {
    let hit = typeof data == "string" && data.length <= 17825792 && data.match(/^data:(image\/(?:jpeg|png|webp|gif|avif));base64,([a-zA-Z0-9+/=]+)$/);
    if (!hit) throw Error("仅支持 12 MiB 以内的静态图片");
    let bytes = Uint8Array.from(atob(hit[2]), (c) => c.charCodeAt(0));
    if (bytes.length > 12 * 1024 * 1024 || !validHeader(bytes, hit[1])) throw Error("图片格式不符或大小超过 12 MiB");
    let blob = new Blob([bytes], { type: hit[1] });
    return hit[1] === "image/webp" || hit[1] === "image/gif" || hit[1] === "image/avif" ? stillPoster(blob) : blob;
  }
  function keep(kind, url, payload) {
    return serial(async () => {
      let rows = await current();
      if (rows.length >= maxItems) throw Error("暂存已满，请先移除一项");
      let id = uuid(), text = String(payload.text || "").trim();
      if (!text && !payload.image) throw Error("未找到可暂存的正文，请尝试选择文字");
      let record = {
        id,
        kind,
        url,
        title: String(payload.title || "").slice(0, 320),
        text: text.slice(0, 6e4),
        expires: Date.now() + limits.ttl,
        warnings: text.length > 6e4 || payload.truncated ? ["仅暂存前 60000 个字符，请核对原文"] : []
      };
      if (payload.image) {
        let blob = await imageBlob(payload.image);
        record.thumb = await imageThumbnail(blob), record.bytes = blob.size, record.variant = await save(blob, fileScope(id), "original");
      }
      try {
        await replace([...rows, record]);
      } catch (e) {
        throw await cleanup("job", id, owner), e;
      }
      return id;
    });
  }
  var keepLocalImage = (title, image) => keep("image", "", { title, image });
  async function capture(info, tab) {
    let kind = String(info.menuItemId).slice(3);
    if (!Object.hasOwn(kinds, kind) || !tab?.active || tab.incognito || info.editable || info.frameId > 0 || !safePage(info.pageUrl)) throw Error("请在普通网页正文中使用暂存");
    let [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, func: collectHere, args: [info.pageUrl, kind, info.srcUrl || ""] });
    if (!r?.result || r.result.error) throw Error(r?.result?.error || "此页无法读取");
    let current2 = await chrome.tabs.get(tab.id);
    if (!current2.active || current2.url !== info.pageUrl) throw Error("页面已切换，暂存已取消");
    return keep(kind, citation(info.pageUrl), r.result);
  }
  function flash(url, text) {
    if (url !== location.href) return;
    let host = document.createElement("div");
    host.style.cssText = "position:fixed;right:22px;top:20px;z-index:2147483647;pointer-events:none";
    let root = host.attachShadow({ mode: "closed" }), note = document.createElement("div");
    note.style.cssText = "background:#1e2431;color:white;border-radius:12px;padding:12px 17px;font:14px/1.6 system-ui;max-width:340px;box-shadow:0 6px 24px #0002", note.textContent = "LinkContext · " + text, note.setAttribute("role", "status"), root.append(note), document.documentElement.append(host), setTimeout(() => host.remove(), 3600);
  }
  function installShelf(callback) {
    notify = callback, chrome.runtime.onInstalled.addListener(async () => {
      await chrome.contextMenus.removeAll();
      for (let [id, name] of Object.entries(kinds))
        chrome.contextMenus.create({ id: "lc-" + id, title: "暂存" + name, contexts: [id], documentUrlPatterns: ["https://*/*", "http://*/*"] });
      await removeShelf("all");
    }), chrome.runtime.onStartup.addListener(() => removeShelf("all")), chrome.contextMenus.onClicked.addListener(async (info, tab) => {
      if (!String(info.menuItemId).startsWith("lc-")) return;
      let message;
      try {
        await capture(info, tab), message = "已暂存，15 分钟内可在提问框旁选用";
      } catch (e) {
        message = e.message?.startsWith("Cannot access") ? "无法读取此页面" : String(e.message).slice(0, 125);
      }
      tab?.id && await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: flash, args: [info.pageUrl || "", message] }).catch(() => {
      });
    });
  }

  // src/background/worker.js
  var extractors = new Map([xSource, ...siteSources].map((adapter) => [adapter.id, adapter])), jobs = /* @__PURE__ */ new Map(), committed = /* @__PURE__ */ new Set(), boot = uuid(), options = chrome.runtime.getURL("options/index.html");
  trackSourceTabs();
  installShelf(() => {
    notifyPermissions("shelf").catch(() => {
    }), chrome.runtime.sendMessage({ channel: "linkcontext-event", type: "shelf" }).catch(() => {
    });
  });
  chrome.action.onClicked.addListener((tab) => {
    let site = !tab.incognito && tab.url?.startsWith("https://") && targets.find((t) => t.match(new URL(tab.url)));
    if (!site || !Number.isInteger(tab.id)) return chrome.runtime.openOptionsPage();
    chrome.tabs.create({ url: options + "#attach?site=" + site.id + "&tab=" + tab.id });
  });
  chrome.runtime.onStartup.addListener(() => purgeAll());
  chrome.runtime.onInstalled.addListener(() => purgeAll());
  chrome.runtime.onStartup.addListener(() => refreshTargets());
  chrome.runtime.onInstalled.addListener(() => refreshTargets());
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name.startsWith("source-cleanup-") && await closeStaleTabs(), alarm.name === "linkcontext-expire") {
      await purgeExpired();
      let clips = await listShelf();
      !jobs.size && !clips.length && !await count() && (await chrome.alarms.clear("linkcontext-expire"), !jobs.size && await chrome.offscreen.hasDocument() && await chrome.offscreen.closeDocument().catch(() => {
      }));
    }
  });
  function identity(sender) {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.documentId || !Number.isInteger(sender.tab?.id)) throw Error("页面身份不符");
    let url = new URL(sender.url), target = targets.find((t) => t.match(url)), admin = sender.url.split(/[?#]/)[0] === options;
    if (!admin && (!target || sender.origin !== url.origin)) throw Error("仅允许已注册平台或本扩展管理页");
    return { tab: sender.tab.id, windowId: sender.tab.windowId, owner: sender.documentId, admin, target };
  }
  function checkTarget(ctx, prefs) {
    if (!ctx.admin && !active(prefs, ctx.target.id)) throw Error("当前附加规则已停用");
  }
  async function verifyTarget(c) {
    if (!c.admin && c.target.optional && !await chrome.permissions.contains({ origins: c.target.origins })) throw Error("当前平台未授权");
  }
  function sourceFor(id) {
    let src = sources.find((s) => s.id === id);
    if (!src) throw Error("未注册的获取规则");
    return src;
  }
  var allowed = (src, prefs) => chrome.permissions.contains({ origins: sourceOrigins(src, prefs) });
  function checkResolver(m, prefs) {
    if (m.source === "x" && (m.xResolver ?? "local") !== prefs.xResolver) throw Error("X 解析方式已切换，请重新读取");
  }
  var jobKey = (c, job) => c.tab + "-" + c.owner + "-" + job;
  function tell(c, msg) {
    let obj = { channel: "linkcontext-event", ...msg };
    (c.admin ? chrome.runtime.sendMessage({ ...obj, owner: c.owner }) : chrome.tabs.sendMessage(c.tab, obj, { documentId: c.owner })).catch(() => {
    });
  }
  async function read(m, c) {
    if (!isId(m.job)) throw Error("读取任务编号不符");
    let local = m.source === "shelf";
    if (local && (!isId(m.savedId) || c.admin)) throw Error("暂存编号无效");
    let src = local ? null : sourceFor(m.source), ref = src?.normalize(m.url);
    if (!local && (!ref || ref.url !== m.url || !src.match(m.url))) throw Error("来源链接无效");
    let extra = m.openUrl && src?.normalize(m.openUrl);
    if (m.openUrl && (!extra?.openUrl || extra.openUrl !== m.openUrl || extra.url !== ref.url || extra.id !== ref.id)) throw Error("分享链接与来源不匹配");
    let key2 = jobKey(c, m.job);
    if (jobs.has(key2) || jobs.size >= 12 || [...jobs.values()].filter((e) => e.owner === c.owner).length >= limits.maxLinks) throw Error("读取任务过多，请稍后重试");
    let ctrl = new AbortController(), signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(145e3)]), ctx = {
      ...c,
      job: m.job,
      ctrl,
      signal,
      source: m.source,
      progress: (message) => tell(c, { type: "progress", job: m.job, message })
    };
    jobs.set(key2, ctx);
    try {
      let prefs = await getSettings();
      if (checkResolver(m, prefs), ctx.xResolver = prefs.xResolver, await verifyTarget(c), ctx.openUrl = extra?.openUrl, ctx.redditComments = prefs.redditComments, checkTarget(c, prefs), !local && !active(prefs, src.id)) throw Error("获取规则已停用");
      if (!local && !await allowed(src, prefs)) return { permission: !0 };
      check(signal), await chrome.alarms.get("linkcontext-expire") || await chrome.alarms.create("linkcontext-expire", { periodInMinutes: 1 }), local && (ctx.savedId = m.savedId);
      let item = local ? await copyShelf(m.savedId, ctx) : await extractors.get(src.id).extract(ref.url, signal, ctx);
      if (check(signal), !local && (item.id !== ref.id || item.url !== ref.url)) throw Error("来源编号不一致");
      return await receipt(ctx), check(signal), { item };
    } catch (e) {
      throw await cleanup("job", m.job, c.owner), signal.reason || e;
    } finally {
      jobs.delete(key2);
    }
  }
  async function part(m, c) {
    if (!isId(m.job) || !isId(m.ref) || !Number.isSafeInteger(m.offset) || m.offset < 0 || m.offset % limits.part !== 0) throw Error("分块参数不正确");
    let blob = await load(m.ref, { ...c, job: m.job });
    if (m.offset >= blob.size) throw Error("临时文件偏移错误");
    let bytes = new Uint8Array(await blob.slice(m.offset, m.offset + limits.part).arrayBuffer()), binary = "";
    for (let n = 0; n < bytes.length; n += 8192) binary += String.fromCharCode(...bytes.subarray(n, n + 8192));
    return btoa(binary);
  }
  async function cancel(m, c) {
    if (!isId(m.job)) throw Error("任务编号不正确");
    jobs.get(jobKey(c, m.job))?.ctrl.abort(stop()), await cleanup("job", m.job, c.owner);
  }
  async function preflight(m, c) {
    if (c.admin || !isId(m.action) || !Array.isArray(m.jobs) || m.jobs.length === 0 || m.jobs.length > limits.maxLinks) throw Error("操作来源无效");
    let prefs = await getSettings(), tab = await chrome.tabs.get(c.tab);
    if (await verifyTarget(c), checkTarget(c, prefs), !tab.active || tab.discarded || !c.target.match(new URL(tab.url))) throw Error("已离开当前标签页");
    if (m.auto && effective(prefs, c.target.id).mode !== "auto") throw Error("已切换到确认模式");
    if (m.preference !== effective(prefs, c.target.id).presentation || m.fallbackInline !== prefs.fallbackInline) throw Error("资料附加形式已更改，请重新核对");
    if (m.boot && m.boot !== boot) throw Error("后台已中断。请核对草稿后重试，不会自动重新上传。");
    for (let j of m.jobs) {
      if (!isId(j.id) || !await isLive(j, c, prefs)) throw Error("资料已过期或不属于此页面，请重新读取");
      if (j.source === "shelf") {
        if (!await hasShelf(j.savedId)) throw Error("暂存资料已移除或过期");
      } else if (!active(prefs, j.source) || !await allowed(sourceFor(j.source), prefs)) throw Error("获取规则已停用或授权已撤销");
    }
    if (m.commit) {
      if (m.boot !== boot || committed.has(m.action)) throw Error("发送操作已失效或重复，请核对对话");
      committed.add(m.action);
    }
    return { boot, action: m.action };
  }
  async function probe(m, c) {
    if (!c.admin) throw Error("仅能从管理页检查");
    let target = targets.find((t) => t.id === m.id);
    if (!target) throw Error("附加规则不存在");
    if (Number.isInteger(m.tabId)) {
      let tab = await chrome.tabs.get(m.tabId).catch(() => null);
      if (!tab?.url || tab.incognito || !target.match(new URL(tab.url))) throw Error("页面已关闭、跳转或临时授权已结束。请在目标页重新点击扩展图标。");
      let result2 = (await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files: ["probe.js"] }).catch(() => null))?.[0]?.result;
      if (result2?.id !== target.id) throw Error("无法检查此页。请在目标页重新点击扩展图标。");
      return result2;
    }
    let tabs = await chrome.tabs.query({ url: target.origins }), result;
    for (let tab of tabs.sort((a, b) => b.lastAccessed - a.lastAccessed))
      try {
        let answer = await chrome.tabs.sendMessage(tab.id, { channel: "linkcontext-event", type: "probe" }, { frameId: 0 });
        if (answer?.id === target.id && (result = answer, result.found))
          return result;
      } catch {
      }
    if (result) return result;
    throw Error(tabs.length ? "请刷新对应平台页面，待输入框出现后再检查。" : "请先在此浏览器中打开 " + target.name + " 的提问页面。");
  }
  async function handle(m, c) {
    if (["shelf", "removeShelf", "shelfCount"].includes(m.type)) {
      if (checkTarget(c, await getSettings()), await verifyTarget(c), m.type === "removeShelf") return removeShelf(m.savedId);
      let rows = await listShelf();
      return m.type === "shelf" ? rows : rows.length;
    }
    switch (m.type) {
      case "saveImage":
        if (!c.admin) throw Error("仅可从管理页暂存本地图片");
        return keepLocalImage(m.name, m.image);
      case "refreshTargets":
        if (!c.admin) throw Error("仅可在设置页更新平台");
        return await refreshTargets(), !0;
      case "read":
        return read(m, c);
      case "cancel":
        return cancel(m, c);
      case "part":
        return part(m, c);
      case "preflight":
        return preflight(m, c);
      case "probe":
        return probe(m, c);
      case "authorize": {
        let src = sourceFor(m.source), prefs = await getSettings();
        if (checkResolver(m, prefs), !active(prefs, src.id)) throw Error("获取规则已停用");
        try {
          return await chrome.permissions.request({ origins: sourceOrigins(src, prefs) });
        } catch {
          return await chrome.tabs.create({ url: options + "#get" }), !1;
        }
      }
      case "options":
        return chrome.tabs.create({ url: options + "#attach" }).then(() => !0);
      default:
        throw Error("不支持的请求");
    }
  }
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    if (m?.channel === "linkcontext")
      try {
        let ctx = identity(sender);
        return handle(m, ctx).then((value) => respond({ ok: !0, value }), (e) => respond({ ok: !1, error: failure(e) })), !0;
      } catch (e) {
        respond({ ok: !1, error: failure(e) });
      }
  });
  chrome.tabs.onRemoved.addListener((tab) => {
    for (let job of jobs.values()) job.tab === tab && job.ctrl.abort(stop());
    cleanup("tab", tab).catch(() => {
    });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    let prefs = preferences(changes.settings.newValue), previous = preferences(changes.settings.oldValue);
    previous.xResolver !== prefs.xResolver && cleanupResolver(previous.xResolver).catch(() => {
    }), refreshTargets().catch(() => {
    });
    for (let job of jobs.values())
      job.source === "x" && job.xResolver !== prefs.xResolver && job.ctrl.abort(stop("X 解析方式已切换，请重新读取")), job.source === "reddit" && job.redditComments !== (prefs?.redditComments === !0) && job.ctrl.abort(stop("评论选项已改变，请重新读取")), (!active(prefs, job.source) || !job.admin && !active(prefs, job.target.id)) && job.ctrl.abort(stop("规则已停用"));
  });
  chrome.permissions.onRemoved.addListener((permissions) => {
    if (permissions.origins?.length && permissions.origins.every((o) => tgxOrigins.includes(o))) {
      for (let job of jobs.values()) job.source === "x" && job.xResolver === "tgx" && job.ctrl.abort(stop("TGX.one 站点权限已移除"));
      cleanupResolver("tgx").catch(() => {
      }), notifyPermissions("tgx-revoked");
      return;
    }
    refreshTargets().catch(() => {
    });
    let removedPlatforms = targets.filter((t) => t.optional && t.origins.some((o) => permissions.origins?.includes(o))).map((t) => t.id);
    removedPlatforms.length && chrome.storage.local.set({ removedPlatforms }).then(() => chrome.storage.local.remove("removedPlatforms")).catch(() => {
    });
    for (let job of jobs.values()) job.ctrl.abort(stop("站点权限已移除"));
    cleanup("tab", IDBKeyRange.lowerBound(0)).catch(() => {
    }), notifyPermissions("revoked");
  });
  chrome.permissions.onAdded.addListener(() => {
    refreshTargets().catch(() => {
    }), notifyPermissions("permission");
  });
  async function notifyPermissions(type) {
    let tabs = await chrome.tabs.query({ url: targets.flatMap((t) => t.origins) });
    for (let tab of tabs)
      chrome.tabs.sendMessage(tab.id, { channel: "linkcontext-event", type }, { frameId: 0 }).catch(() => {
      });
  }
})();
