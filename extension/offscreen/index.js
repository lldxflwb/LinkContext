(() => {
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
  var uuid = () => crypto.randomUUID();
  var MB = 1024 * 1024;
  var limits = { image: 20 * MB, video: 96 * MB, document: 8 * MB, total: 128 * MB, part: 384 * 1024, ttl: 15 * 60 * 1e3, maxLinks: 8 };

  // src/offscreen/frames.js
  function board(w, h) {
    const el = document.createElement("canvas");
    el.width = w;
    el.height = h;
    return el;
  }
  async function thumbnail(blob) {
    const bitmap = await createImageBitmap(blob, { resizeWidth: 240, resizeQuality: "high" });
    try {
      const w = bitmap.width, h = Math.min(300, bitmap.height);
      const canvas = board(w, h);
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "#f2f4f8";
      ctx.fillRect(0, 0, w, h);
      const d = Math.round(bitmap.width * h / bitmap.height);
      ctx.drawImage(bitmap, (w - d) / 2, 0, d, h);
      return canvas.toDataURL("image/jpeg", 0.75);
    } finally {
      bitmap.close();
    }
  }
  function timestamps(duration) {
    if (!Number.isFinite(duration) || duration <= 0) throw Error("无法确认视频时长");
    const last = Math.max(1e-3, duration - Math.min(0.08, duration / 12));
    const cutoff = Math.max(last * 0.72, last - 3);
    return [...Array.from({ length: 8 }, (_, i) => cutoff * i / 8), ...Array.from({ length: 4 }, (_, i) => cutoff + (last - cutoff) * i / 3)];
  }
  function clockLabel(n) {
    const pad = (x) => String(x).padStart(2, "0");
    const cs = Math.round(n * 100);
    return pad(Math.floor(cs / 6e3)) + ":" + pad(Math.floor(cs / 100) % 60) + "." + pad(cs % 100);
  }
  function wait(video, event, signal, action, timeout = 6e3) {
    check(signal);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(Error("本地取帧超时")), timeout);
      const onAbort = () => finish(signal.reason);
      const onReady = () => finish();
      const onError = () => finish(Error("浏览器无法解码该视频"));
      function finish(error) {
        clearTimeout(timer);
        video.removeEventListener(event, onReady);
        video.removeEventListener("error", onError);
        signal.removeEventListener("abort", onAbort);
        if (error) reject(error);
        else resolve();
      }
      signal.addEventListener("abort", onAbort, { once: true });
      video.addEventListener(event, onReady, { once: true });
      video.addEventListener("error", onError, { once: true });
      try {
        action();
      } catch (e) {
        finish(e);
      }
    });
  }
  async function frames(blob, signal) {
    const video = document.createElement("video");
    const url = URL.createObjectURL(blob);
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    try {
      await wait(video, "loadeddata", signal, () => {
        video.src = url;
      }, 1e4);
      const times = timestamps(video.duration);
      const ratio = video.videoWidth / video.videoHeight;
      if (!ratio || !Number.isFinite(ratio)) throw Error("视频没有可用画面");
      const w = ratio < 1 ? 340 : 472, h = Math.min(540, Math.max(220, Math.round(w / ratio)));
      const cols = ratio < 1 ? 4 : 3, gap = 8, head = 54, bar = 34;
      const canvas = board((w + gap) * cols + gap, head + (h + bar + gap) * Math.ceil(times.length / cols));
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "#10131d";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "600 23px system-ui";
      ctx.fillStyle = "#f6f8ff";
      ctx.fillText("视频取帧   /   按时间顺序，无声音，非完整视频", 16, 35);
      ctx.fillStyle = "#abc1ff";
      ctx.textAlign = "right";
      ctx.fillText(clockLabel(video.duration), canvas.width - 16, 35);
      const dw = Math.min(w, h * ratio), dh = dw / ratio;
      for (const [i, t] of times.entries()) {
        check(signal);
        if (i) await wait(video, "seeked", signal, () => {
          video.currentTime = t;
        });
        const x = gap + i % cols * (w + gap), y = head + Math.floor(i / cols) * (h + bar + gap);
        ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        ctx.fillStyle = "#22293b";
        ctx.fillRect(x, y + h, w, bar);
        ctx.textAlign = "left";
        ctx.font = "600 21px monospace";
        ctx.fillStyle = "#f6f8ff";
        ctx.fillText(clockLabel(video.currentTime), x + 10, y + h + 24);
        ctx.textAlign = "right";
        ctx.fillStyle = "#a8b8d6";
        ctx.fillText(String(i + 1).padStart(2, "0") + " / 12", x + w - 10, y + h + 24);
      }
      return await new Promise((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(Error("取帧图生成失败")), "image/jpeg", 0.9));
    } finally {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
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
  async function load(ref, ctx) {
    const row = await run(false, (s) => s.get(ref));
    if (!row?.blob || row.job !== ctx.job || row.owner !== ctx.owner || row.tab !== ctx.tab || row.expires <= Date.now()) {
      throw Error("临时文件已过期或不属于当前页面，请重新读取");
    }
    return row.blob;
  }

  // src/offscreen/index.js
  var jobs = /* @__PURE__ */ new Map();
  async function handle(msg) {
    const { op, job, ref, owner, tab } = msg;
    if (op === "cancel") {
      jobs.get(job)?.abort();
      return;
    }
    const ctrl = new AbortController();
    jobs.set(job, ctrl);
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(4e4)]);
    const ctx = { job, owner, tab };
    try {
      const blob = await load(ref, ctx);
      if (op === "thumbnail") return await thumbnail(blob);
      if (op === "frames") {
        const sheet = await frames(blob, signal);
        check(signal);
        const preview = await thumbnail(sheet);
        check(signal);
        return { preview, variant: await save(sheet, ctx, "frames") };
      }
      throw Error("未知媒体操作");
    } finally {
      if (jobs.get(job) === ctrl) jobs.delete(job);
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg?.channel !== "linkcontext-local-media" || sender.id !== chrome.runtime.id || sender.tab || sender.url && sender.url !== chrome.runtime.getURL("worker.js")) return;
    handle(msg).then((value) => respond({ ok: true, value }), (e) => respond({ ok: false, error: failure(e) }));
    return true;
  });
})();
