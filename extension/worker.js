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
    const [, handle2, id] = hit;
    return { id, url: "https://x.com/" + handle2 + "/status/" + id };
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
  var active = (prefs, id) => prefs?.enabled?.[id] !== false;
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
  function effective(prefs, id) {
    const local = prefs.overrides[id];
    const mode = ["ask", "confirm", "auto"].includes(local?.mode) ? local.mode : prefs.global;
    const trigger = local?.trigger === "send" || local?.trigger === "paste" ? local.trigger : prefs.trigger;
    const presentation = ["inline", "markdown"].includes(local?.presentation) ? local.presentation : prefs.presentation;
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
    check(signal);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort);
        resolve();
      }, ms);
      function abort() {
        clearTimeout(timer);
        reject(signal.reason ?? stop());
      }
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  function failure(e) {
    if (e?.name === "TimeoutError") return "读取超时，请稍后重试";
    if (e?.message?.includes("Extension context invalidated")) return "扩展已重新加载，请刷新当前页面";
    if (/message (?:port|channel)|Receiving end|Could not establish|connection/i.test(e?.message)) return "扩展后台已中断，请重试。不会自动重新上传。";
    return String(e?.message || "操作失败，请重试").slice(0, 230);
  }
  var uuid = () => crypto.randomUUID();
  var isId = (x) => typeof x === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
  var MB = 1024 * 1024;
  var limits = { image: 20 * MB, video: 96 * MB, document: 8 * MB, total: 128 * MB, part: 384 * 1024, ttl: 15 * 60 * 1e3, maxLinks: 8 };

  // src/background/network.js
  function validateMedia(value, kind) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (typeof value !== "string" || url.protocol !== "https:" || url.username || url.password || url.port || value.length > 2048) return null;
    if (/%2f|%5c|%00/i.test(url.pathname)) return null;
    if (kind === "image") url.pathname = url.pathname.replace(/:(?:orig|large|medium|small|thumb)$/, "");
    if (kind === "video") {
      if (url.hostname !== "video.twimg.com" || !/^\/(ext_tw_video|amplify_video|tweet_video)\/[a-zA-Z0-9_./-]+\.mp4$/i.test(url.pathname)) return null;
    } else if (url.hostname !== "pbs.twimg.com" || !/^\/(media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\/[a-zA-Z0-9_./-]+$/.test(url.pathname)) return null;
    url.hash = "";
    return url.href;
  }
  function photoCandidates(value) {
    const valid = validateMedia(value, "image");
    if (!valid) return [];
    const u = new URL(valid);
    const ext = u.pathname.match(/\.([a-zA-Z]+)$/)?.[1];
    if (ext) {
      u.pathname = u.pathname.slice(0, -ext.length - 1);
      u.searchParams.set("format", ext.toLowerCase());
    }
    u.searchParams.set("name", "orig");
    return [.../* @__PURE__ */ new Set([u.href, valid])];
  }
  function validHeader(b, mime) {
    const has = (s, i = 0) => [...s].every((c, n) => b[n + i] === c.charCodeAt(0));
    if (mime === "image/jpeg") return b[0] === 255 && b[1] === 216 && b[2] === 255;
    if (mime === "image/png") return b[0] === 137 && has("PNG\r\n\n", 1);
    if (mime === "image/gif") return has("GIF89a") || has("GIF87a");
    if (mime === "image/webp") return has("RIFF") && has("WEBP", 8);
    if (mime === "video/mp4") return has("ftyp", 4) && !["avif", "heic", "mif1"].some((tag2) => has(tag2, 8));
    return false;
  }
  async function fetchLimited(url, types, max, signal, timeout) {
    check(signal);
    const combined = AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
    const response = await fetch(url, { signal: combined, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store" });
    if (!response.ok || !response.body) throw Error("来源请求失败（" + response.status + "）");
    const mime = response.headers.get("content-type")?.split(";")[0].toLowerCase().trim();
    if (!types.includes(mime)) {
      await response.body.cancel();
      throw Error("来源返回的文件类型不受支持");
    }
    const reader = response.body.getReader();
    const parts = [];
    let total = 0;
    function ensureSize(n) {
      if (n > max) throw Error("文件超过本地处理上限");
    }
    try {
      ensureSize(Number(response.headers.get("content-length")));
      while (true) {
        check(combined);
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        ensureSize(total);
        parts.push(value);
      }
      if (!total) throw Error("来源返回空文件");
      return new Blob(parts, { type: mime });
    } finally {
      await reader.cancel().catch(() => {
      });
    }
  }
  async function fetchPublic(id, signal) {
    if (typeof id !== "string" || !/^\d{1,32}$/.test(id)) throw Error("帖子编号无效");
    const url = new URL("https://publish.x.com/oembed");
    url.search = new URLSearchParams({ url: "https://x.com/i/status/" + id, omit_script: "true", dnt: "true", hide_thread: "true" }).toString();
    const data = await fetchLimited(url.href, ["application/json"], 512 * 1024, signal, 11e3);
    return JSON.parse(await data.text());
  }
  async function fetchMedia(value, kind, signal, budget = limits.total) {
    const url = validateMedia(value, kind);
    if (!url) throw Error("已阻止来源范围外的媒体地址");
    const isMp4 = kind === "video";
    const blob = await fetchLimited(
      url,
      isMp4 ? ["video/mp4"] : ["image/jpeg", "image/webp", "image/gif", "image/png"],
      Math.min(isMp4 ? limits.video : limits.image, budget),
      signal,
      isMp4 ? 55e3 : 2e4
    );
    if (!validHeader(new Uint8Array(await blob.slice(0, 16).arrayBuffer()), blob.type)) throw Error("媒体格式与文件内容不符");
    return blob;
  }

  // src/sources/x-dom.js
  function readArticle(id, showOriginal = true) {
    const findId = (href) => {
      try {
        const u = new URL(href, location.href);
        if (u.origin !== "https://x.com") return null;
        return u.pathname.match(/^\/(?:\w+|i\/web)\/status\/(\d+)(?:\/|$)/)?.[1];
      } catch {
        return null;
      }
    };
    if (findId(location.href) !== id) return { state: "away" };
    const articles = document.querySelectorAll('article[data-testid="tweet"],article[role="article"]');
    const primary = (el) => el.closest("article") && !el.closest('[data-testid="quoteTweet"],[data-testid="quotedTweet"],div[role="link"],[aria-hidden=true]');
    const visible = (el) => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    let main, time, handle2;
    let state = articles.length ? "matching" : "loading";
    for (const article of articles) {
      if (!visible(article) || article.parentElement.closest("article")) continue;
      const ownTime = [...article.querySelectorAll("time[datetime]")].find((t) => primary(t) && t.closest("article") === article && findId(t.closest("a[href]")?.href) === id);
      if (!ownTime) continue;
      if (article.closest('[data-testid="placementTracking"]')) continue;
      main = article;
      time = ownTime;
      handle2 = new URL(time.closest("a").href).pathname.split("/")[1];
      break;
    }
    if (!main) {
      const login = document.querySelector('[data-testid="LoginForm_Login_Button"],form[action*="/login"] input:not([type=hidden]),[role="dialog"] input[autocomplete="username"],[role="dialog"] a[href*="/i/flow/login"]');
      if (visible(login)) return { state: "login" };
      const error = document.querySelector("main [data-testid=error-detail],main [data-testid=emptyState],main [data-testid=errorBoundary]");
      if (visible(error)) return { state: "restricted" };
      return { state };
    }
    function str(el) {
      if (!el) return "";
      const clone = el.cloneNode(true);
      for (const img of clone.querySelectorAll("img[alt]")) img.replaceWith(document.createTextNode(img.alt));
      for (const br of clone.querySelectorAll("br")) br.replaceWith(document.createTextNode("\n"));
      for (const ignore of clone.querySelectorAll("[aria-hidden=true],script,style,[data-testid=tweet-text-show-more-link]")) ignore.remove();
      for (const a of clone.querySelectorAll("a[href]")) {
        const label = a.textContent;
        if (/^https?:\/\//.test(a.title) && label.includes("…")) a.textContent = a.title;
      }
      return clone.textContent.trim();
    }
    const own = (selector) => [...main.querySelectorAll(selector)].filter((n) => primary(n) && n.closest("article") === main);
    const original = own("button,[role=button]").find((b) => visible(b) && /^(显示原文|查看原文|顯示原文|查看原始貼文|Show original|View original)$/i.test(b.innerText.trim()) && !b.closest("[data-testid=tweetText]"));
    if (original && showOriginal) {
      original.click();
      return { state: "original" };
    }
    const textNode = own("[data-testid=tweetText]")[0];
    const nameNode = own('[data-testid="User-Name"]')[0];
    const authorName = (nameNode?.innerText || "").split(/\n|@/)[0].trim();
    const author = (authorName + " @" + handle2).trim();
    const text = str(textNode);
    const warnings = [];
    if (original) warnings.push("当前页面显示的是平台译文，无法确认原文");
    if (own('[data-testid=tweet-text-show-more-link],a[href$="/analytics/extended"]')[0] || textNode && textNode.scrollHeight > textNode.clientHeight + 5 && getComputedStyle(textNode).overflow === "hidden") warnings.push("原帖正文可能被截断");
    const longArticle = own('[data-testid="twitterArticleReadView"],[data-testid="twitterArticleRichTextView"],[data-testid="longformRichTextComponent"]')[0];
    const articleText = longArticle?.innerText?.trim() || "";
    if (own('[data-testid="article-cover-image"],[data-testid="articlePreview"]')[0] && !articleText) warnings.push("仅检测到文章预览，长文可能不完整");
    const quotes = [];
    const quoteRoots = /* @__PURE__ */ new Set();
    for (const el of main.querySelectorAll('[data-testid="quoteTweet"],[data-testid="quotedTweet"],div[role="link"],article')) {
      if (!el.querySelector('[data-testid="tweetText"],[data-testid="User-Name"]') || [...quoteRoots].some((q2) => q2.contains(el))) continue;
      quoteRoots.add(el);
      const link = [...el.querySelectorAll("a[href]")].find((a) => findId(a.href) && findId(a.href) !== id);
      const source = link?.href?.split("?")[0] || "";
      const q = { url: source, author: el.querySelector('[data-testid="User-Name"]')?.innerText?.split("\n").slice(0, 2).join(" ") || "", text: str(el.querySelector('[data-testid="tweetText"]')) };
      if (q.text || q.author || q.url) quotes.push(q);
      if (!q.text || !q.url || el.querySelector("[data-testid=tweet-text-show-more-link]")) warnings.push("引用帖正文或出处未完整显示");
    }
    const media = [], seen = /* @__PURE__ */ new Set();
    const add = (key, asset) => {
      if (key && !seen.has(key)) {
        seen.add(key);
        media.push(asset);
      }
    };
    const ownMedia = (n) => n.closest("article") === main && !n.closest('[data-testid="card.wrapper"],[data-testid="Tweet-User-Avatar"],[data-testid="tweetText"]') && ![...quoteRoots].some((q) => q.contains(n));
    const photoNumber = (el) => {
      const a = el.closest("a[href]");
      return a && findId(a.href) === id ? a.pathname.match(/\/photo\/(\d+)\/?$/)?.[1] : null;
    };
    function photoData(root) {
      const nodes = [root, ...root.querySelectorAll('img,picture source,[role=img],[style*="background"],[data-testid=tweetPhoto]')];
      let url = "", alt = "";
      const valid = (src) => /^https:\/\/pbs\.twimg\.com\/media\//i.test(src || "");
      for (const el of nodes) {
        if (!ownMedia(el)) continue;
        const label = el.alt || el.getAttribute("aria-label") || "";
        if (label && !/^(image|图像|图片|相片|照片|photo|媒体)$/i.test(label) && label.length > alt.length) alt = label;
        const imgSrc = [el.currentSrc, el.src, el.getAttribute("data-src"), el.srcset?.split(" ")[0]].find(valid);
        if (imgSrc) url = imgSrc;
        if (!url) {
          const bg = (el.style.backgroundImage || getComputedStyle(el).backgroundImage).match(/url\(["']?(https:\/\/pbs\.twimg\.com\/media\/[^"')\s]+)/i);
          if (bg) url = bg[1];
        }
      }
      return { url, alt };
    }
    const candidates = main.querySelectorAll('a[href*="/photo/"],[data-testid="tweetPhoto"],[data-testid="videoPlayer"],[data-testid="videoComponent"],video,img[src*="pbs.twimg.com/media/"]');
    let missingPhoto = false;
    for (const node of candidates) {
      if (!ownMedia(node)) continue;
      const a = node.closest("a[href]");
      if (a && findId(a.href) && findId(a.href) !== id) continue;
      const number = photoNumber(node);
      if (number) {
        const key = "photo:" + number;
        if (seen.has(key)) continue;
        const { url, alt } = photoData(a);
        if (!url) missingPhoto = true;
        add(key, { kind: "image", url, alt, number });
        continue;
      }
      if (!primary(node) || node.matches("a")) continue;
      const video = node.matches("video") ? node : node.querySelector("video");
      if (video || node.matches("[data-testid=videoComponent],[data-testid=videoPlayer]")) {
        const wrap = node.closest("[data-testid=videoComponent],[data-testid=tweetPhoto]") || node;
        const poster = video?.poster || wrap.querySelector('img[src*="_video_thumb"]')?.src || "";
        const src = video?.currentSrc || video?.src || "";
        const url = /^https:\/\/video\.twimg\.com\//.test(src) ? src : "";
        add(poster || url || wrap, { kind: "video", poster, urls: url ? [url] : [], alt: video?.getAttribute("aria-description") || "" });
      } else {
        if (node.querySelector('a[href*="/photo/"],[data-testid=videoComponent],[data-testid=videoPlayer]')) continue;
        const { url, alt } = photoData(node);
        if (url) add(url.split("?")[0], { kind: "image", url, alt });
        else if (node.matches("[data-testid=tweetPhoto]") && !node.closest("[data-testid=videoComponent],[data-testid=videoPlayer]")) {
          missingPhoto = true;
          add(node, { kind: "image", url: "", alt });
        }
      }
    }
    const numbered = [...main.querySelectorAll('a[href*="/photo/"]')].filter(ownMedia).map(photoNumber).filter(Boolean);
    const indices = new Set(numbered);
    if (indices.size > media.filter((m) => m.kind === "image").length || indices.size && !media.some((m) => m.kind === "video") && [...indices].some((n) => Number(n) > indices.size)) {
      warnings.push("检测到原帖图片未完整加载，请核对媒体数量");
    }
    if (own('[data-testid="sensitiveMediaWarning"],[data-testid="sensitiveMediaWarningBox"]')[0]) {
      warnings.push("原站未显示受限媒体，请到原帖核对");
      media.length = 0;
    }
    if (!text && !articleText && !media.length && !quotes.length) return { state: "empty" };
    if (media.length > 4 && !articleText) warnings.push("媒体数量异常，请核对原帖");
    const content = articleText.length > text.length ? articleText : text;
    if (content.length > 6e4) warnings.push("超长正文已截断，请核对原帖");
    return {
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
    const main = [...document.querySelectorAll("article")].find((a) => {
      return [...a.querySelectorAll("time")].some((el) => el.closest("article") === a && !el.closest('div[role="link"],[data-testid="quoteTweet"],[data-testid="quotedTweet"]') && el.closest("a")?.pathname.split("/status/")[1]?.split("/")[0] === id);
    });
    if (!main) return [];
    const videoNodes = [...main.querySelectorAll("video")].filter((n) => n.closest("article") === main && !n.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]"));
    const video = poster ? videoNodes.find((n) => n.poster === poster) : videoNodes[position];
    const player = video || [...main.querySelectorAll('[data-testid="videoPlayer"]')].filter((n) => !n.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]"))[position];
    if (!player) return [];
    const seen = /* @__PURE__ */ new Set(), urls = /* @__PURE__ */ new Map();
    const allowed2 = ["video_info", "videoInfo", "variants", "media", "mediaEntity", "mediaDetails", "mediaInfo", "video", "videoConfig", "sources", "source", "videoVariants", "config", "src", "playback", "playbackInfo", "entity", "item", "content", "track", "tracks", "mediaMetadata"];
    function visit(obj, depth = 0) {
      if (!obj || depth > 6 || typeof obj !== "object" || seen.has(obj) || seen.size > 300) return;
      seen.add(obj);
      if (Array.isArray(obj)) {
        for (const o of obj.slice(0, 16)) visit(o, depth + 1);
        return;
      }
      if (obj.media_url_https && poster && obj.media_url_https.split("?")[0].replace(/\.\w+$/, "") !== poster.split("?")[0].replace(/\.\w+$/, "")) return;
      const url = obj.url || obj.src;
      if (typeof url === "string" && /^https:\/\/video\.twimg\.com\/[^\s?#]+\.mp4(\?|$)/i.test(url)) urls.set(url, Number(obj.bitrate) || 0);
      for (const k of allowed2) visit(obj[k], depth + 1);
    }
    for (let el = player; el && el !== main; el = el.parentElement) {
      const keys = Object.keys(el);
      const pk = keys.find((k) => k.startsWith("__reactProps$"));
      if (pk) visit(el[pk]);
      const fk = keys.find((k) => k.startsWith("__reactFiber$"));
      if (fk) {
        let fiber = el[fk];
        for (let i = 0; i < 18 && fiber && fiber.stateNode !== main; i++, fiber = fiber.return) {
          const p = fiber.memoizedProps;
          if (p?.tweet?.id_str === id) {
            const media = p.tweet.extended_entities?.media;
            if (Array.isArray(media)) visit(media.filter((m) => m.type === "video" || m.type === "animated_gif")[position]);
          }
          if (p?.tweet || p?.conversation) break;
          visit(p);
        }
      }
    }
    return [...urls.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 6);
  }
  function renderedPhoto(id, number) {
    if (location.origin !== "https://x.com" || location.pathname.split("/status/")[1]?.split("/")[0] !== id) return null;
    if (!/^[1-9]\d?$/.test(number)) return null;
    const suffix = "/status/" + id + "/photo/" + number;
    const anchor = [...document.querySelectorAll('article a[href*="/photo/"]')].find((el) => {
      if (!el.pathname.endsWith(suffix) || el.origin !== location.origin || el.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet],[data-testid=tweetText]")) return false;
      const article2 = el.closest("article");
      return article2 && [...article2.querySelectorAll("time")].some((t) => t.closest("a")?.pathname.endsWith("/status/" + id) && !t.closest("div[role=link],[data-testid=quoteTweet],[data-testid=quotedTweet]"));
    });
    if (!anchor) return null;
    const article = anchor.closest("article");
    if (article.querySelector('[data-testid="sensitiveMediaWarning"],[data-testid="sensitiveMediaWarningBox"]')) return null;
    const urls = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Set();
    const valid = (url) => typeof url === "string" && /^https:\/\/pbs\.twimg\.com\/media\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9]+)?(?:[?:]|$)/.test(url) && url.length <= 2048;
    function visit(obj, depth = 0) {
      if (!obj || typeof obj !== "object" || seen.has(obj) || depth > 5 || seen.size > 220) return;
      seen.add(obj);
      if (Array.isArray(obj)) {
        const exact = obj.filter((o) => o?.expanded_url?.split("?")[0]?.endsWith(suffix));
        const photo = exact[0] || obj[Number(number) - 1];
        if (photo) visit(photo, depth + 1);
        return;
      }
      if (obj.expanded_url && /\/status\/\d+\/(?:photo|video)\//.test(obj.expanded_url) && !obj.expanded_url.split("?")[0].endsWith(suffix)) return;
      for (const source of [obj.media_url_https, obj.mediaUrlHttps, obj.mediaUrl, obj.imageURL, obj.src, obj.uri, obj.url]) {
        if (!valid(source)) continue;
        const key = source.split(/[?]/)[0].replace(/:\w+$/, "").replace(/\.\w+$/, "");
        const alt = [obj.ext_alt_text, obj.alt_text, obj.altText, obj.alt, obj.accessibilityLabel].find((a) => typeof a === "string" && a.length > 1);
        if (!urls.has(key) || alt) urls.set(key, { url: source, alt: alt?.slice(0, 2e3) || "" });
      }
      for (const k of ["media", "mediaEntity", "mediaDetails", "mediaInfo", "entity", "item", "photo", "image", "source", "asset", "content", "imageData", "data"]) visit(obj[k], depth + 1);
    }
    for (let el = anchor; el && el !== article; el = el.parentElement) {
      const keys = Object.keys(el);
      const props = keys.find((k) => k.startsWith("__reactProps$"));
      if (props) visit(el[props]);
      const fk = keys.find((k) => k.startsWith("__reactFiber$"));
      if (!fk) continue;
      let fiber = el[fk];
      for (let depth = 0; fiber && depth < 24 && fiber.stateNode !== article; depth++, fiber = fiber.return) {
        const props2 = fiber.memoizedProps;
        if (props2?.tweet) {
          if (props2.tweet.id_str === id) visit(props2.tweet.extended_entities?.media);
          break;
        }
        if (props2?.conversation) break;
        visit(props2);
      }
    }
    return urls.size === 1 ? [...urls.values()][0] : null;
  }

  // src/background/source-tab.js
  var temp = /* @__PURE__ */ new Map();
  var tag = (id) => "source-" + id;
  function samePost(url, id) {
    return url?.startsWith("https://x.com/") && normalizeX(url)?.id === id;
  }
  function taken(tabId) {
    const state = temp.get(tabId);
    if (state) state.taken = true;
    chrome.storage.session.remove(tag(tabId)).catch(() => {
    });
  }
  function trackSourceTabs() {
    chrome.tabs.onActivated.addListener(({ tabId }) => taken(tabId));
    chrome.tabs.onUpdated.addListener((id, change) => {
      const state = temp.get(id);
      if (state && (change.url && !samePost(change.url, state.id) || change.pinned === true)) taken(id);
    });
    chrome.tabs.onRemoved.addListener((id) => taken(id));
  }
  async function closeIfOwned(tabId, id) {
    try {
      const tab = await chrome.tabs.get(tabId);
      const record = (await chrome.storage.session.get(tag(tabId)))[tag(tabId)];
      if (!record || record.id !== id || tab.active || tab.pinned || tab.highlighted || temp.get(tabId)?.taken) return;
      if (!samePost(tab.pendingUrl || tab.url, id)) return;
      await chrome.tabs.remove(tabId);
    } catch {
    } finally {
      temp.delete(tabId);
      await chrome.storage.session.remove(tag(tabId));
    }
  }
  async function closeStaleTabs() {
    const records = await chrome.storage.session.get(null);
    for (const [key, entry] of Object.entries(records)) {
      if (key.startsWith("source-") && entry.expires <= Date.now()) await closeIfOwned(Number(key.slice(7)), entry.id);
    }
  }
  async function fromTab(ref, signal, progress = () => {
  }, windowId) {
    check(signal);
    if (!samePost(ref.url, ref.id)) throw Error("无效的原帖地址");
    const tab = await chrome.tabs.create({ windowId, url: ref.url, active: false });
    const state = { id: ref.id, taken: tab.active };
    temp.set(tab.id, state);
    try {
      await chrome.storage.session.set({ [tag(tab.id)]: { id: ref.id, expires: Date.now() + 5e4 } });
      await chrome.alarms.create("source-cleanup-" + tab.id, { when: Date.now() + 52e3 });
      let previous = "", stable = 0, translationClicked = false, stage = "";
      const stages = {
        loading: "等待原帖页面加载",
        matching: "正在核对主帖编号",
        empty: "等待主帖正文或媒体",
        ready: "正在核对原帖内容",
        original: "原帖已自动翻译，正在切回原文",
        navigation: "等待原帖页面响应",
        blocked: "暂时无法读取页面"
      };
      const report = (current) => {
        if (stage !== current) {
          stage = current;
          progress(stages[current] || "正在核对原帖");
        }
      };
      const deadline = Date.now() + 32e3;
      while (Date.now() < deadline) {
        await delay(400, signal);
        const current = await chrome.tabs.get(tab.id).catch(() => null);
        if (current && !current.active && !current.pinned && /^https:\/\/x\.com\/(?:i\/flow\/login|login)\b/.test(current.pendingUrl || current.url)) {
          throw Error("当前浏览器需要登录 X 后才能读取原帖");
        }
        if (!current || state.taken || current.active || current.pinned) {
          taken(tab.id);
          throw stop("原帖页面已关闭或已由你接管");
        }
        if (current.pendingUrl) {
          report("navigation");
          continue;
        }
        if (!samePost(current.url, ref.id)) throw Error("原帖需要登录、已跳转或无权查看");
        const target = { tabId: tab.id, frameIds: [0] };
        const [reply] = await chrome.scripting.executeScript({ target, func: readArticle, args: [ref.id, !translationClicked] }).catch(() => []);
        check(signal);
        const data = reply?.result;
        if (data?.state === "login") throw Error("当前浏览器需要登录 X 后才能读取原帖");
        if (data?.state === "restricted") throw Error("原帖被删除、受限或暂时无法显示");
        report(data?.state || "blocked");
        if (data?.state === "original") {
          translationClicked = true;
          continue;
        }
        if (data?.state !== "ready") continue;
        const snapshot = JSON.stringify([data.text, data.author, data.publishedAt, data.media.map((m) => [m.kind, m.url, m.poster]), data.quotes, data.warnings]);
        if (snapshot !== previous) {
          previous = snapshot;
          stable = Date.now();
          continue;
        }
        const videos = data.media.filter((a) => a.kind === "video");
        if (Date.now() - stable < (data.missingPhoto ? 1400 : videos.length ? 1650 : 1e3)) continue;
        const photos = data.media.filter((m) => m.kind === "image" && m.number && (!validateMedia(m.url, "image") || !m.alt));
        if (photos.length) progress("正在核对 " + photos.length + " 张图片的原始文件");
        for (const m of photos) {
          check(signal);
          if (state.taken) throw stop("原帖已由你接管");
          const [r] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, documentIds: [reply.documentId] },
            world: "MAIN",
            func: renderedPhoto,
            args: [ref.id, m.number]
          }).catch(() => []);
          if (validateMedia(r?.result?.url, "image")) {
            m.url = r.result.url;
            if (typeof r.result.alt === "string" && r.result.alt) m.alt = r.result.alt.slice(0, 2e3);
          }
        }
        for (const [i, m] of videos.entries()) {
          check(signal);
          if (state.taken) throw stop("原帖已由你接管");
          if (m.urls.length) continue;
          const [v] = await chrome.scripting.executeScript({
            target: { tabId: tab.id, documentIds: [reply.documentId] },
            world: "MAIN",
            func: playerSources,
            args: [ref.id, m.poster, i]
          }).catch(() => []);
          if (Array.isArray(v?.result)) m.urls = v.result.filter((url) => typeof url === "string").slice(0, 6);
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
      const r = indexedDB.open("linkcontext-tmp", 1);
      r.onupgradeneeded = () => {
        const files = r.result.createObjectStore("files", { keyPath: "ref" });
        for (const field of ["job", "tab", "expires"]) files.createIndex(field, field);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async function run(writable, op) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction("files", writable ? "readwrite" : "readonly");
      const request = op(t.objectStore("files"));
      t.oncomplete = () => resolve(request?.result);
      t.onabort = t.onerror = () => reject(t.error || Error("临时文件操作失败"));
    });
  }
  async function save(blob, ctx, format) {
    const ref = uuid();
    const { job, owner, tab } = ctx;
    await run(true, (s) => s.put({ ref, job, owner, tab, blob, expires: Date.now() + limits.ttl }));
    return { fileRef: ref, format, mime: blob.type, bytes: blob.size };
  }
  function receipt({ job, owner, tab, source }) {
    return run(true, (s) => s.add({ ref: job, job, owner, tab, source, expires: Date.now() + limits.ttl }));
  }
  async function isLive(job, ctx) {
    const r = await run(false, (s) => s.get(job.id));
    return r && r.job === job.id && r.owner === ctx.owner && r.tab === ctx.tab && r.source === job.source && r.expires > Date.now();
  }
  async function load(ref, ctx) {
    const row = await run(false, (s) => s.get(ref));
    if (!row?.blob || row.job !== ctx.job || row.owner !== ctx.owner || row.tab !== ctx.tab || row.expires <= Date.now()) {
      throw Error("临时文件已过期或不属于当前页面，请重新读取");
    }
    return row.blob;
  }
  async function cleanup(key, value, owner) {
    return run(true, (s) => {
      const req = s.index(key).openCursor(value);
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          if (!owner || c.value.owner === owner) c.delete();
          c.continue();
        }
      };
    });
  }
  var purgeExpired = () => cleanup("expires", IDBKeyRange.upperBound(Date.now()));
  var purgeAll = () => run(true, (s) => s.clear());
  var count = () => run(false, (s) => s.count());

  // src/background/offscreen.js
  var creating;
  async function ensure() {
    if (await chrome.offscreen.hasDocument()) return;
    creating ??= chrome.offscreen.createDocument({
      url: "offscreen/index.html",
      reasons: ["BLOBS"],
      justification: "在本机生成短期媒体缩略图和带时间戳的视频拼图。"
    }).finally(() => {
      creating = null;
    });
    return creating;
  }
  async function localMedia(op, ref, { job, owner, tab, signal }) {
    check(signal);
    await ensure();
    check(signal);
    const send = (operation) => chrome.runtime.sendMessage({ channel: "linkcontext-local-media", op: operation, ref, job, owner, tab });
    const onAbort = () => send("cancel").catch(() => {
    });
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const result = await send(op);
      check(signal);
      if (!result?.ok) throw Error(result?.error || "本地媒体处理失败");
      return result.value;
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  // src/sources/x.js
  function entities(text) {
    const known = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—" };
    return text.replace(/&(\w+|#\d+|#x[0-9a-f]+);/gi, (full, key) => {
      if (Object.hasOwn(known, key)) return known[key];
      if (key[0] !== "#") return full;
      const num = key[1] === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      return num >= 0 && num <= 1114111 ? String.fromCodePoint(num) : full;
    });
  }
  function parseEmbed(data, id) {
    const target = normalizeX(data?.url);
    const html = typeof data?.html === "string" ? data.html : "";
    if (!target || target.id !== id || !html || data.type !== "rich") return null;
    const p = html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || "";
    const anchor = [...html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].find((m) => normalizeX(m[1])?.id === id);
    if (!anchor) return null;
    const media = /pic\.(?:twitter|x)\.com\//i.test(p);
    const text = entities(p.replace(/<a\b[^>]*>pic\.(?:twitter|x)\.com\/[^<]*<\/a>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
    const handle2 = new URL(target.url).pathname.split("/")[1];
    const publishedAt = entities(anchor[2]).trim();
    const partial = media || !text || /…|\.\.\.|<a\s|(?:https?:\/\/)?t\.co\//i.test(p);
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
    const { signal } = ctx;
    const result = { id: "m" + index, kind: raw.kind, alt: String(raw.alt || "").slice(0, 2e3), variants: [] };
    async function get(urls, kind, format) {
      let last;
      for (const url of [...new Set(urls)].slice(0, 4)) {
        check(signal);
        try {
          const blob = await fetchMedia(url, kind, signal, budget.remaining);
          check(signal);
          const v = await save(blob, ctx, format);
          budget.remaining -= blob.size;
          result.variants.push(v);
          return v;
        } catch (e) {
          last = e;
          check(signal);
        }
      }
      throw last || Error("原帖缺少可读取的媒体地址");
    }
    const preview = async (variant) => {
      try {
        result.thumbnail = await localMedia("thumbnail", variant.fileRef, ctx);
      } catch {
        check(signal);
      }
    };
    if (raw.kind === "image") {
      try {
        const photo = await get(photoCandidates(raw.url), "image", "original");
        await preview(photo);
      } catch (e) {
        result.problem = "图片读取失败，" + failure(e);
      }
      return result;
    }
    const mp4s = raw.urls.filter((u) => validateMedia(u, "video"));
    try {
      const mp4 = await get(mp4s, "video", "mp4");
      ctx.progress("正在本机制作时间戳拼图");
      const { preview: thumb, variant } = await localMedia("frames", mp4.fileRef, ctx);
      result.variants.push(variant);
      result.thumbnail = thumb;
      budget.remaining -= variant.bytes;
    } catch (e) {
      check(signal);
      result.problem = result.variants.length ? "无法生成取帧图，" + failure(e) : "未取得 MP4，" + failure(e);
    }
    if (!result.thumbnail && validateMedia(raw.poster, "image")) {
      try {
        const poster = await get([raw.poster], "image", "cover");
        await preview(poster);
        if (!result.variants.some((v) => v.format === "mp4")) result.problem = "仅封面，未取得原视频。请手动选择。";
      } catch {
        check(signal);
      }
    }
    return result;
  }
  var xSource = {
    ...xRule,
    async extract(url, signal, ctx) {
      const ref = normalizeX(url);
      if (!ref) throw Error("不支持的 X 链接");
      ctx.progress("正在用当前浏览器的 X 登录态读取原帖");
      let data;
      try {
        data = await fromTab(ref, signal, ctx.progress, ctx.windowId);
        if (data.text.endsWith("…")) data.warnings.push("正文以省略号结尾，请核对是否完整");
      } catch (e) {
        check(signal);
        if (e.code !== "page-timeout") throw e;
        ctx.progress("本机页面超时，正在检查 X 公开摘要");
        let embed;
        try {
          embed = parseEmbed(await fetchPublic(ref.id, signal), ref.id);
        } catch {
          check(signal);
        }
        if (!embed?.text) throw e;
        data = embed;
        data.warnings.push(e.message + "。仅获取 X 的公开摘要，正文、引用帖或媒体可能缺失。");
      }
      check(signal);
      const item = {
        id: ref.id,
        url: ref.url,
        text: data.text,
        author: data.author,
        publishedAt: data.publishedAt,
        quotes: data.quotes.map(cleanQuote),
        assets: [],
        warnings: [...new Set(data.warnings)]
      };
      const budget = { remaining: limits.total };
      for (const [i, raw] of data.media.entries()) {
        check(signal);
        ctx.progress("正在读取媒体 " + (i + 1) + " / " + data.media.length);
        item.assets.push(await getAsset(raw, i, ctx, budget));
      }
      check(signal);
      if (!item.text && !item.quotes.length && !item.assets.length) throw Error("原帖内容不可用");
      return item;
    }
  };

  // src/background/worker.js
  var extractors = new Map([xSource].map((adapter) => [adapter.id, adapter]));
  var jobs = /* @__PURE__ */ new Map();
  var committed = /* @__PURE__ */ new Set();
  var boot = uuid();
  var options = chrome.runtime.getURL("options/index.html");
  trackSourceTabs();
  chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
  chrome.runtime.onStartup.addListener(() => purgeAll());
  chrome.runtime.onInstalled.addListener(() => purgeAll());
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name.startsWith("source-cleanup-")) await closeStaleTabs();
    if (alarm.name === "linkcontext-expire") {
      await purgeExpired();
      if (!jobs.size && !await count()) {
        await chrome.alarms.clear("linkcontext-expire");
        if (!jobs.size && await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument().catch(() => {
        });
      }
    }
  });
  function identity(sender) {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.documentId || !Number.isInteger(sender.tab?.id)) throw Error("页面身份不符");
    const url = new URL(sender.url);
    const target = targets.find((t) => t.match(url));
    const admin = sender.url.split(/[?#]/)[0] === options;
    if (!admin && (!target || sender.origin !== url.origin)) throw Error("仅允许已注册平台或本扩展管理页");
    return { tab: sender.tab.id, windowId: sender.tab.windowId, owner: sender.documentId, admin, target };
  }
  function checkTarget(ctx, prefs) {
    if (!ctx.admin && !active(prefs, ctx.target.id)) throw Error("当前附加规则已停用");
  }
  function sourceFor(id) {
    const src = sources.find((s) => s.id === id);
    if (!src) throw Error("未注册的获取规则");
    return src;
  }
  var allowed = (src) => chrome.permissions.contains({ origins: src.origins });
  var jobKey = (c, job) => c.tab + "-" + c.owner + "-" + job;
  function tell(c, msg) {
    const obj = { channel: "linkcontext-event", ...msg };
    const response = c.admin ? chrome.runtime.sendMessage({ ...obj, owner: c.owner }) : chrome.tabs.sendMessage(c.tab, obj, { documentId: c.owner });
    response.catch(() => {
    });
  }
  async function read(m, c) {
    if (!isId(m.job)) throw Error("读取任务编号不符");
    const src = sourceFor(m.source);
    const ref = src.normalize(m.url);
    if (!ref || ref.url !== m.url || !src.match(m.url)) throw Error("来源链接无效");
    const key = jobKey(c, m.job);
    if (jobs.has(key) || jobs.size >= 12 || [...jobs.values()].filter((e) => e.owner === c.owner).length >= limits.maxLinks) throw Error("读取任务过多，请稍后重试");
    const ctrl = new AbortController();
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(145e3)]);
    const ctx = {
      ...c,
      job: m.job,
      ctrl,
      signal,
      source: m.source,
      progress: (message) => tell(c, { type: "progress", job: m.job, message })
    };
    jobs.set(key, ctx);
    try {
      const prefs = await getSettings();
      checkTarget(c, prefs);
      if (!active(prefs, src.id)) throw Error("获取规则已停用");
      if (!await allowed(src)) return { permission: true };
      check(signal);
      if (!await chrome.alarms.get("linkcontext-expire")) await chrome.alarms.create("linkcontext-expire", { periodInMinutes: 1 });
      const item = await extractors.get(src.id).extract(ref.url, signal, ctx);
      check(signal);
      if (item.id !== ref.id || item.url !== ref.url) throw Error("来源编号不一致");
      await receipt(ctx);
      check(signal);
      return { item };
    } catch (e) {
      await cleanup("job", m.job, c.owner);
      throw signal.reason || e;
    } finally {
      jobs.delete(key);
    }
  }
  async function part(m, c) {
    if (!isId(m.job) || !isId(m.ref) || !Number.isSafeInteger(m.offset) || m.offset < 0 || m.offset % limits.part !== 0) throw Error("分块参数不正确");
    const blob = await load(m.ref, { ...c, job: m.job });
    if (m.offset >= blob.size) throw Error("临时文件偏移错误");
    const bytes = new Uint8Array(await blob.slice(m.offset, m.offset + limits.part).arrayBuffer());
    let binary = "";
    for (let n = 0; n < bytes.length; n += 8192) binary += String.fromCharCode(...bytes.subarray(n, n + 8192));
    return btoa(binary);
  }
  async function cancel(m, c) {
    if (!isId(m.job)) throw Error("任务编号不正确");
    const activeJob = jobs.get(jobKey(c, m.job));
    activeJob?.ctrl.abort(stop());
    await cleanup("job", m.job, c.owner);
  }
  async function preflight(m, c) {
    if (c.admin || !isId(m.action) || !Array.isArray(m.jobs) || m.jobs.length === 0 || m.jobs.length > limits.maxLinks) throw Error("操作来源无效");
    const prefs = await getSettings();
    const tab = await chrome.tabs.get(c.tab);
    checkTarget(c, prefs);
    if (!tab.active || tab.discarded || !c.target.match(new URL(tab.url))) throw Error("已离开当前标签页");
    if (m.auto && effective(prefs, c.target.id).mode !== "auto") throw Error("已切换到确认模式");
    if (m.preference !== effective(prefs, c.target.id).presentation || m.fallbackInline !== prefs.fallbackInline) throw Error("资料附加形式已更改，请重新核对");
    if (m.boot && m.boot !== boot) throw Error("后台已中断。请核对草稿后重试，不会自动重新上传。");
    for (const j of m.jobs) {
      if (!isId(j.id) || !await isLive(j, c)) throw Error("资料已过期或不属于此页面，请重新读取");
      if (!active(prefs, j.source) || !await allowed(sourceFor(j.source))) throw Error("获取规则已停用或授权已撤销");
    }
    if (m.commit) {
      if (m.boot !== boot || committed.has(m.action)) throw Error("发送操作已失效或重复，请核对对话");
      committed.add(m.action);
    }
    return { boot, action: m.action };
  }
  async function probe(m, c) {
    if (!c.admin) throw Error("仅能从管理页检查");
    const target = targets.find((t) => t.id === m.id);
    if (!target) throw Error("附加规则不存在");
    const tabs = await chrome.tabs.query({ url: target.origins });
    let result;
    for (const tab of tabs.sort((a, b) => b.lastAccessed - a.lastAccessed)) {
      try {
        const answer = await chrome.tabs.sendMessage(tab.id, { channel: "linkcontext-event", type: "probe" }, { frameId: 0 });
        if (answer?.id === target.id) {
          result = answer;
          if (result.found) return result;
        }
      } catch {
      }
    }
    if (result) return result;
    throw Error(tabs.length ? "请刷新对应平台页面，待输入框出现后再检查。" : "请先在此浏览器中打开 " + target.name + " 的提问页面。");
  }
  async function handle(m, c) {
    switch (m.type) {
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
        const src = sourceFor(m.source);
        try {
          return await chrome.permissions.request({ origins: src.origins });
        } catch {
          await chrome.tabs.create({ url: options + "#get" });
          return false;
        }
      }
      case "options":
        return chrome.tabs.create({ url: options + "#attach" }).then(() => true);
      default:
        throw Error("不支持的请求");
    }
  }
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    if (m?.channel !== "linkcontext") return;
    try {
      const ctx = identity(sender);
      handle(m, ctx).then((value) => respond({ ok: true, value }), (e) => respond({ ok: false, error: failure(e) }));
      return true;
    } catch (e) {
      respond({ ok: false, error: failure(e) });
    }
  });
  chrome.tabs.onRemoved.addListener((tab) => {
    for (const job of jobs.values()) if (job.tab === tab) job.ctrl.abort(stop());
    cleanup("tab", tab).catch(() => {
    });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    const prefs = changes.settings.newValue;
    for (const job of jobs.values()) {
      if (!active(prefs, job.source) || !job.admin && !active(prefs, job.target.id)) job.ctrl.abort(stop("规则已停用"));
    }
  });
  chrome.permissions.onRemoved.addListener(() => {
    for (const job of jobs.values()) job.ctrl.abort(stop("站点权限已移除"));
    purgeAll();
    notifyPermissions("revoked");
  });
  chrome.permissions.onAdded.addListener(() => notifyPermissions("permission"));
  async function notifyPermissions(type) {
    const tabs = await chrome.tabs.query({ url: targets.flatMap((t) => t.origins) });
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, { channel: "linkcontext-event", type }, { frameId: 0 }).catch(() => {
      });
    }
  }
})();
