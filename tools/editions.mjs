import {imageOrigins,tgxOrigin} from '../src/sources/x-rule.js'
import {siteRules,imageHosts} from '../src/sources/sites.js'
import {moreTargets} from '../src/targets/more-meta.js'

export const newOrigins=[...new Set([...siteRules,...moreTargets].flatMap(site=>site.origins))]
export function extensionPolicy(store) {
  const hosts=['publish.x.com','pbs.twimg.com','api.github.com',...imageHosts]
  if (!store) hosts.push('video.twimg.com','media.tgx.one')
  const media=store?"'none'":"'self' blob:"
  return {extension_pages:"script-src 'self'; object-src 'none'; base-uri 'none'; img-src 'self' blob: data:; media-src "+media+'; connect-src '+hosts.map(h=>'https://'+h).join(' ')}
}

export const editions=[
  {id:'store',dir:'extension-store',zip:'LinkContext-Store.zip'},
  {id:'full',dir:'extension',zip:'LinkContext-Full.zip'}
]
export const staticFiles=['LICENSE','options/index.css','options/index.html','icons/mark.svg']
export const outputs=['worker.js','content.js','probe.js','options/index.js']
export function filesFor(id) {
  return [...staticFiles,'manifest.json',...outputs,...[16,32,48,128].map(n=>'icons/'+n+'.png'),
    ...(id==='full'?['offscreen/index.html','offscreen/index.js']:[])].sort()
}

// These are build constants. There is no edition preference, runtime flag,
// remote switch or upgrade code in either package.
export function buildOptions(store,test=false) {
  return {
    bundle:true,format:'iife',charset:'utf8',target:'chrome120',loader:{'.css':'text'},
    define:{'import.meta.store':String(store),__LC_TEST__:String(test)},
    minifySyntax:true,legalComments:'none'
  }
}

export function storeManifest(full) {
  return {...full,
    name:'LinkContext · 图文版',
    description:'把文章、帖子、代码与选中资料附到 AI 对话。支持 Markdown、ZIP 或直接追加正文。视频仅提供静态封面和提示，默认点击后读取。',
    permissions:['storage','scripting','alarms','activeTab','contextMenus'],
    optional_host_permissions:[...imageOrigins,tgxOrigin,...newOrigins],
    content_security_policy:extensionPolicy(true)
  }
}

// Fail closed if a new import reintroduces stream handling, even as dead
// code or text in the UI. Reading the DOM's poster and duration is intentional.
export function checkStoreFile(name,text) {
  const forbidden=[
    /video\.twimg\.com|media\.tgx\.one/i,/mp4|m3u8|video_info|videoVariants|playerSources|MediaSource/i,
    /\bframes\b|取帧|拼图|loadedmetadata|loadeddata|\.currentTime\s*=|createElement\(["']video["']\)/i,
    /chrome\.offscreen|offscreen\/index|linkcontext-local-media|__LC_(?:FULL|TEST)__|import\.meta\.store/i
  ]
  for (const pattern of forbidden) {
    const found=text.match(pattern)
    if (found) throw Error('图文版包含未允许的内容 '+name+' · '+found[0]+' · '+text.slice(Math.max(0,found.index-35),found.index+55))
  }
}
