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
  var imageOrigins = ["https://publish.x.com/*", "https://x.com/*", "https://pbs.twimg.com/*"], xRule = {
    id: "x",
    name: "X / Twitter",
    version: "1.2.0",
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
    version: "1.2.0",
    priority: 100,
    scope: "chatgpt.com · 当前对话输入框",
    origins: ["https://chatgpt.com/*"],
    match: (page) => page.origin === "https://chatgpt.com"
  };

  // src/targets/gemini-meta.js
  var geminiMeta = {
    id: "gemini",
    name: "Gemini",
    version: "1.2.0",
    priority: 100,
    scope: "gemini.google.com · 当前对话输入框",
    origins: ["https://gemini.google.com/*"],
    match: (page) => page.origin === "https://gemini.google.com"
  };

  // src/shared/registry.js
  function ordered(rules) {
    let ids = /* @__PURE__ */ new Set();
    for (let r of rules) {
      if (!/^[a-z][a-z0-9-]*$/.test(r.id) || ids.has(r.id)) throw Error("规则 ID 无效或重复");
      ids.add(r.id);
    }
    return [...rules].sort((a, b) => b.priority - a.priority);
  }
  var sources = ordered([xRule]), targets = ordered([chatgptMeta, geminiMeta]), active = (prefs, id) => prefs?.enabled?.[id] !== !1;
  function preferences(raw) {
    let mode = (v) => ["confirm", "auto"].includes(v) ? v : "ask", timing = (v) => v === "paste" ? "paste" : "send";
    return {
      global: mode(raw?.global),
      trigger: timing(raw?.trigger),
      presentation: raw?.presentation === "inline" ? "inline" : "markdown",
      fallbackInline: raw?.fallbackInline !== !1,
      enabled: Object.fromEntries([...sources, ...targets].map((r) => [r.id, active(raw, r.id)])),
      overrides: Object.fromEntries(targets.map(({ id }) => {
        let entry = raw?.overrides?.[id];
        return [id, {
          mode: ["ask", "confirm", "auto"].includes(entry?.mode) ? entry.mode : "inherit",
          trigger: ["send", "paste"].includes(entry?.trigger) ? entry.trigger : "inherit",
          presentation: ["inline", "markdown"].includes(entry?.presentation) ? entry.presentation : "inherit"
        }];
      }))
    };
  }
  function effective(prefs, id) {
    let local = prefs.overrides[id], mode = ["ask", "confirm", "auto"].includes(local?.mode) ? local.mode : prefs.global, trigger = local?.trigger === "send" || local?.trigger === "paste" ? local.trigger : prefs.trigger, presentation = ["inline", "markdown"].includes(local?.presentation) ? local.presentation : prefs.presentation;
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
`, 1) : mime === "image/gif" ? has("GIF89a") || has("GIF87a") : mime === "image/webp" ? has("RIFF") && has("WEBP", 8) : mime === "video/mp4" ? has("ftyp", 4) && !["avif", "heic", "mif1"].some((tag2) => has(tag2, 8)) : !1;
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
  async function fetchMedia(value, kind, signal, budget = limits.total) {
    let url = validateMedia(value, kind);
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
    let media = [], seen = /* @__PURE__ */ new Set(), add = (key, asset) => {
      key && !seen.has(key) && (seen.add(key), media.push(asset));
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
      let base = player || node, wrap = base.closest('[data-testid="videoComponent"]') || base.closest('[data-testid="tweetPhoto"]') || base.closest('[data-testid="videoPlayer"]') || numbered2 && anchor || base, video = wrap.matches("video") ? wrap : wrap.querySelector("video"), safe = (src) => /^https:\/\/pbs\.twimg\.com\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//i.test(src || ""), poster = safe(video?.poster) ? video.poster : "";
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
        let key = "photo:" + number;
        if (seen.has(key)) continue;
        let { url: url2, alt: alt2 } = photoData(a);
        url2 || (missingPhoto = !0), add(key, { kind: "image", url: url2, alt: alt2, number });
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
            let key = source.split(/[?]/)[0].replace(/:\w+$/, "").replace(/\.\w+$/, ""), alt = [obj.ext_alt_text, obj.alt_text, obj.altText, obj.alt, obj.accessibilityLabel].find((a) => typeof a == "string" && a.length > 1);
            (!urls.has(key) || alt) && urls.set(key, { url: source, alt: alt?.slice(0, 2e3) || "" });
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

  // src/background/source-tab.js
  var temp = /* @__PURE__ */ new Map(), tag = (id) => "source-" + id;
  function samePost(url, id) {
    return url?.startsWith("https://x.com/") && normalizeX(url)?.id === id;
  }
  function taken(tabId) {
    let state = temp.get(tabId);
    state && (state.taken = !0), chrome.storage.session.remove(tag(tabId)).catch(() => {
    });
  }
  function trackSourceTabs() {
    chrome.tabs.onActivated.addListener(({ tabId }) => taken(tabId)), chrome.tabs.onUpdated.addListener((id, change) => {
      let state = temp.get(id);
      state && (change.url && !samePost(change.url, state.id) || change.pinned === !0) && taken(id);
    }), chrome.tabs.onRemoved.addListener((id) => taken(id));
  }
  async function closeIfOwned(tabId, id) {
    try {
      let tab = await chrome.tabs.get(tabId), record = (await chrome.storage.session.get(tag(tabId)))[tag(tabId)];
      if (!record || record.id !== id || tab.active || tab.pinned || tab.highlighted || temp.get(tabId)?.taken || !samePost(tab.pendingUrl || tab.url, id)) return;
      await chrome.tabs.remove(tabId);
    } catch {
    } finally {
      temp.delete(tabId), await chrome.storage.session.remove(tag(tabId));
    }
  }
  async function closeStaleTabs() {
    let records = await chrome.storage.session.get(null);
    for (let [key, entry] of Object.entries(records))
      key.startsWith("source-") && entry.expires <= Date.now() && await closeIfOwned(Number(key.slice(7)), entry.id);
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
      }, report = (current) => {
        stage !== current && (stage = current, progress(stages[current] || "正在核对原帖"));
      }, deadline = Date.now() + 32e3;
      for (; Date.now() < deadline; ) {
        await delay(400, signal);
        let current = await chrome.tabs.get(tab.id).catch(() => null);
        if (current && !current.active && !current.pinned && /^https:\/\/x\.com\/(?:i\/flow\/login|login)\b/.test(current.pendingUrl || current.url))
          throw Error("当前浏览器需要登录 X 后才能读取原帖");
        if (!current || state.taken || current.active || current.pinned)
          throw taken(tab.id), stop("原帖页面已关闭或已由你接管");
        if (current.pendingUrl) {
          report("navigation");
          continue;
        }
        if (!samePost(current.url, ref.id)) throw Error("原帖需要登录、已跳转或无权查看");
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
    let ref = uuid(), { job, owner, tab } = ctx;
    return await run(!0, (s) => s.put({ ref, job, owner, tab, blob, expires: Date.now() + limits.ttl })), { fileRef: ref, format, mime: blob.type, bytes: blob.size };
  }
  function receipt({ job, owner, tab, source }) {
    return run(!0, (s) => s.add({ ref: job, job, owner, tab, source, expires: Date.now() + limits.ttl }));
  }
  async function isLive(job, ctx) {
    let r = await run(!1, (s) => s.get(job.id));
    return r && r.job === job.id && r.owner === ctx.owner && r.tab === ctx.tab && r.source === job.source && r.expires > Date.now();
  }
  async function load(ref, ctx) {
    let row = await run(!1, (s) => s.get(ref));
    if (!row?.blob || row.job !== ctx.job || row.owner !== ctx.owner || row.tab !== ctx.tab || row.expires <= Date.now())
      throw Error("临时文件已过期或不属于当前页面，请重新读取");
    return row.blob;
  }
  async function cleanup(key, value, owner) {
    return run(!0, (s) => {
      let req = s.index(key).openCursor(value);
      req.onsuccess = () => {
        let c = req.result;
        c && ((!owner || c.value.owner === owner) && c.delete(), c.continue());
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
  async function localMedia(op, ref, { job, owner, tab, signal }) {
    check(signal), await ensure(), check(signal);
    let send = (operation) => chrome.runtime.sendMessage({ channel: "linkcontext-local-media", op: operation, ref, job, owner, tab }), onAbort = () => send("cancel").catch(() => {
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
    let { signal } = ctx, mp4s = (raw.urls || []).filter((u) => validateMedia(u, "video"));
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

  // src/sources/x.js
  function entities(text) {
    let known = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—" };
    return text.replace(/&(\w+|#\d+|#x[0-9a-f]+);/gi, (full, key) => {
      if (Object.hasOwn(known, key)) return known[key];
      if (key[0] !== "#") return full;
      let num = key[1] === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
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
          let blob = await fetchMedia(url, kind, signal, budget.remaining);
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
      ctx.progress("正在用当前浏览器的 X 登录态读取原帖");
      let data;
      try {
        data = await fromTab(ref, signal, ctx.progress, ctx.windowId), data.text.endsWith("…") && data.warnings.push("正文以省略号结尾，请核对是否完整");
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
      }, budget = { remaining: limits.total };
      for (let [i, raw] of data.media.entries())
        check(signal), ctx.progress("正在读取媒体 " + (i + 1) + " / " + data.media.length), item.assets.push(await getAsset(raw, i, ctx, budget));
      if (check(signal), !item.text && !item.quotes.length && !item.assets.length) throw Error("原帖内容不可用");
      return item;
    }
  };

  // src/background/worker.js
  var extractors = new Map([xSource].map((adapter) => [adapter.id, adapter])), jobs = /* @__PURE__ */ new Map(), committed = /* @__PURE__ */ new Set(), boot = uuid(), options = chrome.runtime.getURL("options/index.html");
  trackSourceTabs();
  chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
  chrome.runtime.onStartup.addListener(() => purgeAll());
  chrome.runtime.onInstalled.addListener(() => purgeAll());
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    alarm.name.startsWith("source-cleanup-") && await closeStaleTabs(), alarm.name === "linkcontext-expire" && (await purgeExpired(), !jobs.size && !await count() && (await chrome.alarms.clear("linkcontext-expire"), !jobs.size && await chrome.offscreen.hasDocument() && await chrome.offscreen.closeDocument().catch(() => {
    })));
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
  function sourceFor(id) {
    let src = sources.find((s) => s.id === id);
    if (!src) throw Error("未注册的获取规则");
    return src;
  }
  var allowed = (src) => chrome.permissions.contains({ origins: src.origins }), jobKey = (c, job) => c.tab + "-" + c.owner + "-" + job;
  function tell(c, msg) {
    let obj = { channel: "linkcontext-event", ...msg };
    (c.admin ? chrome.runtime.sendMessage({ ...obj, owner: c.owner }) : chrome.tabs.sendMessage(c.tab, obj, { documentId: c.owner })).catch(() => {
    });
  }
  async function read(m, c) {
    if (!isId(m.job)) throw Error("读取任务编号不符");
    let src = sourceFor(m.source), ref = src.normalize(m.url);
    if (!ref || ref.url !== m.url || !src.match(m.url)) throw Error("来源链接无效");
    let key = jobKey(c, m.job);
    if (jobs.has(key) || jobs.size >= 12 || [...jobs.values()].filter((e) => e.owner === c.owner).length >= limits.maxLinks) throw Error("读取任务过多，请稍后重试");
    let ctrl = new AbortController(), signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(145e3)]), ctx = {
      ...c,
      job: m.job,
      ctrl,
      signal,
      source: m.source,
      progress: (message) => tell(c, { type: "progress", job: m.job, message })
    };
    jobs.set(key, ctx);
    try {
      let prefs = await getSettings();
      if (checkTarget(c, prefs), !active(prefs, src.id)) throw Error("获取规则已停用");
      if (!await allowed(src)) return { permission: !0 };
      check(signal), await chrome.alarms.get("linkcontext-expire") || await chrome.alarms.create("linkcontext-expire", { periodInMinutes: 1 });
      let item = await extractors.get(src.id).extract(ref.url, signal, ctx);
      if (check(signal), item.id !== ref.id || item.url !== ref.url) throw Error("来源编号不一致");
      return await receipt(ctx), check(signal), { item };
    } catch (e) {
      throw await cleanup("job", m.job, c.owner), signal.reason || e;
    } finally {
      jobs.delete(key);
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
    if (checkTarget(c, prefs), !tab.active || tab.discarded || !c.target.match(new URL(tab.url))) throw Error("已离开当前标签页");
    if (m.auto && effective(prefs, c.target.id).mode !== "auto") throw Error("已切换到确认模式");
    if (m.preference !== effective(prefs, c.target.id).presentation || m.fallbackInline !== prefs.fallbackInline) throw Error("资料附加形式已更改，请重新核对");
    if (m.boot && m.boot !== boot) throw Error("后台已中断。请核对草稿后重试，不会自动重新上传。");
    for (let j of m.jobs) {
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
    let target = targets.find((t) => t.id === m.id);
    if (!target) throw Error("附加规则不存在");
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
        let src = sourceFor(m.source);
        try {
          return await chrome.permissions.request({ origins: src.origins });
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
    let prefs = changes.settings.newValue;
    for (let job of jobs.values())
      (!active(prefs, job.source) || !job.admin && !active(prefs, job.target.id)) && job.ctrl.abort(stop("规则已停用"));
  });
  chrome.permissions.onRemoved.addListener(() => {
    for (let job of jobs.values()) job.ctrl.abort(stop("站点权限已移除"));
    purgeAll(), notifyPermissions("revoked");
  });
  chrome.permissions.onAdded.addListener(() => notifyPermissions("permission"));
  async function notifyPermissions(type) {
    let tabs = await chrome.tabs.query({ url: targets.flatMap((t) => t.origins) });
    for (let tab of tabs)
      chrome.tabs.sendMessage(tab.id, { channel: "linkcontext-event", type }, { frameId: 0 }).catch(() => {
      });
  }
})();
