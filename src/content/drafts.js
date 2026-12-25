import {includesFilename} from '../targets/attachments.js'

// Keep only normalized keys and attachment identities in the active editor.
// No draft, post text, page history or file data is retained after handoff.
export class Drafts {
  constructor() {
    this.groups=[]
    this.reviewed=''
  }
  remember(plan,verified) {
    if (!plan.document) return
    this.groups.push({keys:new Set([...plan.selected,...(plan.aliases?.keys()||[])].map(e=>e.key)),files:verified.slice()})
  }
  reconcile(refs,chips,auto) {
    const included=new Set()
    const matched=new Set()
    let incomplete=false
    this.groups=this.groups.filter(group=>{
      const found=group.files.map(file=>chips.find(chip=>chip.id===file.id && chip.name===file.display) ||
        chips.find(chip=>includesFilename(chip.text,file.name))).filter(Boolean)
      if (!found.length) return false
      for (const chip of found) matched.add(chip.id)
      for (const key of group.keys) included.add(key)
      if (refs.some(r=>group.keys.has(r.key)) && (found.length!==group.files.length ||
          found.some(chip=>chip.busy || chip.failed || !chip.ready))) incomplete=true
      return true
    })
    const remaining=refs.filter(r=>!included.has(r.key))
    // After a reload we cannot tell what a pre-existing context.md covers.
    // Never blindly append a second document in an automatic send.
    const unknown=auto && remaining.length && chips.some(c=>!matched.has(c.id) && /(?:^|[^\w.-])context(?:-\d+)?\.(?:md|zip)\b/i.test(c.text))
    if (!incomplete && !unknown) this.reviewed=''
    else {
      const id=JSON.stringify([chips.map(c=>[c.id,c.name,c.busy,c.failed]),refs.map(r=>r.key)])
      if (id!==this.reviewed) return {refs:remaining,check:{id,canAdd:!incomplete,notice:incomplete?
        '已加入草稿的资料有附件被移除或状态异常，请核对文档和图片。':
        '草稿中已有资料文件，无法确认是否包含这些链接。已暂停自动附加。'}}
    }
    return {refs:remaining}
  }
}
