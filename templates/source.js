// 本地样例获取规则。替换域名、路径和 extract 内的数据后注册。
// 可以把 metadata 单独放在一个文件，只向内容脚本打包匹配逻辑。
function normalize(value) {
  let u
  try { u=new URL(value) } catch { return null }
  if (u.origin!=='https://example.org' || u.username || u.password) return null
  const m=u.pathname.match(/^\/notes\/([0-9]{1,32})\/?$/)
  return m ? {id:m[1],url:'https://example.org/notes/'+m[1]} : null
}
export const noteSource={
  id:'note', name:'示例笔记', version:'1.0.0', priority:40,
  scope:'example.org · /notes/数字', origins:['https://example.org/*'],
  sampleUrl:'https://example.org/notes/551', inputLabel:'测试笔记链接',
  placeholder:'粘贴示例笔记链接', description:'在本机读取样例内容',
  purposes:{'example.org':'识别示例笔记编号，测试时只返回本机样例'},
  match:value=>!!normalize(value), normalize,
  async extract(value,signal,ctx) {
    signal.throwIfAborted()
    const ref=normalize(value)
    if (!ref) throw Error('不支持的笔记地址')
    ctx.progress('正在读取示例笔记')
    // 真实适配器应在此处校验来源、访问权限、编号、类型和大小。
    // 媒体经后台 vault.save(blob,ctx,format) 转为 fileRef，不返回下载地址。
    return {...ref,author:'模板作者',text:'笔记样例 '+ref.id,quotes:[],assets:[],warnings:[]}
  }
}
