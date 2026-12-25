// Do not pass the prose around a link to the background. Only these routes
// can open a local tab. Identity and navigation parameters are kept apart.
const match=(id,url,attributes={})=>({id,url,...attributes})
const base=(host,path)=>'https://'+host+path
const sites=[
  {
    id:'github',name:'GitHub',hosts:['github.com'],api:['api.github.com'],
    images:['raw.githubusercontent.com','user-images.githubusercontent.com','private-user-images.githubusercontent.com','github.com'],
    scope:'仓库 README、Issue、Pull Request、文件与行号',
    sampleUrl:'https://github.com/lldxflwb/LinkContext',
    parse(u,p) {
      const route=p.match(/^\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})(?:\/(.+))?$/i)
      if (!route || /^(?:settings|orgs|users|topics|marketplace|apps|features|search|login|notifications|sponsors|collections|events|trending|discussions|organizations|codespaces|security|account|site|explore)$/i.test(route[1])) return
      const repo=route[1]+'/'+route[2].replace(/\.git$/i,'')
      if (/\/\.{0,2}$/.test(repo)) return
      const path=route[3]||''
      const url='https://github.com/'+repo
      const key=repo.toLowerCase()
      if (!path) return match(key,url,{kind:'readme',repo})
      const thread=path.match(/^(issues|pull)\/([1-9]\d{0,14})(?:\/(?:files|commits|checks))?$/)
      if (thread) {
        const kind=thread[1],num=thread[2]
        return match(key+'/'+kind+'/'+num,url+'/'+kind+'/'+num,{kind,repo,num})
      }
      const file=path.match(/^blob\/([^/]+)\/(.+)$/)
      if (!file || path.length>1200 || /%2f|%5c|%00|%0[ad]|\/\//i.test(path)) return
      let parts
      try { parts=path.split('/').map(decodeURIComponent) } catch { return }
      if (parts.some(s=>!s || /[\0-\x1f\\]/.test(s) || s==='..' || s==='.')) return
      const lines=u.hash.match(/^#L([1-9]\d{0,6})(?:-L?([1-9]\d{0,6}))?$/)
      if (/^#L\d/.test(u.hash) && !lines) return
      const range=lines?[Number(lines[1]),Number(lines[2]||lines[1])]:null
      if (range && range[1]<range[0]) return
      const suffix='/'+path+(lines?lines[0]:'')
      return match(key+suffix,url+suffix,{kind:'blob',repo,branch:parts[1],path:parts.slice(2).join('/'),range})
    }
  },
  {
    id:'wechat',name:'微信公众号',hosts:['mp.weixin.qq.com'],images:['mmbiz.qpic.cn','mmbiz.qlogo.cn','mmbiz.qpic.com'],
    scope:'单篇文章、作者、正文和原文配图',
    parse(u,p) {
      const m=p.match(/^\/s\/([\w-]{6,92})$/)
      if (m) return match(m[1],base(u.host,p))
      if (p!=='/s') return
      const q=new URLSearchParams()
      for (const k of ['__biz','mid','idx','sn']) {
        const v=u.searchParams.get(k)
        if (!v || !(/^(mid|idx)$/.test(k)?/^\d{1,32}$/:/^[\w+=/-]{1,160}$/).test(v)) return
        q.set(k,v)
      }
      return match(q.toString(),base(u.host,'/s?'+q))
    }
  },
  {
    id:'zhihu',name:'知乎',hosts:['www.zhihu.com','zhihu.com','zhuanlan.zhihu.com'],images:['*.zhimg.com'],
    scope:'问题、指定回答和专栏文章',
    parse(u,p) {
      const article=u.host==='zhuanlan.zhihu.com'
      const m=p.match(article?/^\/p\/(\d{1,32})$/:/^\/question\/(\d{1,32})(?:\/answer\/(\d{1,32}))?$/)
      if (m) return match(p,base(article?u.host:'www.zhihu.com',p),{kind:article?'article':m[2]?'answer':'question',num:m[2]||m[1]})
    }
  },
  {
    id:'xhs',name:'小红书',hosts:['www.xiaohongshu.com','xiaohongshu.com','xhslink.com','www.xhslink.com'],images:['*.xhscdn.com'],
    scope:'分享文案、笔记与有序图集 · 支持 xhslink.com',
    parse(u,p) {
      if (u.host.endsWith('xhslink.com')) return short(u,p,/^\/(?:[a-zA-Z0-9_-]{1,16}\/)?[\w-]{3,100}$/)
      const m=p.match(/^\/(?:explore|search_result|discovery\/item|user\/profile\/[a-z0-9]{16,40})\/([a-z0-9]{16,40})$/i)
      if (!m) return
      const url=base('www.xiaohongshu.com','/explore/'+m[1])
      // Signed share hints remain local to XHS. Never put them in citations.
      const open=new URL(url)
      for (const key of ['xsec_token','xsec_source']) {
        const v=u.searchParams.get(key)?.replaceAll(' ','+')
        if (v && /^[a-zA-Z0-9_+=/.-]{1,1024}$/.test(v)) open.searchParams.set(key,v)
      }
      return match(m[1],url,{openUrl:open.href})
    }
  },
  {
    id:'douyin',name:'抖音',hosts:['www.douyin.com','douyin.com','v.douyin.com','www.iesdouyin.com','iesdouyin.com'],
    images:['*.douyinpic.com','*.byteimg.com','*.douyincdn.com'],
    scope:'作品、图文和短链 · 支持 v.douyin.com',
    parse(u,p) {
      if (u.host==='v.douyin.com') return short(u,p,/^\/[\w-]{3,80}$/)
      const m=p.match(/^\/(?:share\/)?(note|video)\/(\d{5,32})$/)
      const modal=/^(?:|\/discover|\/recommend|\/jingxuan|\/user\/[\w-]+|\/search\/[^/]{1,2048})$/.test(p) && u.searchParams.getAll('modal_id').length===1 ? u.searchParams.get('modal_id'):null
      const id=m?.[2]||modal
      if (!/^\d{5,32}$/.test(id||'')) return
      const kind=m?.[1]||'video'
      return match(id,base('www.douyin.com','/'+kind+'/'+id),{kind})
    }
  },
  {
    id:'bilibili',name:'哔哩哔哩',hosts:['www.bilibili.com','bilibili.com','m.bilibili.com','b23.tv'],images:['*.hdslb.com'],
    scope:'BV / av、b23.tv、分 P 与专栏 · 视频仅附封面和简介',
    parse(u,p) {
      if (u.host==='b23.tv') return short(u,p,/^\/[\w-]{3,80}$/)
      const m=p.match(/^\/(video\/(BV[a-zA-Z0-9]{10}|av\d{1,22})|read\/(cv\d{1,22}))$/)
      if (!m) return
      const part=u.searchParams.get('p')
      const suffix=m[2] && /^[1-9]\d{0,3}$/.test(part||'') && part!=='1'?'?p='+part:''
      return match((m[2]||m[3])+suffix,base('www.bilibili.com',p+suffix),{kind:m[2]?'video':'article'})
    }
  },
  {
    id:'youtube',name:'YouTube',hosts:['www.youtube.com','m.youtube.com','youtube.com','youtu.be'],images:['i.ytimg.com','i1.ytimg.com','i2.ytimg.com','i3.ytimg.com','i4.ytimg.com'],
    scope:'视频、Shorts 与直播回放 · 简介、时长和封面',
    parse(u,p) {
      const id=u.host==='youtu.be'?p.slice(1):p==='/watch'?u.searchParams.get('v'):p.match(/^\/(?:shorts|live|embed)\/([\w-]+)$/)?.[1]
      if (/^[\w-]{11}$/.test(id||'')) return match(id,base('www.youtube.com','/watch?v='+id),{kind:'video'})
    }
  },
  {
    id:'reddit',name:'Reddit',hosts:['www.reddit.com','reddit.com','old.reddit.com','redd.it'],images:['i.redd.it','preview.redd.it','external-preview.redd.it'],
    scope:'主帖、图集与可选的前 3 条可见评论',
    parse(u,p) {
      const m=p.match(u.host==='redd.it'?/^\/([a-z0-9]{4,15})$/i:/^\/(?:r\/[\w-]{1,40}\/)?comments\/([a-z0-9]{4,15})(?:\/[^/]+){0,2}$/i)
      if (m) return match(m[1].toLowerCase(),base('www.reddit.com','/comments/'+m[1].toLowerCase()+'/'))
    }
  },
  {
    id:'weibo',name:'微博',hosts:['weibo.com','www.weibo.com','m.weibo.cn','weibo.cn'],images:['*.sinaimg.cn'],
    scope:'微博正文、配图、转发原文与移动分享链接',
    parse(u,p) {
      const status=p.match(/^\/(?:detail|status)\/([a-zA-Z0-9]{6,32})$/)
      const desktop=p.match(/^\/(\d{3,22})\/([a-zA-Z0-9]{6,32})$/)
      if (desktop) return match(desktop[2],base('weibo.com',p))
      if (status) return match(status[1],base('m.weibo.cn','/detail/'+status[1]))
    }
  }
]
function short(u,p,pattern) {
  if (pattern.test(p)) return match('share:'+p,base(u.host,p+'/'),{short:true})
}
export function safePage(value) {
  if (typeof value!=='string' || value.length>4096 || /[\0-\x1f\\]/.test(value)) return null
  try {
    const u=new URL(value)
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && !u.port ? u : null
  } catch { return null }
}
const origin=h=>'https://'+h+'/*'
export const siteRules=sites.map(({id,name,scope,hosts,images,api=[],parse,sampleUrl})=>{
  const normalize=value=>{
    const u=safePage(value)
    if (!u || !hosts.includes(u.hostname)) return null
    return parse(u,u.pathname.replace(/\/+$/,'')) || null
  }
  return {id,name,scope,version:'2.1.0',priority:80,hosts,images,normalize,match:value=>!!normalize(value),
    sampleUrl,placeholder:'粘贴'+name+'链接或分享文案',inputLabel:'测试'+name+'链接',
    description:'在本机读取'+name+'的指定内容，按需获取图片',
    origins:[...hosts,...images,...api].map(origin).filter((v,i,a)=>a.indexOf(v)===i),
    purposes:Object.fromEntries([...hosts.map(h=>[h,'在本机核对指定内容或分享短链']),
      ...images.filter(h=>!hosts.includes(h)).map(h=>[h,'仅取原文配图或静态封面']),
      ...api.map(h=>[h,'查询公开仓库的说明、议题、合并请求或文件'])])}
})
export const siteFor=id=>siteRules.find(s=>s.id===id)
export const imageHosts=[...new Set(sites.flatMap(s=>s.images))]
