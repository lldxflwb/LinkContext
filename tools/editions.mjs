import {imageOrigins} from '../src/sources/x-rule.js'

export const editions=[
  {id:'store',dir:'extension-store',zip:'LinkContext-Store.zip'},
  {id:'full',dir:'extension',zip:'LinkContext-Full.zip'}
]
export const staticFiles=['LICENSE','options/index.css','options/index.html','icons/mark.svg']
export const outputs=['worker.js','content.js','options/index.js']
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
    description:'把 X / Twitter 帖子的文字和图片附到 ChatGPT 或 Gemini。视频仅显示提示、可用的静态封面与时长。默认点击后读取。',
    permissions:['storage','scripting','alarms'],
    optional_host_permissions:[...imageOrigins],
    content_security_policy:{extension_pages:"script-src 'self'; object-src 'none'; base-uri 'none'; img-src 'self' blob: data:; media-src 'none'; connect-src https://publish.x.com https://pbs.twimg.com"}
  }
}

// Fail closed if a new import reintroduces stream handling, even as dead
// code or text in the UI. Reading the DOM's poster and duration is intentional.
export function checkStoreFile(name,text) {
  const forbidden=[
    /video\.twimg\.com/i,/mp4|m3u8|video_info|videoVariants|playerSources|MediaSource/i,
    /\bframes\b|取帧|拼图|loadedmetadata|loadeddata|\.currentTime\s*=|createElement\(["']video["']\)/i,
    /chrome\.offscreen|offscreen\/index|linkcontext-local-media|__LC_(?:FULL|TEST)__|import\.meta\.store/i
  ]
  for (const pattern of forbidden) {
    const found=text.match(pattern)
    if (found) throw Error('图文版包含未允许的内容 '+name+' · '+found[0]+' · '+text.slice(Math.max(0,found.index-35),found.index+55))
  }
}
