// Match entirely in the editor. Never pass the surrounding question to a source.
export function normalizeX(value) {
  let url
  try { url = new URL(value) } catch { return null }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port ||
      !/^(?:www\.|mobile\.|m\.)?(?:x|twitter)\.com$/.test(url.hostname)) return null
  const hit = url.pathname.match(/^\/(i\/web|[a-zA-Z0-9_]{1,32})\/status\/(\d{1,32})(?:\/(?:photo|video)\/\d+)?\/?$/i)
  if (!hit) return null
  const [, handle, id] = hit
  return { id, url: 'https://x.com/' + handle + '/status/' + id }
}

export const imageOrigins=['https://publish.x.com/*','https://x.com/*','https://pbs.twimg.com/*']
export const tgxOrigin='https://tgx.one/*'
export const tgxOrigins=import.meta.store?[tgxOrigin]:[tgxOrigin,'https://media.tgx.one/*']
const localOrigins=import.meta.store?imageOrigins:[...imageOrigins,'https://video.twimg.com/*']

// Manifest permissions are the union. A user action only requests the
// selected route, never both X and the external resolver together.
export function sourceOrigins(source,prefs) {
  if (source.id!=='x') return source.origins
  return prefs?.xResolver==='tgx'?[...tgxOrigins,'https://pbs.twimg.com/*']:localOrigins
}

export const xRule = {
  id: 'x', name: 'X / Twitter', version: '2.1.0', priority: 100,
  scope: 'x.com、twitter.com · /用户名/status/数字 和 /i/web/status/数字',
  origins: [...localOrigins,...tgxOrigins],
  sampleUrl: 'https://x.com/jack/status/20',
  inputLabel: '测试帖子链接',
  placeholder: '粘贴 X 或 Twitter 帖子链接',
  description: '优先通过当前浏览器已登录的 X 账号读取原帖',
  purposes: {
    'tgx.one': '仅在选择外部服务后，用公开的 X 帖子网址查询图文',
    'x.com': '优先使用当前登录态，在非激活标签页核对主帖',
    'publish.x.com': '原帖加载超时后仅尝试公开摘要，需人工核对',
    'pbs.twimg.com': '获取原图和页面提供的静态封面',
    ...import.meta.store ? {} : {
      'video.twimg.com': '下载可访问的 MP4，在本机制作取帧拼图',
      'media.tgx.one': '只在外部模式下读取返回的完整视频'
    }
  },
  match: url => !!normalizeX(url),
  normalize: normalizeX
}
